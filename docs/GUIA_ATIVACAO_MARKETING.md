# Guia Rápido de Ativação — Marketing, Instagram IA & Tráfego Pago (AM3D)

> **Tudo já está pronto no código e no Supabase (100% compatível com CPF)!**
> Abaixo está o checklist de ~10 minutos para ligar as contas no escritório amanhã.

---

## 0. Sincronizar no PC do Escritório
Antes de continuar no escritório, abra o projeto **`am3d`** no Antigravity e peça:
> *"Rode `git pull origin main` em `amaroemateu` e `aem3d-loja`."*

---

## 1. Site `aem3d.com.br` — Conferir Dados de Transparência (CPF)
1. Acesse no sistema: **Marketing & Insta IA → aba `🎯 Tráfego Pago, Feed XML & Pixels`**.
2. Preencha e salve:
   - **Responsável** (ex.: seu nome completo ou Amaro & Mateu 3D — importante para o Google Merchant Center no CPF)
   - **Cidade / UF**
   - **E-mail de Atendimento** (`amaroemateu3d@gmail.com`)
   - **WhatsApp** (com DDI `55`)
   - **Estoque Mínimo p/ Feed Ads** (recomendado: `2` un — nunca gasta anúncio em produto zerado ou última peça)
3. O rodapé de `aem3d.com.br` já exibe automaticamente os links exigidos pelo Google Shopping:
   - **Trocas e Devoluções (7 dias CDC)** (`https://aem3d.com.br/politica-de-trocas`)
   - **Envios e Prazos** (`https://aem3d.com.br/envios`)
   - **Política de Privacidade (LGPD)** (`https://aem3d.com.br/privacidade`)
   - **Termos de Uso** (`https://aem3d.com.br/termos`)

---

## 2. Ligar Google Shopping + Google Ads (CPF)
1. Crie/acesse o **Google Merchant Center** (tipo de conta Individual / CPF) e verifique o domínio `https://aem3d.com.br`.
2. Em **Produtos → Fontes de dados → Adicionar produtos de um arquivo (Feed programado)**:
   - Cole a URL: **`https://aem3d.com.br/feed-produtos.xml`**
   - Frequência: **Diária** (ex.: 06h).
3. No **Google Analytics (GA4)** e/ou **Google Ads**:
   - Copie o ID `G-XXXXXXXXXX` e/ou `AW-XXXXXXXXX`
   - Cole na aba **`🎯 Tráfego Pago, Feed XML & Pixels`** do sistema e clique em **Salvar Todas as Configurações**.
   - Pronto! O site já passa a disparar `view_item`, `add_to_cart`, `begin_checkout` e `purchase` automaticamente!

---

## 3. Ligar Meta Pixel + Catálogo do Instagram (CPF)
1. Acesse o **Gerenciador de Eventos da Meta** (`business.facebook.com` — conta configurada com seu CPF no faturamento).
2. Crie um **Conjunto de Dados / Pixel** para `aem3d.com.br`, copie o número do **Meta Pixel ID** e cole na aba **`🎯 Tráfego Pago, Feed XML & Pixels`** do sistema → **Salvar**.
3. No **Gerenciador de Comércio (Catálogo)** da Meta:
   - Adicione fonte de dados por **Lista de Dados Programada (URL)** usando o mesmo link:
   - **`https://aem3d.com.br/feed-produtos.xml`**

---

## 4. Conectar Publicação Automática no Instagram (`@aem3d_`)
**Pré-requisito gratuito (sem CNPJ):**
- A conta `@aem3d_` deve estar no modo **Profissional (Comercial ou Criador)** e vinculada a uma **Página do Facebook**.

**Como gerar o `Instagram Account ID` + `Access Token`:**
1. Acesse `developers.facebook.com` → **Meus Aplicativos → Criar aplicativo** (tipo *Outro → Empresa / Negócios* — não precisa verificar CNPJ para uso próprio como administrador).
2. Adicione o produto **Instagram Graph API** / **Login do Facebook para Empresas**.
3. No **Graph API Explorer** (`developers.facebook.com/tools/explorer`), gere um token com as permissões:
   - `instagram_basic`
   - `instagram_content_publish`
   - `pages_show_list`
   - `pages_read_engagement`
4. Troque por um **Long-Lived Token** (validade de 60 dias) no *Access Token Debugger* da Meta.
5. Cole o **Instagram Account ID** e o **Access Token** na aba **`🎯 Tráfego Pago, Feed XML & Pixels`**, clique em **`🔌 Testar Conexão Instagram`** e depois em **`💾 Salvar Todas as Configurações`**.
6. A partir daí:
   - Na aba **✨ Estúdio IA**, gere legendas, roteiros de Reels e artes PNG (Story/Feed) a partir dos seus produtos em estoque.
   - Na aba **📅 Calendário Instagram**, agende os posts — o cron 24h na nuvem (`api/sync-sales.js`) publica automaticamente no horário marcado!

---

## 5. Chave Gemini API (Opcional)
- Mesmo **sem** chave Gemini, o Estúdio IA já gera legendas, hashtags, roteiros de Reels e artes PNG usando o gerador inteligente local.
- Se quiser textos ainda mais criativos gerados pelo **Google Gemini 2.0 Flash**, crie uma chave gratuita em `aistudio.google.com/apikey` e cole no campo **Chave Gemini API** na aba de configurações.
