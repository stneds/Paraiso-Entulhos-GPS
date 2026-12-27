-- =====================================================================
-- 006 · Cadastro de clientes + locações ativas + financeiro integrado
--
-- O que muda:
--   * clientes: cadastro único (nome obrigatório; CPF/CNPJ, telefone e e-mail opcionais).
--   * locacoes: passa a guardar TODAS as locações (ativas e encerradas) e liga ao cliente.
--   * caixas: guarda só a caixa física + a locação atual (locacao_id).
--   * recebimentos: pagamentos de cada locação (data, valor, forma).
--   * nova_locacao / recolher_caixa: operações feitas numa única transação.
--
-- É aditiva: nenhuma coluna antiga é apagada, então a versão anterior do app
-- continua abrindo até o deploy. Depois do deploy, rode 007_limpeza_legado.sql.
-- Pode ser executada mais de uma vez.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 120),
  documento text check (documento is null or length(documento) <= 20),
  telefone text check (telefone is null or length(telefone) <= 20),
  email text check (email is null or length(email) <= 120),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- Mesmo nome (ignorando maiúsculas e espaços extras) não pode ser cadastrado duas vezes.
create unique index if not exists clientes_nome_unico
  on public.clientes (lower(regexp_replace(trim(nome), '\s+', ' ', 'g')));

drop trigger if exists clientes_atualizado on public.clientes;
create trigger clientes_atualizado before update on public.clientes
  for each row execute function public.tocar_atualizado_em();

-- ---------------------------------------------------------------------
-- Locações: ativas + encerradas
-- ---------------------------------------------------------------------
alter table public.locacoes add column if not exists cliente_id uuid references public.clientes (id) on delete set null;
alter table public.locacoes add column if not exists status text not null default 'encerrada';
alter table public.locacoes add column if not exists pago numeric(12, 2) not null default 0;
alter table public.locacoes alter column encerrada_em drop not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'locacoes_status_check') then
    alter table public.locacoes add constraint locacoes_status_check check (status in ('ativa', 'encerrada'));
  end if;
end $$;
-- "Em aberto" = ainda na rua ou com valor a receber. É o que o app carrega ao abrir.
alter table public.locacoes add column if not exists aberta boolean
  generated always as (status = 'ativa' or (valor is not null and valor > pago)) stored;

create index if not exists locacoes_aberta_idx on public.locacoes (aberta) where aberta;
create index if not exists locacoes_cliente_idx on public.locacoes (cliente_id);
create index if not exists locacoes_caixa_idx on public.locacoes (caixa_id);

-- Caixa aponta para a locação atual
alter table public.caixas add column if not exists locacao_id uuid references public.locacoes (id) on delete set null;

-- ---------------------------------------------------------------------
-- Recebimentos (pagamentos de cada locação)
-- ---------------------------------------------------------------------
create table if not exists public.recebimentos (
  id uuid primary key default gen_random_uuid(),
  locacao_id uuid not null references public.locacoes (id) on delete cascade,
  data date not null,
  valor numeric(12, 2) not null check (valor > 0),
  forma text not null check (forma in ('PIX', 'DINHEIRO', 'CARTÃO DE CRÉDITO', 'CARTÃO DE DÉBITO', 'TRANSFERÊNCIA', 'BOLETO', 'OUTRO', 'NÃO INFORMADA')),
  obs text,
  criado_em timestamptz not null default now()
);
create index if not exists recebimentos_locacao_idx on public.recebimentos (locacao_id);
create index if not exists recebimentos_data_idx on public.recebimentos (data);

-- Mantém locacoes.pago = soma dos recebimentos.
create or replace function public.atualizar_pago()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
begin
  v_ids := array_remove(array[
    case when tg_op <> 'INSERT' then old.locacao_id end,
    case when tg_op <> 'DELETE' then new.locacao_id end
  ], null);
  update public.locacoes l
     set pago = coalesce((select sum(r.valor) from public.recebimentos r where r.locacao_id = l.id), 0)
   where l.id = any (v_ids);
  return coalesce(new, old);
end;
$$;
drop trigger if exists recebimentos_pago on public.recebimentos;
create trigger recebimentos_pago after insert or update or delete on public.recebimentos
  for each row execute function public.atualizar_pago();

-- Cliente com caixa na rua ou valor em aberto não pode ser excluído.
create or replace function public.proteger_cliente()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (select 1 from public.locacoes where cliente_id = old.id and aberta) then
    raise exception 'Este cliente tem caixa na rua ou valor em aberto e não pode ser excluído.';
  end if;
  return old;
end;
$$;
drop trigger if exists clientes_proteger on public.clientes;
create trigger clientes_proteger before delete on public.clientes
  for each row execute function public.proteger_cliente();

-- ---------------------------------------------------------------------
-- Histórico (autor de cada alteração)
-- ---------------------------------------------------------------------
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
  v_loc record;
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
    elsif new.codigo is distinct from old.codigo then
      v_acao := 'Caixa renomeada';
      v_detalhe := old.codigo || ' → ' || new.codigo;
    elsif new.situacao is distinct from old.situacao and new.situacao = 'RECOLHER' then
      v_acao := 'Retirada solicitada';
    elsif new.situacao is distinct from old.situacao and (new.situacao = 'PENDÊNCIA' or old.situacao = 'PENDÊNCIA') then
      v_acao := 'Situação da caixa alterada';
    else
      -- Mudanças feitas junto com a locação já aparecem no registro da locação.
      return new;
    end if;
    v_detalhe := coalesce(v_detalhe, v_reg.codigo || ' · '
      || case when tg_op = 'UPDATE' and old.situacao is distinct from new.situacao
              then old.situacao || ' → ' || new.situacao else v_reg.situacao end);

  elsif tg_table_name = 'locacoes' then
    if tg_op = 'INSERT' then
      v_acao := case when new.status = 'ativa' then 'Nova locação' else 'Locação arquivada' end;
    elsif tg_op = 'DELETE' then
      v_acao := 'Locação removida';
    elsif new.status = 'encerrada' and old.status = 'ativa' then
      v_acao := 'Recolhimento confirmado';
    elsif new.gps_em is distinct from old.gps_em and new.gps_em is not null then
      v_acao := 'Local de entrega marcado';
    elsif (to_jsonb(new) - 'pago' - 'aberta') = (to_jsonb(old) - 'pago' - 'aberta') then
      return new; -- só o total pago mudou (o recebimento já gera o registro)
    else
      v_acao := 'Locação atualizada';
    end if;
    v_detalhe := v_reg.caixa_codigo || ' · ' || v_reg.cliente;

  elsif tg_table_name = 'recebimentos' then
    select l.caixa_codigo, l.cliente into v_loc from public.locacoes l where l.id = v_reg.locacao_id;
    v_acao := case tg_op when 'INSERT' then 'Pagamento registrado' when 'DELETE' then 'Pagamento removido' else 'Pagamento alterado' end;
    v_detalhe := coalesce(v_loc.cliente, '—') || ' · ' || coalesce(v_loc.caixa_codigo, '—') || ' · R$ '
      || replace(to_char(v_reg.valor, 'FM9999999990.00'), '.', ',') || ' · ' || v_reg.forma;

  elsif tg_table_name = 'clientes' then
    v_acao := 'Cliente ' || case tg_op when 'INSERT' then 'cadastrado' when 'DELETE' then 'removido' else 'atualizado' end;
    v_detalhe := v_reg.nome;

  else -- pagamentos (registros antigos da planilha)
    v_acao := 'Financeiro antigo ' || case tg_op when 'INSERT' then 'cadastrado' when 'DELETE' then 'removido' else 'atualizado' end;
    v_detalhe := v_reg.cliente || ' · Recebido: ' || coalesce('R$ ' || to_char(v_reg.pago, 'FM999G999G990D00'), '—');
  end if;

  insert into public.historico (autor, acao, detalhe) values (v_autor, v_acao, v_detalhe);
  return coalesce(new, old);
end;
$$;

drop trigger if exists clientes_historico on public.clientes;
create trigger clientes_historico after insert or update or delete on public.clientes
  for each row execute function public.registrar_historico();
drop trigger if exists recebimentos_historico on public.recebimentos;
create trigger recebimentos_historico after insert or update or delete on public.recebimentos
  for each row execute function public.registrar_historico();

-- ---------------------------------------------------------------------
-- Operações em uma única transação (chamadas pelo app, também pela fila offline)
-- ---------------------------------------------------------------------
-- Limpa os campos antigos de locação que ficavam na própria caixa.
create or replace function public.limpar_campos_legados(p_caixa uuid)
returns void
language sql
set search_path = public
as $$
  update public.caixas
     set cliente = null, endereco = null, entrega = null, prazo = null, data_pagamento = null, valor = null,
         gps_lat = null, gps_lng = null, gps_precisao = null, gps_em = null, recolhida_em = null
   where id = p_caixa
     and (cliente is not null or endereco is not null or entrega is not null or prazo is not null
          or data_pagamento is not null or valor is not null or gps_lat is not null or recolhida_em is not null);
$$;

create or replace function public.recolher_caixa(p jsonb)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_caixa uuid := (p ->> 'caixa_id')::uuid;
  v_em timestamptz := coalesce((p ->> 'em')::timestamptz, now());
begin
  if not public.conta_liberada() then
    raise exception 'Sua conta não tem permissão para esta ação.';
  end if;
  update public.locacoes
     set status = 'encerrada', recolhida_em = v_em, encerrada_em = now()
   where id = (select locacao_id from public.caixas where id = v_caixa) and status = 'ativa';
  update public.caixas set situacao = 'DISPONÍVEL', locacao_id = null, obs = null
   where id = v_caixa and (situacao <> 'DISPONÍVEL' or locacao_id is not null or obs is not null);
  perform public.limpar_campos_legados(v_caixa);
end;
$$;

create or replace function public.nova_locacao(p jsonb)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_caixa public.caixas;
  v_cliente public.clientes;
  v_situacao text := coalesce(p ->> 'situacao', 'LOCADO');
  v_pag jsonb := p -> 'pagamento';
begin
  if not public.conta_liberada() then
    raise exception 'Sua conta não tem permissão para esta ação.';
  end if;
  -- Reenvio da fila offline: a locação já foi gravada.
  if exists (select 1 from public.locacoes where id = v_id) then
    return;
  end if;
  if v_situacao not in ('LOCADO', 'RECOLHER') then
    raise exception 'Situação inválida para locação.';
  end if;

  select * into v_caixa from public.caixas where id = (p ->> 'caixa_id')::uuid for update;
  if not found then
    raise exception 'Caixa não encontrada.';
  end if;
  select * into v_cliente from public.clientes where id = (p ->> 'cliente_id')::uuid;
  if not found then
    raise exception 'Cliente não encontrado. Cadastre-o em Configurações → Clientes.';
  end if;

  if v_caixa.locacao_id is not null then
    if coalesce((p ->> 'recolher_anterior')::boolean, false) then
      perform public.recolher_caixa(jsonb_build_object('caixa_id', v_caixa.id, 'em', p ->> 'recolhida_em'));
    else
      raise exception 'Esta caixa já está locada. Recolha antes de lançar uma nova locação.';
    end if;
  end if;

  insert into public.locacoes (
    id, caixa_id, caixa_codigo, cliente_id, cliente, endereco, entrega, prazo, valor, obs,
    gps_lat, gps_lng, gps_precisao, gps_em, status, encerrada_em
  ) values (
    v_id, v_caixa.id, v_caixa.codigo, v_cliente.id, v_cliente.nome,
    nullif(trim(p ->> 'endereco'), ''),
    (p ->> 'entrega')::date,
    (p ->> 'prazo')::date,
    (p ->> 'valor')::numeric,
    nullif(trim(p ->> 'obs'), ''),
    (p ->> 'gps_lat')::double precision,
    (p ->> 'gps_lng')::double precision,
    (p ->> 'gps_precisao')::double precision,
    (p ->> 'gps_em')::timestamptz,
    'ativa', null
  );

  update public.caixas set situacao = v_situacao, locacao_id = v_id, obs = null where id = v_caixa.id;
  perform public.limpar_campos_legados(v_caixa.id);

  if v_pag is not null and jsonb_typeof(v_pag) = 'object' then
    insert into public.recebimentos (id, locacao_id, data, valor, forma, obs)
    values (
      (v_pag ->> 'id')::uuid, v_id, (v_pag ->> 'data')::date, (v_pag ->> 'valor')::numeric,
      v_pag ->> 'forma', nullif(trim(v_pag ->> 'obs'), '')
    )
    on conflict (id) do nothing;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Importação dos dados antigos (caixas com cliente em texto → locações ativas)
-- Sincroniza também o que a versão anterior do app gravar até o deploy.
-- ---------------------------------------------------------------------
create or replace function public.importar_legado()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_novas int := 0;
  v_fechadas int := 0;
  v_clientes int := 0;
  v_receb int := 0;
  v_id uuid;
begin
  -- 1) Clientes a partir dos nomes já digitados (caixas, locações e financeiro antigo).
  with nomes as (
    select regexp_replace(trim(n), '\s+', ' ', 'g') as nome
    from (
      select cliente as n from public.caixas
      union all select cliente from public.locacoes
      union all select cliente from public.pagamentos
    ) x
    where coalesce(trim(n), '') <> '' and upper(trim(n)) <> 'NÃO INFORMADO'
  ), unicos as (
    select distinct on (lower(nome)) nome from nomes order by lower(nome), nome
  ), ins as (
    insert into public.clientes (nome)
    select u.nome from unicos u
    where not exists (
      select 1 from public.clientes c
      where lower(regexp_replace(trim(c.nome), '\s+', ' ', 'g')) = lower(u.nome)
    )
    returning 1
  )
  select count(*) into v_clientes from ins;

  -- 2) Caixas que a versão anterior marcou como recolhidas/disponíveis: encerra a locação ativa.
  for r in
    select c.id, c.situacao, c.recolhida_em, c.locacao_id from public.caixas c
    join public.locacoes l on l.id = c.locacao_id and l.status = 'ativa'
    where c.situacao in ('RECOLHIDA', 'DISPONÍVEL')
  loop
    update public.locacoes set status = 'encerrada', recolhida_em = coalesce(recolhida_em, r.recolhida_em, now()), encerrada_em = now()
     where id = r.locacao_id;
    update public.caixas set locacao_id = null where id = r.id;
    v_fechadas := v_fechadas + 1;
  end loop;

  -- 3) Caixas na rua cujo cliente/entrega (campos antigos) não batem com a locação ativa:
  --    a versão anterior lançou uma nova locação. A antiga já foi arquivada por ela.
  for r in
    select c.id, l.id as loc_id, l.caixa_id, l.cliente, l.entrega from public.caixas c
    join public.locacoes l on l.id = c.locacao_id and l.status = 'ativa'
    where c.cliente is not null
      and (upper(regexp_replace(trim(c.cliente), '\s+', ' ', 'g')) is distinct from upper(regexp_replace(trim(l.cliente), '\s+', ' ', 'g'))
           or c.entrega is distinct from l.entrega)
  loop
    if exists (
      select 1 from public.locacoes e
      where e.id <> r.loc_id and e.status = 'encerrada' and e.caixa_id = r.caixa_id
        and upper(regexp_replace(trim(e.cliente), '\s+', ' ', 'g')) = upper(regexp_replace(trim(r.cliente), '\s+', ' ', 'g'))
        and e.entrega is not distinct from r.entrega
    ) then
      delete from public.locacoes where id = r.loc_id;   -- cópia arquivada já existe
    else
      update public.locacoes set status = 'encerrada', recolhida_em = coalesce(recolhida_em, now()), encerrada_em = now()
       where id = r.loc_id;
    end if;
    update public.caixas set locacao_id = null where id = r.id;
    v_fechadas := v_fechadas + 1;
  end loop;

  -- 4) Caixas na rua sem locação ativa → cria a locação a partir dos campos antigos.
  for r in
    select c.* from public.caixas c
    where c.situacao in ('LOCADO', 'RECOLHER') and c.locacao_id is null
  loop
    v_id := gen_random_uuid();
    insert into public.locacoes (
      id, caixa_id, caixa_codigo, cliente, endereco, entrega, prazo, data_pagamento, valor, obs,
      gps_lat, gps_lng, gps_precisao, gps_em, status, encerrada_em
    ) values (
      v_id, r.id, r.codigo, coalesce(nullif(regexp_replace(trim(r.cliente), '\s+', ' ', 'g'), ''), 'NÃO INFORMADO'),
      r.endereco, r.entrega, r.prazo, r.data_pagamento, r.valor, r.obs,
      r.gps_lat, r.gps_lng, r.gps_precisao, r.gps_em, 'ativa', null
    );
    update public.caixas set locacao_id = v_id where id = r.id;
    v_novas := v_novas + 1;
  end loop;

  -- 5) Edições feitas pela versão anterior em locações já importadas (mesmo cliente e entrega).
  update public.locacoes l
     set endereco = c.endereco, prazo = c.prazo, valor = c.valor, obs = c.obs, data_pagamento = c.data_pagamento,
         gps_lat = c.gps_lat, gps_lng = c.gps_lng, gps_precisao = c.gps_precisao, gps_em = c.gps_em
    from public.caixas c
   where c.locacao_id = l.id and l.status = 'ativa' and c.cliente is not null
     and (l.endereco, l.prazo, l.valor, l.obs, l.data_pagamento, l.gps_lat, l.gps_em)
         is distinct from (c.endereco, c.prazo, c.valor, c.obs, c.data_pagamento, c.gps_lat, c.gps_em);

  -- 6) Liga locações ao cadastro de clientes pelo nome.
  update public.locacoes l set cliente_id = c.id
    from public.clientes c
   where l.cliente_id is null
     and lower(regexp_replace(trim(l.cliente), '\s+', ' ', 'g')) = lower(regexp_replace(trim(c.nome), '\s+', ' ', 'g'));

  -- 7) Pagamentos que já estavam informados (data + valor) viram recebimentos.
  with ins as (
    insert into public.recebimentos (locacao_id, data, valor, forma, obs)
    select l.id, l.data_pagamento, l.valor, 'NÃO INFORMADA', 'Importado do registro anterior'
    from public.locacoes l
    where l.data_pagamento is not null and l.valor > 0
      and not exists (select 1 from public.recebimentos rb where rb.locacao_id = l.id)
    returning 1
  )
  select count(*) into v_receb from ins;

  return jsonb_build_object('clientes_criados', v_clientes, 'locacoes_criadas', v_novas,
                            'locacoes_encerradas', v_fechadas, 'recebimentos_importados', v_receb);
end;
$$;

-- ---------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------
alter table public.clientes enable row level security;
alter table public.recebimentos enable row level security;

do $$
declare t text;
begin
  foreach t in array array['clientes', 'recebimentos'] loop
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

grant select, insert, update, delete on public.clientes, public.recebimentos to authenticated;
grant all on public.clientes, public.recebimentos to service_role;

revoke all on function public.nova_locacao(jsonb), public.recolher_caixa(jsonb), public.limpar_campos_legados(uuid) from public, anon;
grant execute on function public.nova_locacao(jsonb), public.recolher_caixa(jsonb), public.limpar_campos_legados(uuid) to authenticated, service_role;
revoke all on function public.importar_legado() from public, anon, authenticated;
grant execute on function public.importar_legado() to service_role;

do $$
declare t text;
begin
  foreach t in array array['clientes', 'recebimentos'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Importa os dados atuais.
select public.importar_legado();
