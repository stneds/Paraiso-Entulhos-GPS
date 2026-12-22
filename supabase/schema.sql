-- =====================================================================
-- Paraíso Entulho · Schema do banco (Supabase / PostgreSQL)
-- Rode este arquivo inteiro no Supabase: SQL Editor > New query > Run.
-- Pode ser executado mais de uma vez sem perder dados.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Perfis (nome e papel de cada conta do Supabase Auth)
-- O primeiro usuário criado vira administrador; os demais, operador.
-- trocar_senha = true obriga a definir nova senha no primeiro login.
-- ---------------------------------------------------------------------
create table if not exists public.perfis (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nome text not null,
  papel text not null default 'operador' constraint perfis_papel_check check (papel in ('admin', 'operador')),
  trocar_senha boolean not null default false,
  criado_em timestamptz not null default now()
);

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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.criar_perfil();

-- Usuários que já existiam antes deste script
insert into public.perfis (user_id, nome, papel)
select u.id,
       coalesce(u.raw_user_meta_data ->> 'nome', split_part(u.email, '@', 1)),
       case when row_number() over (order by u.created_at) = 1
                 and not exists (select 1 from public.perfis where papel = 'admin')
            then 'admin' else 'operador' end
from auth.users u
on conflict (user_id) do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and papel = 'admin');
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

-- ---------------------------------------------------------------------
-- Caixas (aba "Caixas" da planilha) · locação corrente de cada caixa
-- ---------------------------------------------------------------------
create table if not exists public.caixas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null check (length(trim(codigo)) between 1 and 70),
  situacao text not null default 'DISPONÍVEL'
    check (situacao in ('LOCADO', 'RECOLHER', 'DISPONÍVEL', 'RECOLHIDA', 'PENDÊNCIA')),
  entrega date,
  prazo date,
  cliente text,
  endereco text,
  data_pagamento date,
  valor numeric(12, 2) check (valor is null or valor >= 0),
  obs text,
  gps_lat double precision check (gps_lat is null or gps_lat between -90 and 90),
  gps_lng double precision check (gps_lng is null or gps_lng between -180 and 180),
  gps_precisao double precision check (gps_precisao is null or gps_precisao >= 0),
  gps_em timestamptz,
  recolhida_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint prazo_apos_entrega check (prazo is null or entrega is null or prazo >= entrega)
);
create unique index if not exists caixas_codigo_unico on public.caixas (lower(trim(codigo)));

-- ---------------------------------------------------------------------
-- Locações encerradas (arquivo usado pelos relatórios por cliente)
-- ---------------------------------------------------------------------
create table if not exists public.locacoes (
  id uuid primary key default gen_random_uuid(),
  caixa_id uuid references public.caixas (id) on delete set null,
  caixa_codigo text not null,
  cliente text not null,
  endereco text,
  entrega date,
  prazo date,
  data_pagamento date,
  valor numeric(12, 2),
  obs text,
  gps_lat double precision,
  gps_lng double precision,
  gps_precisao double precision,
  gps_em timestamptz,
  recolhida_em timestamptz,
  encerrada_em timestamptz not null default now()
);
create index if not exists locacoes_cliente_idx on public.locacoes (lower(cliente));

-- ---------------------------------------------------------------------
-- Pagamentos (aba "Pagamentos" da planilha)
-- ---------------------------------------------------------------------
create table if not exists public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  cliente text not null check (length(trim(cliente)) > 0),
  quantidade integer check (quantidade is null or quantidade >= 0),
  data_pagamento date,
  devido numeric(12, 2) check (devido is null or devido >= 0),
  pago numeric(12, 2) check (pago is null or pago >= 0),
  obs text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Histórico de alterações (gerado no servidor por triggers)
-- ---------------------------------------------------------------------
create table if not exists public.historico (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  autor text,
  acao text not null,
  detalhe text not null
);
create index if not exists historico_em_idx on public.historico (em desc);

create or replace function public.tocar_atualizado_em()
returns trigger language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists caixas_atualizado on public.caixas;
create trigger caixas_atualizado before update on public.caixas
  for each row execute function public.tocar_atualizado_em();
drop trigger if exists pagamentos_atualizado on public.pagamentos;
create trigger pagamentos_atualizado before update on public.pagamentos
  for each row execute function public.tocar_atualizado_em();

create or replace function public.registrar_historico()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_autor text;
  v_acao text;
  v_detalhe text;
  v_reg record;
begin
  -- Cargas feitas pelo SQL Editor (sem usuário logado) não geram histórico.
  if auth.uid() is null then
    return coalesce(new, old);
  end if;

  select p.nome || ' (' || coalesce(auth.jwt() ->> 'email', '') || ')' into v_autor
  from public.perfis p where p.user_id = auth.uid();
  v_autor := coalesce(v_autor, auth.jwt() ->> 'email');

  v_reg := coalesce(new, old);

  if tg_table_name = 'caixas' then
    if tg_op = 'INSERT' then
      v_acao := 'Caixa cadastrada';
    elsif tg_op = 'DELETE' then
      v_acao := 'Caixa removida';
    elsif new.situacao = 'RECOLHIDA' and old.situacao is distinct from 'RECOLHIDA' then
      v_acao := 'Recolhimento confirmado';
    elsif new.situacao = 'LOCADO' and old.situacao in ('RECOLHIDA', 'DISPONÍVEL') then
      v_acao := 'Nova locação';
    elsif new.gps_em is distinct from old.gps_em and new.gps_em is not null then
      v_acao := 'GPS registrado';
    else
      v_acao := 'Caixa atualizada';
    end if;
    v_detalhe := v_reg.codigo || ' · ' || coalesce(v_reg.cliente, 'Sem cliente') || ' · '
      || case when tg_op = 'UPDATE' and old.situacao is distinct from new.situacao
              then old.situacao || ' → ' || new.situacao else v_reg.situacao end;
  elsif tg_table_name = 'pagamentos' then
    v_acao := 'Financeiro ' || case tg_op when 'INSERT' then 'cadastrado' when 'DELETE' then 'removido' else 'atualizado' end;
    v_detalhe := v_reg.cliente || ' · Recebido: '
      || coalesce('R$ ' || to_char(v_reg.pago, 'FM999G999G990D00'), '—');
  else
    v_acao := 'Locação arquivada' || case tg_op when 'DELETE' then ' removida' when 'UPDATE' then ' atualizada' else '' end;
    v_detalhe := v_reg.caixa_codigo || ' · ' || v_reg.cliente;
  end if;

  insert into public.historico (autor, acao, detalhe) values (v_autor, v_acao, v_detalhe);
  return coalesce(new, old);
end;
$$;

drop trigger if exists caixas_historico on public.caixas;
create trigger caixas_historico after insert or update or delete on public.caixas
  for each row execute function public.registrar_historico();
drop trigger if exists pagamentos_historico on public.pagamentos;
create trigger pagamentos_historico after insert or update or delete on public.pagamentos
  for each row execute function public.registrar_historico();
drop trigger if exists locacoes_historico on public.locacoes;
create trigger locacoes_historico after insert or update or delete on public.locacoes
  for each row execute function public.registrar_historico();

-- ---------------------------------------------------------------------
-- Segurança (RLS): somente contas logadas acessam os dados.
-- Remoções ficam reservadas ao administrador.
-- ---------------------------------------------------------------------
alter table public.perfis enable row level security;
alter table public.caixas enable row level security;
alter table public.locacoes enable row level security;
alter table public.pagamentos enable row level security;
alter table public.historico enable row level security;

drop policy if exists perfis_select on public.perfis;
create policy perfis_select on public.perfis for select to authenticated using (true);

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

-- Projetos novos do Supabase não concedem acesso automático a tabelas criadas por SQL.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.caixas, public.locacoes, public.pagamentos to authenticated;
grant select on public.historico, public.perfis to authenticated;
grant execute on function public.is_admin(), public.conta_liberada() to authenticated;
-- Chave secreta (servidor / gestão de usuários)
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- ---------------------------------------------------------------------
-- Tempo real: telas dos dois celulares atualizam sozinhas
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['caixas', 'locacoes', 'pagamentos', 'historico'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
