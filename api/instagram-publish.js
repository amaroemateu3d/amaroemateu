// ============================================================================
// PUBLICADOR INSTAGRAM GRAPH API v21.0 + GERADOR DE CONTEÚDO IA (AM3D)
// Ações suportadas via POST /api/instagram-publish:
//   - test_connection : valida IG Account ID + Access Token e retorna @username/seguidores
//   - publish_now     : publica Feed (foto), Carrossel (2-10 fotos) ou Reels (vídeo) no Instagram
//   - generate_ai     : gera legenda, roteiro de Reels, hashtags e texto de Story via Gemini
// ============================================================================

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';

function buildSmartFallbackCopy({ product = {}, postType = 'feed', tone = 'venda_direta', includePrice = false }) {
  const nome = product.titulo || product.nome || product.ft_id || 'Peça Exclusiva em Impressão 3D';
  const preco = Number(product.preco || 0);
  const precoPix = preco > 0 ? (preco * 0.95).toFixed(2).replace('.', ',') : null;
  const precoFmt = preco > 0 ? preco.toFixed(2).replace('.', ',') : null;
  const link = product.url || `https://aem3d.com.br/?produto=${encodeURIComponent(product.ft_id || '')}`;
  const vars = Array.isArray(product.variacoes) && product.variacoes.length > 0
    ? product.variacoes.map((v) => v.nome).filter(Boolean).join(', ')
    : '';

  if (postType === 'shopee_video') {
    const shHooks = {
      venda_direta: `🛍️ Olha que achado incrível na Shopee feito em impressão 3D: ${nome}!`,
      presente_emocional: `🎁 Presente criativo e diferente com envio rápido pela Shopee: ${nome}!`,
      bastidores_3d: `🖨️ Feito camada por camada na impressora 3D com acabamento perfeito: ${nome}!`,
    };
    const shHook = shHooks[tone] || shHooks.venda_direta;
    const shCaption = `${shHook}${varBloco}
📦 Pronta entrega e bem embalado direto da A&M 3D!

🧡 Clica no carrinho laranja aqui embaixo e aproveita o cupom exclusivo da Shopee Vídeo! 🛒✨`;
    const shHashtags = '#shopeevideo #achadinhosshopee #impressao3d #presentecriativo #decoracao3d #aem3d #brinquedosensorial #fidgettoy #shopeebrasil';
    const shScript = `🛍️ ROTEIRO SHOPEE VÍDEO (15–22 segundos • Vertical 9:16) — ${nome}

[0–3s • GANCHO VISUAL FORTE]
• Cena: Close na mão mexendo/articulando ou girando ${nome} bem iluminado (sem intro lenta!).
• Texto na tela: "Olha esse achadinho 3D na Shopee 🤯🧡"

[3–10s • DEMONSTRAÇÃO REAL / ACABAMENTO]
• Cena: Mostrar detalhes de perto${vars ? ` e passar rapidamente pelas cores (${vars})` : ''}, destacando textura e tamanho real na mão.
• Texto na tela: "Impressão 3D de alta precisão • Pronta entrega 📦"

[10–16s • USO / DESEJO]
• Cena: Mostrar na mesa, bolsa, estante ou embalagem pronta p/ presente.
• Texto na tela: "Perfeito pra presentear ou colecionar ✨"

[16–20s • CTA CARRINHO LARANJA + CUPOM]
• Cena: Apontar para o canto inferior esquerdo (onde fica a sacolinha do produto na Shopee Vídeo).
• Texto na tela: "Clica no carrinho laranja 👇 e usa o cupom Shopee Vídeo! 🛒🧡"`;

    return {
      title: `SHOPEE VÍDEO — ${nome}`,
      caption: shCaption,
      hashtags: shHashtags,
      reels_script: shScript,
      story_headline: nome.slice(0, 44),
      scene1_sub: 'Achadinho 3D exclusivo • Pronta Entrega 🧡',
      scene2_text: 'Impressão 3D de alta precisão com envio rápido direto da nossa fábrica A&M 3D.',
      scene3_text: 'Toque no carrinho laranja e use o cupom! 🛒',
      story_cta: 'Garanta no carrinho laranja com cupom Shopee Vídeo 🧡',
      source: 'template_inteligente',
    };
  }

  const hooks = {
    venda_direta: `✨ Acabou de sair da impressora e já está disponível no nosso site: ${nome}!`,
    presente_emocional: `🎁 Procurando um presente criativo e diferente de tudo que tem nas lojas? Conheça ${nome}!`,
    bastidores_3d: `🖨️ Você já viu como nasce uma peça em impressão 3D de alta precisão? Olha o acabamento de ${nome}!`,
  };

  const hook = hooks[tone] || hooks.venda_direta;
  const precoBloco = includePrice && precoFmt
    ? `\n💰 R$ ${precoFmt} (ou R$ ${precoPix} com 5% OFF no Pix!)`
    : '';
  const varBloco = vars ? `\n🎨 Cores/variações disponíveis: ${vars}` : '';

  const caption = `${hook}

Produzida camada por camada com acabamento impecável aqui na A&M 3D.${varBloco}${precoBloco}
📦 Estoque pronto e envio para todo o Brasil!

👉 Veja mais fotos, detalhes e todos os modelos disponíveis no nosso site (link na bio):
🔗 ${link}`;

  const hashtags = '#impressao3d #aem3d #decoracao3d #presentecriativo #arte3d #impressora3d #presentespersonalizados #decoracaomoderna #lojaonline';

  const reels_script = `🎬 ROTEIRO REELS (20–25 segundos) — ${nome}

[0–3s • GANCHO]
• Cena: Close bem de perto da peça pronta girando na mão ou em cima de uma mesa bem iluminada.
• Texto na tela: "Olha esse detalhe feito em impressão 3D 🤯"

[3–10s • BASTIDORES / PROVA]
• Cena: 2 cortes rápidos (3s cada) — primeiro a impressora 3D imprimindo a peça, depois você tirando da mesa ou mostrando a textura de perto.
• Texto na tela: "Produção própria A&M 3D • Acabamento fino"

[10–18s • USO REAL / BENEFÍCIO]
• Cena: Mostrar ${nome} no ambiente real (mesa, estante, chaveiro ou presente embalado)${vars ? ` alternando entre as cores (${vars})` : ''}.
• Texto na tela: "${includePrice && precoFmt ? `A partir de R$ ${precoPix} no Pix 🔥` : 'Design exclusivo para transformar seu ambiente ✨'}"

[18–23s • CHAMADA PARA AÇÃO]
• Cena: Destaque final da peça + logo A&M 3D.
• Texto na tela: "Conheça mais no nosso site 👉 aem3d.com.br (link na bio!)"`;

  const scene2ByTone = {
    venda_direta: 'Design exclusivo em impressão 3D com acabamento fino e pronta entrega para todo o Brasil.',
    presente_emocional: 'Um presente criativo, diferente e cheio de personalidade que surpreende quem recebe.',
    bastidores_3d: 'Cada peça é impressa camada por camada com precisão e carinho aqui na A&M 3D.',
  };

  return {
    title: `${postType.toUpperCase()} — ${nome}`,
    caption,
    hashtags,
    reels_script,
    story_headline: nome.slice(0, 44),
    scene1_sub: 'Design exclusivo em impressão 3D • A&M 3D',
    scene2_text: scene2ByTone[tone] || scene2ByTone.venda_direta,
    scene3_text: 'Conheça esse e outros modelos no nosso site!',
    story_cta: includePrice && precoPix ? `R$ ${precoPix} no Pix (5% OFF) • Link aqui 👇` : 'Conheça no site aem3d.com.br 👇',
    source: 'template_inteligente',
  };
}

async function graphFetch(path, { method = 'GET', params = {} } = {}) {
  const url = new URL(`${GRAPH_BASE}${path.startsWith('/') ? path : `/${path}`}`);
  if (method === 'GET') {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    });
  }

  const options = { method };
  if (method !== 'GET') {
    const body = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') body.set(k, String(v));
    });
    options.headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    options.body = body.toString();
  }

  const resp = await fetch(url.toString(), options);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data?.error) {
    const errMsg = data?.error?.error_user_msg || data?.error?.message || `Erro HTTP ${resp.status} na Graph API`;
    throw new Error(errMsg);
  }
  return data;
}

async function waitContainerReady(containerId, accessToken, maxWaitMs = 20000) {
  const started = Date.now();
  let lastStatus = '';
  while (Date.now() - started < maxWaitMs) {
    const st = await graphFetch(`/${containerId}`, {
      method: 'GET',
      params: { fields: 'status_code,status', access_token: accessToken },
    });
    lastStatus = st.status_code || '';
    if (st.status_code === 'FINISHED' || !st.status_code) return { ready: true, statusCode: lastStatus };
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') {
      throw new Error(`Instagram rejeitou a mídia (${st.status_code}): ${st.status || 'verifique formato/URL pública da imagem ou vídeo'}`);
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  return { ready: false, statusCode: lastStatus || 'IN_PROGRESS' };
}

export async function publishToInstagram({ igAccountId, igAccessToken, postType = 'feed', caption = '', mediaUrls = [] }) {
  const accountId = String(igAccountId || '').trim();
  const token = String(igAccessToken || '').trim();
  const urls = (Array.isArray(mediaUrls) ? mediaUrls : []).map((u) => String(u || '').trim()).filter(Boolean);

  if (!accountId || !token) {
    throw new Error('Configure o Instagram Account ID e o Access Token na aba "Tráfego, Feed & Pixels" antes de publicar.');
  }
  if (urls.length === 0) {
    throw new Error('O post precisa de pelo menos 1 URL pública de imagem (ou vídeo para Reels).');
  }

  let creationId = null;

  if (postType === 'reels') {
    const videoUrl = urls.find((u) => /\.(mp4|mov|m4v|webm)(\?|$)/i.test(u)) || '';
    if (!videoUrl) {
      throw new Error(
        'Este post está marcado como REELS, mas contém apenas fotos (.jpg/.png) e nenhum vídeo (.mp4). Clique em Editar para anexar o vídeo do Reels ou mude o formato para Carrossel / Feed.'
      );
    }
    const container = await graphFetch(`/${accountId}/media`, {
      method: 'POST',
      params: {
        media_type: 'REELS',
        video_url: videoUrl,
        caption,
        share_to_feed: 'true',
        access_token: token,
      },
    });
    creationId = container.id;
    await waitContainerReady(creationId, token, 45000);
  } else if (postType === 'story') {
    const isVideo = /\.(mp4|mov|m4v|webm)(\?|$)/i.test(urls[0]);
    const container = await graphFetch(`/${accountId}/media`, {
      method: 'POST',
      params: {
        media_type: 'STORIES',
        ...(isVideo ? { video_url: urls[0] } : { image_url: urls[0] }),
        access_token: token,
      },
    });
    creationId = container.id;
    await waitContainerReady(creationId, token, isVideo ? 40000 : 12000);
  } else if ((postType === 'carousel' || postType === 'feed') && urls.length >= 2) {
    const childIds = [];
    for (const imgUrl of urls.slice(0, 10)) {
      const child = await graphFetch(`/${accountId}/media`, {
        method: 'POST',
        params: {
          image_url: imgUrl,
          is_carousel_item: 'true',
          access_token: token,
        },
      });
      await waitContainerReady(child.id, token, 15000);
      childIds.push(child.id);
    }
    const parent = await graphFetch(`/${accountId}/media`, {
      method: 'POST',
      params: {
        media_type: 'CAROUSEL',
        children: childIds.join(','),
        caption,
        access_token: token,
      },
    });
    creationId = parent.id;
    await waitContainerReady(creationId, token, 20000);
  } else {
    const container = await graphFetch(`/${accountId}/media`, {
      method: 'POST',
      params: {
        image_url: urls[0],
        caption,
        access_token: token,
      },
    });
    creationId = container.id;
    await waitContainerReady(creationId, token, 15000);
  }

  let published = null;
  let lastPubErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      published = await graphFetch(`/${accountId}/media_publish`, {
        method: 'POST',
        params: {
          creation_id: creationId,
          access_token: token,
        },
      });
      break;
    } catch (pubErr) {
      lastPubErr = pubErr;
      if (attempt < 3 && /not ready|n[ãa]o est[áa] pronta|aguarde|wait/i.test(pubErr?.message || '')) {
        await new Promise((r) => setTimeout(r, 4000));
        continue;
      }
      throw pubErr;
    }
  }
  if (!published) throw lastPubErr || new Error('Falha ao finalizar publicação no Instagram.');

  let permalink = null;
  try {
    const details = await graphFetch(`/${published.id}`, {
      method: 'GET',
      params: { fields: 'id,permalink', access_token: token },
    });
    permalink = details?.permalink || null;
  } catch {
    // permalink opcional
  }

  return { igMediaId: String(published.id), igPermalink: permalink };
}

const ALLOWED_IMG_PROXY_HOSTS = [
  'supabase.co',
  'mlstatic.com',
  'susercontent.com',
  'shopee.com.br',
  'aem3d.com.br',
  'amaroemateu-murex.vercel.app',
];

function isAllowedImageHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  return ALLOWED_IMG_PROXY_HOSTS.some((dom) => h === dom || h.endsWith(`.${dom}`));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  // Proxy seguro de imagem (apenas CDNs de produto) para o Canvas exportar PNG/Reels sem erro de CORS
  if (req.method === 'GET' && req.query?.img_proxy) {
    try {
      const target = new URL(String(req.query.img_proxy));
      if (!['http:', 'https:'].includes(target.protocol) || !isAllowedImageHost(target.hostname)) {
        return res.status(400).json({ ok: false, error: 'Host de imagem não permitido.' });
      }
      const imgResp = await fetch(target.toString());
      if (!imgResp.ok) {
        return res.status(imgResp.status).end();
      }
      const contentType = imgResp.headers.get('content-type') || 'image/jpeg';
      const arrayBuf = await imgResp.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.status(200).send(Buffer.from(arrayBuf));
    } catch (e) {
      return res.status(500).json({ ok: false, error: e?.message || 'Erro ao carregar imagem.' });
    }
  }

  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Use POST.' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const action = String(body.action || '').trim();

    if (action === 'test_connection') {
      const { igAccountId, igAccessToken } = body;
      if (!igAccountId || !igAccessToken) {
        return res.status(400).json({ ok: false, error: 'Informe o Instagram Account ID e o Access Token.' });
      }
      const info = await graphFetch(`/${String(igAccountId).trim()}`, {
        method: 'GET',
        params: {
          fields: 'id,username,name,followers_count,media_count,profile_picture_url',
          access_token: String(igAccessToken).trim(),
        },
      });
      return res.status(200).json({ ok: true, account: info });
    }

    if (action === 'generate_ai') {
      const { product = {}, postType = 'feed', tone = 'venda_direta', includePrice = false, geminiApiKey = '', customInstructions = '' } = body;
      const apiKey = String(geminiApiKey || process.env.GEMINI_API_KEY || '').trim();

      if (!apiKey) {
        return res.status(200).json({
          ok: true,
          ...buildSmartFallbackCopy({ product, postType, tone, includePrice }),
        });
      }

      const nome = product.titulo || product.nome || product.ft_id || 'Peça 3D';
      const preco = Number(product.preco || 0);
      const precoPix = preco > 0 ? (preco * 0.95).toFixed(2) : '';
      const link = product.url || `https://aem3d.com.br/?produto=${encodeURIComponent(product.ft_id || '')}`;
      const vars = Array.isArray(product.variacoes) ? product.variacoes.map((v) => v.nome).join(', ') : '';

      const isShopeeVideo = postType === 'shopee_video';
      const prompt = isShopeeVideo
        ? `Você é especialista em Shopee Vídeo e vendas orgânicas de impressão 3D no Brasil (loja A&M 3D na Shopee, envio rápido para todo o Brasil).
Crie um kit de vídeo curto vertical (15–22s) para **Shopee Vídeo** (focado em conversão no carrinho laranja + cupom da Shopee Vídeo) para o produto:
- Produto: ${nome} (${product.ft_id || ''})
- Mostrar preço no vídeo?: ${includePrice ? `SIM (em torno de R$ ${preco.toFixed(2)})` : 'NÃO cite valores exatos em R$ — foque no desejo visual e no cupom do carrinho laranja da Shopee Vídeo.'}
- Variações/Cores: ${vars || 'Padrão'}
- Tom de voz: ${tone}
${customInstructions ? `- Instruções extras do lojista: ${customInstructions}` : ''}

Responda EXCLUSIVAMENTE um JSON válido (sem markdown) com as chaves:
{
  "title": "título curto interno (ex: SHOPEE VÍDEO — ...)",
  "caption": "descrição curta e vendedora para Shopee Vídeo (máx 280 caracteres) com gancho forte e CTA para clicar no carrinho laranja e aproveitar cupom da Shopee Vídeo (NÃO mencione Instagram nem link na bio)",
  "hashtags": "6 a 10 hashtags de Shopee Vídeo separadas por espaço (incluindo #shopeevideo #achadinhosshopee #impressao3d)",
  "reels_script": "roteiro passo a passo de 15-22s (0-3s gancho visual imediato na mão, 3-10s detalhes/movimento/cores, 10-16s uso real/presente, 16-20s CTA apontando pro carrinho laranja + cupom)",
  "story_headline": "texto grande de gancho na tela nos 3 primeiros segundos (máx 42 caracteres)",
  "scene1_sub": "subtítulo curto da Cena 1 (máx 55 caracteres)",
  "scene2_text": "frase de benefício/prova de qualidade para a Cena 2 (máx 115 caracteres)",
  "scene3_text": "CTA final para o carrinho laranja da Shopee Vídeo (máx 50 caracteres)",
  "story_cta": "chamada curta pro carrinho laranja Shopee Vídeo"
}`
        : `Você é especialista em marketing para e-commerce de impressão 3D no Brasil (loja A&M 3D, @aem3d_, site aem3d.com.br, envio para todo o Brasil).
Crie um kit de postagem para Instagram em português do Brasil para o produto:
- Produto: ${nome} (${product.ft_id || ''})
- Mostrar preço no post/vídeo?: ${includePrice ? `SIM (R$ ${preco.toFixed(2)} ou Pix R$ ${precoPix})` : 'NÃO! Foco 100% em divulgação, desejo e curiosidade levando o cliente a visitar o site aem3d.com.br — NÃO cite valores em R$.'}
- Variações/Cores: ${vars || 'Padrão'}
- Link direto: ${link}
- Formato desejado: ${postType}
- Tom de voz: ${tone}
${customInstructions ? `- Instruções extras do lojista: ${customInstructions}` : ''}

Responda EXCLUSIVAMENTE um JSON válido (sem markdown) com as chaves:
{
  "title": "título curto interno do post",
  "caption": "legenda envolvente com emojis na medida certa, gancho forte e CTA levando para o site aem3d.com.br",
  "hashtags": "8 a 12 hashtags relevantes separadas por espaço",
  "reels_script": "roteiro passo a passo de 20 segundos (0-3s gancho, 3-10s bastidores 3D, 10-18s peça em uso, 18-22s CTA pro site)",
  "story_headline": "título curto de impacto para a Cena 1 / Capa (máx 45 caracteres)",
  "scene1_sub": "subtítulo curto da Cena 1 (máx 60 caracteres)",
  "scene2_text": "frase envolvente de divulgação para a Cena 2 / Slide 2 do vídeo e carrossel (máx 125 caracteres)",
  "scene3_text": "chamada final antes do botão do site aem3d.com.br na Cena 3 / Slide 3 (máx 55 caracteres)",
  "story_cta": "chamada curta para Story"
}`;

      const textModelCandidates = [
        'gemini-3.5-flash-lite',
        'gemini-flash-lite-latest',
        'gemini-flash-latest',
        'gemini-3.1-flash-lite',
      ];

      try {
        let parsed = null;
        let lastTextErr = '';
        for (const textModel of textModelCandidates) {
          const gemResp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${textModel}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
              },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                  temperature: 0.8,
                  responseMimeType: 'application/json',
                },
              }),
            }
          );

          if (!gemResp.ok) {
            const errJ = await gemResp.json().catch(() => ({}));
            lastTextErr = errJ?.error?.message || `HTTP ${gemResp.status} (${textModel})`;
            continue;
          }
          const gemData = await gemResp.json();
          const rawText = gemData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
          parsed = JSON.parse(cleaned);
          break;
        }

        if (!parsed) {
          throw new Error(lastTextErr || 'Nenhum modelo Gemini respondeu.');
        }

        return res.status(200).json({
          ok: true,
          ...buildSmartFallbackCopy({ product, postType, tone, includePrice }),
          ...parsed,
          source: 'gemini_ai',
        });
      } catch (aiErr) {
        return res.status(200).json({
          ok: true,
          ...buildSmartFallbackCopy({ product, postType, tone, includePrice }),
          aiWarning: `Gemini indisponível (${aiErr.message}); usado gerador inteligente local.`,
        });
      }
    }

    if (action === 'generate_ai_image') {
      const {
        product = {},
        imageUrl = '',
        aspect = '4:5', // '4:5' | '1:1' | '9:16'
        slideRole = 'capa', // 'capa' | 'detalhe' | 'story'
        headline = '',
        subline = '',
        showPrice = false,
        customPrompt = '',
        geminiApiKey = '',
      } = body;

      const apiKey = String(geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return res.status(400).json({
          ok: false,
          error: 'Para gerar imagens de estúdio com IA (Nano Banana / Gemini), cole sua Chave Gemini API na aba "🎯 Tráfego Pago, Feed XML & Pixels" e clique em Salvar.',
        });
      }

      const targetImgUrl = String(imageUrl || product?.fotos?.[0] || '').trim();
      if (!targetImgUrl) {
        return res.status(400).json({ ok: false, error: 'Este produto não possui foto cadastrada para servir de referência à IA.' });
      }

      // Baixa a foto real do produto para enviar como referência multimodal (inlineData)
      let base64Img = '';
      let imgMime = 'image/jpeg';
      try {
        const imgResp = await fetch(targetImgUrl);
        if (!imgResp.ok) throw new Error(`HTTP ${imgResp.status}`);
        imgMime = (imgResp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
        const buf = Buffer.from(await imgResp.arrayBuffer());
        base64Img = buf.toString('base64');
      } catch (e) {
        return res.status(400).json({ ok: false, error: `Não foi possível ler a foto original do produto: ${e.message}` });
      }

      const truncateAtWord = (raw, maxLen) => {
        const clean = String(raw || '').replace(/\s+/g, ' ').trim();
        if (!clean || clean.length <= maxLen) return clean;
        const cut = clean.slice(0, maxLen);
        // Prefere fechar em fim de frase se houver pelo menos 55% do limite preenchido
        const lastSentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
        if (lastSentence >= Math.floor(maxLen * 0.55)) {
          return cut.slice(0, lastSentence + 1).trim();
        }
        const lastSpace = cut.lastIndexOf(' ');
        let out = (lastSpace > 12 ? cut.slice(0, lastSpace) : cut).trim();
        // Remove conectores ou símbolos soltos no final (ex: "Presente +", "Perfeito para")
        out = out.replace(/[\s,+\-–—•:|/]+$/g, '').trim();
        out = out.replace(/\s+(e|de|da|do|das|dos|para|pra|com|em|no|na|nos|nas|o|a|os|as|um|uma)$/i, '').trim();
        out = out.replace(/[\s,+\-–—•:|/]+$/g, '').trim();
        return out;
      };

      const sanitizeVisualCustomPrompt = (raw) => {
        const txt = String(raw || '').trim();
        if (!txt) return '';
        // Remove marcações de tempo de roteiro de Reels (ex: "0-3s:", "3-10s:", "10-18s:", "18-22s:")
        return txt
          .replace(/\b\d+\s*[-–a]\s*\d+\s*s\b\s*:?/gi, '')
          .replace(/\b(?:tela final|gancho forte|cenas r[aá]pidas)\b:?/gi, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 520);
      };

      const nome = product.titulo || product.nome || 'Peça em Impressão 3D';
      const preco = Number(product.preco || 0);
      const pixFmt = preco > 0 ? `R$ ${(preco * 0.95).toFixed(2).replace('.', ',')}` : '';
      const medidas = String(product.medidas || '').trim();
      const displayHeadline = truncateAtWord(headline || nome, 70);
      const displaySub = truncateAtWord(subline || 'Produção própria em impressão 3D • aem3d.com.br', 125);
      const safeCustomPrompt = sanitizeVisualCustomPrompt(customPrompt);
      const isKeychain = /chaveiro/i.test(nome);
      const isKit = /\bkit\b|conjunto|3\s*p[çc]s|2\s*p[çc]s|\+/i.test(nome);

      const scaleRule = medidas
        ? `TAMANHO FÍSICO REAL OBRIGATÓRIO: este produto mede aproximadamente ${medidas}. Respeite rigorosamente essa escala real em relação aos objetos do ambiente (mesa, livro, xícara, plantinha) — NÃO deixe a peça gigante nem minúscula.`
        : 'ESCALA REALISTA OBRIGATÓRIA: mantenha o produto em escala real e proporcional ao ambiente (peça artesanal de mesa/decoração), sem parecer gigante nem minúscula.';

      const singleUnitRule = isKit
        ? 'QUANTIDADE FIEL À FOTO: mantenha EXATAMENTE a mesma quantidade de peças e a mesma proporção entre elas da foto original. PROIBIDO duplicar o kit, repetir peças extras no fundo ou inventar variações/tamanhos diferentes na mesma imagem.'
        : 'EXATAMENTE 1 ÚNICA UNIDADE NA CENA (REGRA CRÍTICA): mostre SOMENTE UMA ÚNICA peça do produto em destaque principal. PROIBIDO duplicar o produto, PROIBIDO colocar 2 ou mais cópias em tamanhos diferentes na mesma foto, PROIBIDO repetir a peça pendurada em bolsa/mochila, na mão de alguém ou desfocada no fundo.';

      const accessoryRule = isKeychain
        ? 'Como o produto é um chaveiro, preserve fielmente a argola/corrente exatamente como está na foto original.'
        : 'PROIBIDO inventar argolas, correntes de chaveiro, bolsas, mochilas ou versões em miniatura — o produto NÃO é chaveiro! NÃO invente pessoas ou mãos segurando a peça (prefira fotografia limpa de produto sobre superfície decorada para manter 100% de precisão na escala).';

      const roleInstructions =
        slideRole === 'detalhe'
          ? 'Mostre esta ÚNICA peça em um ângulo aconchegante de lifestyle/ambiente real minimalista (sobre mesa de madeira clara, aparador ou estante limpa com iluminação natural suave e fundo levemente desfocado — escolha APENAS UM cenário, sem tentar ilustrar múltiplos usos ao mesmo tempo). Adicione um texto editorial limpo levando o cliente a conhecer em "aem3d.com.br".'
          : slideRole === 'story'
            ? 'Crie uma arte vertical 9:16 de Instagram Story cheia de estilo, com esta ÚNICA peça inteira em destaque no centro preenchendo bem o quadro em um cenário realista e luminoso, com tipografia moderna no topo/base e espaço limpo no rodapé para o sticker de link do site "aem3d.com.br".'
            : 'Crie uma arte de capa de post de Instagram (formato 4:5 vertical preenchendo 100% da imagem, SEM bordas brancas e SEM colocar a foto dentro de um quadradinho). Coloque esta ÚNICA peça INTEIRA (sem cortar nenhuma parte!) em um cenário fotográfico realista, limpo e sofisticado que combine com o produto (iluminação de estúdio suave, profundidade de campo elegante).';

      const priceRule =
        showPrice && pixFmt
          ? `Inclua um selo discreto e elegante com o valor "${pixFmt} no Pix (5% OFF)".`
          : 'NÃO coloque nenhum preço nem valor em R$ na imagem — foco 100% em desejo, beleza da peça e curiosidade para visitar o site aem3d.com.br.';

      const promptText = `Você é um diretor de arte sênior de Instagram para a marca brasileira de impressão 3D "A&M 3D" (@aem3d_ | aem3d.com.br).

Use a foto anexa do produto REAL "${nome}" como referência fiel:
- ${singleUnitRule}
- ${scaleRule}
- ${accessoryRule}
- PRESERVE exatamente o formato, as cores, a textura e os detalhes do produto real da foto. NÃO corte nenhuma parte do produto (mostre a peça inteira!) e NÃO invente outra variação/modelo que não está na foto enviada.
- FIDELIDADE MECÂNICA E ESTRUTURAL OBRIGATÓRIA: mantenha o produto exatamente na mesma montagem, proporção e funcionamento da foto original. NÃO invente encaixes diferentes, NÃO faça partes saírem de ângulos impossíveis e NÃO desenhe setinhas apontando para o produto.
- A imagem final deve ser UMA ÚNICA fotografia limpa preenchendo 100% da tela (full-bleed), com estética editorial moderna de alta conversão no Instagram.
- PROIBIDO desenhar miniaturas, tiras de storyboard no rodapé, colagens, múltiplas fotos/quadros, molduras separadas, barra de player de vídeo ou marcações de tempo (como "0-3s", "3-10s", "10-18s", "18-22s"). Renderize SOMENTE UMA cena principal limpa!
- ${roleInstructions}
- Inclua tipografia limpa, bem legível, moderna, em português perfeito e SEM CORTAR nenhuma palavra pela metade:
  • Título principal: "${displayHeadline}"
  • Subtítulo/CTA discreto: "${displaySub}"
  • Rodapé sutil: "aem3d.com.br • @aem3d_"
- ${priceRule}
- Proporção desejada: ${aspect}.
${safeCustomPrompt ? `- Ajuste/correção específica solicitada pelo lojista (obedeça rigorosamente, sem transformar em storyboard ou duplicar o produto): ${safeCustomPrompt}` : ''}`;

      const modelCandidates = [
        'gemini-3.1-flash-image',
        'gemini-3.1-flash-lite-image',
        'gemini-nano-banana-3',
        'gemini-2.5-flash-image',
      ];

      let generatedBase64 = null;
      let generatedMime = 'image/png';
      let lastErrMsg = '';
      let lastStatus = 500;
      let usedModel = '';

      for (const modelName of modelCandidates) {
        try {
          const gemResp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
              },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      { inlineData: { mimeType: imgMime, data: base64Img } },
                      { text: promptText },
                    ],
                  },
                ],
                generationConfig: {
                  responseModalities: ['TEXT', 'IMAGE'],
                },
              }),
            }
          );
          lastStatus = gemResp.status;
          const gemJson = await gemResp.json().catch(() => ({}));
          if (!gemResp.ok) {
            lastErrMsg = gemJson?.error?.message || `HTTP ${gemResp.status} (${modelName})`;
            continue;
          }
          const parts = gemJson?.candidates?.[0]?.content?.parts || [];
          const imgPart = parts.find((p) => p?.inlineData?.data);
          if (imgPart?.inlineData?.data) {
            generatedBase64 = imgPart.inlineData.data;
            generatedMime = imgPart.inlineData.mimeType || 'image/png';
            usedModel = modelName;
            break;
          }
          lastErrMsg = `Modelo ${modelName} não retornou imagem.`;
        } catch (err) {
          lastErrMsg = err?.message || String(err);
        }
      }

      if (!generatedBase64) {
        if (lastStatus === 429 || String(lastErrMsg).toLowerCase().includes('quota')) {
          return res.status(429).json({
            ok: false,
            error:
              'Sua chave Gemini está ativa para textos/roteiros (grátis!), mas o Google bloqueia geração de imagens via API na conta gratuita (cota = 0). Para liberar cenários por IA (~R$ 0,20/imagem), ative o Faturamento (Billing) no Google AI Studio — ou use o botão "⚡ Carrossel Rápido Grátis (Tela Cheia 4:5)" que já funciona sem custo!',
          });
        }
        return res.status(500).json({
          ok: false,
          error: `Não foi possível gerar imagem com IA: ${lastErrMsg || 'tente novamente em alguns instantes.'}`,
        });
      }

      return res.status(200).json({
        ok: true,
        model: usedModel,
        mimeType: generatedMime,
        dataUrl: `data:${generatedMime};base64,${generatedBase64}`,
      });
    }

    if (action === 'generate_meshy_prompt') {
      const {
        product = {},
        userIdea = '',
        cameraStyle = 'orbit_smooth',
        durationSec = 6,
        geminiApiKey = '',
      } = body;

      const nome = product.titulo || product.nome || product.ft_id || '3D printed decorative product';
      const medidas = String(product.medidas || '').trim();
      const corAtiva = product.activeVariation?.nome || '';
      const isKeychain = /chaveiro/i.test(nome);
      const isArticulated = /articulad|flex|fidget|caranguejo|drag[aã]o|polvo/i.test(nome);

      const styleMap = {
        orbit_smooth: 'Slow, silky 180-degree cinematic camera orbit around the single stationary 3D-printed product, keeping the piece sharp and centered',
        macro_zoom: 'Ultra-smooth slow push-in dolly zoom highlighting the crisp matte 3D-printed finish, fine edges, and craftsmanship details',
        lifestyle_warm: 'Warm golden-hour natural window light gently shifting across a minimalist light wood tabletop, subtle shallow depth-of-field bokeh',
        studio_luxury: 'High-end commercial product studio turntable reveal with soft diffused key light, subtle rim highlight, and clean modern backdrop',
      };
      const chosenCam = styleMap[cameraStyle] || styleMap.orbit_smooth;

      const defaultNeg =
        'morphing, melting plastic, distorted geometry, extra copies, duplicate products, changing colors, floating disconnected parts, human hands, random text, gibberish letters, watermark, logo overlay, jerky camera, flicker, low resolution';

      const fallbackResult = {
        prompt_en: `Cinematic vertical 9:16 commercial product video of the exact single 3D-printed item shown in the reference image (${nome}${corAtiva ? `, ${corAtiva} color` : ''}${medidas ? `, true-to-life scale approx. ${medidas}` : ''}). ${chosenCam}. Preserve 100% of the original shape, exact geometry, proportions, and matte PLA colors without morphing or duplicating the object. ${isKeychain ? 'Keep the metal keyring naturally attached and still.' : 'Do not add keychains, rings, hands, or extra copies.'} ${isArticulated ? 'Keep the articulated segments solid and cleanly defined.' : 'Keep the piece completely rigid and solid.'} Clean minimalist warm wood tabletop, soft studio daylight, shallow depth of field, 4K photorealistic commercial footage, smooth continuous motion, no text or watermarks.`,
        negative_prompt_en: defaultNeg,
        scene_summary_pt: `Vídeo vertical 9:16 focado 100% na peça única "${nome}"${corAtiva ? ` (${corAtiva})` : ''} com movimento de câmera fluido, luz natural/estúdio suave e preservação total do formato real da impressão 3D (sem deformar nem duplicar).`,
        meshy_settings_pt: `No Meshy Web (meshy.ai → aba Video / Image-to-Video): suba a foto limpa do produto (ou sua Capa IA da Galeria), escolha proporção 9:16 (Vertical Reels), duração ${durationSec}s, cole o Prompt em inglês acima e clique em Gerar.`,
      };

      const apiKey = String(geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return res.status(200).json({ ok: true, ...fallbackResult });
      }

      const metaPrompt = `You are a world-class commercial product videographer and prompt engineer specializing in Meshy AI Image-to-Video (powered by Veo / Kling / Seedance) for e-commerce 3D-printed products (brand: A&M 3D, Brazil).

Create an ultra-effective Image-to-Video prompt based on:
- Product name: ${nome}
- Active color/variation: ${corAtiva || 'Exact color from reference image'}
- Real physical dimensions: ${medidas || 'Tabletop decorative scale (~10-15 cm)'}
- Is keychain?: ${isKeychain ? 'Yes (keep original keyring)' : 'No (NEVER add keychains or rings)'}
- Is articulated/fidget?: ${isArticulated ? 'Yes (keep solid clean segments)' : 'No (completely solid rigid object)'}
- Desired camera style: ${chosenCam}
- Target video duration: ${durationSec} seconds, vertical 9:16 (Instagram Reels)
- Seller's custom idea (in Portuguese, translate & elevate into cinematic English): ${userIdea.trim() || 'Choose the single most flattering, clean commercial tabletop scene for this product.'}

STRICT RULES for the generated prompt_en:
1. Must be in crisp, natural cinematic ENGLISH (65-115 words), optimized for Image-to-Video fidelity.
2. Explicitly enforce: EXACTLY ONE single unit matching the reference image 100% (no morphing, no melting, no extra copies, no size changes, no invented hands unless the seller explicitly asked for a hand).
3. Describe concrete lighting, surface texture (wood, stone, soft linen, studio backdrop), smooth slow camera motion (e.g. slow dolly-in, gentle arc orbit, soft rack focus), and photorealistic 4K commercial look.
4. Explicitly forbid on-screen text, logos, watermarks, or split screens (we add our own crisp brand outro afterwards).
5. Respect the real physical scale (${medidas || 'realistic tabletop scale'}) relative to subtle background props.

Return ONLY valid JSON (no markdown fences) with these exact keys:
{
  "prompt_en": "the cinematic English prompt ready to paste in Meshy",
  "negative_prompt_en": "concise comma-separated negative prompt in English",
  "scene_summary_pt": "1-2 sentences in Portuguese explaining clearly what the video will show",
  "meshy_settings_pt": "1 concise sentence in Portuguese with recommended Meshy Web settings (Image-to-Video, 9:16, duration, best reference photo)"
}`;

      try {
        const gemResp = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: metaPrompt }] }],
              generationConfig: { temperature: 0.65, responseMimeType: 'application/json' },
            }),
          }
        );
        const gemJson = await gemResp.json().catch(() => ({}));
        if (!gemResp.ok) throw new Error(gemJson?.error?.message || `Gemini HTTP ${gemResp.status}`);
        const rawText = gemJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const cleanJson = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        const parsed = JSON.parse(cleanJson);
        return res.status(200).json({
          ok: true,
          prompt_en: parsed.prompt_en || fallbackResult.prompt_en,
          negative_prompt_en: parsed.negative_prompt_en || fallbackResult.negative_prompt_en,
          scene_summary_pt: parsed.scene_summary_pt || fallbackResult.scene_summary_pt,
          meshy_settings_pt: parsed.meshy_settings_pt || fallbackResult.meshy_settings_pt,
        });
      } catch (aiErr) {
        return res.status(200).json({
          ok: true,
          ...fallbackResult,
          aiWarning: aiErr?.message || 'Fallback local usado',
        });
      }
    }

    // Gera 5 sugestões criativas de cena em português com base na FOTO real + descrição do produto (p/ Foto IA ou Vídeo Meshy)
    if (action === 'suggest_scene_ideas') {
      const {
        product = {},
        imageUrl = '',
        mediaMode = 'image', // 'image' | 'video'
        slideIndex = 1,
        tone = 'venda_direta',
        existingIdeas = [],
        geminiApiKey = '',
      } = body;

      const nome = String(product.titulo || product.nome || product.ft_id || 'Peça 3D').trim();
      const corAtiva = String(product.activeVariation?.nome || '').trim();
      const medidas = String(product.medidas || '').trim();
      const desc = String(product.descricao || '').replace(/\s+/g, ' ').trim().slice(0, 700);
      const isVideo = mediaMode === 'video';
      const slideRoleLabel = isVideo
        ? 'Vídeo Reels Cinematográfico (5–8s)'
        : slideIndex === 1
        ? 'Imagem 1 (Capa principal de alto impacto)'
        : `Imagem ${slideIndex} (cena complementar mostrando uso, ambiente ou detalhe)`;

      const fallbackSuggestions = isVideo
        ? [
            `Câmera girando bem devagar em torno da peça ${nome}${corAtiva ? ` (${corAtiva})` : ''} sobre mesa de madeira clara com luz quente de fim de tarde entrando pela janela.`,
            `Aproximação lenta (zoom macro) destacando o acabamento fino da impressão 3D e os detalhes exclusivos de ${nome}, com fundo suave desfocado.`,
            `Cena aconchegante de estante decorada e iluminada com luz indireta destacando ${nome} como peça central do ambiente.`,
            `Revelação elegante em estúdio minimalista com luz lateral suave valorizando o relevo e a silhueta de ${nome}.`,
            `Ambiente real de uso cotidiano mostrando ${nome} integrado a uma mesa organizada e moderna, movimento de câmera fluido e contínuo.`,
          ]
        : [
            `${nome}${corAtiva ? ` na cor ${corAtiva}` : ''} em destaque sobre mesa de madeira clara com luz natural suave da manhã e plantas desfocadas ao fundo.`,
            `Close sofisticado valorizando o acabamento impecável da impressão 3D de ${nome} sobre superfície de pedra clara minimalista.`,
            `Ambiente acolhedor de sala ou escritório moderno mostrando ${nome} decorando o espaço com iluminação quente de fim de tarde.`,
            `Composição clean estilo revista de decoração destacando ${nome} como sugestão criativa e memorável de presente.`,
            `Cenário de estúdio contemporâneo com fundo neutro suave, luz lateral elegante e foco total na peça única ${nome}.`,
          ];

      const apiKey = String(geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return res.status(200).json({ ok: true, suggestions: fallbackSuggestions });
      }

      // Opcionalmente baixa a foto real para Gemini enxergar a peça antes de sugerir as cenas!
      let inlineImgPart = null;
      if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
        try {
          const parsedUrl = new URL(imageUrl);
          if (isAllowedImageHost(parsedUrl.hostname)) {
            const imgResp = await fetch(imageUrl);
            if (imgResp.ok) {
              const mime = (imgResp.headers.get('content-type') || 'image/jpeg').split(';')[0];
              if (['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
                const buf = Buffer.from(await imgResp.arrayBuffer());
                if (buf.length > 0 && buf.length < 4 * 1024 * 1024) {
                  inlineImgPart = {
                    inlineData: {
                      mimeType: mime,
                      data: buf.toString('base64'),
                    },
                  };
                }
              }
            }
          }
        } catch {
          // Segue apenas com texto se a imagem falhar
        }
      }

      const avoidBlock =
        Array.isArray(existingIdeas) && existingIdeas.length > 0
          ? `\n- EVITE repetir ideias já sugeridas antes: ${existingIdeas.slice(0, 6).join(' | ')}`
          : '';

      const promptText = `Você é diretor criativo de fotografia e vídeo para e-commerce de impressão 3D (A&M 3D, Brasil).
Analise ${inlineImgPart ? 'a FOTO REAL anexada e ' : ''}as informações do produto abaixo e crie EXATAMENTE 5 sugestões DIFERENTES, criativas e super concretas de cena em português do Brasil para o lojista escolher.

Dados do produto:
- Produto: ${nome}
- Cor/variação ativa: ${corAtiva || 'conforme foto'}
- Medidas reais: ${medidas || 'proporção realista de mesa/decoração'}
- Descrição do produto no site: ${desc || 'Peça exclusiva produzida em impressão 3D pela A&M 3D'}
- Objetivo desta cena: ${slideRoleLabel}
- Tom da campanha: ${tone}${avoidBlock}

Regras obrigatórias:
1. Cada sugestão deve ter 1 a 2 frases curtas (100 a 190 caracteres), prontas para o usuário usar direto ou editar facilmente.
2. As 5 sugestões precisam variar bastante entre si (ex.: 1 lifestyle luz natural, 1 close/detalhe do acabamento, 1 uso real do produto de acordo com a função descrita, 1 clima presente/aconchego, 1 estúdio moderno).
3. ${isVideo ? 'Descreva também o movimento de câmera suave (ex.: giro lento, aproximação suave, fumaça ou brilho sutil se fizer sentido com a peça) adequado para vídeo vertical.' : 'Foque em enquadramento fotográfico lindo, superfície, iluminação e ambiente coerente com a função real da peça — sem textos sobre a foto e mantendo sempre 1 única unidade fiel à foto.'}
4. Responda EXCLUSIVAMENTE um JSON válido no formato:
{
  "suggestions": ["ideia 1", "ideia 2", "ideia 3", "ideia 4", "ideia 5"]
}`;

      const parts = inlineImgPart ? [inlineImgPart, { text: promptText }] : [{ text: promptText }];
      const modelCandidates = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest'];

      try {
        let parsed = null;
        let lastErr = '';
        for (const m of modelCandidates) {
          const gemResp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
              body: JSON.stringify({
                contents: [{ parts }],
                generationConfig: { temperature: 0.9, responseMimeType: 'application/json' },
              }),
            }
          );
          const gemJson = await gemResp.json().catch(() => ({}));
          if (!gemResp.ok) {
            lastErr = gemJson?.error?.message || `HTTP ${gemResp.status}`;
            continue;
          }
          const rawText = gemJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const clean = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
          parsed = JSON.parse(clean);
          break;
        }
        const list = Array.isArray(parsed?.suggestions)
          ? parsed.suggestions.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 5)
          : [];
        if (list.length === 0) throw new Error(lastErr || 'Sem sugestões retornadas.');
        return res.status(200).json({ ok: true, suggestions: list });
      } catch (aiErr) {
        return res.status(200).json({
          ok: true,
          suggestions: fallbackSuggestions,
          aiWarning: aiErr?.message || 'Fallback local usado',
        });
      }
    }

    if (action === 'publish_now') {
      const { postId, igAccountId, igAccessToken, postType, caption, hashtags, mediaUrls } = body;
      const fullCaption = [caption, hashtags].filter(Boolean).join('\n\n').trim();
      const result = await publishToInstagram({
        igAccountId,
        igAccessToken,
        postType,
        caption: fullCaption,
        mediaUrls,
      });

      // Se veio postId, marca como publicado no Supabase
      if (postId) {
        const supaUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').replace(/\/$/, '');
        const supaKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
        if (supaUrl && supaKey) {
          await fetch(`${supaUrl}/rest/v1/rpc/sync_mark_marketing_post_status`, {
            method: 'POST',
            headers: {
              apikey: supaKey,
              Authorization: `Bearer ${supaKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              p_post_id: postId,
              p_status: 'published',
              p_ig_media_id: result.igMediaId,
              p_ig_permalink: result.igPermalink,
              p_error: null,
            }),
          }).catch(() => {});
        }
      }

      return res.status(200).json({ ok: true, ...result });
    }

    return res.status(400).json({ ok: false, error: `Ação desconhecida: ${action}` });
  } catch (err) {
    console.error('[instagram-publish] Erro:', err);
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
}
