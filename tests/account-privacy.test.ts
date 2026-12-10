import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAccountExport, deletionAuditRow, exportFileName, OWNER_WORKSPACE_TABLES, DELETION_EVENT_TYPE, type PrivacyDb } from '../backend/account-privacy.js';

type Call = { table: string; filters: Array<[string, unknown]> };

function fakeDb(rows: Record<string, unknown[]>, failing: Record<string, string> = {}) {
  const calls: Call[] = [];
  const db: PrivacyDb = {
    from(table: string) {
      const call: Call = { table, filters: [] }; calls.push(call);
      const query: any = {
        select: () => query,
        eq: (column: string, value: unknown) => { call.filters.push([column, value]); return query; },
        limit: () => query,
        then: (resolve: (r: unknown) => unknown) => resolve(failing[table]
          ? { data: null, error: { code: failing[table] } }
          : { data: rows[table] ?? [], error: null }),
      };
      return query;
    },
  };
  return { db, calls };
}

const user = { id: 'u1', email: 'dono@exemplo.com', created_at: '2026-01-01T00:00:00Z' };

test('dono recebe dados pessoais e os dados comerciais do workspace, sempre filtrados pelo workspace', async () => {
  const { db, calls } = fakeDb({ profiles: [{ id: 'u1' }], clients: [{ id: 'c1' }] });
  const out = await buildAccountExport(db, { userId: 'u1', workspaceId: 'w1', role: 'owner' }, user, new Date('2026-12-10T12:00:00Z'));
  assert.equal(out.account.email, 'dono@exemplo.com');
  assert.deepEqual(out.personal_data.profile.rows, [{ id: 'u1' }]);
  assert.ok(out.workspace_data);
  assert.deepEqual(Object.keys(out.workspace_data!), [...OWNER_WORKSPACE_TABLES]);
  assert.deepEqual(out.workspace_data!.clients.rows, [{ id: 'c1' }]);
  for (const call of calls.filter(c => (OWNER_WORKSPACE_TABLES as readonly string[]).includes(c.table))) {
    assert.deepEqual(call.filters, [['workspace_id', 'w1']]);
  }
  const chat = calls.find(c => c.table === 'orkto_wia_chat_messages')!;
  assert.deepEqual(chat.filters, [['workspace_id', 'w1'], ['user_id', 'u1']]);
});

test('membro que não é dono não recebe dados comerciais do workspace', async () => {
  const { db, calls } = fakeDb({});
  const out = await buildAccountExport(db, { userId: 'u2', workspaceId: 'w1', role: 'member' }, { id: 'u2' });
  assert.equal(out.workspace_data, null);
  assert.ok(!calls.some(c => c.table === 'clients'));
});

test('tabela ausente ou com erro não derruba a exportação', async () => {
  const { db } = fakeDb({}, { orkto_tasks: 'PGRST205', quotes: '500' });
  const out = await buildAccountExport(db, { userId: 'u1', workspaceId: 'w1', role: 'owner' }, user);
  assert.equal(out.workspace_data!.orkto_tasks.unavailable, 'table_not_applied');
  assert.equal(out.workspace_data!.quotes.unavailable, 'read_failed');
});

test('pedido de exclusão registra prazo de 15 dias e limita o motivo', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const row = deletionAuditRow({ userId: 'u1', workspaceId: 'w1', role: 'owner' }, '  x'.repeat(400), now);
  assert.equal(row.event_type, DELETION_EVENT_TYPE);
  assert.equal(row.actor_type, 'human');
  assert.equal(row.event_data.respond_by, '2026-12-25T12:00:00.000Z');
  assert.ok((row.event_data.reason as string).length <= 500);
  assert.equal(deletionAuditRow({ userId: 'u1', workspaceId: 'w1', role: 'owner' }, '   ', now).event_data.reason, null);
});

test('nome do arquivo de exportação tem a data', () => {
  assert.equal(exportFileName(new Date('2026-12-10T12:00:00Z')), 'orkto-meus-dados-2026-12-10.json');
});
