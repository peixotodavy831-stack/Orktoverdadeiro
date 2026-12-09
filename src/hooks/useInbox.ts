// Fonte única de dados da Inbox (conversas, aprovações, detalhe da conversa selecionada).
// - Todas as chamadas passam por src/lib/inbox-api.ts (contrato validado com zod).
// - Polling leve (15 s), pausado com a aba oculta, até existir realtime.
// - Ações (aprovar/rejeitar/enviar) são serializadas por chave: duplo clique não dispara 2 requisições.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  InboxApiError,
  approveTask,
  fetchApprovalTasks,
  fetchConversation,
  fetchConversations,
  rejectTask,
  sendOperatorMessage,
  type InboxApiClient,
  type InboxApprovalTask,
  type InboxConversation,
  type InboxConversationDetail,
} from '../lib/inbox-api';
import {
  POLL_INTERVAL_MS,
  actionKey,
  addPending,
  checkReply,
  countPendingApprovals,
  isTaskBusy,
  removePending,
  shouldPoll,
} from '../lib/inbox-state';

async function getToken(): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session?.access_token ?? null;
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof InboxApiError) return err.message;
  return fallback;
}

export interface UseInboxOptions {
  /** Usuário autenticado. Falso = não busca nada e limpa o estado. */
  enabled: boolean;
  /** A tela de conversas está aberta? Evita carregar a lista (cara) fora dela. Aprovações pendentes sempre carregam (badge). */
  conversationsEnabled: boolean;
  selectedConversationId: string | null;
  pollMs?: number;
}

export function useInbox({ enabled, conversationsEnabled, selectedConversationId, pollMs = POLL_INTERVAL_MS }: UseInboxOptions) {
  const client = useMemo<InboxApiClient>(() => ({ getToken }), []);

  const [conversations, setConversations] = useState<InboxConversation[]>([]);
  const [approvalTasks, setApprovalTasks] = useState<InboxApprovalTask[]>([]);
  const [detail, setDetail] = useState<InboxConversationDetail | null>(null);
  const [conversationsLoaded, setConversationsLoaded] = useState(false);
  const [approvalsLoaded, setApprovalsLoaded] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [approvalsError, setApprovalsError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());

  // Refs: permitem callbacks estáveis e guardas síncronas (duplo clique no mesmo tick).
  const enabledRef = useRef(enabled);
  const conversationsEnabledRef = useRef(conversationsEnabled);
  const selectedRef = useRef(selectedConversationId);
  const pendingRef = useRef<ReadonlySet<string>>(new Set());
  const inFlightRef = useRef<Promise<void> | null>(null);
  const aliveRef = useRef(true);
  enabledRef.current = enabled;
  conversationsEnabledRef.current = conversationsEnabled;
  selectedRef.current = selectedConversationId;

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const loadDetail = useCallback(async (id: string, silent: boolean) => {
    if (!silent) setDetailLoading(true);
    try {
      const data = await fetchConversation(client, id);
      if (!aliveRef.current || selectedRef.current !== id) return;
      setDetail(data);
      setDetailError(null);
    } catch (err) {
      if (!aliveRef.current || selectedRef.current !== id) return;
      setDetailError(errorMessage(err, 'Não foi possível carregar a conversa.'));
      if (!silent) setDetail(null);
    } finally {
      if (!silent && aliveRef.current && selectedRef.current === id) setDetailLoading(false);
    }
  }, [client]);

  const runRefresh = useCallback(async () => {
    if (!enabledRef.current) return;
    setRefreshing(true);
    const wantConversations = conversationsEnabledRef.current;
    const selected = selectedRef.current;
    const [approvalsRes, conversationsRes] = await Promise.allSettled([
      fetchApprovalTasks(client),
      wantConversations ? fetchConversations(client) : Promise.resolve(null),
      selected && wantConversations ? loadDetail(selected, true) : Promise.resolve(),
    ]);
    if (!aliveRef.current) return;
    if (approvalsRes.status === 'fulfilled') {
      setApprovalTasks(approvalsRes.value);
      setApprovalsError(null);
      setApprovalsLoaded(true);
    } else {
      setApprovalsError(errorMessage(approvalsRes.reason, 'Não foi possível carregar as aprovações.'));
      setApprovalsLoaded(true);
    }
    if (conversationsRes.status === 'fulfilled') {
      if (conversationsRes.value) {
        setConversations(conversationsRes.value);
        setConversationsError(null);
        setConversationsLoaded(true);
      }
    } else {
      setConversationsError(errorMessage(conversationsRes.reason, 'Não foi possível carregar as conversas.'));
      setConversationsLoaded(true);
    }
    setRefreshing(false);
  }, [client, loadDetail]);

  /** skipIfBusy: o polling não empilha ciclos; ações pós-mutação esperam o ciclo atual e rodam um novo. */
  const refresh = useCallback(async (options: { skipIfBusy?: boolean } = {}) => {
    if (options.skipIfBusy && inFlightRef.current) return;
    while (inFlightRef.current) {
      try { await inFlightRef.current; } catch { /* já tratado */ }
    }
    const promise = runRefresh();
    inFlightRef.current = promise;
    try { await promise; } finally { inFlightRef.current = null; }
  }, [runRefresh]);

  // Limpa tudo no logout.
  useEffect(() => {
    if (enabled) return;
    setConversations([]);
    setApprovalTasks([]);
    setDetail(null);
    setConversationsLoaded(false);
    setApprovalsLoaded(false);
    setConversationsError(null);
    setApprovalsError(null);
    setDetailError(null);
    setActionError(null);
  }, [enabled]);

  // Carga inicial / ao abrir a tela de conversas.
  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, conversationsEnabled, refresh]);

  // Detalhe da conversa selecionada.
  useEffect(() => {
    setDetail(null);
    setDetailError(null);
    if (!enabled || !conversationsEnabled || !selectedConversationId) {
      setDetailLoading(false);
      return;
    }
    void loadDetail(selectedConversationId, false);
  }, [enabled, conversationsEnabled, selectedConversationId, loadDetail]);

  // Polling leve, pausado com a aba oculta; ao voltar ao foco atualiza uma vez.
  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (shouldPoll(enabledRef.current, document.visibilityState)) void refresh({ skipIfBusy: true });
    };
    const id = window.setInterval(tick, pollMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [enabled, pollMs, refresh]);

  const runAction = useCallback(async (key: string, fn: () => Promise<void>): Promise<boolean> => {
    if (pendingRef.current.has(key)) return false;
    pendingRef.current = addPending(pendingRef.current, key);
    setPending(pendingRef.current);
    setActionError(null);
    let ok = false;
    try {
      await fn();
      ok = true;
    } catch (err) {
      if (aliveRef.current) setActionError(errorMessage(err, 'Não foi possível concluir a ação.'));
    } finally {
      pendingRef.current = removePending(pendingRef.current, key);
      if (aliveRef.current) setPending(pendingRef.current);
    }
    // Sucesso ou 404 (já decidida em outra aba): a lista precisa refletir o servidor.
    await refresh();
    return ok;
  }, [refresh]);

  const decide = useCallback((kind: 'approve' | 'reject', taskId: string) => {
    if (isTaskBusy(pendingRef.current, taskId)) return Promise.resolve(false);
    return runAction(actionKey(kind, taskId), () => (kind === 'approve' ? approveTask(client, taskId) : rejectTask(client, taskId)));
  }, [client, runAction]);

  const approve = useCallback((taskId: string) => decide('approve', taskId), [decide]);
  const reject = useCallback((taskId: string) => decide('reject', taskId), [decide]);

  const sendReply = useCallback(async (conversationId: string, raw: string): Promise<boolean> => {
    const key = actionKey('send', conversationId);
    const check = checkReply(raw, pendingRef.current.has(key));
    if (!check.ok) {
      if (!pendingRef.current.has(key)) setActionError(check.reason);
      return false;
    }
    return runAction(key, () => sendOperatorMessage(client, conversationId, check.content));
  }, [client, runAction]);

  const clearActionError = useCallback(() => setActionError(null), []);

  return {
    conversations,
    approvalTasks,
    detail,
    pendingApprovalCount: countPendingApprovals(approvalTasks),
    /** Primeira carga ainda não terminou (mostrar skeleton só aqui, não a cada polling). */
    loadingConversations: enabled && conversationsEnabled && !conversationsLoaded,
    loadingApprovals: enabled && !approvalsLoaded,
    loadingDetail: detailLoading,
    refreshing,
    conversationsError,
    approvalsError,
    detailError,
    actionError,
    clearActionError,
    pending,
    refresh: () => refresh(),
    approve,
    reject,
    sendReply,
  };
}

export type InboxController = ReturnType<typeof useInbox>;
