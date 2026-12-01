-- =====================================================================
-- Férias da Liderança DSI - schema do banco (Supabase / PostgreSQL)
-- Rodar inteiro no SQL Editor do Supabase.
-- =====================================================================

create extension if not exists btree_gist;

-- Líderes (quem pode acessar o sistema)
create table if not exists public.leaders (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  email       text not null unique check (email = lower(email)),
  area        text,
  role        text not null default 'lider' check (role in ('lider', 'admin')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Períodos de férias
create table if not exists public.vacations (
  id          uuid primary key default gen_random_uuid(),
  leader_id   uuid not null references public.leaders(id) on delete cascade,
  start_date  date not null,
  end_date    date not null,
  status      text not null default 'planejada' check (status in ('planejada', 'aprovada', 'cancelada')),
  coverage    text,
  notes       text,
  created_at  timestamptz not null default now(),
  check (end_date >= start_date),
  -- Impede dois períodos ativos sobrepostos para o mesmo líder
  exclude using gist (
    leader_id with =,
    daterange(start_date, end_date, '[]') with &&
  ) where (status <> 'cancelada')
);

-- Funções auxiliares (security definer: evitam recursão de RLS)
create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.leaders l
    where l.email = lower(auth.jwt() ->> 'email') and l.active
  );
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.leaders l
    where l.email = lower(auth.jwt() ->> 'email') and l.active and l.role = 'admin'
  );
$$;

create or replace function public.my_leader_id()
returns uuid language sql stable security definer set search_path = public as $$
  select l.id from public.leaders l
  where l.email = lower(auth.jwt() ->> 'email') and l.active
  limit 1;
$$;

-- Row Level Security: nada é acessível sem estar cadastrado
alter table public.leaders   enable row level security;
alter table public.vacations enable row level security;

-- Leaders: todos os cadastrados leem; só admin cria/edita/desativa
create policy leaders_select on public.leaders
  for select using (public.is_member());

create policy leaders_admin_write on public.leaders
  for all using (public.is_admin()) with check (public.is_admin());

-- Vacations: todos os cadastrados leem; líder gerencia as próprias; admin gerencia todas
create policy vacations_select on public.vacations
  for select using (public.is_member());

create policy vacations_insert on public.vacations
  for insert with check (public.is_admin() or leader_id = public.my_leader_id());

create policy vacations_update on public.vacations
  for update using (public.is_admin() or leader_id = public.my_leader_id())
  with check (public.is_admin() or leader_id = public.my_leader_id());

create policy vacations_delete on public.vacations
  for delete using (public.is_admin() or leader_id = public.my_leader_id());

-- =====================================================================
-- PRIMEIRO ADMIN: troque pelos seus dados e rode uma única vez.
-- O e-mail precisa ser o da sua conta Google corporativa.
-- =====================================================================
-- insert into public.leaders (name, email, area, role)
-- values ('Seu Nome', 'seu.email@suaempresa.com.br', 'DSI', 'admin');
