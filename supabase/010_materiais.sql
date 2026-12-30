-- =====================================================================
-- 010 · Materiais (areia, brita…) no cadastro, na locação e na troca
--
--   * materiais: cadastro (nome, unidade, preço). Começa vazio; não é apagado, só desativado.
--   * locacao_materiais: materiais de cada locação, com nome, unidade e preço congelados.
--   * locacoes.valor continua sendo o TOTAL a pagar = valor_caixa + valor_materiais, calculado aqui.
--   * nova_locacao e trocar_caixa aceitam materiais; editar_locacao faz a edição numa transação só.
--
-- Rode ANTES de publicar a versão do app que usa materiais (a versão atual do app continua
-- funcionando com este script aplicado). Precisa da 008 e da 009.
-- Pode ser executada mais de uma vez. Se a 006, a 008 ou a 009 for executada de novo, rode as
-- seguintes em ordem, até esta: elas recriam funções na versão antiga.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Trava: sem a 008 e a 009, para aqui e nada é alterado
-- ---------------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.cancelar_locacao(jsonb)') is null
     or to_regprocedure('public.proteger_recebimento()') is null
     or (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'locacoes'
           and column_name in ('cancelada_em', 'cancelada_por', 'cancelamento_motivo', 'anterior_id', 'anterior_situacao')) < 5 then
    raise exception 'Rode antes a 008_cancelar_locacao.sql e depois a 009_troca_de_caixa.sql. Nada foi alterado.';
  end if;
  if to_regprocedure('public.trocar_caixa(jsonb)') is null
     or not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'locacoes' and column_name = 'tipo') then
    raise exception 'Rode antes a 009_troca_de_caixa.sql. Nada foi alterado.';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Cadastro de materiais
-- ---------------------------------------------------------------------
create table if not exists public.materiais (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  unidade text not null default 'caixa' check (length(trim(unidade)) between 1 and 30),
  preco numeric(12, 2) not null check (preco >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists materiais_nome_unico
  on public.materiais (lower(regexp_replace(trim(nome), '\s+', ' ', 'g')));

drop trigger if exists materiais_atualizado on public.materiais;
create trigger materiais_atualizado before update on public.materiais
  for each row execute function public.tocar_atualizado_em();

-- Desativar e reativar: só o administrador, também para quem chamar a API direto.
create or replace function public.proteger_material()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and new.ativo is distinct from (case when tg_op = 'UPDATE' then old.ativo else true end) then
    raise exception 'Só o administrador pode desativar ou reativar materiais.';
  end if;
  return new;
end;
$$;
drop trigger if exists materiais_proteger on public.materiais;
create trigger materiais_proteger before insert or update on public.materiais
  for each row execute function public.proteger_material();

-- ---------------------------------------------------------------------
-- Materiais de cada locação (um registro por material)
-- ---------------------------------------------------------------------
create table if not exists public.locacao_materiais (
  id uuid primary key default gen_random_uuid(),
  locacao_id uuid not null references public.locacoes (id) on delete cascade,
  material_id uuid not null references public.materiais (id),
  nome text not null,
  unidade text not null,
  quantidade numeric(12, 3) not null check (quantidade > 0),
  preco numeric(12, 2) not null check (preco >= 0),
  total numeric(12, 2) generated always as (round(quantidade * preco, 2)) stored,
  criado_em timestamptz not null default now(),
  constraint locacao_materiais_unico unique (locacao_id, material_id)
);
create index if not exists locacao_materiais_material_idx on public.locacao_materiais (material_id);

-- ---------------------------------------------------------------------
-- locacoes: valor da caixa e total dos materiais, à parte
-- ---------------------------------------------------------------------
alter table public.locacoes add column if not exists valor_caixa numeric(12, 2);
alter table public.locacoes add column if not exists valor_materiais numeric(12, 2) not null default 0;
-- Locações que já existem: valor da caixa = valor atual.
update public.locacoes set valor_caixa = valor where valor_caixa is null and valor is not null;

-- valor = valor_caixa + materiais, qualquer que seja o caminho da gravação.
create or replace function public.calcular_valor_locacao()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select coalesce(sum(m.total), 0) into new.valor_materiais from public.locacao_materiais m where m.locacao_id = new.id;
  if tg_op = 'INSERT' then
    new.valor_caixa := coalesce(new.valor_caixa, new.valor);
  elsif new.valor_caixa is not distinct from old.valor_caixa and new.valor is distinct from old.valor then
    -- Versão anterior do app: grava só "valor", que é o total.
    new.valor_caixa := new.valor - new.valor_materiais;
  end if;
  if new.valor_caixa is null and new.valor_materiais > 0 then
    raise exception 'Com material na locação, informe o valor da caixa.';
  end if;
  if new.valor_caixa < 0 and new.valor_materiais > 0 then
    raise exception 'O total não pode ser menor que o valor dos materiais.';
  end if;
  new.valor := new.valor_caixa + new.valor_materiais;
  return new;
end;
$$;
drop trigger if exists locacoes_valor on public.locacoes;
create trigger locacoes_valor before insert or update on public.locacoes
  for each row execute function public.calcular_valor_locacao();

-- ---------------------------------------------------------------------
-- Histórico: cadastro, preço (antigo → novo) e materiais da locação (o resto é igual à 009)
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
  v_origem text;
  v_reais constant text := 'FM9999999990.00';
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
    elsif new.locacao_id is distinct from old.locacao_id
          and exists (select 1 from public.locacoes l where l.id = old.locacao_id and l.status = 'cancelada') then
      -- Caixa liberada ou devolvida pelo cancelamento: o registro da locação já conta isso.
      return new;
    elsif old.locacao_id is null and new.locacao_id is not null
          and exists (select 1 from public.locacoes l where l.anterior_id = new.locacao_id and l.status = 'cancelada') then
      -- Troca por outra caixa cancelada: a caixa original voltou para a locação anterior.
      return new;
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
      v_acao := case when new.status <> 'ativa' then 'Locação arquivada' when new.tipo <> 'locacao' then 'Troca de caixa' else 'Nova locação' end;
    elsif tg_op = 'DELETE' then
      v_acao := 'Locação removida';
    elsif new.status = 'cancelada' and old.status <> 'cancelada' then
      v_acao := 'Lançamento cancelado';
    elsif new.status = 'ativa' and old.status = 'encerrada' then
      v_acao := 'Locação reaberta';
    elsif new.status = 'encerrada' and old.status = 'ativa' then
      v_acao := 'Recolhimento confirmado';
    elsif new.gps_em is distinct from old.gps_em and new.gps_em is not null then
      v_acao := 'Local de entrega marcado';
    elsif (to_jsonb(new) - 'pago' - 'aberta' - 'valor' - 'valor_materiais')
          = (to_jsonb(old) - 'pago' - 'aberta' - 'valor' - 'valor_materiais') then
      return new; -- só mudou o total pago ou o de materiais (cada um já gera o próprio registro)
    else
      v_acao := 'Locação atualizada';
    end if;
    v_detalhe := v_reg.caixa_codigo || ' · ' || v_reg.cliente;
    if v_acao = 'Lançamento cancelado' then
      v_detalhe := v_detalhe || ' · Motivo: ' || coalesce(new.cancelamento_motivo, 'não informado');
    elsif v_acao = 'Troca de caixa' then
      select l.caixa_codigo into v_origem from public.locacoes l where l.id = new.anterior_id;
      v_detalhe := new.cliente || ' · ' || case when new.tipo = 'troca_mesma' then 'mesma ' || new.caixa_codigo
                                                else coalesce(v_origem, '—') || ' → ' || new.caixa_codigo end;
    end if;

  elsif tg_table_name = 'recebimentos' then
    select l.caixa_codigo, l.cliente into v_loc from public.locacoes l where l.id = v_reg.locacao_id;
    v_acao := case tg_op when 'INSERT' then 'Pagamento registrado' when 'DELETE' then 'Pagamento removido' else 'Pagamento alterado' end;
    v_detalhe := coalesce(v_loc.cliente, '—') || ' · ' || coalesce(v_loc.caixa_codigo, '—') || ' · R$ '
      || replace(to_char(v_reg.valor, 'FM9999999990.00'), '.', ',') || ' · ' || v_reg.forma;

  elsif tg_table_name = 'locacao_materiais' then
    select l.caixa_codigo, l.cliente into v_loc from public.locacoes l where l.id = v_reg.locacao_id;
    if not found then
      return coalesce(new, old); -- a locação inteira está sendo excluída
    end if;
    v_acao := case tg_op when 'INSERT' then 'Material incluído na locação' when 'DELETE' then 'Material removido da locação'
                         else 'Material da locação alterado' end;
    v_detalhe := v_loc.caixa_codigo || ' · ' || v_loc.cliente || ' · ' || v_reg.nome || ' · '
      || case when tg_op = 'UPDATE' then replace(trim_scale(old.quantidade)::text, '.', ',') || ' → ' else '' end
      || replace(trim_scale(v_reg.quantidade)::text, '.', ',') || ' ' || v_reg.unidade
      || ' × R$ ' || replace(to_char(v_reg.preco, v_reais), '.', ',')
      || ' = R$ ' || replace(to_char(v_reg.total, v_reais), '.', ',');

  elsif tg_table_name = 'materiais' then
    if tg_op = 'UPDATE' and (to_jsonb(new) - 'atualizado_em') = (to_jsonb(old) - 'atualizado_em') then
      return new;
    end if;
    v_acao := case
      when tg_op = 'INSERT' then 'Material cadastrado'
      when tg_op = 'DELETE' then 'Material excluído'
      when new.preco <> old.preco then 'Preço de material alterado'
      when new.ativo and not old.ativo then 'Material reativado'
      when old.ativo and not new.ativo then 'Material desativado'
      else 'Material atualizado' end;
    v_detalhe := case when tg_op = 'UPDATE' and new.nome <> old.nome then old.nome || ' → ' || new.nome else v_reg.nome end
      || ' · ' || case when tg_op = 'UPDATE' and new.preco <> old.preco
                       then 'R$ ' || replace(to_char(old.preco, v_reais), '.', ',') || ' → ' else '' end
      || 'R$ ' || replace(to_char(v_reg.preco, v_reais), '.', ',') || ' por ' || v_reg.unidade;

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

drop trigger if exists materiais_historico on public.materiais;
create trigger materiais_historico after insert or update or delete on public.materiais
  for each row execute function public.registrar_historico();
drop trigger if exists locacao_materiais_historico on public.locacao_materiais;
create trigger locacao_materiais_historico after insert or update or delete on public.locacao_materiais
  for each row execute function public.registrar_historico();

-- ---------------------------------------------------------------------
-- Grava a lista de materiais de uma locação: [{ id, material_id, quantidade, preco }]
-- Fica fora do esquema "public" para não ser chamada pela API: só pelas funções abaixo.
-- ---------------------------------------------------------------------
create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to authenticated, service_role;

create or replace function privado.gravar_materiais(p_locacao uuid, p_itens jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_loc public.locacoes;
  r record;
begin
  if not public.conta_liberada() then
    raise exception 'Sua conta não tem permissão para esta ação.';
  end if;
  -- Sem a lista (operação antiga ou edição que não mexeu nos materiais): nada muda.
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then
    return;
  end if;

  select * into v_loc from public.locacoes where id = p_locacao for update;

  if exists (select 1 from jsonb_array_elements(p_itens) x group by x ->> 'material_id' having count(*) > 1) then
    raise exception 'O mesmo material aparece mais de uma vez.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_itens) x where coalesce(round((x ->> 'quantidade')::numeric, 3), 0) <= 0) then
    raise exception 'Informe a quantidade do material.';
  end if;
  -- Depois de recolhida, os materiais não mudam mais (mandar a mesma lista não é mudança).
  if v_loc.status <> 'ativa' and exists (
    select 1
    from (select (x ->> 'material_id')::uuid as material_id, round((x ->> 'quantidade')::numeric, 3) as quantidade
          from jsonb_array_elements(p_itens) x) n
    full join (select material_id, quantidade from public.locacao_materiais where locacao_id = p_locacao) a using (material_id)
    where n.quantidade is distinct from a.quantidade
  ) then
    raise exception 'A locação da % já foi recolhida: os materiais dela não podem mais mudar.', v_loc.caixa_codigo;
  end if;

  for r in
    select x ->> 'id' as id, (x ->> 'material_id')::uuid as material_id, round((x ->> 'quantidade')::numeric, 3) as quantidade,
           (x ->> 'preco')::numeric as preco, m.id as cadastro, m.nome, m.unidade, m.preco as preco_cadastro
    from jsonb_array_elements(p_itens) x
    left join public.materiais m on m.id = (x ->> 'material_id')::uuid
  loop
    if r.cadastro is null then
      raise exception 'Material não encontrado no cadastro.';
    end if;
    -- Já estava na locação: só a quantidade muda; nome e preço continuam os do dia em que entrou.
    update public.locacao_materiais set quantidade = r.quantidade
     where locacao_id = p_locacao and material_id = r.material_id and quantidade <> r.quantidade;
    -- Novo: vale o preço que a pessoa viu ao lançar (pode ter sido sem internet).
    insert into public.locacao_materiais (id, locacao_id, material_id, nome, unidade, quantidade, preco)
    values (coalesce(r.id::uuid, gen_random_uuid()), p_locacao, r.material_id, r.nome, r.unidade, r.quantidade, coalesce(r.preco, r.preco_cadastro))
    on conflict (locacao_id, material_id) do nothing;
  end loop;
  delete from public.locacao_materiais
   where locacao_id = p_locacao and material_id not in (select (x ->> 'material_id')::uuid from jsonb_array_elements(p_itens) x);

  if v_loc.valor_caixa is null and exists (select 1 from public.locacao_materiais where locacao_id = p_locacao) then
    raise exception 'Com material na locação, informe o valor da caixa.';
  end if;
  -- O gatilho locacoes_valor refaz o total.
  update public.locacoes set valor_materiais = valor_materiais where id = p_locacao;
end;
$$;
revoke all on function privado.gravar_materiais(uuid, jsonb) from public;
grant execute on function privado.gravar_materiais(uuid, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- nova_locacao e trocar_caixa: iguais às anteriores, com valor_caixa e materiais
-- ---------------------------------------------------------------------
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
  v_anterior_id uuid;
  v_anterior_situacao text;
  -- Operações antigas da fila offline mandam só "valor", que era o valor da caixa.
  v_valor_caixa numeric := case when p ? 'valor_caixa' then (p ->> 'valor_caixa')::numeric else (p ->> 'valor')::numeric end;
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
  -- O mesmo lançamento chegou duas vezes ao mesmo tempo: a outra cópia gravou enquanto esta esperava a caixa.
  if exists (select 1 from public.locacoes where id = v_id) then
    return;
  end if;
  select * into v_cliente from public.clientes where id = (p ->> 'cliente_id')::uuid;
  if not found then
    raise exception 'Cliente não encontrado. Cadastre-o em Configurações → Clientes.';
  end if;

  if v_caixa.locacao_id is not null then
    if coalesce((p ->> 'recolher_anterior')::boolean, false) then
      -- Guarda como a caixa estava, para o cancelamento poder reabrir a locação anterior.
      v_anterior_id := v_caixa.locacao_id;
      v_anterior_situacao := v_caixa.situacao;
      perform public.recolher_caixa(jsonb_build_object('caixa_id', v_caixa.id, 'em', p ->> 'recolhida_em'));
    else
      raise exception 'Esta caixa já está locada. Recolha antes de lançar uma nova locação.';
    end if;
  end if;

  insert into public.locacoes (
    id, caixa_id, caixa_codigo, cliente_id, cliente, endereco, entrega, prazo, valor_caixa, obs,
    gps_lat, gps_lng, gps_precisao, gps_em, status, encerrada_em,
    anterior_id, anterior_situacao
  ) values (
    v_id, v_caixa.id, v_caixa.codigo, v_cliente.id, v_cliente.nome,
    nullif(trim(p ->> 'endereco'), ''),
    (p ->> 'entrega')::date,
    (p ->> 'prazo')::date,
    v_valor_caixa,
    nullif(trim(p ->> 'obs'), ''),
    (p ->> 'gps_lat')::double precision,
    (p ->> 'gps_lng')::double precision,
    (p ->> 'gps_precisao')::double precision,
    (p ->> 'gps_em')::timestamptz,
    'ativa', null,
    v_anterior_id, v_anterior_situacao
  );

  update public.caixas set situacao = v_situacao, locacao_id = v_id, obs = null where id = v_caixa.id;
  perform public.limpar_campos_legados(v_caixa.id);
  perform privado.gravar_materiais(v_id, p -> 'materiais');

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

create or replace function public.trocar_caixa(p jsonb)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_nova_id uuid := (p ->> 'nova_caixa_id')::uuid;
  v_entrega date := (p ->> 'entrega')::date;
  v_prazo date := (p ->> 'prazo')::date;
  -- Operações antigas da fila offline mandam só "valor", que era o valor da caixa.
  v_valor_caixa numeric := case when p ? 'valor_caixa' then (p ->> 'valor_caixa')::numeric else (p ->> 'valor')::numeric end;
  v_pag jsonb := p -> 'pagamento';
  v_coletada_em timestamptz;
  v_coleta date;
  v_caixa_id uuid;
  v_caixa public.caixas;
  v_nova public.caixas;
  v_loc public.locacoes;
begin
  if not public.conta_liberada() then
    raise exception 'Sua conta não tem permissão para esta ação.';
  end if;
  if v_id is null then
    raise exception 'Troca sem identificação.';
  end if;
  -- Reenvio da fila offline: a troca já foi gravada.
  if exists (select 1 from public.locacoes where id = v_id) then
    return;
  end if;

  select caixa_id into v_caixa_id from public.locacoes where id = (p ->> 'locacao_id')::uuid;
  if not found then
    raise exception 'Locação não encontrada.';
  end if;

  -- Trava as caixas em ordem fixa (duas trocas cruzadas não se bloqueiam) e depois a locação.
  perform 1 from public.caixas where id in (v_caixa_id, v_nova_id) order by id for update;
  select * into v_loc from public.locacoes where id = (p ->> 'locacao_id')::uuid for update;
  select * into v_caixa from public.caixas where id = v_caixa_id;
  select * into v_nova from public.caixas where id = v_nova_id;

  -- O mesmo reenvio pode ter terminado enquanto esta chamada esperava as travas.
  if exists (select 1 from public.locacoes where id = v_id) then
    return;
  end if;

  if v_loc.status <> 'ativa' or v_caixa.id is null or v_caixa.locacao_id is distinct from v_loc.id then
    raise exception 'Só a locação atual da caixa pode ser trocada. A da % já foi recolhida, trocada ou cancelada.', v_loc.caixa_codigo;
  end if;
  if v_caixa.situacao not in ('LOCADO', 'RECOLHER') then
    raise exception 'A % está em % e não pode ser trocada.', v_caixa.codigo, v_caixa.situacao;
  end if;
  if v_nova.id is null then
    raise exception 'Escolha a caixa que vai ficar com o cliente.';
  end if;
  if v_nova.id <> v_caixa.id and (v_nova.locacao_id is not null or v_nova.situacao <> 'DISPONÍVEL') then
    raise exception 'A % não está mais disponível. Escolha outra caixa.', v_nova.codigo;
  end if;

  -- Só a data (AAAA-MM-DD) vale como meio-dia em Teresina, para não cair no dia anterior.
  v_coletada_em := case
    when p ->> 'coletada_em' is null then now()
    when length(p ->> 'coletada_em') = 10 then ((p ->> 'coletada_em')::date + time '12:00') at time zone 'America/Fortaleza'
    else (p ->> 'coletada_em')::timestamptz
  end;
  v_coleta := (v_coletada_em at time zone 'America/Fortaleza')::date;
  if v_coleta < v_loc.entrega then
    raise exception 'A coleta não pode ser anterior à entrega da caixa (%).', to_char(v_loc.entrega, 'DD/MM/YYYY');
  end if;
  if v_entrega is null then
    raise exception 'Informe a data de entrega.';
  end if;
  if v_entrega < v_coleta then
    raise exception 'A nova entrega não pode ser anterior à coleta.';
  end if;
  if v_prazo < v_entrega then
    raise exception 'O prazo não pode ser anterior à entrega.';
  end if;
  if v_valor_caixa is null or v_valor_caixa <= 0 then
    raise exception 'Informe o valor da troca.';
  end if;

  update public.locacoes set status = 'encerrada', recolhida_em = v_coletada_em, encerrada_em = now() where id = v_loc.id;

  -- Cliente, endereço e local no mapa vêm da anterior; valor, prazo, observação e pagamento são próprios.
  insert into public.locacoes (
    id, caixa_id, caixa_codigo, cliente_id, cliente, endereco, gps_lat, gps_lng, gps_precisao, gps_em,
    entrega, prazo, valor_caixa, obs, status, encerrada_em, tipo, anterior_id, anterior_situacao
  ) values (
    v_id, v_nova.id, v_nova.codigo, v_loc.cliente_id, v_loc.cliente, v_loc.endereco,
    v_loc.gps_lat, v_loc.gps_lng, v_loc.gps_precisao, v_loc.gps_em,
    v_entrega, v_prazo, v_valor_caixa, nullif(trim(p ->> 'obs'), ''), 'ativa', null,
    case when v_nova.id = v_caixa.id then 'troca_mesma' else 'troca_outra' end, v_loc.id, v_caixa.situacao
  );

  if v_nova.id <> v_caixa.id then
    update public.caixas set situacao = 'DISPONÍVEL', locacao_id = null, obs = null where id = v_caixa.id;
    perform public.limpar_campos_legados(v_caixa.id);
  end if;
  update public.caixas set situacao = 'LOCADO', locacao_id = v_id, obs = null where id = v_nova.id;
  perform public.limpar_campos_legados(v_nova.id);
  perform privado.gravar_materiais(v_id, p -> 'materiais');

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
-- editar_locacao: { locacao_id, cliente_id, endereco, entrega, prazo, valor_caixa, obs, gps_*, situacao, materiais, pagamento }
-- Sem "materiais", eles ficam como estão.
-- ---------------------------------------------------------------------
create or replace function public.editar_locacao(p jsonb)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_id uuid := (p ->> 'locacao_id')::uuid;
  v_caixa_id uuid;
  v_loc public.locacoes;
  v_cliente public.clientes;
  v_valor_caixa numeric := (p ->> 'valor_caixa')::numeric;
  v_situacao text := p ->> 'situacao';
  v_pag jsonb := p -> 'pagamento';
  v_tinha boolean;
begin
  if not public.conta_liberada() then
    raise exception 'Sua conta não tem permissão para esta ação.';
  end if;

  -- Trava a caixa e depois a locação (mesma ordem das outras operações).
  select caixa_id into v_caixa_id from public.locacoes where id = v_id;
  if not found then
    raise exception 'Locação não encontrada.';
  end if;
  perform 1 from public.caixas where id = v_caixa_id for update;
  select * into v_loc from public.locacoes where id = v_id for update;
  if v_loc.status = 'cancelada' then
    raise exception 'Este lançamento foi cancelado e não pode ser alterado.';
  end if;
  select * into v_cliente from public.clientes where id = (p ->> 'cliente_id')::uuid;
  if not found then
    raise exception 'Cliente não encontrado. Cadastre-o em Configurações → Clientes.';
  end if;
  if v_situacao is not null and v_situacao not in ('LOCADO', 'RECOLHER') then
    raise exception 'Situação inválida para locação.';
  end if;

  v_tinha := exists (select 1 from public.locacao_materiais where locacao_id = v_id);
  -- Tirando os materiais e o valor da caixa juntos, os materiais saem primeiro.
  if v_valor_caixa is null and v_tinha and p -> 'materiais' = '[]'::jsonb then
    perform privado.gravar_materiais(v_id, p -> 'materiais');
  end if;

  update public.locacoes
     set cliente_id = v_cliente.id, cliente = v_cliente.nome,
         endereco = nullif(trim(p ->> 'endereco'), ''),
         entrega = (p ->> 'entrega')::date,
         prazo = (p ->> 'prazo')::date,
         valor_caixa = v_valor_caixa,
         obs = nullif(trim(p ->> 'obs'), ''),
         gps_lat = (p ->> 'gps_lat')::double precision,
         gps_lng = (p ->> 'gps_lng')::double precision,
         gps_precisao = (p ->> 'gps_precisao')::double precision,
         gps_em = (p ->> 'gps_em')::timestamptz
   where id = v_id;
  perform privado.gravar_materiais(v_id, p -> 'materiais');

  -- A situação é da caixa: só vale enquanto esta for a locação atual dela.
  if v_situacao is not null then
    update public.caixas set situacao = v_situacao where id = v_caixa_id and locacao_id = v_id and situacao <> v_situacao;
  end if;

  if v_pag is not null and jsonb_typeof(v_pag) = 'object' then
    insert into public.recebimentos (id, locacao_id, data, valor, forma, obs)
    values (
      (v_pag ->> 'id')::uuid, v_id, (v_pag ->> 'data')::date, (v_pag ->> 'valor')::numeric,
      v_pag ->> 'forma', nullif(trim(v_pag ->> 'obs'), '')
    )
    on conflict (id) do nothing;
  end if;

  if v_tinha or exists (select 1 from public.locacao_materiais where locacao_id = v_id) then
    select * into v_loc from public.locacoes where id = v_id;
    if v_loc.valor_caixa is null and exists (select 1 from public.locacao_materiais where locacao_id = v_id) then
      raise exception 'Com material na locação, informe o valor da caixa.';
    end if;
    if coalesce(v_loc.valor, 0) < v_loc.pago then
      raise exception 'O total (R$ %) ficaria menor que o já pago (R$ %).',
        replace(to_char(coalesce(v_loc.valor, 0), 'FM9999999990.00'), '.', ','), replace(to_char(v_loc.pago, 'FM9999999990.00'), '.', ',');
    end if;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Segurança
-- Material não é excluído (sem permissão de delete). Os materiais da locação só são gravados
-- pelas operações acima, para o total nunca ficar diferente da lista.
-- ---------------------------------------------------------------------
alter table public.materiais enable row level security;
alter table public.locacao_materiais enable row level security;

drop policy if exists materiais_select on public.materiais;
drop policy if exists materiais_insert on public.materiais;
drop policy if exists materiais_update on public.materiais;
create policy materiais_select on public.materiais for select to authenticated using (public.conta_liberada());
create policy materiais_insert on public.materiais for insert to authenticated with check (public.conta_liberada());
create policy materiais_update on public.materiais for update to authenticated using (public.conta_liberada()) with check (public.conta_liberada());
drop policy if exists locacao_materiais_select on public.locacao_materiais;
create policy locacao_materiais_select on public.locacao_materiais for select to authenticated using (public.conta_liberada());

revoke all on public.materiais, public.locacao_materiais from public, anon, authenticated;
grant select, insert, update on public.materiais to authenticated;
grant select on public.locacao_materiais to authenticated;
grant all on public.materiais, public.locacao_materiais to service_role;

revoke all on function public.nova_locacao(jsonb), public.trocar_caixa(jsonb), public.editar_locacao(jsonb) from public, anon;
grant execute on function public.nova_locacao(jsonb), public.trocar_caixa(jsonb), public.editar_locacao(jsonb) to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['materiais', 'locacao_materiais'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

commit;

-- A API do Supabase passa a enxergar as tabelas e funções novas.
notify pgrst, 'reload schema';
