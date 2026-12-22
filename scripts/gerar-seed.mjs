// Gera supabase/seed.sql a partir do dados.json do sistema original do cliente.
// Uso: node scripts/gerar-seed.mjs "F:/Paraiso_Entulho_GPS_Offline_Relatorios/dados.json"
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const origem = process.argv[2];
if (!origem) {
  console.error("Informe o caminho do dados.json.");
  process.exit(1);
}

const dados = JSON.parse(readFileSync(origem, "utf8"));
const lit = (v) => (v === null || v === undefined || v === "" ? "null" : `'${String(v).replace(/'/g, "''")}'`);
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? String(v) : "null");

const caixas = dados.boxes.map((b) =>
  `  (${lit(b.id)}, ${lit(b.situacao)}, ${lit(b.entrega)}::date, ${lit(b.prazo)}::date, ${lit(b.cliente)}, ${lit(b.endereco)}, ${lit(b.dataPagamento)}::date, ${num(b.valor)}::numeric, ${lit(b.obs)}, ${num(b.gps?.lat)}::float8, ${num(b.gps?.lng)}::float8, ${num(b.gps?.accuracy)}::float8, ${lit(b.gps?.at)}::timestamptz)`,
);

const pagamentos = dados.payments.map((p) =>
  `  (${lit(p.cliente)}, ${num(p.quantidade)}::int, ${lit(p.dataPagamento)}::date, ${num(p.devido)}::numeric, ${num(p.pago)}::numeric, ${lit(p.obs)})`,
);

const locacoes = (dados.rentals || []).map((r) =>
  `  (${lit(r.boxId)}, ${lit(r.cliente)}, ${lit(r.endereco)}, ${lit(r.entrega)}::date, ${lit(r.prazo)}::date, ${lit(r.dataPagamento)}::date, ${num(r.valor)}::numeric, ${lit(r.obs)})`,
);

let sql = `-- Dados importados do sistema original (${dados.boxes.length} caixas, ${dados.payments.length} registros financeiros).
-- ATENÇÃO: contém dados de clientes. Não publique este arquivo.
-- Rode DEPOIS do schema.sql. Pode ser executado de novo sem duplicar registros.

insert into public.caixas (codigo, situacao, entrega, prazo, cliente, endereco, data_pagamento, valor, obs, gps_lat, gps_lng, gps_precisao, gps_em)
values
${caixas.join(",\n")}
on conflict do nothing;

insert into public.pagamentos (cliente, quantidade, data_pagamento, devido, pago, obs)
select * from (values
${pagamentos.join(",\n")}
) as v(cliente, quantidade, data_pagamento, devido, pago, obs)
where not exists (select 1 from public.pagamentos);
`;

if (locacoes.length) {
  sql += `
insert into public.locacoes (caixa_codigo, cliente, endereco, entrega, prazo, data_pagamento, valor, obs)
select * from (values
${locacoes.join(",\n")}
) as v(caixa_codigo, cliente, endereco, entrega, prazo, data_pagamento, valor, obs)
where not exists (select 1 from public.locacoes);
`;
}

const destino = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "supabase", "seed.sql");
writeFileSync(destino, sql, "utf8");
console.log(`seed.sql gerado: ${dados.boxes.length} caixas, ${dados.payments.length} pagamentos, ${locacoes.length} locações arquivadas.`);
