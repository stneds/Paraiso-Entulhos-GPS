# Paraíso Entulho · PWA

Sistema de acompanhamento de caixas de entulho (locação, recolhimento, financeiro e relatórios), feito em
**Next.js 16 + React 19 + Tailwind 4 + Supabase**. Baseado no sistema original do cliente
(`Paraiso_Entulho_GPS_Offline_Relatorios`) e na planilha `Controle_Paraiso_Entulho.xlsx`.

## Configuração (uma vez)

1. **Variáveis**: `.env.local` já está criado com a URL e a publishable key do Supabase (veja `.env.example`).
2. **Banco**: no painel do Supabase → *SQL Editor* → *New query*, cole e rode **`supabase/schema.sql`**.
   Cria as tabelas `caixas`, `locacoes`, `pagamentos`, `historico`, `perfis`, as regras de segurança (RLS),
   os triggers de histórico e o tempo real.
3. **Dados da planilha**: rode também **`supabase/seed.sql`** (105 caixas e 61 registros financeiros).
   Ele foi gerado do `dados.json` do cliente com:
   `node scripts/gerar-seed.mjs "F:/Paraiso_Entulho_GPS_Offline_Relatorios/dados.json"`.
   O arquivo contém dados de clientes e está no `.gitignore`.
   Em um banco já criado, rode também, em ordem, **`supabase/002_permissoes.sql`** e
   **`supabase/003_senha_temporaria_operador.sql`**, **`004_permissoes_servidor.sql`** e
   **`005_data_recolhimento.sql`** (o `schema.sql` atual já inclui todos).
4. **Primeira conta**: *Authentication → Users → Add user* (e-mail + senha, marque *Auto Confirm User*).
   O **primeiro** usuário vira administrador. Para impedir cadastro público, desative
   *Authentication → Sign In / Providers → Allow new users to sign up*.
5. **Gestão de usuários no app**: copie a chave secreta (*Project Settings → API Keys → Secret keys*,
   começa com `sb_secret_`) para `SUPABASE_SECRET_KEY` no `.env.local` e reinicie o `npm run dev`.
   A partir daí o administrador cria, edita e exclui usuários em **Configurações → Usuários**:
   informa nome, e-mail e função (Administrador ou Operador) e o sistema gera uma **senha temporária**
   para enviar à pessoa (copiar / WhatsApp). No primeiro login ela é obrigada a criar a própria senha
   (mínimo de 8 caracteres, com maiúscula e minúscula); até lá o banco bloqueia o acesso aos dados.
   Essa chave fica só no servidor (rotas `/api/usuarios`); nunca a coloque com prefixo `NEXT_PUBLIC_`.

## Rodar

```bash
npm install
npm run dev        # http://localhost:3000
```

Para testar a instalação como app (PWA/offline), use o build de produção — o service worker só é
registrado nele: `npm run build && npm start`. No celular, a instalação e o GPS exigem **HTTPS**
(ex.: deploy na Vercel).

## Telas

- **Buscar** – digite o número da caixa (ex.: `59`) e veja onde ela está; um botão faz
  **“Recolher e lançar novo cliente”** de uma vez (a locação anterior vai para o histórico com a data do recolhimento).
- **Visão geral** – indicadores do “Painel” da planilha (situação das caixas, financeiro, alertas de prazo).
- **Caixas** – busca, filtros por situação/alerta, cadastro e edição, **GPS da entrega**, *Nova locação*
  (arquiva a locação anterior para os relatórios) e *Recolher*.
- **Recolher** – fila de retiradas (RECOLHER, VENCIDO, VENCE HOJE, SEM PRAZO) ordenada por prazo, com link
  para o mapa.
- **Financeiro** – a receber, recebido, saldo e situação (A INFORMAR, PENDENTE, PARCIAL, PAGO, SEM COBRANÇA).
- **Relatórios** – movimento **por cliente, por caixa e por endereço**, filtrando por mês ou por datas;
  detalhe com entrega, recolhimento e dias com o cliente; CSV (Excel) e impressão/PDF.
- **Histórico** – gerado no banco por triggers, com a conta autora.
- **Dados** – sincronização, pendências offline, exportação CSV/JSON, conta.

## Offline

Os dados ficam em cache no aparelho; sem internet o app abre com a última cópia e guarda as alterações
numa fila, enviada automaticamente quando a conexão volta. Em conflito, vale a última alteração enviada.
As telas dos outros aparelhos atualizam em tempo real (Supabase Realtime).
