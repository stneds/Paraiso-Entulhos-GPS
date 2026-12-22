-- =====================================================================
-- 1) Papel "funcionario" passa a se chamar "operador".
-- 2) Senha temporária: contas criadas pelo administrador precisam definir
--    uma nova senha no primeiro login. Até lá, não acessam os dados.
-- Rode no SQL Editor. Pode ser executado mais de uma vez.
-- =====================================================================

-- 1) Operador -----------------------------------------------------------
alter table public.perfis drop constraint if exists perfis_papel_check;
update public.perfis set papel = 'operador' where papel = 'funcionario';
alter table public.perfis alter column papel set default 'operador';
alter table public.perfis add constraint perfis_papel_check check (papel in ('admin', 'operador'));

-- 2) Troca obrigatória de senha -----------------------------------------
alter table public.perfis add column if not exists trocar_senha boolean not null default false;

create or replace function public.criar_perfil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfis (user_id, nome, papel)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'nome', split_part(new.email, '@', 1)),
    case when exists (select 1 from public.perfis where papel = 'admin') then 'operador' else 'admin' end
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- Conta liberada = tem perfil e já definiu a própria senha.
create or replace function public.conta_liberada()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and not trocar_senha);
$$;
grant execute on function public.conta_liberada() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['caixas', 'locacoes', 'pagamentos'] loop
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('drop policy if exists %1$s_insert on public.%1$s', t);
    execute format('drop policy if exists %1$s_update on public.%1$s', t);
    execute format('drop policy if exists %1$s_delete on public.%1$s', t);
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using (public.conta_liberada())', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated with check (public.conta_liberada())', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated using (public.conta_liberada()) with check (public.conta_liberada())', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated using (public.conta_liberada() and public.is_admin())', t);
  end loop;
end $$;

drop policy if exists historico_select on public.historico;
create policy historico_select on public.historico for select to authenticated using (public.conta_liberada());
