import { randomUUID } from 'node:crypto';

type Row = Record<string, any>;
type FakeError = { message: string; code?: string };
type Failure = { table: string; op: string; error: FakeError; times: number };
type JoinSpec = { table: string; fk: string; pk: string };

/**
 * Minimal in-memory stand-in for the supabase-js query builder, good enough to
 * exercise the routes in backend/core-app.ts without a database. It supports the
 * subset of PostgREST features the routes use (eq/neq/in/is/not/gt/lt, order,
 * range/limit, single/maybeSingle, upsert with onConflict, embedded `!inner` joins,
 * unique constraints, error injection and "interleaving" hooks for race tests).
 */
export class FakeSupabase {
  tables: Record<string, Row[]> = {};
  unique: Record<string, string[][]> = {};
  failures: Failure[] = [];
  calls: Array<{ table: string; op: string; payload?: unknown }> = [];
  rpcHandlers: Record<string, (args: Row) => { data?: unknown; error?: FakeError | null }> = {};
  hooks: Array<{ table: string; op: string; run: () => void; once: boolean }> = [];
  users: Record<string, { id: string; email?: string }> = {};
  joins: Record<string, Record<string, JoinSpec>> = {
    orkto_approval_tasks: { orkto_conversations: { table: 'orkto_conversations', fk: 'conversation_id', pk: 'id' } },
    quotes: { profiles: { table: 'profiles', fk: 'user_id', pk: 'id' } },
  };

  auth = {
    getUser: async (token: string) => {
      const user = this.users[token];
      return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: 'invalid token' } };
    },
    signInWithPassword: async () => ({ data: { session: null }, error: { message: 'not configured' } }),
    admin: { createUser: async () => ({ data: null, error: { message: 'not configured' } }) },
  };

  addUser(id: string, email = 'user@example.com'): string {
    const token = `token-${id}`;
    this.users[token] = { id, email };
    return token;
  }

  seed(table: string, rows: Row[]): Row[] {
    this.tables[table] ??= [];
    const added = rows.map(row => ({ id: randomUUID(), ...row }));
    this.tables[table].push(...added);
    return added;
  }

  rows(table: string): Row[] { return this.tables[table] ?? []; }
  failNext(table: string, op: string, error: FakeError = { message: 'boom', code: 'XX000' }, times = 1) {
    this.failures.push({ table, op, error, times });
  }
  /** Runs `run` right before the next `op` on `table` executes (simulates a concurrent writer). */
  beforeNext(table: string, op: string, run: () => void) { this.hooks.push({ table, op, run, once: true }); }
  rpc = async (name: string, args: Row) => {
    this.calls.push({ table: `rpc:${name}`, op: 'rpc', payload: args });
    const handler = this.rpcHandlers[name];
    const out = handler ? handler(args) : { data: null, error: { message: `rpc ${name} not mocked` } };
    return { data: out.data ?? null, error: out.error ?? null };
  };
  from = (table: string) => new FakeQuery(this, table);
  countCalls(table: string, op: string) { return this.calls.filter(call => call.table === table && call.op === op).length; }
}

class FakeQuery implements PromiseLike<any> {
  private op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  private payload: any = null;
  private filters: Array<(row: Row) => boolean> = [];
  private orderBy: Array<{ column: string; ascending: boolean }> = [];
  private rangeFrom: number | null = null;
  private rangeTo: number | null = null;
  private limitN: number | null = null;
  private selectCols = '*';
  private selectCalled = false;
  private headOnly = false;
  private countExact = false;
  private mode: 'many' | 'single' | 'maybe' = 'many';
  private onConflict: string | null = null;

  constructor(private readonly db: FakeSupabase, private readonly table: string) {}

  select(cols = '*', opts: { count?: string; head?: boolean } = {}) {
    this.selectCols = cols; this.selectCalled = true;
    this.headOnly = Boolean(opts.head); this.countExact = opts.count === 'exact';
    return this;
  }
  insert(payload: Row | Row[]) { this.op = 'insert'; this.payload = payload; return this; }
  update(payload: Row) { this.op = 'update'; this.payload = payload; return this; }
  delete() { this.op = 'delete'; return this; }
  upsert(payload: Row | Row[], opts: { onConflict?: string } = {}) { this.op = 'upsert'; this.payload = payload; this.onConflict = opts.onConflict ?? 'id'; return this; }

  private get(row: Row, column: string) {
    return column.split('.').reduce<any>((value, part) => (value == null ? undefined : value[part]), row);
  }
  private addFilter(fn: (row: Row) => boolean) { this.filters.push(fn); return this; }
  eq(column: string, value: unknown) { return this.addFilter(row => this.get(row, column) === value); }
  neq(column: string, value: unknown) { return this.addFilter(row => this.get(row, column) !== value); }
  in(column: string, values: unknown[]) { return this.addFilter(row => values.includes(this.get(row, column))); }
  is(column: string, value: unknown) { return this.addFilter(row => (this.get(row, column) ?? null) === value); }
  gt(column: string, value: any) { return this.addFilter(row => this.get(row, column) > value); }
  gte(column: string, value: any) { return this.addFilter(row => this.get(row, column) >= value); }
  lt(column: string, value: any) { return this.addFilter(row => this.get(row, column) < value); }
  lte(column: string, value: any) { return this.addFilter(row => this.get(row, column) <= value); }
  not(column: string, operator: string, value: any) {
    if (operator === 'in') {
      const list = String(value).replace(/^\(|\)$/g, '').split(',');
      return this.addFilter(row => !list.includes(String(this.get(row, column))));
    }
    if (operator === 'is') return this.addFilter(row => (this.get(row, column) ?? null) !== value);
    return this.addFilter(row => this.get(row, column) !== value);
  }
  or(_expression: string) { return this; }
  order(column: string, opts: { ascending?: boolean } = {}) { this.orderBy.push({ column, ascending: opts.ascending !== false }); return this; }
  range(from: number, to: number) { this.rangeFrom = from; this.rangeTo = to; return this; }
  limit(n: number) { this.limitN = n; return this; }
  single() { this.mode = 'single'; return this; }
  maybeSingle() { this.mode = 'maybe'; return this; }

  then<T1 = any, T2 = never>(onfulfilled?: ((value: any) => T1 | PromiseLike<T1>) | null, onrejected?: ((reason: any) => T2 | PromiseLike<T2>) | null): PromiseLike<T1 | T2> {
    return Promise.resolve().then(() => this.execute()).then(onfulfilled, onrejected);
  }

  private attachJoins(rows: Row[]): Row[] {
    const specs = this.db.joins[this.table] ?? {};
    const embedded = [...this.selectCols.matchAll(/(\w+)(!inner)?\(/g)].map(match => ({ name: match[1], inner: Boolean(match[2]) }));
    const filterRefs = new Set(this.filters.length ? Object.keys(specs) : []);
    let result = rows;
    for (const [name, spec] of Object.entries(specs)) {
      const wanted = embedded.find(item => item.name === name);
      if (!wanted && !filterRefs.has(name)) continue;
      result = result.map(row => ({ ...row, [name]: this.db.rows(spec.table).find(other => other[spec.pk] === row[spec.fk]) ?? null }));
      if (wanted?.inner) result = result.filter(row => row[name]);
    }
    return result;
  }

  private strip(row: Row): Row {
    const specs = this.db.joins[this.table] ?? {};
    const embedded = [...this.selectCols.matchAll(/(\w+)(!inner)?\(/g)].map(match => match[1]);
    const copy = { ...row };
    for (const name of Object.keys(specs)) if (!embedded.includes(name)) delete copy[name];
    return copy;
  }

  private checkUnique(candidate: Row, ignore?: Row): FakeError | null {
    for (const columns of this.db.unique[this.table] ?? []) {
      if (columns.some(column => candidate[column] == null)) continue;
      const clash = this.db.rows(this.table).some(row => row !== ignore && columns.every(column => row[column] === candidate[column]));
      if (clash) return { message: `duplicate key value violates unique constraint (${columns.join(',')})`, code: '23505' };
    }
    return null;
  }

  private execute(): any {
    const db = this.db;
    db.calls.push({ table: this.table, op: this.op, payload: this.payload });
    const hookIndex = db.hooks.findIndex(hook => hook.table === this.table && hook.op === this.op);
    if (hookIndex >= 0) { const [hook] = db.hooks.splice(hookIndex, 1); hook.run(); }
    const failure = db.failures.find(item => item.table === this.table && item.op === this.op && item.times > 0);
    if (failure) { failure.times -= 1; return { data: null, error: failure.error, count: null }; }
    db.tables[this.table] ??= [];
    const table = db.tables[this.table];
    const now = new Date().toISOString();

    let affected: Row[] = [];
    if (this.op === 'insert' || this.op === 'upsert') {
      const incoming: Row[] = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((row: Row) => ({ ...row }));
      for (const row of incoming) {
        if (this.op === 'upsert') {
          const existing = table.find(item => item[this.onConflict!] === row[this.onConflict!]);
          if (existing) { Object.assign(existing, row); affected.push(existing); continue; }
        }
        const full = { id: randomUUID(), created_at: now, ...row };
        const error = this.checkUnique(full);
        if (error) return { data: null, error, count: null };
        table.push(full);
        affected.push(full);
      }
    } else {
      const matched = this.attachJoins(table).filter(row => this.filters.every(filter => filter(row)));
      const originals = matched.map(row => table.find(item => item.id === row.id && (item.id !== undefined)) ?? row);
      if (this.op === 'update') {
        for (const original of originals) {
          const patched = { ...original, ...this.payload };
          const error = this.checkUnique(patched, original);
          if (error) return { data: null, error, count: null };
          Object.assign(original, this.payload);
        }
        affected = originals;
      } else if (this.op === 'delete') {
        for (const original of originals) table.splice(table.indexOf(original), 1);
        affected = originals;
      } else {
        affected = matched;
      }
    }

    const returnsRows = this.op === 'select' || this.selectCalled;
    if (!returnsRows) return { data: null, error: null, count: null };

    let rows = this.op === 'select' ? affected : this.attachJoins(affected);
    for (const { column, ascending } of [...this.orderBy].reverse()) {
      rows = [...rows].sort((a, b) => (this.get(a, column) > this.get(b, column) ? 1 : this.get(a, column) < this.get(b, column) ? -1 : 0) * (ascending ? 1 : -1));
    }
    const count = this.countExact ? rows.length : null;
    if (this.rangeFrom !== null) rows = rows.slice(this.rangeFrom, (this.rangeTo ?? rows.length) + 1);
    if (this.limitN !== null) rows = rows.slice(0, this.limitN);
    if (this.headOnly) return { data: null, error: null, count };
    const out = rows.map(row => this.strip(row));
    if (this.mode === 'single') return out.length === 1 ? { data: out[0], error: null, count } : { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' }, count };
    if (this.mode === 'maybe') {
      if (out.length > 1) return { data: null, error: { message: 'multiple rows', code: 'PGRST116' }, count };
      return { data: out[0] ?? null, error: null, count };
    }
    return { data: out, error: null, count };
  }
}
