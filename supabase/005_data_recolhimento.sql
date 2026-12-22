-- =====================================================================
-- Data/hora do recolhimento, usada no relatório de movimento.
-- Rode no SQL Editor. Pode ser executado mais de uma vez.
-- =====================================================================
alter table public.caixas add column if not exists recolhida_em timestamptz;
alter table public.locacoes add column if not exists recolhida_em timestamptz;
create index if not exists locacoes_entrega_idx on public.locacoes (entrega);
create index if not exists caixas_entrega_idx on public.caixas (entrega);
