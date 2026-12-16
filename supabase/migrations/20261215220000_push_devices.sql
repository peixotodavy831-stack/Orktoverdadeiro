-- Aparelhos que recebem notificação push (app Android do ORKTO, Firebase Cloud Messaging).
-- Só o servidor grava e lê (service_role): o app registra o token pela API autenticada
-- (POST /api/push/devices) e a função orkto-meta-webhook avisa os membros ativos do
-- workspace quando chega mensagem nova (supabase/functions/orkto-meta-webhook/push.ts).
begin;

create table if not exists public.orkto_push_devices (
  token text primary key check (char_length(token) between 20 and 4096),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null default 'android' check (platform in ('android')),
  app_version text check (app_version is null or char_length(app_version) <= 40),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists orkto_push_devices_user_idx on public.orkto_push_devices (user_id);

alter table public.orkto_push_devices enable row level security;

revoke all on public.orkto_push_devices from public, anon, authenticated;
grant select, insert, update, delete on public.orkto_push_devices to service_role;

commit;
