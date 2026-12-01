-- Migration aplicada em produção (Supabase). Não edite: crie uma migration nova.
-- Move as funções auxiliares para o schema "private" (fora da API REST) e a
-- extensão btree_gist para "extensions". As policies seguem funcionando porque
-- referenciam as funções por OID, não por nome.
create schema if not exists private;
create schema if not exists extensions;

alter extension btree_gist set schema extensions;

alter function public.is_member()     set schema private;
alter function public.is_admin()      set schema private;
alter function public.my_leader_id()  set schema private;

grant usage on schema private to authenticated, anon;
revoke execute on function private.is_member()    from public, anon;
revoke execute on function private.is_admin()     from public, anon;
revoke execute on function private.my_leader_id() from public, anon;
grant  execute on function private.is_member()    to authenticated;
grant  execute on function private.is_admin()     to authenticated;
grant  execute on function private.my_leader_id() to authenticated;
