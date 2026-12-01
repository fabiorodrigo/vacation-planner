-- =====================================================================
-- DADOS DE DEMONSTRAÇÃO (fictícios) — para ver o app funcionando.
-- Pode rodar várias vezes: primeiro apaga a demo anterior, depois recria.
-- Para remover tudo: supabase/demo/limpar_demo.sql
--
-- Marcas para limpeza: e-mails @demo.invalid (domínio reservado, nunca entrega
-- e-mail) e feeds com rótulo "DEMO". Os líderes fictícios não conseguem fazer
-- login; você vê tudo pelo seu usuário admin.
-- =====================================================================
begin;

delete from public.calendar_feeds where label like 'DEMO%';
delete from public.leaders where email like '%@demo.invalid';

insert into public.leaders (name, email, area, role, active) values
  ('Ana Paula Ribeiro',  'ana.ribeiro@demo.invalid',     'DSI', 'lider', true),
  ('Bruno Carvalho',     'bruno.carvalho@demo.invalid',  'DSI', 'lider', true),
  ('Camila Nogueira',    'camila.nogueira@demo.invalid', 'DSI', 'lider', true),
  ('Diego Martins',      'diego.martins@demo.invalid',   'DSI', 'lider', true),
  ('Eduarda Lima',       'eduarda.lima@demo.invalid',    'DSI', 'lider', true),
  ('Felipe Andrade',     'felipe.andrade@demo.invalid',  'DSI', 'lider', false),  -- desativado
  ('Gabriela Souza',     'gabriela.souza@demo.invalid',  'DIT', 'lider', true),
  ('Henrique Barros',    'henrique.barros@demo.invalid', 'DIT', 'lider', true),
  ('Isabela Freitas',    'isabela.freitas@demo.invalid', 'DIT', 'lider', true),
  ('João Pedro Alves',   'joao.alves@demo.invalid',      'DIT', 'lider', true),
  ('Larissa Mendes',     'larissa.mendes@demo.invalid',  'DIT', 'lider', true),
  ('Marcelo Teixeira',   'marcelo.teixeira@demo.invalid','DIT', 'admin', true);

-- Cenários cobertos: férias passadas, em curso (dez/2026), virada de ano,
-- picos acima do limite de 2 simultâneos (dez/26, jan/27, jul/27),
-- canceladas (inclusive substituída por outra no mesmo período) e líder desativado.
insert into public.vacations (leader_id, start_date, end_date, status, coverage, notes)
select l.id, v.s::date, v.e::date, v.st, v.cov, v.nt
from (values
  ('ana.ribeiro',      '2026-02-09', '2026-02-20', 'aprovada',  'Bruno Carvalho',  null),
  ('ana.ribeiro',      '2027-01-04', '2027-01-22', 'aprovada',  'Camila Nogueira', 'Viagem em família'),
  ('ana.ribeiro',      '2027-07-12', '2027-07-23', 'planejada', null,              null),
  ('bruno.carvalho',   '2026-07-06', '2026-07-24', 'aprovada',  'Ana Paula Ribeiro', null),
  ('bruno.carvalho',   '2027-01-11', '2027-01-29', 'aprovada',  'Diego Martins',   null),
  ('bruno.carvalho',   '2027-10-04', '2027-10-15', 'planejada', null,              null),
  ('camila.nogueira',  '2026-12-21', '2027-01-08', 'aprovada',  'Eduarda Lima',    'Recesso de fim de ano'),
  ('camila.nogueira',  '2027-05-03', '2027-05-14', 'planejada', 'Diego Martins',   null),
  ('camila.nogueira',  '2027-08-02', '2027-08-13', 'cancelada', null,              'Cancelada por projeto prioritário'),
  ('diego.martins',    '2026-04-13', '2026-04-24', 'aprovada',  'Bruno Carvalho',  null),
  ('diego.martins',    '2027-01-18', '2027-01-29', 'planejada', null,              'Aguardando confirmação da diretoria'),
  ('diego.martins',    '2027-09-13', '2027-09-24', 'planejada', null,              null),
  ('eduarda.lima',     '2026-12-07', '2026-12-18', 'aprovada',  'Camila Nogueira', null),
  ('eduarda.lima',     '2027-06-14', '2027-07-02', 'planejada', 'Ana Paula Ribeiro', null),
  ('felipe.andrade',   '2026-03-02', '2026-03-13', 'aprovada',  null,              null),
  ('gabriela.souza',   '2026-12-14', '2026-12-30', 'aprovada',  'Isabela Freitas', null),
  ('gabriela.souza',   '2027-07-05', '2027-07-23', 'aprovada',  'Larissa Mendes',  null),
  ('henrique.barros',  '2027-01-18', '2027-02-05', 'planejada', 'Marcelo Teixeira', null),
  ('henrique.barros',  '2027-11-08', '2027-11-19', 'planejada', null,              null),
  ('isabela.freitas',  '2026-09-14', '2026-09-25', 'aprovada',  'Gabriela Souza',  null),
  ('isabela.freitas',  '2027-03-01', '2027-03-12', 'aprovada',  'João Pedro Alves', null),
  ('isabela.freitas',  '2027-07-12', '2027-07-30', 'planejada', null,              null),
  ('joao.alves',       '2026-12-22', '2027-01-05', 'planejada', 'Larissa Mendes',  null),
  ('joao.alves',       '2027-04-19', '2027-04-30', 'cancelada', null,              'Remarcada'),
  ('joao.alves',       '2027-04-26', '2027-05-07', 'aprovada',  'Henrique Barros', 'Nova data após remarcação'),
  ('larissa.mendes',   '2027-02-15', '2027-03-05', 'aprovada',  'Gabriela Souza',  null),
  ('larissa.mendes',   '2027-12-13', '2027-12-31', 'planejada', null,              null),
  ('marcelo.teixeira', '2026-10-19', '2026-10-30', 'aprovada',  'Henrique Barros', null),
  ('marcelo.teixeira', '2027-08-16', '2027-09-03', 'planejada', 'Isabela Freitas', null)
) as v(who, s, e, st, cov, nt)
join public.leaders l on l.email = v.who || '@demo.invalid';

-- Links de calendário: um ativo (só DIT) e um revogado
insert into public.calendar_feeds (label, area, revoked_at) values
  ('DEMO · Calendário DIT',  'DIT', null),
  ('DEMO · Diretoria (antigo)', null, now() - interval '10 days');

commit;
