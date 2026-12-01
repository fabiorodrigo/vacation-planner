-- =====================================================================
-- FASE B — Feed de calendário (.ics)   [PROPOSTA — NÃO APLICADA]
-- =====================================================================

-- pgcrypto fica no schema "extensions" (padrão do Supabase) para gerar o token
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.calendar_feeds (
  id          uuid primary key default gen_random_uuid(),
  -- 32 bytes aleatórios = 64 hex. Não adivinhável; o Worker valida o formato.
  token       text not null unique
              default encode(extensions.gen_random_bytes(32), 'hex')
              check (token ~ '^[a-f0-9]{64}$'),
  label       text not null check (length(label) between 1 and 80),
  -- null = feed com todas as áreas. Sem CHECK de lista: novas áreas não exigem migration.
  area        text,
  created_by  uuid references public.leaders(id) on delete set null,
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);

alter table public.calendar_feeds enable row level security;

-- Só admin gerencia feeds. Sem policy de DELETE: revogar é marcar revoked_at,
-- o que preserva o histórico de quem criou cada link.
create policy feeds_admin_select on public.calendar_feeds
  for select using (private.is_admin());

create policy feeds_admin_insert on public.calendar_feeds
  for insert with check (private.is_admin());

create policy feeds_admin_update on public.calendar_feeds
  for update using (private.is_admin()) with check (private.is_admin());

-- O Worker lê com a service role (ignora RLS); a anon key não tem acesso a esta tabela.
