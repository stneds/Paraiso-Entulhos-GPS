-- =====================================================================
-- 008 · Cancelamento de lançamento de locação
--
-- Para desfazer uma locação lançada por engano (ex.: "Recolher e lançar novo cliente"
-- quando era só para recolher). A locação nunca é apagada: vira 'cancelada', sai dos
-- relatórios e do financeiro e continua no Histórico.
--
-- Rode ANTES de publicar a versão do app que usa o cancelamento (a versão atual do app
-- continua funcionando com este script aplicado). Precisa da 006.
-- Pode ser executada mais de uma vez. Se a 006 for executada de novo, rode esta em seguida:
-- a 006 recria nova_locacao e registrar_historico na versão antiga.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Locações: status 'cancelada' + dados do cancelamento e da locação anterior
-- ---------------------------------------------------------------------
alter table public.locacoes drop constraint if exists locacoes_status_check;
alter table public.locacoes add constraint locacoes_status_check check (status in ('ativa', 'encerrada', 'cancelada'));

alter table public.locacoes add column if not exists cancelada_em timestamptz;
alter table public.locacoes add column if not exists cancelada_por uuid references auth.users (id) on delete set null;
alter table public.locacoes add column if not exists cancelamento_motivo text;
-- Locação que foi recolhida para dar lugar a esta, e a situação da caixa naquele momento.
alter table public.locacoes add column if not exists anterior_id uuid references public.locacoes (id) on delete set null;
alter table public.locacoes add column if not exists anterior_situacao text;
create index if not exists locacoes_anterior_idx on public.locacoes (anterior_id) where anterior_id is not null;

-- "Em aberto" = na rua, ou recolhida com valor a receber. Cancelada nunca é cobrança.
-- A expressão de uma coluna gerada não pode ser alterada: recria a coluna (só na primeira vez).
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'locacoes' and column_name = 'aberta'
      and generation_expression like '%encerrada%'
  ) then
    alter table public.locacoes drop column if exists aberta;
    alter table public.locacoes add column aberta boolean
      generated always as (status = 'ativa' or (status = 'encerrada' and valor is not null and valor > pago)) stored;
  end if;
end $$;
create index if not exists locacoes_aberta_idx on public.locacoes (aberta) where aberta;

-- ---------------------------------------------------------------------
-- Pagamento não entra em locação cancelada (ex.: fila offline de outro celular)
-- ---------------------------------------------------------------------
create or replace function public.proteger_recebimento()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_status text;
begin
  -- "for key share" espera um cancelamento em andamento terminar antes de conferir.
  select status into v_status from public.locacoes where id = new.locacao_id for key share;
  if v_status = 'cancelada' then
    raise exception 'Este lançamento foi cancelado e não aceita pagamento.';
  end if;
  return new;
end;
$$;
drop trigger if exists recebimentos_proteger on public.recebimentos;
create trigger recebimentos_proteger before insert or update of locacao_id on public.recebimentos
  for each row execute function public.proteger_recebimento();

-- ---------------------------------------------------------------------
-- Histórico: "Lançamento cancelado" e "Locação reaberta"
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
    elsif new.locacao_id is distinct from old.locacao_id
          and exists (select 1 from public.locacoes l where l.id = old.locacao_id and l.status = 'cancelada') then
      -- Caixa liberada ou devolvida pelo cancelamento: o registro da locação já conta isso.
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
      v_acao := case when new.status = 'ativa' then 'Nova locação' else 'Locação arquivada' end;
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
    elsif (to_jsonb(new) - 'pago' - 'aberta') = (to_jsonb(old) - 'pago' - 'aberta') then
      return new; -- só o total pago mudou (o recebimento já gera o registro)
    else
      v_acao := 'Locação atualizada';
    end if;
    v_detalhe := v_reg.caixa_codigo || ' · ' || v_reg.cliente;
    if v_acao = 'Lançamento cancelado' then
      v_detalhe := v_detalhe || ' · Motivo: ' || coalesce(new.cancelamento_motivo, 'não informado');
    end if;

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

-- ---------------------------------------------------------------------
-- nova_locacao: ao recolher a anterior, lembra qual era e como a caixa estava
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
      -- Guarda como a caixa estava, para o cancelamento poder reabrir a locação anterior.
      v_anterior_id := v_caixa.locacao_id;
      v_anterior_situacao := v_caixa.situacao;
      perform public.recolher_caixa(jsonb_build_object('caixa_id', v_caixa.id, 'em', p ->> 'recolhida_em'));
    else
      raise exception 'Esta caixa já está locada. Recolha antes de lançar uma nova locação.';
    end if;
  end if;

  insert into public.locacoes (
    id, caixa_id, caixa_codigo, cliente_id, cliente, endereco, entrega, prazo, valor, obs,
    gps_lat, gps_lng, gps_precisao, gps_em, status, encerrada_em,
    anterior_id, anterior_situacao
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
    'ativa', null,
    v_anterior_id, v_anterior_situacao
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
-- cancelar_locacao: { locacao_id, destino: 'disponivel' | 'reabrir', motivo, em }
-- ---------------------------------------------------------------------
create or replace function public.cancelar_locacao(p jsonb)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_id uuid := (p ->> 'locacao_id')::uuid;
  v_destino text := p ->> 'destino';
  v_motivo text := nullif(trim(p ->> 'motivo'), '');
  v_em timestamptz := coalesce((p ->> 'em')::timestamptz, now());
  v_caixa_id uuid;
  v_caixa public.caixas;
  v_loc public.locacoes;
  v_ant public.locacoes;
begin
  if not public.conta_liberada() then
    raise exception 'Sua conta não tem permissão para esta ação.';
  end if;

  -- Trava a caixa e depois a locação (mesma ordem de nova_locacao).
  select caixa_id into v_caixa_id from public.locacoes where id = v_id;
  if not found then
    raise exception 'Locação não encontrada.';
  end if;
  select * into v_caixa from public.caixas where id = v_caixa_id for update;
  select * into v_loc from public.locacoes where id = v_id for update;

  -- Reenvio da fila offline: o cancelamento já foi gravado.
  if v_loc.status = 'cancelada' then
    return;
  end if;

  if v_motivo is null then
    raise exception 'Informe o motivo do cancelamento.';
  end if;
  if v_destino is null or v_destino not in ('disponivel', 'reabrir') then
    raise exception 'Informe onde a caixa está.';
  end if;
  if v_loc.status <> 'ativa' or v_caixa.id is null or v_caixa.locacao_id is distinct from v_id then
    raise exception 'Só a locação atual da caixa pode ser cancelada. Esta já foi recolhida.';
  end if;
  if exists (select 1 from public.recebimentos where locacao_id = v_id) then
    raise exception 'Esta locação tem pagamento registrado. Remova o pagamento antes de cancelar o lançamento.';
  end if;

  if v_destino = 'reabrir' then
    select * into v_ant from public.locacoes where id = v_loc.anterior_id for update;
    if not found then
      raise exception 'Não há locação anterior para reabrir.';
    end if;
    if v_ant.caixa_id is distinct from v_caixa.id or v_ant.status <> 'encerrada' then
      raise exception 'A locação anterior não pode ser reaberta.';
    end if;
  end if;

  update public.locacoes
     set status = 'cancelada', cancelada_em = v_em, cancelada_por = auth.uid(), cancelamento_motivo = v_motivo
   where id = v_id;

  if v_destino = 'reabrir' then
    update public.locacoes set status = 'ativa', recolhida_em = null, encerrada_em = null where id = v_ant.id;
    update public.caixas
       set situacao = coalesce(v_loc.anterior_situacao, 'LOCADO'), locacao_id = v_ant.id, obs = null
     where id = v_caixa.id;
  else
    update public.caixas set situacao = 'DISPONÍVEL', locacao_id = null, obs = null where id = v_caixa.id;
  end if;
end;
$$;

revoke all on function public.nova_locacao(jsonb), public.cancelar_locacao(jsonb) from public, anon;
grant execute on function public.nova_locacao(jsonb), public.cancelar_locacao(jsonb) to authenticated, service_role;

commit;

-- A API do Supabase passa a enxergar as colunas e a função novas.
notify pgrst, 'reload schema';
