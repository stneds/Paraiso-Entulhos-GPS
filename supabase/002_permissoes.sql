-- =====================================================================
-- Correção: "permission denied for table ..."
-- Projetos novos do Supabase não concedem acesso automático às tabelas
-- criadas por SQL. Este script libera o acesso das contas logadas
-- (as regras de linha/RLS continuam valendo).
-- Rode no SQL Editor. Pode ser executado mais de uma vez.
-- =====================================================================

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.caixas, public.locacoes, public.pagamentos to authenticated;
grant select on public.historico, public.perfis to authenticated;
grant execute on function public.is_admin() to authenticated;

-- Garante que exista um administrador: promove a conta mais antiga se não houver nenhum.
insert into public.perfis (user_id, nome)
select u.id, coalesce(u.raw_user_meta_data ->> 'nome', split_part(u.email, '@', 1))
from auth.users u
on conflict (user_id) do nothing;

update public.perfis set papel = 'admin'
where user_id = (
  select p.user_id from public.perfis p join auth.users u on u.id = p.user_id
  order by u.created_at limit 1
)
and not exists (select 1 from public.perfis where papel = 'admin');
