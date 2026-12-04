# GEMINI.md — Sistema AM3D / Amaro & Mateu (`amaroemateu`)

> **IDENTIDADE DO PROJETO — LEIA SEMPRE ANTES DE AGIR**
> Este workspace é o sistema **AM3D / Amaro & Mateu (`amaroemateu`)**.
> O usuário também possui outro sistema chamado **Controle Lume (`controlelume`)** em outro projeto/repositório.
> **NUNCA** misture arquivos, código, deploys ou banco de dados entre `amaroemateu` e `controlelume`.

---

## 1. Mapa do Sistema

- **Nome**: AM3D Soluções / Amaro & Mateu (ERP, Estoque, Pedidos, Financeiro, IA & Ads)
- **Repositório GitHub**: `https://github.com/amaroemateu3d/amaroemateu.git` (branch principal: `main`)
- **Loja virtual vinculada (`aem3d.com.br`)**: `https://github.com/amaroemateu3d/aem3d-loja.git` (consome o mesmo Supabase via RPC `public.get_loja_catalogo`)
- **URL de Produção (Vercel)**: `https://amaroemateu-murex.vercel.app` (deploy automático ao fazer push na `main`)
- **Supabase**:
  - **Project ID**: `jccjylxmbrmatpiltplo` (`AmaroeMateu`)
  - **`empresa_id` principal**: `a0d8e8fc-66de-4e31-8c4d-eb4044c3c3a9`
- **Stack**: React + Vite (`src/`) + Vercel Serverless Functions (`api/`) + Supabase Postgres & `pg_cron`

---

## 2. Regra Obrigatória Multi-PC (Casa ↔ Escritório)

O usuário alterna entre o **notebook de casa** e o **PC do escritório** usando o GitHub como fonte única de verdade:

1. **SEMPRE no início de qualquer sessão antes de editar arquivos**:
   - Rode `git status` e `git pull origin main` para trazer todas as alterações feitas no outro computador.
   - Se houver conflito ou alterações locais pendentes, avise o usuário antes de sobrescrever qualquer coisa.
2. **SEMPRE ao concluir alterações de código**:
   - Valide com `npx vite build`.
   - Faça `git commit` claro e `git push origin main` para que o Vercel atualize a produção automaticamente e o outro PC possa baixar depois.
3. **Segurança**:
   - **NUNCA** commite `.env`, `.env.local`, senhas, tokens do GitHub, tokens do Mercado Livre/Shopee ou Service Role Keys.
   - Se este PC ainda não tiver `.env.local` para rodar `npm run dev`, crie a partir de `.env.example` puxando `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` via MCP do Supabase (`jccjylxmbrmatpiltplo`).

---

## 3. Arquivos e Fluxos Principais

- `src/pages/AdsIa.jsx` — Painel **IA & Ads** (abas Mercado Livre e Shopee, Escudo de Margem, card filtro **Sem Promoção**, modal **Auto-Impulsionar 4h** da Shopee).
- `src/services/adsIntelligence.js` — Cálculo de Preço Piso/Margem Saudável, recomendações da IA, aplicação/remoção de promoções ML e Shopee, e consultas de Boost Shopee.
- `src/services/mercadolivre.js` + `api/mlproxy.js` — Proxy e chamadas da API do Mercado Livre (sempre preservar `Content-Type: application/json`).
- `src/services/shopee.js` + `api/shopeeproxy.js` — Proxy e chamadas da API Shopee Open Platform v2.
- `src/pages/Pedidos.jsx` — Gestão de pedidos com busca em tempo real e filtro de status de pagamento.
- `api/sync-sales.js` — Endpoint serverless chamado de hora em hora pelo `pg_cron` do Supabase (`sync_marketplace_sales_hourly`, minuto 5 de cada hora):
  - Sincroniza vendas ML/Shopee e estoque.
  - `autoRenewShopeePromos` e `autoRenewMlPromos` — renovação automática de promoções que estão vencendo.
  - `autoBoostShopeeItems` — rodízio 24/7 do **Impulsionar Agora** da Shopee (5 produtos a cada 4h em anúncios ativos com estoque > 0, modo `rotate_all` ou `favorites_only`, configuração salva em `public.ecommerce_channel_defaults` com `channel_id = 'shopee_auto_boost'`).

---

## 4. Cuidados Críticos & Preferências do Usuário

- **Idioma**: Responda sempre em **português (PT-BR)**, de forma concisa, prática e objetiva.
- **Autorização**: Nunca altere preços, promoções, anúncios ao vivo no Mercado Livre/Shopee ou números de estoque no banco sem pedido/confirmação explícita do usuário.
- **Shopee Boost API**: o campo de tempo restante retornado por `/api/v2/product/get_boosted_list` é `cool_down_second` (com underscore).
- **Shopee Promoções**: campanhas de desconto recém-criadas levam ~2 minutos para entrar no status `ongoing`.
- **Mercado Livre Promoções**: atenção ao erro `ERROR_CREDIBILITY_DISCOUNTED_PRICE`; nunca deixar um anúncio sem preço/promo consistente caso a API rejeite um desconto.
