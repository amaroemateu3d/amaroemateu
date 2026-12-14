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

## 5. Status Atual da IA & Estúdio Visual (Atualizado em 14/12/2026)

### ✅ Já está pronto, testado e publicado no ar
- **Chave Gemini API (`AQ.Ab...`)**: já está **salva no Supabase** (`marketing_config`), validada ao vivo via cabeçalho `x-goog-api-key` com **`gemini-3.5-flash-lite` (HTTP 200 OK — 100% grátis)** para gerar legendas, hashtags e roteiros de Reels.
- **Modo Divulgação Limpa (SEM preço) ativado por padrão**: foco em levar o cliente para `aem3d.com.br` (com checkbox opcional caso queira exibir preço + 5% OFF no Pix).
- **Estúdio Visual Tela Cheia (sem quadradinho e sem cortar o produto)**:
  - **⚡ Carrossel Rápido Grátis (3 Slides • 1080×1350 • 4:5 Full-Bleed)**: Slide 1 Capa + Slide 2 Destaque + Slide 3 **Logo oficial A&M 3D + `aem3d.com.br`** — com prévia, download dos 3 PNGs e upload 1-clique para o post/agendamento.
  - **🎬 Vídeo Reels Animado Grátis (12s • 9:16 Full-Bleed)**: 3 cenas animadas com zoom suave + encerramento com **Logo A&M 3D + `aem3d.com.br`**, player na tela, download (`.mp4`/`.webm`) e upload para o post.
  - **✨ Carrossel com IA (`gemini-3.1-flash-image` / `nano-banana-3`)**: já está 100% programado usando a foto real do produto para gerar cenários fotográficos reais nos Slides 1 e 2 + Logo oficial no Slide 3 (e o Reels anima essas próprias artes IA!).
  - **Ajustes manuais recolhidos**: tela limpa; campos de edição manual de texto/tema ficam dentro de `✏️ Ajustar tema ou textos manualmente (opcional)`.

### ⏭️ Próximos passos para fazer no PC do escritório
1. **Testar o Carrossel Rápido Grátis (Tela Cheia 4:5)** e o **Vídeo Reels Animado** no painel **📣 Marketing & Insta IA** (ver se quer ajustar fontes, cores ou posição da logo).
2. **(Opcional — se quiser liberar criação de cenários fotográficos reais por IA)**: ativar o **Faturamento (Billing)** na mesma chave `AQ.Ab...` em `https://aistudio.google.com/apikey` (definir alerta de orçamento baixo, ex.: R$ 20–30/mês; ~R$ 0,20/imagem). **Não precisa gerar nova chave nem alterar código** — o botão `✨ Gerar Carrossel com IA` libera automaticamente!
3. **Ativar Google Merchant Center + Google Tag** (seção 2 acima) com o feed `https://aem3d.com.br/feed-produtos.xml`.
4. **Ativar Meta Pixel + Catálogo da Meta** (seção 3 acima).
5. **Conectar `@aem3d_`** (seção 4 acima) para publicar/agendar direto pelo sistema 24h.

