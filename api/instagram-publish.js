// ============================================================================
// PUBLICADOR INSTAGRAM GRAPH API v21.0 + GERADOR DE CONTEÚDO IA (AM3D)
// Ações suportadas via POST /api/instagram-publish:
//   - test_connection : valida IG Account ID + Access Token e retorna @username/seguidores
//   - publish_now     : publica Feed (foto), Carrossel (2-10 fotos) ou Reels (vídeo) no Instagram
//   - generate_ai     : gera legenda, roteiro de Reels, hashtags e texto de Story via Gemini
// ============================================================================

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';

function buildSmartFallbackCopy({ product = {}, postType = 'feed', tone = 'venda_direta' }) {
  const nome = product.titulo || product.nome || product.ft_id || 'Peça Exclusiva em Impressão 3D';
  const preco = Number(product.preco || 0);
  const precoPix = preco > 0 ? (preco * 0.95).toFixed(2).replace('.', ',') : null;
  const precoFmt = preco > 0 ? preco.toFixed(2).replace('.', ',') : null;
  const link = product.url || `https://aem3d.com.br/?produto=${encodeURIComponent(product.ft_id || '')}`;
  const vars = Array.isArray(product.variacoes) && product.variacoes.length > 0
    ? product.variacoes.map((v) => v.nome).filter(Boolean).join(', ')
    : '';

  const hooks = {
    venda_direta: `✨ Acabou de sair da impressora e já está disponível pronta-entrega: ${nome}!`,
    presente_emocional: `🎁 Procurando um presente criativo e diferente de tudo que tem nas lojas? Conheça ${nome}!`,
    bastidores_3d: `🖨️ Você já viu como nasce uma peça em impressão 3D de alta precisão? Olha o acabamento de ${nome}!`,
  };

  const hook = hooks[tone] || hooks.venda_direta;
  const precoBloco = precoFmt
    ? `\n💰 R$ ${precoFmt} (ou R$ ${precoPix} com 5% OFF no Pix!)`
    : '';
  const varBloco = vars ? `\n🎨 Cores/variações disponíveis: ${vars}` : '';

  const caption = `${hook}

Produzida camada por camada com acabamento impecável aqui na A&M 3D.${varBloco}${precoBloco}
📦 Estoque pronto e envio para todo o Brasil!

👉 Garanta o seu direto no site (link na bio) ou chame no WhatsApp:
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
• Texto na tela: "${precoFmt ? `A partir de R$ ${precoPix} no Pix 🔥` : 'Pronta entrega para todo o Brasil 📦'}"

[18–23s • CHAMADA PARA AÇÃO]
• Cena: Sorriso/entrega ou destaque final da peça.
• Texto na tela: "Link na bio 👉 aem3d.com.br ou comente EU QUERO!"`;

  return {
    title: `${postType.toUpperCase()} — ${nome}`,
    caption,
    hashtags,
    reels_script,
    story_headline: nome,
    story_cta: precoPix ? `R$ ${precoPix} no Pix (5% OFF) • Link aqui 👇` : 'Pronta entrega em aem3d.com.br 👇',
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
  while (Date.now() - started < maxWaitMs) {
    const st = await graphFetch(`/${containerId}`, {
      method: 'GET',
      params: { fields: 'status_code,status', access_token: accessToken },
    });
    if (st.status_code === 'FINISHED' || !st.status_code) return true;
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') {
      throw new Error(`Instagram rejeitou a mídia (${st.status_code}): ${st.status || 'verifique formato/URL pública da imagem ou vídeo'}`);
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  return true;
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
    const container = await graphFetch(`/${accountId}/media`, {
      method: 'POST',
      params: {
        media_type: 'REELS',
        video_url: urls[0],
        caption,
        share_to_feed: 'true',
        access_token: token,
      },
    });
    creationId = container.id;
    await waitContainerReady(creationId, token, 25000);
  } else if (postType === 'carousel' && urls.length >= 2) {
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
    await waitContainerReady(creationId, token, 15000);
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
    await waitContainerReady(creationId, token, 12000);
  }

  const published = await graphFetch(`/${accountId}/media_publish`, {
    method: 'POST',
    params: {
      creation_id: creationId,
      access_token: token,
    },
  });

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
      const { product = {}, postType = 'feed', tone = 'venda_direta', geminiApiKey = '', customInstructions = '' } = body;
      const apiKey = String(geminiApiKey || process.env.GEMINI_API_KEY || '').trim();

      if (!apiKey) {
        return res.status(200).json({
          ok: true,
          ...buildSmartFallbackCopy({ product, postType, tone }),
        });
      }

      const nome = product.titulo || product.nome || product.ft_id || 'Peça 3D';
      const preco = Number(product.preco || 0);
      const precoPix = preco > 0 ? (preco * 0.95).toFixed(2) : '';
      const link = product.url || `https://aem3d.com.br/?produto=${encodeURIComponent(product.ft_id || '')}`;
      const vars = Array.isArray(product.variacoes) ? product.variacoes.map((v) => v.nome).join(', ') : '';

      const prompt = `Você é especialista em marketing para e-commerce de impressão 3D no Brasil (loja A&M 3D, @aem3d_, site aem3d.com.br, 5% OFF no Pix, envio para todo o Brasil).
Crie um kit de postagem para Instagram em português do Brasil para o produto:
- Produto: ${nome} (${product.ft_id || ''})
- Preço: ${preco > 0 ? `R$ ${preco.toFixed(2)} (Pix: R$ ${precoPix})` : 'Sob consulta'}
- Estoque disponível: ${product.estoque || 'Pronta entrega'}
- Variações/Cores: ${vars || 'Padrão'}
- Link direto: ${link}
- Formato desejado: ${postType}
- Tom de voz: ${tone}
${customInstructions ? `- Instruções extras do lojista: ${customInstructions}` : ''}

Responda EXCLUSIVAMENTE um JSON válido (sem markdown) com as chaves:
{
  "title": "título curto interno do post",
  "caption": "legenda persuasiva com emojis na medida certa, gancho forte nas 2 primeiras linhas e CTA claro para o link na bio/site aem3d.com.br",
  "hashtags": "8 a 12 hashtags relevantes separadas por espaço",
  "reels_script": "roteiro passo a passo de 20 segundos (0-3s gancho, 3-10s bastidores impressão 3D, 10-18s peça em uso, 18-22s CTA)",
  "story_headline": "frase curta de impacto (máx 45 caracteres) para arte do Story",
  "story_cta": "chamada curta de preço/oferta para colocar na arte do Story"
}`;

      try {
        const gemResp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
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
          throw new Error(`Gemini HTTP ${gemResp.status}`);
        }
        const gemData = await gemResp.json();
        const rawText = gemData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(cleaned);

        return res.status(200).json({
          ok: true,
          ...buildSmartFallbackCopy({ product, postType, tone }),
          ...parsed,
          source: 'gemini_ai',
        });
      } catch (aiErr) {
        return res.status(200).json({
          ok: true,
          ...buildSmartFallbackCopy({ product, postType, tone }),
          aiWarning: `Gemini indisponível (${aiErr.message}); usado gerador inteligente local.`,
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
