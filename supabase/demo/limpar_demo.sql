-- Remove TODOS os dados de demonstração (rode antes do uso real).
-- Identificação: líderes com e-mail @demo.invalid e feeds com rótulo começando por "DEMO".
-- As férias desses líderes saem junto (on delete cascade). Dados reais não são afetados.
begin;
delete from public.calendar_feeds where label like 'DEMO%';
delete from public.leaders where email like '%@demo.invalid';
commit;
