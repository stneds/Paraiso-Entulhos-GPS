-- =====================================================================
-- 007 · Limpeza dos campos antigos das caixas
--
-- Rode SOMENTE depois que a nova versão do app estiver publicada.
-- 1. (Removido) A sincronização com a versão anterior (importar_legado) não roda mais aqui:
--    com o app novo em uso, ela sobrescreveria edições recentes das locações (ex.: local
--    marcado no mapa) com os dados antigos da caixa.
-- 2. Caixa "RECOLHIDA" passa a ser "DISPONÍVEL".
-- 3. Apaga da caixa os dados de locação (eles já estão na tabela locacoes),
--    para que uma caixa disponível não carregue nenhuma informação anterior.
-- =====================================================================

-- Segurança: não limpa nada se ainda houver caixa na rua sem locação (dados que só existem na caixa).
do $$
begin
  if exists (select 1 from public.caixas where situacao in ('LOCADO', 'RECOLHER') and locacao_id is null) then
    raise exception 'Há caixas na rua sem locação: rode importar_legado() antes desta limpeza.';
  end if;
end $$;

-- Caixas com pendência: preserva a anotação junto com o que estava escrito nelas.
update public.caixas
   set obs = nullif(concat_ws(' · ', obs, cliente, endereco), '')
 where situacao = 'PENDÊNCIA' and locacao_id is null and (cliente is not null or endereco is not null);

update public.caixas set situacao = 'DISPONÍVEL', obs = null
 where situacao = 'RECOLHIDA';

update public.caixas set obs = null
 where situacao = 'DISPONÍVEL' and obs is not null;

update public.caixas
   set cliente = null, endereco = null, entrega = null, prazo = null, data_pagamento = null, valor = null,
       gps_lat = null, gps_lng = null, gps_precisao = null, gps_em = null, recolhida_em = null
 where cliente is not null or endereco is not null or entrega is not null or prazo is not null
    or data_pagamento is not null or valor is not null or gps_lat is not null or recolhida_em is not null;

-- Locação ativa agora fica só na tabela locacoes.
update public.caixas set obs = null where locacao_id is not null and obs is not null;
