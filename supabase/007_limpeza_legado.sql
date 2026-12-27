-- =====================================================================
-- 007 · Limpeza dos campos antigos das caixas
--
-- Rode SOMENTE depois que a nova versão do app estiver publicada.
-- 1. Sincroniza o que a versão anterior gravou depois da 006.
-- 2. Caixa "RECOLHIDA" passa a ser "DISPONÍVEL".
-- 3. Apaga da caixa os dados de locação (eles já estão na tabela locacoes),
--    para que uma caixa disponível não carregue nenhuma informação anterior.
-- =====================================================================

select public.importar_legado();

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
