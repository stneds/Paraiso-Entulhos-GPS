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
   **`005_data_recolhimento.sql`** (o `schema.sql` já inclui 002 a 005).
   Depois rode **`006_clientes_locacoes_financeiro.sql`** (cadastro de clientes, locações ativas,
   recebimentos e as operações `nova_locacao` / `recolher_caixa`; importa os dados atuais) e, só depois
   que a nova versão do app estiver publicada, **`007_limpeza_legado.sql`** (apaga das caixas os dados
   de locação antigos, que já estão em `locacoes`).
   Por fim, rode **`008_cancelar_locacao.sql`** (cancelamento de lançamento: status `cancelada` e a
   operação `cancelar_locacao`). Ela vem **antes** de publicar a versão do app que usa o cancelamento.
   Depois da 008, rode **`009_troca_de_caixa.sql`** (coluna `locacoes.tipo` e a operação `trocar_caixa`),
   também **antes** de publicar a versão do app que usa a troca.
   Por último, rode **`010_materiais.sql`** (cadastro de materiais, materiais da locação, `valor_caixa` /
   `valor_materiais` e a operação `editar_locacao`), também **antes** de publicar a versão do app que usa
   materiais: sem ela, essa versão não carrega os dados.
   Se a 006, a 008 ou a 009 for executada de novo, rode as seguintes em ordem, até a 010 (elas recriam
   funções na versão antiga).
4. **Primeira conta**: *Authentication → Users → Add user* (e-mail + senha, marque *Auto Confirm User*).
   O **primeiro** usuário vira administrador. Para impedir cadastro público, desative
   *Authentication → Sign In / Providers → Allow new users to sign up*.
5. **Gestão de usuários no app**: copie a chave secreta (*Project Settings → API Keys → Secret keys*,
   começa com `sb_secret_`) para `SUPABASE_SECRET_KEY` no `.env.local` e reinicie o `npm run dev`.
   A partir daí o administrador cria, edita e exclui usuários em **Configurações → Usuários**:
   informa nome, e-mail e função (Administrador ou Operador) e o sistema gera uma **senha temporária**
   para enviar à pessoa (copiar / WhatsApp). No primeiro login ela é obrigada a criar a própria senha
   (mínimo de 8 caracteres, com maiúscula e minúscula); até lá o banco bloqueia o acesso aos dados.
   Essa chave fica só no servidor (rotas `/api/users` e `/api/account`); nunca a coloque com prefixo `NEXT_PUBLIC_`.

## Rodar

```bash
npm install
npm run dev        # http://localhost:3000
```

Para testar a instalação como app (PWA/offline), use o build de produção — o service worker só é
registrado nele: `npm run build && npm start`. No celular, a instalação e o GPS exigem **HTTPS**
(ex.: deploy na Vercel).

## Estrutura do projeto

```
src/
├─ app/                     Rotas do Next.js: página única (page.tsx) e API do servidor
│  └─ api/                  users/ (gestão de usuários) e account/password (senha da própria conta)
├─ layout/                  Casca do app
│  ├─ App.tsx               Provedores, carregamento, login x sistema
│  ├─ Sistema.tsx           Menu lateral, barra do celular e troca de telas
│  ├─ Menu.tsx              Grupos suspensos, abas de Caixas, menu "Mais"
│  ├─ StatusSync.tsx        Indicador online/offline/pendências
│  └─ navegacao.ts          Páginas e itens de menu
├─ components/              Componentes compartilhados por todo o sistema
│  ├─ ui/                   Tag, Kpi, Painel/Cabeçalho/Vazio, Modal, avisos/confirmação,
│  │                        estilos de botão e campo, trava de rolagem (importe de "@/components/ui")
│  ├─ forms/                Combobox/CampoBusca (autocomplete), ClienteSelect, CampoSenha
│  ├─ map/                  MapaSeletor (escolher local no mapa)
│  └─ brand/                Logo
├─ modules/                 Uma pasta por seção da tela
│  ├─ auth/                 Login e definição de senha no 1º acesso
│  ├─ home/                 Visão geral
│  ├─ search/               Busca rápida
│  ├─ boxes/                Caixas: control/ (lista e Recolher), map/ (mapa de caixas),
│  │                        forms/ (caixa, locação, troca e cancelamento), components/ (cartão, recolhimento)
│  ├─ finance/              Pendentes, inadimplentes, recebidos, planilha antiga, informar pagamento
│  ├─ reports/              Página, lista de locações, detalhe, ordenação e janela do PDF
│  ├─ history/              Histórico de alterações
│  ├─ data/                 Pendências offline e cópia de segurança
│  └─ settings/             clients/ (clientes), materials/ (materiais), backup/ e users/ (usuários)
└─ lib/                     Dados e regras (sem tela)
   ├─ store.tsx             Estado, cache offline, fila de envio, tempo real, login diário
   ├─ types.ts              Tipos do domínio
   ├─ utils/                Funções por assunto: datas, texto, caixas, financeiro, contato, materiais,
   │                        relatorio, arquivos (importe de "@/lib/utils")
   ├─ backup.ts             Cópia de segurança em JSON (todas as tabelas de dados, em páginas)
   ├─ pdf.ts                Geração e compartilhamento de PDF
   ├─ supabase.ts, api.ts, senha.ts
   └─ server/               Código só do servidor (chave secreta do Supabase)
```

Convenções: dentro da mesma pasta, importe com `./arquivo`; entre pastas, use o alias `@/…`.
Formatação: Prettier com `printWidth` 180 (`.prettierrc`).

## Telas

- **Buscar** – digite o número da caixa (ex.: `59`) e veja onde ela está; um botão faz
  **“Recolher e lançar novo cliente”** de uma vez (uma única transação no banco), depois de confirmar
  quem sai e quem entra. **“Só recolher”** tem o mesmo destaque.
- **Cancelar lançamento** (menu ⋮ do cartão, em Buscar, Caixas e Mapa, e dentro de Editar locação) –
  desfaz uma locação lançada por engano. Só vale para a locação atual e sem pagamento; pede o motivo e onde a caixa está: *no pátio*
  (fica DISPONÍVEL) ou *ainda no cliente anterior* (a locação recolhida por “Recolher e lançar” é
  reaberta com os mesmos dados). A cancelada não é apagada: sai das telas, do financeiro, dos relatórios
  e do PDF, e fica registrada no Histórico. Lançamentos feitos antes da migração 008 não guardam a
  locação anterior, então só podem voltar para o pátio.
- **Trocar** (Buscar, cartão da caixa e cartão do mapa; só para caixa na rua) – a caixa encheu e o cliente
  pediu a troca. *Outra caixa*: leva uma DISPONÍVEL e a antiga volta ao pátio. *Mesma caixa*: recolhe,
  descarta e devolve a mesma (recomendada quando não há caixa no pátio). A troca encerra a locação atual e
  cria outra para o mesmo cliente, endereço e local no mapa, com valor (obrigatório), prazo e pagamentos
  próprios; o saldo da anterior continua nela. Aparece com a etiqueta **Troca** no Financeiro e nos
  Relatórios. Cancelar uma troca pode desfazê-la: a locação anterior é reaberta na caixa original, se esta
  ainda estiver DISPONÍVEL.
- **Materiais** (areia, brita…) – seção opcional na locação e na troca, com os materiais ativos do cadastro.
  Cada um entra com quantidade (padrão 1, aceita decimal) e o preço do dia, que fica congelado na locação.
  `locacoes.valor` é o **total** (caixa + materiais): saldo, pagamentos e inadimplência usam o total. Com
  material, o valor da caixa é obrigatório. Depois de recolhida, a lista não muda mais, e o total nunca pode
  ficar menor que o já pago. A troca começa sem materiais e sugere só o valor da caixa. Aparecem no cartão,
  na Busca, no Financeiro e nos Relatórios/PDF, com o resumo por material no período.
- **Visão geral** – situação das caixas, a receber, inadimplência e alertas de prazo.
- **Caixas** (lista suspensa) – **Controle de caixas** e **Mapa de caixas** (mapa navegável com um pino
  por caixa na rua, colorido pelo prazo; tocar no pino mostra cliente, endereço, datas e pagamento).
  No *Controle*, *Nova caixa* pede só o nome (padronizado: `caixa10` → `caixa 10`) e nasce DISPONÍVEL.
  *Nova locação* tem seções: identificação + situação, datas, cliente (lista com busca) + endereço,
  **local da entrega no mapa** (OpenStreetMap: localizar endereço, tocar/arrastar o pino) e pagamento
  (valor da caixa + pagamento recebido, se houver). *Recolher* devolve a caixa como DISPONÍVEL, sem dados anteriores.
- **Recolher** – fila de retiradas (RECOLHER, VENCIDO, VENCE HOJE, SEM PRAZO) ordenada por prazo.
- **Financeiro** – calculado das locações: **Pendentes** (na rua sem pagamento total), **Inadimplentes**
  (recolhidas com saldo), **Recebidos** do mês por forma de pagamento e a **planilha antiga**.
  *Informar pagamento* pede data, valor e forma (permite pagamento parcial).
- **Relatórios** – movimento **por cliente, por caixa e por endereço**, por mês ou datas, com valor,
  recebido e em aberto. Filtro de **status** (coletar, prazo vencido, vence hoje, no prazo, sem prazo,
  para recolher, recolhidas, recolhidas com atraso, pagamento em aberto), filtro de **tipo** (locações ou
  trocas, com a quantidade e o valor das trocas por cliente) e **lista de locações** com
  dias de atraso, cliente/telefone, entrega e prazo. **Gerar PDF** monta o relatório no próprio aparelho
  (jsPDF, ~40 KB) seguindo os filtros, com botões para enviar no WhatsApp (menu de compartilhamento
  do celular), baixar ou abrir. Não há exportação para planilha.
- **Histórico** – gerado no banco por triggers, com a conta autora.
- **Dados e backup** – pendências offline e cópia de segurança completa (JSON).
- **Configurações** (lista suspensa) – **Clientes** (nome obrigatório; CPF/CNPJ, telefone e e-mail
  opcionais; editar e excluir), **Materiais** (nome, unidade e preço; todos cadastram e editam, só o
  administrador desativa ou reativa; mudança de preço vai para o Histórico), **Backup** (só administrador e com internet: baixa um JSON com todas as
  tabelas de dados; se alguma falhar, nada é baixado) e **Usuários** (só administrador). Senhas só são alteradas pelo
  administrador: gera senha temporária para outra pessoa (que cria a própria no 1º acesso) ou define a sua.

## Login diário

A sessão vale até as **23:59** (hora do aparelho) do dia do login. Nesse horário — ou ao reabrir o app
depois dele — o app sai da conta só naquele aparelho, apaga os dados locais e pede o login de novo.
Alterações offline pendentes são enviadas antes, se houver internet; senão ficam guardadas para o
próximo login.

## Offline

Os dados ficam em cache no aparelho; sem internet o app abre com a última cópia e guarda as alterações
numa fila, enviada automaticamente quando a conexão volta. Com pendências, o indicador do topo abre a
lista, com **Enviar agora** e **Descartar pendências** (com confirmação). Em conflito, vale a última alteração enviada.
As telas dos outros aparelhos atualizam em tempo real (Supabase Realtime).
