-- =====================================================================
-- 009 · Troca de caixa
--
-- A caixa encheu e o cliente pediu a troca (cada troca é paga):
--   * troca_outra: leva uma caixa DISPONÍVEL e recolhe a que estava lá;
--   * troca_mesma: recolhe, descarta o entulho e devolve a mesma caixa.
-- A troca encerra a locação atual e cria outra, ligada por anterior_id. Valor, pagamentos e
-- saldo da anterior continuam nela.
--
-- Rode ANTES de publicar a versão do app que usa a troca (a versão atual do app continua
-- funcionando com este script aplicado). Precisa da 008.
-- Pode ser executada mais de uma vez. Se a 006 ou a 008 for executada de novo, rode as seguintes
-- em ordem, até esta: elas recriam funções na versão antiga.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Trava: sem a 008, para aqui e nada é alterado
-- ---------------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.cancelar_locacao(jsonb)') is null
     or to_regprocedure('public.proteger_recebimento()') is null
     or (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'locacoes'
           and column_name in ('cancelada_em', 'cancelada_por', 'cancelamento_motivo', 'anterior_id', 'anterior_situacao')) < 5 then
    raise exception 'Rode antes a 008_cancelar_locacao.sql. Nada foi alterado.';
  end if;
end $$;

alter table public.locacoes add column if not exists tipo text not null default 'locacao';
alter table public.locacoes drop constraint if exists locacoes_tipo_check;
alter table public.locacoes add constraint locacoes_tipo_check check (tipo in ('locacao', 'troca_mesma', 'troca_outra'));

-- ---------------------------------------------------------------------
-- Histórico: "Troca de caixa" (o resto é igual à 008)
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
    elsif (to_jsonb(new) - 'pago' - 'aberta') = (to_jsonb(old) - 'pago' - 'aberta') then
      return new; -- só o total pago mudou (o recebimento já gera o registro)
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
-- trocar_caixa: { id, locacao_id, nova_caixa_id, coletada_em, entrega, prazo, valor, obs, pagamento }
-- nova_caixa_id igual à caixa atual = mesma caixa.
-- ---------------------------------------------------------------------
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
  v_valor numeric := (p ->> 'valor')::numeric;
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
  if v_valor is null or v_valor <= 0 then
    raise exception 'Informe o valor da troca.';
  end if;

  update public.locacoes set status = 'encerrada', recolhida_em = v_coletada_em, encerrada_em = now() where id = v_loc.id;

  -- Cliente, endereço e local no mapa vêm da anterior; valor, prazo, observação e pagamento são próprios.
  insert into public.locacoes (
    id, caixa_id, caixa_codigo, cliente_id, cliente, endereco, gps_lat, gps_lng, gps_precisao, gps_em,
    entrega, prazo, valor, obs, status, encerrada_em, tipo, anterior_id, anterior_situacao
  ) values (
    v_id, v_nova.id, v_nova.codigo, v_loc.cliente_id, v_loc.cliente, v_loc.endereco,
    v_loc.gps_lat, v_loc.gps_lng, v_loc.gps_precisao, v_loc.gps_em,
    v_entrega, v_prazo, v_valor, nullif(trim(p ->> 'obs'), ''), 'ativa', null,
    case when v_nova.id = v_caixa.id then 'troca_mesma' else 'troca_outra' end, v_loc.id, v_caixa.situacao
  );

  if v_nova.id <> v_caixa.id then
    update public.caixas set situacao = 'DISPONÍVEL', locacao_id = null, obs = null where id = v_caixa.id;
    perform public.limpar_campos_legados(v_caixa.id);
  end if;
  update public.caixas set situacao = 'LOCADO', locacao_id = v_id, obs = null where id = v_nova.id;
  perform public.limpar_campos_legados(v_nova.id);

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
-- cancelar_locacao: na troca por outra caixa, 'reabrir' devolve a locação anterior à caixa original
-- e deixa a nova DISPONÍVEL (o resto é igual à 008)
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
  v_origem_id uuid;
  v_origem public.caixas;
begin
  if not public.conta_liberada() then
    raise exception 'Sua conta não tem permissão para esta ação.';
  end if;

  -- Trava as caixas (em ordem fixa, como trocar_caixa) e depois a locação.
  -- v_origem_id: caixa que saiu do cliente, só na troca por outra caixa.
  select l.caixa_id, a.caixa_id into v_caixa_id, v_origem_id
    from public.locacoes l
    left join public.locacoes a on a.id = l.anterior_id and l.tipo = 'troca_outra'
   where l.id = v_id;
  if not found then
    raise exception 'Locação não encontrada.';
  end if;
  perform 1 from public.caixas where id in (v_caixa_id, v_origem_id) order by id for update;
  select * into v_caixa from public.caixas where id = v_caixa_id;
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
    if v_ant.status <> 'encerrada' or (v_loc.tipo <> 'troca_outra' and v_ant.caixa_id is distinct from v_caixa.id) then
      raise exception 'A locação anterior não pode ser reaberta.';
    end if;
    if v_loc.tipo = 'troca_outra' then
      select * into v_origem from public.caixas where id = v_ant.caixa_id;
      if not found then
        raise exception 'A % não está mais no cadastro. Não dá para desfazer a troca.', v_ant.caixa_codigo;
      end if;
      if v_origem.locacao_id is not null then
        raise exception 'A % já está em outra locação. Não dá para desfazer a troca.', v_origem.codigo;
      end if;
      if v_origem.situacao <> 'DISPONÍVEL' then
        raise exception 'A % não está DISPONÍVEL (está em %). Não dá para desfazer a troca.', v_origem.codigo, v_origem.situacao;
      end if;
    end if;
  end if;

  update public.locacoes
     set status = 'cancelada', cancelada_em = v_em, cancelada_por = auth.uid(), cancelamento_motivo = v_motivo
   where id = v_id;

  if v_destino = 'reabrir' then
    update public.locacoes set status = 'ativa', recolhida_em = null, encerrada_em = null where id = v_ant.id;
    if v_loc.tipo = 'troca_outra' then
      update public.caixas set situacao = 'DISPONÍVEL', locacao_id = null, obs = null where id = v_caixa.id;
    end if;
    -- Na troca por outra caixa volta a original; nos demais casos é a mesma caixa.
    update public.caixas
       set situacao = coalesce(v_loc.anterior_situacao, 'LOCADO'), locacao_id = v_ant.id, obs = null
     where id = v_ant.caixa_id;
  else
    update public.caixas set situacao = 'DISPONÍVEL', locacao_id = null, obs = null where id = v_caixa.id;
  end if;
end;
$$;

revoke all on function public.trocar_caixa(jsonb), public.cancelar_locacao(jsonb) from public, anon;
grant execute on function public.trocar_caixa(jsonb), public.cancelar_locacao(jsonb) to authenticated, service_role;

commit;

-- A API do Supabase passa a enxergar a coluna e a função novas.
notify pgrst, 'reload schema';
