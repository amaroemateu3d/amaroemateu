import crypto from 'crypto';

// ============================================================================
// GERADOR & EDITOR DE ANÚNCIOS COM IA (MERCADO LIVRE, SHOPEE & SITE OFICIAL — AM3D)
// Ações suportadas via POST /api/listing-generator:
//   - generate_marketplace_photo : cria foto 1:1 (Capa Fundo Branco ML, Ambientada, Close, Presente) via Gemini Image / Nano Banana
//   - recolor_marketplace_photo  : clona 1 foto pronta mantendo 100% do cenário/ângulo/luz e trocando APENAS a cor da peça p/ nova variação!
//   - suggest_photo_scenes       : gera 5 sugestões rotativas de cena de marketplace com base na foto + FT
//   - generate_listing_copy      : gera 3 títulos ML (<=60), 2 títulos Shopee (<=120), título Site, descrição e ficha técnica
//   - predict_ml_category        : consulta o Preditor Oficial do ML + verifica suporte a variação de cor + atributos obrigatórios
//   - get_ml_category_meta       : consulta caminho, suporte a variação de cor e atributos obrigatórios de uma categoria específica
//   - publish_ml_item            : cria anúncio no Mercado Livre (simples OU Família multi-cor no modelo user_product_seller) + vincula na FT
//   - apply_ml_discount          : aplica PRICE_DISCOUNT em MLBs recém-criados
//   - fetch_ml_item_details      : lê fotos, título, descrição, atributos, vendas e trava de título de 1 ou mais MLBs ao vivo
//   - update_ml_item             : edita ao vivo fotos, descrição, título (se liberado) e atributos em 1 ou mais MLBs
//   - fetch_shopee_item_details  : lê fotos (image_id + url), título, descrição e variações de itens na Shopee ao vivo
//   - update_shopee_item         : sobe novas fotos (media_space/upload_image) e edita fotos, título e descrição na Shopee ao vivo
// ============================================================================

const ALLOWED_IMG_HOSTS = [
  'supabase.co',
  'mlstatic.com',
  'susercontent.com',
  'shopee.com.br',
  'aem3d.com.br',
  'amaroemateu-murex.vercel.app',
  'amaroemateu.vercel.app',
];

function isAllowedHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  return ALLOWED_IMG_HOSTS.some((dom) => h === dom || h.endsWith(`.${dom}`));
}

async function resolveInlineImagePart({ imageUrl, imageDataUrl }) {
  if (imageDataUrl && /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(imageDataUrl)) {
    const m = imageDataUrl.match(/^data:(image\/[a-z0-9+.-]+);base64,(.+)$/i);
    if (m) {
      return {
        mimeType: m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase(),
        data: m[2],
      };
    }
  }
  if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
    const u = new URL(imageUrl);
    if (!isAllowedHost(u.hostname)) {
      throw new Error('Domínio da foto de referência não permitido.');
    }
    const r = await fetch(imageUrl);
    if (!r.ok) throw new Error(`HTTP ${r.status} ao carregar foto de referência.`);
    const mime = (r.headers.get('content-type') || 'image/jpeg').split(';')[0].toLowerCase();
    const buf = Buffer.from(await r.arrayBuffer());
    return {
      mimeType: ['image/jpeg', 'image/png', 'image/webp'].includes(mime) ? mime : 'image/jpeg',
      data: buf.toString('base64'),
    };
  }
  return null;
}

function clampTitle(str, maxLen) {
  const clean = String(str || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const sp = cut.lastIndexOf(' ');
  return (sp > Math.floor(maxLen * 0.6) ? cut.slice(0, sp) : cut).replace(/[\s\-–—,+:|/]+$/, '').trim();
}

function formatColorName(raw) {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean
    .split(' ')
    .map((w) => (w.length <= 2 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ')
    .replace(/^./, (c) => c.toUpperCase());
}

async function tryApplyMlPriceDiscount(itemId, dealPrice, mlHeaders = {}) {
  const cleanDeal = Number(Number(dealPrice || 0).toFixed(2));
  if (!itemId || cleanDeal <= 0) {
    return { applied: false, reason: 'Preço promocional inválido.' };
  }
  try {
    const now = new Date();
    const start = new Date(now.getTime() + 60 * 1000);
    const finish = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const fmtIso = (d) => d.toISOString().slice(0, 19);

    const postResp = await fetch(
      `https://api.mercadolibre.com/seller-promotions/items/${encodeURIComponent(itemId)}?app_version=v2`,
      {
        method: 'POST',
        headers: mlHeaders,
        body: JSON.stringify({
          promotion_type: 'PRICE_DISCOUNT',
          deal_price: cleanDeal,
          start_date: fmtIso(start),
          finish_date: fmtIso(finish),
        }),
      }
    );
    const postData = await postResp.json().catch(() => ({}));
    if (postResp.ok) {
      return { applied: true, dealPrice: cleanDeal, raw: postData };
    }
    const reason =
      postData?.message ||
      (Array.isArray(postData?.cause) ? postData.cause.map((c) => c.message || c.code).join(' | ') : '') ||
      `HTTP ${postResp.status}`;
    return { applied: false, reason };
  } catch (err) {
    return { applied: false, reason: err?.message || String(err) };
  }
}

async function fetchMlCategoryMeta(categoryId, mlHeaders = {}) {
  const cid = String(categoryId || '').trim();
  if (!cid) return null;
  try {
    const [catResp, attrResp] = await Promise.all([
      fetch(`https://api.mercadolibre.com/categories/${encodeURIComponent(cid)}`, { headers: mlHeaders }),
      fetch(`https://api.mercadolibre.com/categories/${encodeURIComponent(cid)}/attributes`, { headers: mlHeaders }),
    ]);
    const catInfo = catResp.ok ? await catResp.json().catch(() => ({})) : {};
    const attrList = attrResp.ok ? await attrResp.json().catch(() => []) : [];
    const safeAttrs = Array.isArray(attrList) ? attrList : [];

    const path = Array.isArray(catInfo.path_from_root)
      ? catInfo.path_from_root.map((p) => p.name).join(' > ')
      : '';

    const variationColorAttr = safeAttrs.find(
      (a) =>
        (a?.id === 'COLOR' || a?.id === 'MAIN_COLOR') &&
        (a?.tags?.allow_variations === true || a?.tags?.variation_attribute === true)
    );
    const variationAttrs = safeAttrs
      .filter((a) => a?.tags?.allow_variations === true || a?.tags?.variation_attribute === true)
      .map((a) => ({ id: a.id, name: a.name }));

    const requiredAttributes = safeAttrs
      .filter((a) => a?.tags?.required || a?.tags?.catalog_required || a?.tags?.new_required)
      .filter(
        (a) =>
          ![
            'GTIN',
            'ITEM_CONDITION',
            'SELLER_PACKAGE_HEIGHT',
            'SELLER_PACKAGE_WIDTH',
            'SELLER_PACKAGE_LENGTH',
            'SELLER_PACKAGE_WEIGHT',
          ].includes(a.id)
      )
      .slice(0, 14)
      .map((a) => ({
        id: a.id,
        name: a.name,
        value_type: a.value_type,
        values: Array.isArray(a.values) ? a.values.slice(0, 15).map((v) => ({ id: v.id, name: v.name })) : [],
      }));

    return {
      category_id: cid,
      category_name: catInfo.name || cid,
      path,
      allowsColorVariation: Boolean(variationColorAttr),
      colorAttrId: variationColorAttr?.id || '',
      hasMainColorAttr: safeAttrs.some((a) => a?.id === 'MAIN_COLOR'),
      variationAttrs,
      requiredAttributes,
    };
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Use POST.' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const action = String(body.action || '').trim();

    // =========================================================================
    // 1. GERAR FOTO DE MARKETPLACE 1:1 VIA IA (NANO BANANA / GEMINI IMAGE)
    // =========================================================================
    if (action === 'generate_marketplace_photo') {
      const {
        product = {},
        imageUrl = '',
        imageDataUrl = '',
        photoMode = 'white_bg', // 'white_bg' | 'lifestyle' | 'detail' | 'gift'
        customPrompt = '',
        geminiApiKey = '',
      } = body;

      const apiKey = String(geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return res.status(400).json({
          ok: false,
          error: 'Chave Gemini API não configurada. Cole sua chave em Marketing & Insta IA → Tráfego & Conexão.',
        });
      }

      const imgPart = await resolveInlineImagePart({ imageUrl, imageDataUrl });
      if (!imgPart) {
        return res.status(400).json({ ok: false, error: 'Envie ou selecione uma foto real do produto primeiro.' });
      }

      const nome = String(product.nome || product.titulo || 'Peça em Impressão 3D').trim();
      const medidas = String(product.medidas || '').trim();
      const material = String(product.material || 'PLA Premium').trim();
      const isKeychain = /chaveiro/i.test(nome);
      const isKit = /\bkit\b|conjunto|\+|2x|3x|4x|5x|10x/i.test(nome);

      const scaleRule = medidas
        ? `TAMANHO FÍSICO REAL OBRIGATÓRIO: este produto mede aproximadamente ${medidas}. Respeite fielmente essa proporção real em relação aos objetos do cenário.`
        : 'Mantenha proporção realista de peça artesanal em impressão 3D.';

      const unitRule = isKit
        ? 'Mantenha EXATAMENTE a mesma quantidade de peças do kit da foto original, sem duplicar nem inventar peças extras.'
        : 'MOSTRE EXATAMENTE 1 ÚNICA UNIDADE do produto. PROIBIDO duplicar a peça ou inventar cópias extras no fundo.';

      const accessoryRule = isKeychain
        ? 'Preserve a argola/corrente de chaveiro exatamente como na foto original.'
        : 'PROIBIDO inventar argolas de chaveiro, mãos humanas, bolsas ou itens extras não presentes na foto.';

      let modePrompt = '';
      if (photoMode === 'white_bg') {
        modePrompt = `OBJETIVO: FOTO CAPA OFICIAL DE MARKETPLACE (MERCADO LIVRE / SHOPEE) COM FUNDO BRANCO PURO (#FFFFFF).
- Coloque este produto INTEIRO centralizado ocupando cerca de 80% do quadro quadrado (1:1), sem cortar nenhuma ponta.
- Fundo 100% BRANCO PURO uniforme (#FFFFFF), iluminação profissional de estúdio softbox limpa, sombra de contato natural MUITO suave e realista apenas na base do produto para dar profundidade.
- Remova completamente qualquer mesa, parede, fundo bagunçado, marcas, poeira ou textos que existiam na foto do celular.
- PROIBIDO adicionar qualquer texto, selo, logo, borda, ícone ou objeto decorativo — APENAS o produto impecável no fundo branco puro!`;
      } else if (photoMode === 'detail') {
        modePrompt = `OBJETIVO: FOTO CLOSE / DETALHE MACRO DE ESTÚDIO PARA MARKETPLACE (1:1).
- Fotografia comercial aproximada destacando o acabamento fino, textura suave e qualidade da impressão 3D (${material}) desta peça.
- Superfície clean (madeira clara ou pedra neutra fosca), iluminação lateral suave que valoriza o relevo, fundo suavemente desfocado (bokeh).
- PROIBIDO adicionar qualquer texto, selo, seta ou marca d'água.`;
      } else if (photoMode === 'gift') {
        modePrompt = `OBJETIVO: FOTO LIFESTYLE DE PRESENTE / AMBIENTE ACONCHEGANTE PARA MARKETPLACE (1:1).
- Mostre esta peça inteira em um ambiente acolhedor e elegante de casa ou escritório (luz natural dourada suave, estante ou mesa limpa, decoração minimalista discreta).
- PROIBIDO adicionar qualquer texto, selo, logo ou marca d'água.`;
      } else {
        modePrompt = `OBJETIVO: FOTO AMBIENTADA / LIFESTYLE PROFISSIONAL PARA MARKETPLACE (1:1).
- Coloque esta peça inteira em um cenário real bonito e coerente com a função do produto (mesa de madeira clara, aparador moderno ou estante organizada, iluminação natural de estúdio, profundidade de campo elegante).
- PROIBIDO adicionar qualquer texto, selo, logo, preço ou marca d'água.`;
      }

      const promptText = `Você é fotógrafo comercial sênior de e-commerce (Mercado Livre, Shopee e loja própria) para a marca brasileira A&M 3D.
Transforme a foto real anexada do produto "${nome}" em uma fotografia comercial profissional 1:1 (quadrada) de altíssima conversão.

REGRAS INVIOLÁVEIS:
- FIDELIDADE 100% AO PRODUTO REAL: preserve rigorosamente o formato exato, cores, proporções, encaixes e detalhes da peça na foto original. NÃO deforme, NÃO redesenhe o produto, NÃO altere cores nem adicione partes inexistentes.
- ${unitRule}
- ${scaleRule}
- ${accessoryRule}
- ${modePrompt}
- PROIBIDO texto sobre a imagem, PROIBIDO molduras, colagens ou múltiplas fotos. Entregue SOMENTE UMA fotografia comercial limpa 1:1.
${customPrompt ? `- Instrução específica do lojista (obedeça fielmente mantendo a peça 100% fiel): ${String(customPrompt).trim().slice(0, 480)}` : ''}`;

      const modelCandidates = [
        'gemini-3.1-flash-image',
        'gemini-3.1-flash-lite-image',
        'gemini-nano-banana-3',
        'gemini-2.5-flash-image',
      ];

      let generatedBase64 = null;
      let generatedMime = 'image/png';
      let usedModel = '';
      let lastErr = '';

      for (const modelName of modelCandidates) {
        try {
          const gemResp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      { inlineData: imgPart },
                      { text: promptText },
                    ],
                  },
                ],
                generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
              }),
            }
          );
          const gemJson = await gemResp.json().catch(() => ({}));
          if (!gemResp.ok) {
            lastErr = gemJson?.error?.message || `HTTP ${gemResp.status} (${modelName})`;
            continue;
          }
          const parts = gemJson?.candidates?.[0]?.content?.parts || [];
          const foundImg = parts.find((p) => p?.inlineData?.data);
          if (foundImg?.inlineData?.data) {
            generatedBase64 = foundImg.inlineData.data;
            generatedMime = foundImg.inlineData.mimeType || 'image/png';
            usedModel = modelName;
            break;
          }
          lastErr = `Modelo ${modelName} não retornou imagem.`;
        } catch (err) {
          lastErr = err?.message || String(err);
        }
      }

      if (!generatedBase64) {
        return res.status(502).json({
          ok: false,
          error: `Não foi possível gerar a foto IA: ${lastErr || 'tente novamente em instantes.'}`,
        });
      }

      return res.status(200).json({
        ok: true,
        model: usedModel,
        dataUrl: `data:${generatedMime};base64,${generatedBase64}`,
      });
    }

    // =========================================================================
    // 1B. CLONAR FOTO PRONTA PARA NOVA VARIAÇÃO DE COR (MESMO CENÁRIO, SÓ TROCA A COR!)
    // =========================================================================
    if (action === 'recolor_marketplace_photo') {
      const {
        product = {},
        sceneImageUrl = '',
        sceneImageDataUrl = '',
        variantImageUrl = '',
        variantImageDataUrl = '',
        newColorName = '',
        photoMode = 'lifestyle',
        geminiApiKey = '',
      } = body;

      const apiKey = String(geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return res.status(400).json({
          ok: false,
          error: 'Chave Gemini API não configurada. Cole sua chave em Marketing & Insta IA → Tráfego & Conexão.',
        });
      }

      const scenePart = await resolveInlineImagePart({ imageUrl: sceneImageUrl, imageDataUrl: sceneImageDataUrl });
      if (!scenePart) {
        return res.status(400).json({ ok: false, error: 'Foto base do cenário não informada.' });
      }

      let variantPart = null;
      if (variantImageUrl || variantImageDataUrl) {
        variantPart = await resolveInlineImagePart({ imageUrl: variantImageUrl, imageDataUrl: variantImageDataUrl });
      }

      const nome = String(product.nome || 'Peça em Impressão 3D').trim();
      const targetColor = String(newColorName || '').trim();
      if (!targetColor && !variantPart) {
        return res.status(400).json({ ok: false, error: 'Informe o nome da nova cor ou envie uma foto real da nova variação.' });
      }

      const bgLockRule =
        photoMode === 'white_bg'
          ? 'Mantenha o fundo 100% BRANCO PURO (#FFFFFF) uniforme de estúdio e a sombra suave exatamente na mesma posição da IMAGEM 1.'
          : 'Mantenha 100% IDÊNTICO todo o cenário, mesa, parede, objetos decorativos, iluminação, profundidade de campo, ângulo de câmera e enquadramento da IMAGEM 1.';

      const colorTransferPrompt = variantPart
        ? `Você é retocador e fotógrafo comercial sênior de e-commerce para a marca A&M 3D.
Você recebeu DUAS imagens do mesmo modelo de produto ("${nome}"):
- IMAGEM 1 (primeira foto anexada): foto comercial pronta em cenário/estúdio que deve ser preservada como molde.
- IMAGEM 2 (segunda foto anexada): foto real da NOVA VARIAÇÃO DE COR${targetColor ? ` ("${targetColor}")` : ''}.

TAREFA OBRIGATÓRIA — TROCA CIRÚRGICA APENAS DA COR DO PRODUTO:
1. ${bgLockRule}
2. Preserve EXATAMENTE o formato, pose, posição, escala e textura 3D da peça da IMAGEM 1 — NÃO mude o ângulo, NÃO mova a peça, NÃO altere o cenário nem adicione/remova objetos.
3. Substitua APENAS a cor/paleta/acabamento do produto principal da IMAGEM 1 para ficar 100% fiel às cores e detalhes reais da variação mostrada na IMAGEM 2${targetColor ? ` (variação: ${targetColor})` : ''}, mantendo olhos, encaixes e detalhes preservados naturalmente.
4. PROIBIDO adicionar qualquer texto, selo, borda, logo ou marca d'água. Entregue SOMENTE UMA fotografia quadrada 1:1 limpa e idêntica em composição à IMAGEM 1.`
        : `Você é retocador e fotógrafo comercial sênior de e-commerce para a marca A&M 3D.
A imagem anexada é uma foto comercial pronta do produto "${nome}".

TAREFA OBRIGATÓRIA — TROCA CIRÚRGICA APENAS DA COR DO PRODUTO:
1. ${bgLockRule}
2. Preserve EXATAMENTE o formato, pose, posição, escala e textura 3D da peça — NÃO mude o ângulo, NÃO mova a peça, NÃO altere o cenário nem adicione/remova objetos.
3. Altere APENAS a cor principal do produto para: "${targetColor}", mantendo aparência realista de filamento PLA 3D com iluminação e sombras naturais idênticas às da foto original. Preserve detalhes secundários como olhinhos ou acessórios intactos.
4. PROIBIDO adicionar qualquer texto, selo, borda, logo ou marca d'água. Entregue SOMENTE UMA fotografia quadrada 1:1 limpa.`;

      const requestParts = variantPart
        ? [{ inlineData: scenePart }, { inlineData: variantPart }, { text: colorTransferPrompt }]
        : [{ inlineData: scenePart }, { text: colorTransferPrompt }];

      const modelCandidates = [
        'gemini-3.1-flash-image',
        'gemini-3.1-flash-lite-image',
        'gemini-nano-banana-3',
        'gemini-2.5-flash-image',
      ];

      let generatedBase64 = null;
      let generatedMime = 'image/png';
      let usedModel = '';
      let lastErr = '';

      for (const modelName of modelCandidates) {
        try {
          const gemResp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
              body: JSON.stringify({
                contents: [{ parts: requestParts }],
                generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
              }),
            }
          );
          const gemJson = await gemResp.json().catch(() => ({}));
          if (!gemResp.ok) {
            lastErr = gemJson?.error?.message || `HTTP ${gemResp.status} (${modelName})`;
            continue;
          }
          const parts = gemJson?.candidates?.[0]?.content?.parts || [];
          const foundImg = parts.find((p) => p?.inlineData?.data);
          if (foundImg?.inlineData?.data) {
            generatedBase64 = foundImg.inlineData.data;
            generatedMime = foundImg.inlineData.mimeType || 'image/png';
            usedModel = modelName;
            break;
          }
          lastErr = `Modelo ${modelName} não retornou imagem.`;
        } catch (err) {
          lastErr = err?.message || String(err);
        }
      }

      if (!generatedBase64) {
        return res.status(502).json({
          ok: false,
          error: `Não foi possível clonar a foto na nova cor: ${lastErr || 'tente novamente em instantes.'}`,
        });
      }

      return res.status(200).json({
        ok: true,
        model: usedModel,
        dataUrl: `data:${generatedMime};base64,${generatedBase64}`,
      });
    }

    // =========================================================================
    // 2. SUGESTÕES ROTATIVAS DE CENA PARA FOTOS DE MARKETPLACE (5 IDEIAS)
    // =========================================================================
    if (action === 'suggest_photo_scenes') {
      const {
        product = {},
        imageUrl = '',
        imageDataUrl = '',
        photoMode = 'lifestyle',
        existingIdeas = [],
        geminiApiKey = '',
      } = body;

      const nome = String(product.nome || product.titulo || 'Peça 3D').trim();
      const medidas = String(product.medidas || '').trim();
      const desc = String(product.descricao || '').trim().slice(0, 600);

      const fallback = [
        `${nome} sobre mesa de madeira clara com luz natural suave da manhã e fundo minimalista levemente desfocado.`,
        `Close comercial destacando o acabamento preciso da impressão 3D de ${nome} sobre superfície de pedra clara fosca.`,
        `Ambiente moderno de escritório ou sala decorada exibindo ${nome} em uso real, iluminação aconchegante.`,
        `Composição limpa de estante minimalista com plantinha desfocada ao fundo destacando ${nome} como presente criativo.`,
        `Cenário de estúdio contemporâneo neutro com luz lateral suave valorizando o relevo e a silhueta de ${nome}.`,
      ];

      const apiKey = String(geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) return res.status(200).json({ ok: true, suggestions: fallback });

      let imgPart = null;
      try {
        imgPart = await resolveInlineImagePart({ imageUrl, imageDataUrl });
      } catch {
        imgPart = null;
      }

      const promptText = `Você é diretor de fotografia de e-commerce (Mercado Livre & Shopee) para peças em impressão 3D (A&M 3D).
Analise ${imgPart ? 'a foto real anexada e ' : ''}os dados abaixo e crie EXATAMENTE 5 sugestões DIFERENTES de cenário fotográfico limpo (SEM textos sobre a foto) em português do Brasil.

Produto: ${nome}
Medidas reais: ${medidas || 'escala realista de mesa/decoração'}
Descrição/observações: ${desc || 'Peça exclusiva em impressão 3D'}
Estilo desejado: ${photoMode}
${Array.isArray(existingIdeas) && existingIdeas.length > 0 ? `Evite repetir: ${existingIdeas.slice(0, 6).join(' | ')}` : ''}

Retorne APENAS JSON válido:
{ "suggestions": ["ideia 1 (1-2 frases curtas)", "ideia 2", "ideia 3", "ideia 4", "ideia 5"] }`;

      const parts = imgPart ? [{ inlineData: imgPart }, { text: promptText }] : [{ text: promptText }];
      const models = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
      try {
        let parsed = null;
        for (const m of models) {
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: { temperature: 0.9, responseMimeType: 'application/json' },
            }),
          });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) continue;
          const raw = j?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim());
          break;
        }
        const list = Array.isArray(parsed?.suggestions)
          ? parsed.suggestions.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 5)
          : [];
        return res.status(200).json({ ok: true, suggestions: list.length ? list : fallback });
      } catch {
        return res.status(200).json({ ok: true, suggestions: fallback });
      }
    }

    // =========================================================================
    // 3. GERAR TÍTULOS SEO (ML <=60 / SHOPEE <=120 / SITE), DESCRIÇÃO E ATRIBUTOS
    // =========================================================================
    if (action === 'generate_listing_copy') {
      const {
        product = {},
        imageUrl = '',
        imageDataUrl = '',
        extraNotes = '',
        geminiApiKey = '',
      } = body;

      const nome = String(product.nome || product.titulo || 'Peça Decorativa 3D').trim();
      const medidas = String(product.medidas || '').trim();
      const peso = String(product.peso || '').trim();
      const material = String(product.material || 'PLA Premium (Biodegradável)').trim();
      const cores = Array.isArray(product.cores) && product.cores.length > 0 ? product.cores.join(', ') : '';

      const fallbackCopy = {
        ml_titles: [
          clampTitle(`${nome} Impressão 3D Decorativo Presente`, 60),
          clampTitle(`${nome} 3D Acabamento Fino Exclusivo`, 60),
          clampTitle(`${nome} Moderno Decoração Casa Escritório`, 60),
        ],
        shopee_titles: [
          clampTitle(`${nome} Impressão 3D Decorativo Presente Criativo Acabamento Premium A&M 3D`, 120),
          clampTitle(`${nome} Enfeite Moderno 3D Para Casa Mesa Escritório Pronta Entrega`, 120),
        ],
        site_title: nome,
        description: `${nome} — Produção Própria em Impressão 3D (A&M 3D)

Destaque o seu ambiente ou surpreenda no presente com uma peça exclusiva produzida camada por camada com acabamento fino e alta precisão.

DIFERENCIAIS DO PRODUTO:
• Fabricação própria em impressão 3D de alta definição
• Material: ${material} — leve, resistente e ecológico
• Acabamento moderno e pronto para uso imediato
• Embalagem reforçada para envio seguro para todo o Brasil

ESPECIFICAÇÕES TÉCNICAS:
• Produto: ${nome}${medidas ? `\n• Medidas aproximadas: ${medidas}` : ''}${peso ? `\n• Peso aproximado: ${peso}g` : ''}${cores ? `\n• Cores disponíveis: ${cores}` : ''}
• Material: ${material}
• Marca: A&M 3D

CONTEÚDO DA EMBALAGEM:
• 1x ${nome}

CUIDADOS COM SUA PEÇA 3D:
• Limpar apenas com pano seco ou levemente umedecido
• Não expor ao sol intenso ou calor acima de 55°C (como painel de carro)
• Evitar produtos químicos abrasivos

DÚVIDAS FREQUENTES:
• O produto está pronto para envio? Sim, enviamos com rapidez e embalagem protegida.
• A peça tem marcas de impressão? Por ser fabricada em impressão 3D de precisão, pode apresentar linhas sutis características do processo artesanal moderno.`,
        attributes: {
          brand: 'A&M 3D',
          model: clampTitle(nome, 45),
          material: 'PLA',
          color: cores ? cores.split(',')[0].trim() : 'Conforme anúncio',
          warranty: '30 dias contra defeitos de fabricação',
        },
      };

      const apiKey = String(geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) return res.status(200).json({ ok: true, ...fallbackCopy });

      let imgPart = null;
      try {
        imgPart = await resolveInlineImagePart({ imageUrl, imageDataUrl });
      } catch {
        imgPart = null;
      }

      const promptText = `Você é especialista sênior em SEO de Mercado Livre Brasil, Shopee Brasil e E-commerce próprio para a marca A&M 3D (produtos em impressão 3D).
Analise ${imgPart ? 'a foto real do produto anexada e ' : ''}os dados técnicos abaixo e crie um kit completo de anúncio de alta conversão em português do Brasil.

Dados técnicos da Ficha Técnica:
- Nome interno: ${nome}
- Medidas reais da peça: ${medidas || 'não informada'}
- Peso aproximado: ${peso ? `${peso}g` : 'não informado'}
- Material: ${material}
- Cores/Variações: ${cores || 'Padrão'}
${extraNotes ? `- Observações do vendedor: ${extraNotes}` : ''}

Regras OBRIGATÓRIAS:
1. "ml_titles": array com EXATAMENTE 3 opções de título SEO para Mercado Livre. CADA título deve ter entre 45 e 60 CARACTERES (NUNCA passe de 60 caracteres!), sem palavras promocionais proibidas ("oferta", "frete grátis", "promoção", "barato"), sem ALL CAPS, com palavras-chave reais que o cliente digita na busca do ML. IMPORTANTE: se o produto tiver 2 ou mais cores/variações ou for peça articulada/decorativa 3D, EVITE palavras como "Brinquedo", "Fidget Toy" ou "Infantil" no título ML (prefira "Decorativo 3D", "Enfeite de Mesa", "Estatueta Articulada", "Colecionável") para o robô do ML aceitar categorias de Decoração com variação de cor e sem exigir INMETRO!
2. "shopee_titles": array com EXATAMENTE 2 opções de título SEO para Shopee (entre 80 e 118 caracteres, NUNCA passe de 120!).
3. "site_title": título limpo, elegante e direto para a loja própria aem3d.com.br.
4. "description": descrição completa em TEXTO PURO (sem markdown com ** ou ## — pois Mercado Livre e Shopee exibem texto puro!), muito bem organizada com quebras de linha, benefícios claros, especificações técnicas com as medidas reais da FT, conteúdo da embalagem, cuidados com PLA e 2-3 perguntas frequentes curtas.
5. "attributes": objeto com { "brand": "A&M 3D", "model": "...", "material": "PLA", "color": "...", "warranty": "30 dias contra defeitos de fabricação" }.

Retorne EXCLUSIVAMENTE JSON válido:
{
  "ml_titles": ["...", "...", "..."],
  "shopee_titles": ["...", "..."],
  "site_title": "...",
  "description": "...",
  "attributes": { "brand": "A&M 3D", "model": "...", "material": "PLA", "color": "...", "warranty": "..." }
}`;

      const parts = imgPart ? [{ inlineData: imgPart }, { text: promptText }] : [{ text: promptText }];
      const models = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
      try {
        let parsed = null;
        for (const m of models) {
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: { temperature: 0.7, responseMimeType: 'application/json' },
            }),
          });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) continue;
          const raw = j?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim());
          break;
        }
        if (!parsed) return res.status(200).json({ ok: true, ...fallbackCopy });

        const mlTitles = (Array.isArray(parsed.ml_titles) ? parsed.ml_titles : fallbackCopy.ml_titles)
          .map((t) => clampTitle(t, 60))
          .filter(Boolean)
          .slice(0, 3);
        const shopeeTitles = (Array.isArray(parsed.shopee_titles) ? parsed.shopee_titles : fallbackCopy.shopee_titles)
          .map((t) => clampTitle(t, 120))
          .filter(Boolean)
          .slice(0, 2);

        return res.status(200).json({
          ok: true,
          ml_titles: mlTitles.length ? mlTitles : fallbackCopy.ml_titles,
          shopee_titles: shopeeTitles.length ? shopeeTitles : fallbackCopy.shopee_titles,
          site_title: String(parsed.site_title || fallbackCopy.site_title).trim(),
          description: String(parsed.description || fallbackCopy.description).trim(),
          attributes: {
            ...fallbackCopy.attributes,
            ...(parsed.attributes || {}),
          },
        });
      } catch {
        return res.status(200).json({ ok: true, ...fallbackCopy });
      }
    }

    // =========================================================================
    // 4. PREDITOR DE CATEGORIA + DETECÇÃO DE VARIAÇÃO DE COR NO MERCADO LIVRE
    // =========================================================================
    if (action === 'predict_ml_category') {
      const { query = '', accessToken = '' } = body;
      const q = String(query || '').trim();
      if (!q) return res.status(400).json({ ok: false, error: 'Informe um título para consultar categorias do ML.' });

      const mlHeaders = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
      const predResp = await fetch(
        `https://api.mercadolibre.com/sites/MLB/domain_discovery/search?limit=6&q=${encodeURIComponent(q)}`,
        { headers: mlHeaders }
      );
      const predData = await predResp.json().catch(() => []);
      const rawCategories = (Array.isArray(predData) ? predData : []).map((d) => ({
        category_id: d.category_id,
        category_name: d.category_name,
        domain_id: d.domain_id,
        domain_name: d.domain_name,
        attributes: Array.isArray(d.attributes) ? d.attributes : [],
      }));

      // Deduplica por category_id e consulta metadados (caminho + suporte a variação de cor) em paralelo!
      const uniqueCats = [];
      const seenCatIds = new Set();
      for (const c of rawCategories) {
        if (c.category_id && !seenCatIds.has(c.category_id)) {
          seenCatIds.add(c.category_id);
          uniqueCats.push(c);
        }
      }

      const metas = await Promise.all(uniqueCats.map((c) => fetchMlCategoryMeta(c.category_id, mlHeaders)));
      const categories = uniqueCats.map((c, idx) => {
        const meta = metas[idx];
        return {
          ...c,
          path: meta?.path || '',
          allowsColorVariation: Boolean(meta?.allowsColorVariation),
          colorAttrId: meta?.colorAttrId || '',
          requiredAttributes: meta?.requiredAttributes || [],
        };
      });

      const topMeta = metas[0] || null;
      return res.status(200).json({
        ok: true,
        categories,
        topCategoryPath: topMeta?.path || '',
        requiredAttributes: topMeta?.requiredAttributes || [],
      });
    }

    // =========================================================================
    // 4B. METADADOS DE UMA CATEGORIA ESPECÍFICA DO ML (TROCA MANUAL / ATALHO)
    // =========================================================================
    if (action === 'get_ml_category_meta') {
      const { categoryId = '', accessToken = '' } = body;
      const cid = String(categoryId || '').trim();
      if (!cid) return res.status(400).json({ ok: false, error: 'Informe o categoryId.' });
      const mlHeaders = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
      const meta = await fetchMlCategoryMeta(cid, mlHeaders);
      if (!meta) return res.status(404).json({ ok: false, error: `Categoria ${cid} não encontrada no Mercado Livre.` });
      return res.status(200).json({ ok: true, meta });
    }

    // =========================================================================
    // 5. PUBLICAR ANÚNCIO DIRETO NO MERCADO LIVRE (SIMPLES OU FAMÍLIA MULTI-COR)
    // =========================================================================
    if (action === 'publish_ml_item') {
      const {
        accessToken = '',
        title = '',
        categoryId = '',
        price = 0,
        availableQuantity = 5,
        listingTypeId = 'gold_special', // 'gold_special' (Clássico) | 'gold_pro' (Premium)
        description = '',
        pictureUrls = [],
        sku = '',
        attributes = {},
        packageInfo = {},
        extraAttributes = [],
        publishPaused = true,
        promoDealPrice = 0, // opcional: se > 0 e ativo, já tenta aplicar PRICE_DISCOUNT (ex: 30% OFF) na criação!
        colorVariants = [], // opcional: [{ color, sku, availableQuantity, pictureUrls }] -> cria Família multi-cor!
      } = body;

      if (!accessToken) return res.status(400).json({ ok: false, error: 'Token do Mercado Livre não informado.' });
      if (!title || !categoryId) return res.status(400).json({ ok: false, error: 'Título e Categoria do ML são obrigatórios.' });
      const numPrice = Number(price || 0);
      if (numPrice <= 0) return res.status(400).json({ ok: false, error: 'Informe um preço válido maior que zero.' });
      const cleanPics = (Array.isArray(pictureUrls) ? pictureUrls : []).map((u) => String(u || '').trim()).filter(Boolean);
      if (cleanPics.length === 0) return res.status(400).json({ ok: false, error: 'Inclua pelo menos 1 foto pública para publicar no ML.' });

      const mlHeaders = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      };

      // Extrai medidas e peso do pacote (SELLER_PACKAGE_*) a partir da FT — exigidos pelo ML!
      const parseDims = (str) => {
        const nums = String(str || '')
          .replace(/,/g, '.')
          .match(/\d+(?:\.\d+)?/g);
        if (!nums || nums.length < 3) return null;
        return nums.slice(0, 3).map((n) => Math.max(1, Math.round(Number(n) || 1)));
      };
      const boxDims = parseDims(packageInfo.medidaComCaixa);
      const itemDims = parseDims(packageInfo.medidaSemCaixa);
      const pkgL = boxDims ? boxDims[0] : (itemDims ? Math.max(16, itemDims[0] + 4) : 20);
      const pkgW = boxDims ? boxDims[1] : (itemDims ? Math.max(11, itemDims[1] + 4) : 16);
      const pkgH = boxDims ? boxDims[2] : (itemDims ? Math.max(4, itemDims[2] + 3) : 10);
      const rawBoxWeight = Number(String(packageInfo.pesoComCaixa || '').replace(',', '.').replace(/[^0-9.]/g, '')) || 0;
      const rawItemWeight = Number(String(packageInfo.pesoGramas || '').replace(',', '.').replace(/[^0-9.]/g, '')) || 0;
      const pkgWeightG = Math.max(50, Math.round(rawBoxWeight > 0 ? rawBoxWeight : (rawItemWeight > 0 ? rawItemWeight + 45 : 150)));

      const cleanTitle = clampTitle(title, 60);

      // Busca atributos da categoria + checa se suporta variação de cor
      let catAttrsAll = [];
      let catAllowsColorVar = false;
      let catHasMainColor = false;
      try {
        const attrResp = await fetch(`https://api.mercadolibre.com/categories/${encodeURIComponent(categoryId)}/attributes`, { headers: mlHeaders });
        if (attrResp.ok) {
          const list = await attrResp.json().catch(() => []);
          catAttrsAll = Array.isArray(list) ? list : [];
          catAllowsColorVar = catAttrsAll.some(
            (a) =>
              (a?.id === 'COLOR' || a?.id === 'MAIN_COLOR') &&
              (a?.tags?.allow_variations === true || a?.tags?.variation_attribute === true)
          );
          catHasMainColor = catAttrsAll.some((a) => a?.id === 'MAIN_COLOR');
        }
      } catch {
        // segue normalmente
      }

      // Normaliza lista de variantes de cor (se >= 2 cores válidas -> modo Família multi-cor!)
      const validVariants = (Array.isArray(colorVariants) ? colorVariants : [])
        .map((v) => ({
          color: formatColorName(v?.color || v?.nome || ''),
          sku: String(v?.sku || '').trim(),
          availableQuantity: Math.max(1, parseInt(v?.availableQuantity ?? v?.stock, 10) || 1),
          pictureUrls: (Array.isArray(v?.pictureUrls) && v.pictureUrls.length > 0 ? v.pictureUrls : cleanPics)
            .map((u) => String(u || '').trim())
            .filter(Boolean)
            .slice(0, 10),
          varId: String(v?.varId || '').trim(),
        }))
        .filter((v) => Boolean(v.color));

      const isMultiColorFamily = validVariants.length >= 2;
      if (isMultiColorFamily && !catAllowsColorVar) {
        return res.status(400).json({
          ok: false,
          error: `A categoria ${categoryId} não permite variação de cor no Mercado Livre. Escolha uma categoria com o selo "🎨 Aceita Cor" (ex.: MLB455181 Figuras Decorativas ou MLB186814 Estatuetas).`,
        });
      }

      // Detecta se a conta do vendedor já opera no novo modelo User Products (exige family_name)
      let isUserProductSeller = false;
      try {
        const meResp = await fetch('https://api.mercadolibre.com/users/me', { headers: mlHeaders });
        if (meResp.ok) {
          const meData = await meResp.json().catch(() => ({}));
          if (Array.isArray(meData?.tags) && meData.tags.includes('user_product_seller')) {
            isUserProductSeller = true;
          }
        }
      } catch {
        // segue com fallback automático abaixo
      }

      const buildSmartAttrValue = (attr, currentColor = '') => {
        const id = String(attr.id || '').toUpperCase();
        const nameLower = String(attr.name || '').toLowerCase();
        const vt = String(attr.value_type || '').toLowerCase();
        const vals = Array.isArray(attr.values) ? attr.values : [];

        if ((id === 'COLOR' || id === 'MAIN_COLOR') && currentColor) {
          return { value_name: currentColor };
        }
        if (id === 'COLLECTION' || nameLower.includes('coleç') || nameLower.includes('colec')) {
          return { value_name: 'A&M 3D Exclusivo' };
        }
        if (id === 'LINE' || nameLower === 'linha') {
          return { value_name: 'Impressão 3D Premium' };
        }
        if (id === 'CHARACTER' || id === 'FRANCHISE' || nameLower.includes('personagem') || nameLower.includes('franquia')) {
          return { value_name: clampTitle(attributes.model || cleanTitle, 40) };
        }
        if (id === 'IS_ARTICULATED' || nameLower.includes('articulad')) {
          const yes = /articulad|flex|drag[ãa]o|esqueleto|caranguejo|dinossauro|t-rex|estrela/i.test(cleanTitle);
          return { value_name: yes ? 'Sim' : 'Não' };
        }
        if (id === 'MIN_RECOMMENDED_AGE' || nameLower.includes('idade m')) {
          return { value_name: '3 anos' };
        }
        if (id === 'UNITS_PER_PACK' || id === 'UNITS_PER_PACKAGE' || nameLower.includes('unidades por')) {
          return { value_name: '1' };
        }
        if (vt === 'boolean') {
          const noOpt = vals.find((v) => /^n[ãa]o$/i.test(v.name));
          if (noOpt) return { value_id: noOpt.id, value_name: noOpt.name };
          if (vals[0]) return { value_id: vals[0].id, value_name: vals[0].name };
          return { value_name: 'Não' };
        }
        if (vt === 'number_unit') {
          const defUnit = attr.default_unit || (attr.allowed_units?.[0]?.id) || 'cm';
          if (id.includes('WEIGHT') || nameLower.includes('peso')) {
            return { value_name: `${Math.max(20, Math.round(rawItemWeight || pkgWeightG))} g` };
          }
          if (id.includes('HEIGHT') || nameLower.includes('altura')) {
            return { value_name: `${itemDims ? itemDims[2] : pkgH} ${defUnit}` };
          }
          if (id.includes('WIDTH') || nameLower.includes('largura')) {
            return { value_name: `${itemDims ? itemDims[1] : pkgW} ${defUnit}` };
          }
          if (id.includes('DEPTH') || id.includes('LENGTH') || nameLower.includes('comprimento') || nameLower.includes('profundidade')) {
            return { value_name: `${itemDims ? itemDims[0] : pkgL} ${defUnit}` };
          }
          return { value_name: `10 ${defUnit}` };
        }
        if (vt === 'number') {
          return { value_name: '1' };
        }
        if (vals.length > 0) {
          const pref = vals.find((v) => /outro|gen[eé]ric|n[ãa]o se aplica|padr[ãa]o|pla|pl[áa]stico/i.test(v.name));
          const chosen = pref || vals[0];
          return { value_id: chosen.id, value_name: chosen.name };
        }
        return { value_name: 'A&M 3D' };
      };

      // Helper para criar 1 item (usado 1x no modo simples ou N vezes com mesmo family_name no modo Família!)
      const createSingleMlListing = async ({ variantColor = '', variantSku = '', variantQty = 1, variantPics = cleanPics, varId = '' }) => {
        const cleanColor = formatColorName(variantColor || attributes.color || '');
        const cleanSku = String(variantSku || sku || '').trim();

        const attrList = [
          { id: 'BRAND', value_name: String(attributes.brand || 'A&M 3D').trim() },
          { id: 'MODEL', value_name: String(attributes.model || clampTitle(title, 45)).trim() },
          { id: 'EMPTY_GTIN_REASON', value_id: '17055160' }, // Produto artesanal / sem código de barras
        ];
        if (cleanSku) {
          attrList.push({ id: 'SELLER_SKU', value_name: cleanSku });
        }
        if (cleanColor) {
          attrList.push({ id: 'COLOR', value_name: cleanColor });
          if (catHasMainColor) {
            attrList.push({ id: 'MAIN_COLOR', value_name: cleanColor });
          }
        }
        if (attributes.material) {
          attrList.push({ id: 'MATERIAL', value_name: String(attributes.material).trim() });
        }

        const usedIds = new Set(attrList.map((a) => a.id));
        (Array.isArray(extraAttributes) ? extraAttributes : []).forEach((ea) => {
          if (ea?.id && ea?.value_name && !usedIds.has(ea.id)) {
            usedIds.add(ea.id);
            attrList.push({ id: ea.id, value_name: String(ea.value_name).trim() });
          }
        });

        const ensureAttr = (id, valueObj) => {
          if (usedIds.has(id)) return;
          usedIds.add(id);
          attrList.push({ id, ...valueObj });
        };

        ensureAttr('SELLER_PACKAGE_LENGTH', { value_name: `${pkgL} cm` });
        ensureAttr('SELLER_PACKAGE_WIDTH', { value_name: `${pkgW} cm` });
        ensureAttr('SELLER_PACKAGE_HEIGHT', { value_name: `${pkgH} cm` });
        ensureAttr('SELLER_PACKAGE_WEIGHT', { value_name: `${pkgWeightG} g` });

        const skipIds = new Set(['GTIN', 'ITEM_CONDITION', 'PACKAGE_HEIGHT', 'PACKAGE_WIDTH', 'PACKAGE_LENGTH', 'PACKAGE_WEIGHT']);
        for (const a of catAttrsAll) {
          if (!a?.id || usedIds.has(a.id) || skipIds.has(a.id)) continue;
          const tags = a.tags || {};
          if (tags.required || tags.catalog_required || tags.new_required) {
            ensureAttr(a.id, buildSmartAttrValue(a, cleanColor));
          }
        }

        const basePayload = {
          category_id: String(categoryId).trim(),
          price: Number(numPrice.toFixed(2)),
          currency_id: 'BRL',
          available_quantity: Math.max(1, parseInt(variantQty, 10) || 1),
          buying_mode: 'buy_it_now',
          condition: 'new',
          listing_type_id: listingTypeId || 'gold_special',
          pictures: (variantPics.length ? variantPics : cleanPics).slice(0, 10).map((source) => ({ source })),
          attributes: attrList,
          sale_terms: [
            { id: 'WARRANTY_TYPE', value_name: 'Garantia do vendedor' },
            { id: 'WARRANTY_TIME', value_name: '30 dias' },
          ],
        };
        if (cleanSku) {
          basePayload.seller_custom_field = cleanSku;
        }

        const tryCreateItem = async (payloadBase) => {
          // Quando é Família multi-cor ou conta User Products, prioriza family_name (agrupamento oficial do ML!)
          const attempts = isUserProductSeller || isMultiColorFamily
            ? [
                { ...payloadBase, family_name: cleanTitle },
                { ...payloadBase, family_name: cleanTitle, title: cleanTitle },
              ]
            : [
                { ...payloadBase, title: cleanTitle },
                { ...payloadBase, family_name: cleanTitle },
                { ...payloadBase, family_name: cleanTitle, title: cleanTitle },
              ];

          let resp = null;
          let data = {};
          for (let i = 0; i < attempts.length; i++) {
            resp = await fetch('https://api.mercadolibre.com/items', {
              method: 'POST',
              headers: mlHeaders,
              body: JSON.stringify(attempts[i]),
            });
            data = await resp.json().catch(() => ({}));
            if (resp.ok && data?.id) break;
            const errBlob = JSON.stringify(data || {}).toLowerCase();
            const isTitleFamilyError =
              errBlob.includes('family_name') ||
              errBlob.includes('title') ||
              errBlob.includes('user_product');
            if (!isTitleFamilyError) break;
          }
          return { resp, data };
        };

        let { resp: createResp, data: created } = await tryCreateItem(basePayload);

        // Retry inteligente se o ML pedir atributo condicional extra (ex.: "Coleção" / "Personagem")
        if ((!createResp?.ok || !created?.id) && catAttrsAll.length > 0 && Array.isArray(created?.cause)) {
          const causeText = created.cause.map((c) => `${c.code || ''} ${c.message || ''}`).join(' ').toLowerCase();
          let addedExtra = false;
          for (const a of catAttrsAll) {
            if (!a?.id || usedIds.has(a.id)) continue;
            const idLow = String(a.id).toLowerCase();
            const nameLow = String(a.name || '').toLowerCase();
            if (causeText.includes(idLow) || (nameLow.length >= 3 && causeText.includes(nameLow))) {
              ensureAttr(a.id, buildSmartAttrValue(a, cleanColor));
              addedExtra = true;
            }
          }
          if (addedExtra) {
            const retry = await tryCreateItem({ ...basePayload, attributes: attrList });
            createResp = retry.resp;
            created = retry.data;
          }
        }

        if (!createResp?.ok || !created?.id) {
          const causes = Array.isArray(created?.cause)
            ? created.cause.map((c) => c.message || c.code).filter(Boolean).join(' | ')
            : '';
          return {
            ok: false,
            color: cleanColor,
            sku: cleanSku,
            statusCode: createResp?.status || 400,
            error: `${created?.message || 'Erro ao criar anúncio no Mercado Livre'}${causes ? ` — ${causes}` : ''}`,
            raw: created,
          };
        }

        const itemId = created.id;

        if (description && String(description).trim()) {
          await fetch(`https://api.mercadolibre.com/items/${itemId}/description`, {
            method: 'POST',
            headers: mlHeaders,
            body: JSON.stringify({ plain_text: String(description).trim() }),
          }).catch(() => {});
        }

        let finalStatus = created.status || 'active';
        let promoApplied = false;
        let promoReason = '';
        const targetDealPrice = Number(promoDealPrice || 0);

        if (publishPaused) {
          const pauseResp = await fetch(`https://api.mercadolibre.com/items/${itemId}`, {
            method: 'PUT',
            headers: mlHeaders,
            body: JSON.stringify({ status: 'paused' }),
          });
          if (pauseResp.ok) {
            finalStatus = 'paused';
          }
          if (targetDealPrice > 0 && targetDealPrice < numPrice * 0.95) {
            promoReason = 'Criado pausado — assim que ativar no ML, clique em "Aplicar Desconto" ou aguarde o robô de Ads & Promos.';
          }
        } else if (targetDealPrice > 0 && targetDealPrice < numPrice * 0.95) {
          // Anúncio criado ATIVO no preço Cadastro "De" -> tenta aplicar o desconto (ex: 30% OFF) automaticamente!
          await new Promise((r) => setTimeout(r, 1200));
          const discRes = await tryApplyMlPriceDiscount(itemId, targetDealPrice, mlHeaders);
          promoApplied = discRes.applied;
          promoReason = discRes.applied
            ? ''
            : `ML ainda não liberou promoção para anúncio recém-criado (${discRes.reason}) — o robô de Ads & Promos aplicará automaticamente assim que liberar!`;
        }

        return {
          ok: true,
          itemId,
          color: cleanColor,
          sku: cleanSku,
          varId,
          availableQuantity: Math.max(1, parseInt(variantQty, 10) || 1),
          familyId: created.family_id || null,
          userProductId: created.user_product_id || null,
          permalink: created.permalink || `https://produto.mercadolivre.com.br/${itemId}`,
          status: finalStatus,
          thumbnail: created.secure_thumbnail || created.thumbnail || (variantPics[0] || cleanPics[0]),
          price: Number(created.price || numPrice),
          promoApplied,
          promoDealPrice: promoApplied ? Number(targetDealPrice.toFixed(2)) : 0,
          promoReason,
        };
      };

      // Modo 1: Família Multi-Cor (1 MLB por cor compartilhando o mesmo family_name!)
      if (isMultiColorFamily) {
        const createdItems = [];
        const failedItems = [];
        for (let i = 0; i < validVariants.length; i++) {
          const v = validVariants[i];
          const resOne = await createSingleMlListing({
            variantColor: v.color,
            variantSku: v.sku || `${sku} ${v.color}`.trim(),
            variantQty: v.availableQuantity,
            variantPics: v.pictureUrls,
            varId: v.varId,
          });
          if (resOne.ok) createdItems.push(resOne);
          else failedItems.push(resOne);
          if (i < validVariants.length - 1) {
            await new Promise((r) => setTimeout(r, 350));
          }
        }

        if (createdItems.length === 0) {
          const firstErr = failedItems[0];
          return res.status(firstErr?.statusCode || 400).json({
            ok: false,
            error: firstErr?.error || 'Não foi possível criar nenhuma variação de cor no Mercado Livre.',
            errors: failedItems,
          });
        }

        const firstOk = createdItems[0];
        return res.status(200).json({
          ok: true,
          isFamily: true,
          familyId: firstOk.familyId || createdItems.find((x) => x.familyId)?.familyId || null,
          itemId: firstOk.itemId,
          permalink: firstOk.permalink,
          status: firstOk.status,
          thumbnail: firstOk.thumbnail,
          price: firstOk.price,
          items: createdItems,
          errors: failedItems,
        });
      }

      // Modo 2: Anúncio Simples (cor única)
      const singleColor = validVariants[0]?.color || attributes.color || '';
      const singleSku = validVariants[0]?.sku || sku;
      const singleQty = validVariants[0]?.availableQuantity || availableQuantity;
      const singlePics = validVariants[0]?.pictureUrls || cleanPics;
      const singleRes = await createSingleMlListing({
        variantColor: singleColor,
        variantSku: singleSku,
        variantQty: singleQty,
        variantPics: singlePics,
        varId: validVariants[0]?.varId || '',
      });

      if (!singleRes.ok) {
        return res.status(singleRes.statusCode || 400).json({
          ok: false,
          error: singleRes.error,
          raw: singleRes.raw,
        });
      }

      return res.status(200).json({
        ok: true,
        isFamily: false,
        familyId: singleRes.familyId,
        itemId: singleRes.itemId,
        permalink: singleRes.permalink,
        status: singleRes.status,
        thumbnail: singleRes.thumbnail,
        price: singleRes.price,
        promoApplied: singleRes.promoApplied,
        promoDealPrice: singleRes.promoDealPrice,
        promoReason: singleRes.promoReason,
        items: [singleRes],
      });
    }

    // =========================================================================
    // 6. APLICAR DESCONTO (PRICE_DISCOUNT) EM 1 OU MAIS MLBs RECÉM-CRIADOS
    // =========================================================================
    if (action === 'apply_ml_discount') {
      const { accessToken = '', itemIds = [], dealPrice = 0 } = body;
      if (!accessToken) return res.status(400).json({ ok: false, error: 'Token do Mercado Livre não informado.' });
      const ids = (Array.isArray(itemIds) ? itemIds : []).map((x) => String(x || '').trim()).filter(Boolean);
      const cleanDeal = Number(Number(dealPrice || 0).toFixed(2));
      if (ids.length === 0 || cleanDeal <= 0) {
        return res.status(400).json({ ok: false, error: 'Informe os MLBs e o preço promocional válido.' });
      }
      const mlHeaders = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      };
      const results = [];
      for (const id of ids) {
        const r = await tryApplyMlPriceDiscount(id, cleanDeal, mlHeaders);
        results.push({ itemId: id, ...r });
      }
      return res.status(200).json({
        ok: true,
        appliedCount: results.filter((r) => r.applied).length,
        results,
      });
    }

    // =========================================================================
    // HELPER INTERNO SHOPEE API v2 (HMAC-SHA256 + MULTIPART UPLOAD)
    // =========================================================================
    const buildShopeeSignedUrl = ({ apiPath, accessToken, shopId, partnerId, partnerKey, isTest = false, query = {}, publicSign = false }) => {
      const pid = String(partnerId || process.env.VITE_SHOPEE_PARTNER_ID || process.env.SHOPEE_PARTNER_ID || '2053326').trim();
      const pkey = String(partnerKey || process.env.VITE_SHOPEE_PARTNER_KEY || process.env.SHOPEE_PARTNER_KEY || '').trim();
      if (!pid || !pkey) throw new Error('Credenciais Partner ID / Key da Shopee não configuradas.');
      const host = isTest ? 'partner.test-stable.shopeemobile.com' : 'partner.shopeemobile.com';
      const ts = Math.floor(Date.now() / 1000);
      const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
      const baseString = publicSign
        ? `${pid}${cleanPath}${ts}`
        : `${pid}${cleanPath}${ts}${accessToken || ''}${shopId || ''}`;
      const sign = crypto.createHmac('sha256', pkey).update(baseString).digest('hex');
      const u = new URL(`https://${host}${cleanPath}`);
      u.searchParams.set('partner_id', pid);
      u.searchParams.set('timestamp', String(ts));
      u.searchParams.set('sign', sign);
      if (!publicSign && accessToken) u.searchParams.set('access_token', String(accessToken));
      if (!publicSign && shopId) u.searchParams.set('shop_id', String(shopId));
      Object.entries(query || {}).forEach(([k, v]) => {
        if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
      });
      return u.toString();
    };

    const callShopeeJson = async ({ apiPath, method = 'GET', query = {}, payload = null, accessToken, shopId, partnerId, partnerKey, isTest = false }) => {
      const url = buildShopeeSignedUrl({ apiPath, accessToken, shopId, partnerId, partnerKey, isTest, query });
      const opts = {
        method,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      };
      if (payload && method !== 'GET') opts.body = JSON.stringify(payload);
      const r = await fetch(url, opts);
      const d = await r.json().catch(() => ({}));
      if (!r.ok || (d?.error && d.error !== '')) {
        throw new Error(d?.message || d?.error || `Erro Shopee HTTP ${r.status}`);
      }
      return d;
    };

    const uploadImageUrlToShopee = async ({ imageUrl, accessToken, shopId, partnerId, partnerKey, isTest = false }) => {
      const u = new URL(imageUrl);
      if (!isAllowedHost(u.hostname)) {
        throw new Error(`Domínio de imagem não permitido para upload Shopee: ${u.hostname}`);
      }
      const imgResp = await fetch(imageUrl);
      if (!imgResp.ok) throw new Error(`Falha ao baixar imagem (${imgResp.status}) para subir na Shopee.`);
      const mime = (imgResp.headers.get('content-type') || 'image/jpeg').split(';')[0].toLowerCase();
      const safeMime = ['image/jpeg', 'image/png', 'image/webp'].includes(mime) ? mime : 'image/jpeg';
      const ext = safeMime.includes('png') ? 'png' : safeMime.includes('webp') ? 'webp' : 'jpg';
      const imgBuf = Buffer.from(await imgResp.arrayBuffer());

      const attemptUpload = async (usePublicSign) => {
        const upUrl = buildShopeeSignedUrl({
          apiPath: '/api/v2/media_space/upload_image',
          accessToken,
          shopId,
          partnerId,
          partnerKey,
          isTest,
          publicSign: usePublicSign,
        });
        const form = new FormData();
        form.append('image', new Blob([imgBuf], { type: safeMime }), `am3d_${Date.now()}.${ext}`);
        form.append('scene', 'normal');
        const r = await fetch(upUrl, { method: 'POST', body: form });
        const d = await r.json().catch(() => ({}));
        return { ok: r.ok && (!d?.error || d.error === ''), status: r.status, data: d };
      };

      let resUp = await attemptUpload(false);
      if (!resUp.ok && String(resUp.data?.error || '').toLowerCase().includes('sign')) {
        resUp = await attemptUpload(true);
      }
      const imageId = resUp.data?.response?.image_info?.image_id || '';
      if (!resUp.ok || !imageId) {
        throw new Error(resUp.data?.message || resUp.data?.error || `Falha ao enviar foto para a Shopee (HTTP ${resUp.status}).`);
      }
      return {
        imageId,
        imageUrl: resUp.data?.response?.image_info?.image_url_list?.[0]?.image_url || imageUrl,
      };
    };

    // =========================================================================
    // 7. LER DADOS AO VIVO DE 1 OU MAIS ANÚNCIOS EXISTENTES NO MERCADO LIVRE
    // =========================================================================
    if (action === 'fetch_ml_item_details') {
      const { accessToken = '', itemIds = [] } = body;
      if (!accessToken) return res.status(400).json({ ok: false, error: 'Token do Mercado Livre não informado.' });
      const ids = (Array.isArray(itemIds) ? itemIds : []).map((x) => String(x || '').trim()).filter(Boolean);
      if (ids.length === 0) return res.status(400).json({ ok: false, error: 'Informe ao menos 1 MLB para carregar.' });

      const mlHeaders = { Authorization: `Bearer ${accessToken}` };

      const items = await Promise.all(
        ids.map(async (id) => {
          try {
            const [itemResp, descResp] = await Promise.all([
              fetch(`https://api.mercadolibre.com/items/${encodeURIComponent(id)}`, { headers: mlHeaders }),
              fetch(`https://api.mercadolibre.com/items/${encodeURIComponent(id)}/description`, { headers: mlHeaders }),
            ]);
            const item = await itemResp.json().catch(() => ({}));
            const desc = descResp.ok ? await descResp.json().catch(() => ({})) : {};
            if (!itemResp.ok || !item?.id) {
              return { ok: false, id, error: item?.message || `HTTP ${itemResp.status}` };
            }
            const attrs = Array.isArray(item.attributes) ? item.attributes : [];
            const getAttr = (attrId) => attrs.find((a) => a?.id === attrId)?.value_name || '';
            const color = formatColorName(getAttr('COLOR') || getAttr('MAIN_COLOR') || '');
            const soldQty = Number(item.sold_quantity || 0);
            const isCatalog = Boolean(item.catalog_listing);
            const pictures = (Array.isArray(item.pictures) ? item.pictures : []).map((p) => ({
              id: p.id || '',
              url: p.secure_url || p.url || '',
              size: p.size || '',
            })).filter((p) => Boolean(p.url));

            return {
              ok: true,
              id: item.id,
              title: item.title || '',
              family_name: item.family_name || '',
              family_id: item.family_id || null,
              status: item.status || '',
              category_id: item.category_id || '',
              price: Number(item.price || 0),
              original_price: Number(item.original_price || 0),
              available_quantity: Number(item.available_quantity || 0),
              sold_quantity: soldQty,
              catalog_listing: isCatalog,
              canEditTitle: soldQty === 0 && !isCatalog,
              listing_type_id: item.listing_type_id || 'gold_special',
              permalink: item.permalink || `https://produto.mercadolivre.com.br/${item.id}`,
              description: desc?.plain_text || '',
              color,
              sku: getAttr('SELLER_SKU') || item.seller_custom_field || '',
              pictures,
              attributes: {
                brand: getAttr('BRAND') || 'A&M 3D',
                model: getAttr('MODEL') || '',
                material: getAttr('MATERIAL') || 'PLA',
                color,
              },
            };
          } catch (err) {
            return { ok: false, id, error: err?.message || String(err) };
          }
        })
      );

      const firstOk = items.find((x) => x.ok);
      const categoryMeta = firstOk?.category_id
        ? await fetchMlCategoryMeta(firstOk.category_id, mlHeaders)
        : null;

      return res.status(200).json({ ok: true, items, categoryMeta });
    }

    // =========================================================================
    // 8. ATUALIZAR ANÚNCIOS EXISTENTES NO MERCADO LIVRE (FOTOS, DESCRIÇÃO, TÍTULO, ATRIBUTOS)
    // =========================================================================
    if (action === 'update_ml_item') {
      const { accessToken = '', updates = [] } = body;
      if (!accessToken) return res.status(400).json({ ok: false, error: 'Token do Mercado Livre não informado.' });
      const list = Array.isArray(updates) ? updates : [];
      if (list.length === 0) return res.status(400).json({ ok: false, error: 'Nenhum anúncio informado para atualizar.' });

      const mlHeaders = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      };

      const results = [];
      for (const u of list) {
        const itemId = String(u?.itemId || '').trim();
        if (!itemId) continue;
        const warnings = [];
        const updatedFields = [];

        try {
          // Consulta estado ao vivo para garantir trava segura de título/catálogo
          const curResp = await fetch(`https://api.mercadolibre.com/items/${encodeURIComponent(itemId)}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          const curItem = curResp.ok ? await curResp.json().catch(() => ({})) : {};
          const soldQty = Number(curItem?.sold_quantity || 0);
          const isCatalog = Boolean(curItem?.catalog_listing);

          const putPayload = {};

          if (u.updatePhotos && Array.isArray(u.pictures) && u.pictures.length > 0) {
            putPayload.pictures = u.pictures
              .slice(0, 10)
              .map((p) => {
                if (typeof p === 'string') return { source: p.trim() };
                if (p?.mlPicId) return { id: String(p.mlPicId).trim() };
                if (p?.url || p?.source) return { source: String(p.url || p.source).trim() };
                return null;
              })
              .filter(Boolean);
          }

          if (u.updateTitle && String(u.title || '').trim()) {
            if (soldQty > 0 || isCatalog) {
              warnings.push(
                isCatalog
                  ? 'Título mantido (anúncio de Catálogo não permite mudar título).'
                  : `Título mantido (travado pelo ML pois o anúncio já possui ${soldQty} venda(s)).`
              );
            } else {
              putPayload.title = clampTitle(u.title, 60);
            }
          }

          if (u.updateAttributes && u.attributes && typeof u.attributes === 'object') {
            const safeAttrs = [];
            if (u.attributes.brand) safeAttrs.push({ id: 'BRAND', value_name: String(u.attributes.brand).trim() });
            if (u.attributes.model) safeAttrs.push({ id: 'MODEL', value_name: String(u.attributes.model).trim() });
            if (u.attributes.material) safeAttrs.push({ id: 'MATERIAL', value_name: String(u.attributes.material).trim() });
            if (safeAttrs.length > 0) putPayload.attributes = safeAttrs;
          }

          let latestThumb = curItem?.secure_thumbnail || curItem?.thumbnail || '';

          if (Object.keys(putPayload).length > 0) {
            let putResp = await fetch(`https://api.mercadolibre.com/items/${encodeURIComponent(itemId)}`, {
              method: 'PUT',
              headers: mlHeaders,
              body: JSON.stringify(putPayload),
            });
            let putData = await putResp.json().catch(() => ({}));

            // Se o ML recusar title (ex.: User Products / family_name ou trava de título), tenta salvar as fotos/atributos sem perder a operação!
            if (!putResp.ok && putPayload.title) {
              const errStr = JSON.stringify(putData || {}).toLowerCase();
              if (errStr.includes('title') || errStr.includes('family_name') || errStr.includes('not_modifiable')) {
                const retryPayload = { ...putPayload };
                delete retryPayload.title;
                warnings.push('Título mantido pelo ML (modelo Família/User Products ou regra do anúncio); demais campos atualizados.');
                if (Object.keys(retryPayload).length > 0) {
                  putResp = await fetch(`https://api.mercadolibre.com/items/${encodeURIComponent(itemId)}`, {
                    method: 'PUT',
                    headers: mlHeaders,
                    body: JSON.stringify(retryPayload),
                  });
                  putData = await putResp.json().catch(() => ({}));
                } else {
                  putResp = { ok: true };
                }
              }
            }

            if (!putResp.ok) {
              const causes = Array.isArray(putData?.cause)
                ? putData.cause.map((c) => c.message || c.code).filter(Boolean).join(' | ')
                : '';
              throw new Error(`${putData?.message || `HTTP ${putResp.status}`}${causes ? ` — ${causes}` : ''}`);
            }

            if (putPayload.pictures) updatedFields.push(`fotos (${putPayload.pictures.length})`);
            if (putPayload.title && !warnings.some((w) => w.includes('Título mantido'))) updatedFields.push('título');
            if (putPayload.attributes) updatedFields.push('atributos');
            if (putData?.secure_thumbnail || putData?.thumbnail) {
              latestThumb = putData.secure_thumbnail || putData.thumbnail;
            }
          }

          if (u.updateDescription && String(u.description || '').trim()) {
            const descResp = await fetch(`https://api.mercadolibre.com/items/${encodeURIComponent(itemId)}/description`, {
              method: 'PUT',
              headers: mlHeaders,
              body: JSON.stringify({ plain_text: String(u.description).trim() }),
            });
            if (!descResp.ok) {
              const descErr = await descResp.json().catch(() => ({}));
              warnings.push(`Descrição não atualizada: ${descErr?.message || `HTTP ${descResp.status}`}`);
            } else {
              updatedFields.push('descrição');
            }
          }

          results.push({
            ok: true,
            itemId,
            updatedFields,
            warnings,
            thumbnail: latestThumb,
          });
        } catch (err) {
          results.push({
            ok: false,
            itemId,
            updatedFields,
            warnings,
            error: err?.message || String(err),
          });
        }
      }

      return res.status(200).json({
        ok: results.some((r) => r.ok),
        updatedCount: results.filter((r) => r.ok).length,
        results,
      });
    }

    // =========================================================================
    // 9. LER DADOS AO VIVO DE ANÚNCIOS EXISTENTES NA SHOPEE
    // =========================================================================
    if (action === 'fetch_shopee_item_details') {
      const { accessToken = '', shopId = '', partnerId = '', partnerKey = '', isTest = false, itemIds = [] } = body;
      if (!accessToken || !shopId) {
        return res.status(400).json({ ok: false, error: 'Conta Shopee não conectada.' });
      }
      const ids = (Array.isArray(itemIds) ? itemIds : [])
        .map((x) => String(x || '').replace(/\D/g, ''))
        .filter(Boolean);
      if (ids.length === 0) return res.status(400).json({ ok: false, error: 'Informe ao menos 1 item_id da Shopee.' });

      const baseInfo = await callShopeeJson({
        apiPath: '/api/v2/product/get_item_base_info',
        method: 'GET',
        query: {
          item_id_list: ids.join(','),
          need_tax_info: 'false',
          need_complaint_policy: 'false',
        },
        accessToken,
        shopId,
        partnerId,
        partnerKey,
        isTest,
      });

      const rawList = Array.isArray(baseInfo?.response?.item_list) ? baseInfo.response.item_list : [];
      const items = await Promise.all(
        rawList.map(async (it) => {
          const imgIds = Array.isArray(it?.image?.image_id_list) ? it.image.image_id_list : [];
          const imgUrls = Array.isArray(it?.image?.image_url_list) ? it.image.image_url_list : [];
          const pictures = imgUrls.map((url, idx) => ({
            id: imgIds[idx] || '',
            url,
          })).filter((p) => Boolean(p.url));

          let descText = String(it?.description || '').trim();
          if (!descText && Array.isArray(it?.description_info?.extended_description?.field_list)) {
            descText = it.description_info.extended_description.field_list
              .filter((f) => f?.field_type === 'text' && f?.text)
              .map((f) => String(f.text).trim())
              .join('\n\n');
          }

          let tierVariations = [];
          try {
            const modRes = await callShopeeJson({
              apiPath: '/api/v2/product/get_model_list',
              method: 'GET',
              query: { item_id: String(it.item_id) },
              accessToken,
              shopId,
              partnerId,
              partnerKey,
              isTest,
            });
            tierVariations = Array.isArray(modRes?.response?.tier_variation) ? modRes.response.tier_variation : [];
          } catch {
            // item simples sem variações
          }

          return {
            ok: true,
            item_id: String(it.item_id),
            item_name: it.item_name || '',
            description: descText,
            description_type: it.description_type || 'normal',
            item_status: it.item_status || '',
            category_id: it.category_id || '',
            pictures,
            tierVariations,
          };
        })
      );

      return res.status(200).json({ ok: true, items });
    }

    // =========================================================================
    // 10. ATUALIZAR ANÚNCIO EXISTENTE NA SHOPEE (UPLOAD DE FOTOS + UPDATE_ITEM)
    // =========================================================================
    if (action === 'update_shopee_item') {
      const {
        accessToken = '',
        shopId = '',
        partnerId = '',
        partnerKey = '',
        isTest = false,
        itemId = '',
        title = '',
        description = '',
        descriptionType = 'normal',
        pictures = [], // [{ shopeeImageId?, url }]
        updatePhotos = false,
        updateTitle = false,
        updateDescription = false,
      } = body;

      if (!accessToken || !shopId) {
        return res.status(400).json({ ok: false, error: 'Conta Shopee não conectada.' });
      }
      const numItemId = Number(String(itemId || '').replace(/\D/g, ''));
      if (!numItemId) return res.status(400).json({ ok: false, error: 'ID do anúncio Shopee inválido.' });

      const updatedFields = [];
      const payload = { item_id: numItemId };
      let uploadedFirstUrl = '';

      if (updatePhotos && Array.isArray(pictures) && pictures.length > 0) {
        const finalImageIds = [];
        for (const p of pictures.slice(0, 9)) {
          if (p?.shopeeImageId) {
            finalImageIds.push(String(p.shopeeImageId).trim());
            if (!uploadedFirstUrl && p.url) uploadedFirstUrl = p.url;
          } else if (p?.url) {
            const up = await uploadImageUrlToShopee({
              imageUrl: String(p.url).trim(),
              accessToken,
              shopId,
              partnerId,
              partnerKey,
              isTest,
            });
            finalImageIds.push(up.imageId);
            if (!uploadedFirstUrl) uploadedFirstUrl = up.imageUrl || p.url;
          }
        }
        if (finalImageIds.length === 0) {
          return res.status(400).json({ ok: false, error: 'Nenhuma foto válida para enviar à Shopee.' });
        }
        payload.image = { image_id_list: finalImageIds };
        updatedFields.push(`fotos (${finalImageIds.length})`);
      }

      if (updateTitle && String(title || '').trim()) {
        payload.item_name = clampTitle(title, 120);
        updatedFields.push('título');
      }

      const cleanDesc = String(description || '').trim();
      if (updateDescription && cleanDesc) {
        if (descriptionType === 'extended') {
          payload.description_type = 'extended';
          payload.description_info = {
            extended_description: {
              field_list: [{ field_type: 'text', text: cleanDesc }],
            },
          };
        } else {
          payload.description = cleanDesc;
        }
        updatedFields.push('descrição');
      }

      if (updatedFields.length === 0) {
        return res.status(400).json({ ok: false, error: 'Selecione ao menos 1 campo (fotos, título ou descrição) para atualizar na Shopee.' });
      }

      try {
        await callShopeeJson({
          apiPath: '/api/v2/product/update_item',
          method: 'POST',
          payload,
          accessToken,
          shopId,
          partnerId,
          partnerKey,
          isTest,
        });
      } catch (err) {
        // Fallback se Shopee exigir formato extended/normal oposto para descrição
        if (updateDescription && String(err?.message || '').toLowerCase().includes('description')) {
          const retryPayload = { ...payload };
          if (retryPayload.description_type === 'extended') {
            delete retryPayload.description_type;
            delete retryPayload.description_info;
            retryPayload.description = cleanDesc;
          } else {
            delete retryPayload.description;
            retryPayload.description_type = 'extended';
            retryPayload.description_info = {
              extended_description: {
                field_list: [{ field_type: 'text', text: cleanDesc }],
              },
            };
          }
          await callShopeeJson({
            apiPath: '/api/v2/product/update_item',
            method: 'POST',
            payload: retryPayload,
            accessToken,
            shopId,
            partnerId,
            partnerKey,
            isTest,
          });
        } else {
          throw err;
        }
      }

      return res.status(200).json({
        ok: true,
        itemId: String(numItemId),
        updatedFields,
        thumbnail: uploadedFirstUrl,
      });
    }

    // =========================================================================
    // 11. METADADOS SHOPEE PARA PUBLICAÇÃO (CATEGORIAS RECOMENDADAS + BUSCA + LOGÍSTICA)
    // =========================================================================
    if (action === 'get_shopee_publish_meta') {
      const {
        accessToken = '',
        shopId = '',
        partnerId = '',
        partnerKey = '',
        isTest = false,
        itemName = '',
        searchQuery = '',
        sampleItemIds = [],
      } = body;

      if (!accessToken || !shopId) {
        return res.status(400).json({ ok: false, error: 'Conta Shopee não conectada.' });
      }

      const effectiveQuery = String(searchQuery || itemName || '').trim();

      const [logRes, recRes, sampleBaseRes, catListRes] = await Promise.all([
        callShopeeJson({
          apiPath: '/api/v2/logistics/get_channel_list',
          method: 'GET',
          accessToken,
          shopId,
          partnerId,
          partnerKey,
          isTest,
        }).catch(() => null),
        effectiveQuery
          ? callShopeeJson({
              apiPath: '/api/v2/product/category_recommend',
              method: 'GET',
              query: { item_name: clampTitle(effectiveQuery, 120) },
              accessToken,
              shopId,
              partnerId,
              partnerKey,
              isTest,
            }).catch(() => null)
          : Promise.resolve(null),
        Array.isArray(sampleItemIds) && sampleItemIds.length > 0
          ? callShopeeJson({
              apiPath: '/api/v2/product/get_item_base_info',
              method: 'GET',
              query: { item_id_list: sampleItemIds.slice(0, 12).map(String).join(',') },
              accessToken,
              shopId,
              partnerId,
              partnerKey,
              isTest,
            }).catch(() => null)
          : Promise.resolve(null),
        callShopeeJson({
          apiPath: '/api/v2/product/get_category',
          method: 'GET',
          query: { language: 'pt-BR' },
          accessToken,
          shopId,
          partnerId,
          partnerKey,
          isTest,
        }).catch(() => null),
      ]);

      const rawLogistics = Array.isArray(logRes?.response?.logistics_channel_list)
        ? logRes.response.logistics_channel_list
        : [];
      const enabledLogistics = rawLogistics
        .filter((c) => c.enabled && (!c.mask_channel_id || Number(c.mask_channel_id) === 0))
        .map((c) => ({
          logistic_id: Number(c.logistics_channel_id),
          name: c.logistics_channel_name || `Canal ${c.logistics_channel_id}`,
          cod_enabled: Boolean(c.cod_enabled),
        }));

      const allCats = Array.isArray(catListRes?.response?.category_list) ? catListRes.response.category_list : [];
      const catById = new Map();
      allCats.forEach((c) => {
        catById.set(Number(c.category_id), {
          id: Number(c.category_id),
          parentId: Number(c.parent_category_id || 0),
          name: String(c.display_category_name || c.original_category_name || `Cat #${c.category_id}`).trim(),
          hasChildren: Boolean(c.has_children),
        });
      });

      const buildCatPath = (cid) => {
        const parts = [];
        let cur = catById.get(Number(cid));
        let guard = 0;
        while (cur && guard < 6) {
          parts.unshift(cur.name);
          cur = cur.parentId ? catById.get(cur.parentId) : null;
          guard++;
        }
        return parts.join(' > ') || `Categoria #${cid}`;
      };

      const recommendedIds = Array.isArray(recRes?.response?.category_id)
        ? recRes.response.category_id.map((x) => Number(x)).filter(Boolean)
        : [];

      const shopCatMap = new Map();
      const sampleItems = Array.isArray(sampleBaseRes?.response?.item_list) ? sampleBaseRes.response.item_list : [];
      sampleItems.forEach((it) => {
        const cid = Number(it.category_id || 0);
        if (cid && !shopCatMap.has(cid)) {
          shopCatMap.set(cid, String(it.item_name || '').slice(0, 38));
        }
      });

      const categories = [];
      const seenCat = new Set();

      recommendedIds.forEach((cid) => {
        if (seenCat.has(cid)) return;
        const meta = catById.get(cid);
        if (meta && meta.hasChildren) return; // Shopee exige categoria folha!
        seenCat.add(cid);
        categories.push({
          category_id: cid,
          label: buildCatPath(cid),
          source: 'recommended',
        });
      });

      // Busca textual nas categorias folha oficiais da Shopee
      const normCat = (s) =>
        String(s || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .trim();
      const tokens = normCat(effectiveQuery)
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3 && !['para', 'com', 'sem', 'dos', 'das', 'por'].includes(t));

      if (tokens.length > 0 && allCats.length > 0) {
        const scored = [];
        for (const c of catById.values()) {
          if (c.hasChildren || seenCat.has(c.id)) continue;
          const fullPath = buildCatPath(c.id);
          const normFull = normCat(fullPath);
          const normLeaf = normCat(c.name);
          let score = 0;
          tokens.forEach((tok) => {
            if (normLeaf.includes(tok)) score += 3;
            else if (normFull.includes(tok)) score += 1;
          });
          if (score > 0) {
            scored.push({ category_id: c.id, label: fullPath, score });
          }
        }
        scored
          .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
          .slice(0, 40)
          .forEach((hit) => {
            seenCat.add(hit.category_id);
            categories.push({
              category_id: hit.category_id,
              label: hit.label,
              source: 'search',
            });
          });
      }

      // Categorias comprovadas já usadas nos anúncios existentes da própria loja
      for (const [cid, exampleName] of shopCatMap.entries()) {
        if (seenCat.has(cid)) continue;
        seenCat.add(cid);
        categories.push({
          category_id: cid,
          label: `${buildCatPath(cid)} (ex: ${exampleName})`,
          source: 'shop_proven',
        });
      }

      return res.status(200).json({
        ok: true,
        logistics: enabledLogistics,
        categories,
      });
    }

    // =========================================================================
    // 12. PUBLICAR NOVO ANÚNCIO NA SHOPEE VIA API OFICIAL (SIMPLES OU MULTI-COR)
    // =========================================================================
    if (action === 'publish_shopee_item') {
      const {
        accessToken = '',
        shopId = '',
        partnerId = '',
        partnerKey = '',
        isTest = false,
        title = '',
        description = '',
        categoryId = 0,
        price = 0,
        stock = 1,
        sku = '',
        weightKg = 0.2,
        dimensionsCm = {},
        pictures = [], // [{ shopeeImageId?, url }]
        logisticIds = [],
        publishPaused = true,
        promoDealPrice = 0,
        colorVariants = [], // [{ color, sku, stock, price, imageUrl? }]
      } = body;

      if (!accessToken || !shopId) {
        return res.status(400).json({ ok: false, error: 'Conta Shopee não conectada.' });
      }
      const numCatId = Number(categoryId || 0);
      if (!numCatId) {
        return res.status(400).json({ ok: false, error: 'Selecione uma categoria válida da Shopee antes de publicar.' });
      }
      const cleanTitle = clampTitle(title, 120);
      if (cleanTitle.length < 5) {
        return res.status(400).json({ ok: false, error: 'Título da Shopee muito curto.' });
      }
      let cleanDesc = String(description || '').trim();
      if (cleanDesc.length < 25) {
        cleanDesc = `${cleanTitle}\n\nPeça exclusiva produzida em impressão 3D com acabamento de alta precisão pela A&M 3D. Envio rápido e bem embalado para todo o Brasil.`;
      }
      if (cleanDesc.length > 3000) cleanDesc = cleanDesc.slice(0, 2995);

      const numPrice = Number(Number(price || 0).toFixed(2));
      if (!(numPrice > 0)) {
        return res.status(400).json({ ok: false, error: 'Preço de cadastro da Shopee inválido.' });
      }
      const numStock = Math.max(1, parseInt(stock, 10) || 1);
      const safeWeight = Math.max(0.05, Math.min(30, Number(Number(weightKg || 0.2).toFixed(3))));
      const pkgL = Math.max(5, Math.round(Number(dimensionsCm?.length || 16)));
      const pkgW = Math.max(5, Math.round(Number(dimensionsCm?.width || 12)));
      const pkgH = Math.max(2, Math.round(Number(dimensionsCm?.height || 10)));

      // 1. Sobe fotos para o Media Space da Shopee (máx 9 fotos)
      const uploadedImageIds = [];
      const uploadedUrlToId = new Map();
      let firstThumbUrl = '';
      for (const p of (Array.isArray(pictures) ? pictures : []).slice(0, 9)) {
        if (p?.shopeeImageId) {
          const sid = String(p.shopeeImageId).trim();
          uploadedImageIds.push(sid);
          if (p.url) {
            uploadedUrlToId.set(String(p.url).trim(), sid);
            if (!firstThumbUrl) firstThumbUrl = String(p.url).trim();
          }
        } else if (p?.url) {
          const up = await uploadImageUrlToShopee({
            imageUrl: String(p.url).trim(),
            accessToken,
            shopId,
            partnerId,
            partnerKey,
            isTest,
          });
          uploadedImageIds.push(up.imageId);
          uploadedUrlToId.set(String(p.url).trim(), up.imageId);
          if (!firstThumbUrl) firstThumbUrl = up.imageUrl || String(p.url).trim();
        }
      }
      if (uploadedImageIds.length === 0) {
        return res.status(400).json({ ok: false, error: 'Adicione ao menos 1 foto antes de publicar na Shopee.' });
      }

      // 2. Garante canais logísticos habilitados da loja
      let finalLogisticIds = (Array.isArray(logisticIds) ? logisticIds : []).map(Number).filter(Boolean);
      if (finalLogisticIds.length === 0) {
        const logRes = await callShopeeJson({
          apiPath: '/api/v2/logistics/get_channel_list',
          method: 'GET',
          accessToken,
          shopId,
          partnerId,
          partnerKey,
          isTest,
        });
        const list = Array.isArray(logRes?.response?.logistics_channel_list) ? logRes.response.logistics_channel_list : [];
        finalLogisticIds = list
          .filter((c) => c.enabled && (!c.mask_channel_id || Number(c.mask_channel_id) === 0))
          .map((c) => Number(c.logistics_channel_id))
          .filter(Boolean);
      }
      if (finalLogisticIds.length === 0) {
        return res.status(400).json({ ok: false, error: 'Nenhum canal de frete habilitado encontrado na sua conta Shopee.' });
      }

      const activeVariants = (Array.isArray(colorVariants) ? colorVariants : [])
        .filter((v) => v && v.enabled !== false && String(v.color || '').trim());
      const hasMultiVars = activeVariants.length >= 2;
      const totalStockForAdd = hasMultiVars
        ? Math.max(1, activeVariants.reduce((acc, v) => acc + Math.max(1, parseInt(v.stock, 10) || 1), 0))
        : numStock;

      // Resolve location_id se a loja usar armazém/location_id na Shopee API v2
      let locationId = '';
      try {
        const whRes = await callShopeeJson({
          apiPath: '/api/v2/shop/get_warehouse_detail',
          method: 'GET',
          accessToken,
          shopId,
          partnerId,
          partnerKey,
          isTest,
        });
        const whList = Array.isArray(whRes?.response) ? whRes.response : (Array.isArray(whRes?.response?.warehouse_list) ? whRes.response.warehouse_list : []);
        const firstWh = whList.find((w) => w?.location_id);
        if (firstWh?.location_id) locationId = String(firstWh.location_id).trim();
      } catch {
        // loja sem multi-armazém
      }
      const makeSellerStock = (qty) => (locationId ? [{ location_id: locationId, stock: qty }] : [{ stock: qty }]);

      // Resolve atributos obrigatórios da categoria Shopee automaticamente (ex: Bluetooth/RF -> Não, Origem -> Brasil, Material -> Plástico/PLA)
      const autoAttributeList = [];
      try {
        let rawAttrs = [];
        try {
          const treeRes = await callShopeeJson({
            apiPath: '/api/v2/product/get_attribute_tree',
            method: 'GET',
            query: { category_id_list: String(numCatId), language: 'pt-BR' },
            accessToken,
            shopId,
            partnerId,
            partnerKey,
            isTest,
          });
          const treeList = Array.isArray(treeRes?.response?.list) ? treeRes.response.list : [];
          rawAttrs = Array.isArray(treeList[0]?.attribute_tree) ? treeList[0].attribute_tree : [];
        } catch {
          const attrRes = await callShopeeJson({
            apiPath: '/api/v2/product/get_attributes',
            method: 'GET',
            query: { category_id: numCatId, language: 'pt-BR' },
            accessToken,
            shopId,
            partnerId,
            partnerKey,
            isTest,
          });
          rawAttrs = Array.isArray(attrRes?.response?.attribute_list) ? attrRes.response.attribute_list : [];
        }

        const normAttr = (s) =>
          String(s || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();

        const pickOption = (vals, patterns = []) => {
          for (const pat of patterns) {
            const hit = vals.find((v) => {
              const nm = normAttr(v.display_value_name || v.name || v.original_value_name || '');
              return pat instanceof RegExp ? pat.test(nm) : nm === pat || nm.includes(pat);
            });
            if (hit) return hit;
          }
          return null;
        };

        for (const attr of rawAttrs) {
          const isMandatory = Boolean(attr?.mandatory ?? attr?.is_mandatory ?? attr?.attribute_info?.is_mandatory);
          if (!isMandatory) continue;

          const attrId = Number(attr.attribute_id);
          if (!attrId) continue;

          const attrName = normAttr(
            attr.display_attribute_name || attr.name || attr.original_attribute_name || ''
          );
          const vals = Array.isArray(attr.attribute_value_list) ? attr.attribute_value_list : [];
          const inputType = String(attr.input_type || attr?.attribute_info?.input_type || '').toUpperCase();
          const valType = String(attr.input_validation_type || attr?.attribute_info?.input_validation_type || '').toUpperCase();
          const units = Array.isArray(attr.attribute_unit) ? attr.attribute_unit : (Array.isArray(attr?.attribute_info?.attribute_unit_list) ? attr.attribute_info.attribute_unit_list : []);
          const firstUnit = units[0] ? String(units[0]) : '';

          if (vals.length > 0) {
            let chosen = null;
            if (/bluetooth|wireless|radio|rf|bateria|battery|perigos|danger|inflam|liquid|anatel|inmetro|eletric|pilha|wifi|wi-fi|certific/i.test(attrName)) {
              chosen = pickOption(vals, [/^nao$/, /^no$/, /^nao\b/, /^no\b/, /nao se aplica/, /nenhum/, /none/, /sem /]);
            } else if (/pais|country|origem|origin/i.test(attrName)) {
              chosen = pickOption(vals, [/brasil/, /brazil/]);
            } else if (/material/i.test(attrName)) {
              chosen = pickOption(vals, [/\bpla\b/, /plastico/, /plastic/, /resina/, /outros?/]);
            } else if (/garantia|warranty/i.test(attrName)) {
              chosen = pickOption(vals, [/sem garantia/, /no warranty/, /vendedor/, /supplier/, /1 mes/, /3 mes/]);
            } else if (/condicao|condition/i.test(attrName)) {
              chosen = pickOption(vals, [/novo/, /new/]);
            } else if (/quantidade|quantity|pack/i.test(attrName)) {
              chosen = pickOption(vals, [/^1$/, /^1\b/]);
            }

            if (!chosen) {
              chosen = pickOption(vals, [/^nao$/, /^no$/, /nao se aplica/, /outros?/, /other/, /universal/, /padrao/]) || vals[0];
            }

            if (chosen?.value_id !== undefined && chosen?.value_id !== null) {
              autoAttributeList.push({
                attribute_id: attrId,
                attribute_value_list: [
                  {
                    value_id: Number(chosen.value_id),
                    ...(chosen.original_value_name ? { original_value_name: String(chosen.original_value_name) } : {}),
                  },
                ],
              });
            }
          } else {
            // Campo de texto ou número livre obrigatório
            let textVal = 'Não se aplica';
            if (/int|float|num/i.test(valType) || /quantidade|quantity|peso|altura|largura|comprimento/i.test(attrName)) {
              textVal = '1';
            } else if (/material/i.test(attrName)) {
              textVal = 'PLA';
            } else if (/modelo|model/i.test(attrName)) {
              textVal = cleanTitle.slice(0, 40);
            } else if (/marca|brand/i.test(attrName)) {
              textVal = 'A&M 3D';
            } else if (inputType.includes('COMBO')) {
              textVal = 'Não';
            }
            autoAttributeList.push({
              attribute_id: attrId,
              attribute_value_list: [
                {
                  value_id: 0,
                  original_value_name: textVal,
                  ...(firstUnit ? { value_unit: firstUnit } : {}),
                },
              ],
            });
          }
        }
      } catch (attrErr) {
        console.warn('[listing-generator] Aviso ao ler atributos obrigatórios Shopee:', attrErr?.message || attrErr);
      }

      const addPayload = {
        original_price: numPrice,
        description: cleanDesc,
        weight: safeWeight,
        item_name: cleanTitle,
        item_status: publishPaused ? 'UNLIST' : 'NORMAL',
        dimension: {
          package_length: pkgL,
          package_width: pkgW,
          package_height: pkgH,
        },
        logistic_info: finalLogisticIds.map((lid) => ({ logistic_id: lid, enabled: true })),
        category_id: numCatId,
        image: { image_id_list: uploadedImageIds },
        seller_stock: makeSellerStock(totalStockForAdd),
        brand: { brand_id: 0, original_brand_name: 'NoBrand' },
        item_sku: String(sku || '').trim().slice(0, 100),
        condition: 'NEW',
        ...(autoAttributeList.length > 0 ? { attribute_list: autoAttributeList } : {}),
      };

      let addResp;
      try {
        addResp = await callShopeeJson({
          apiPath: '/api/v2/product/add_item',
          method: 'POST',
          payload: addPayload,
          accessToken,
          shopId,
          partnerId,
          partnerKey,
          isTest,
        });
      } catch (addErr) {
        const msg = String(addErr?.message || '');
        if (msg.toLowerCase().includes('description_info') || msg.toLowerCase().includes('extended')) {
          const retryPayload = { ...addPayload };
          delete retryPayload.description;
          retryPayload.description_type = 'extended';
          retryPayload.description_info = {
            extended_description: {
              field_list: [{ field_type: 'text', text: cleanDesc }],
            },
          };
          addResp = await callShopeeJson({
            apiPath: '/api/v2/product/add_item',
            method: 'POST',
            payload: retryPayload,
            accessToken,
            shopId,
            partnerId,
            partnerKey,
            isTest,
          });
        } else {
          throw addErr;
        }
      }

      const createdItemId = String(addResp?.response?.item_id || '');
      if (!createdItemId) {
        throw new Error('A Shopee não retornou o ID do anúncio criado.');
      }

      // 3. Se houver 2+ cores, inicializa as variações automaticamente via init_tier_variation
      let variationsCreated = [];
      let variationsWarning = '';
      if (hasMultiVars) {
        try {
          const optionList = activeVariants.map((v, idx) => {
            const imgId = (v.imageUrl && uploadedUrlToId.get(String(v.imageUrl).trim())) || uploadedImageIds[idx] || uploadedImageIds[0];
            return {
              option: String(v.color).trim().slice(0, 20),
              ...(imgId ? { image: { image_id: imgId } } : {}),
            };
          });
          const modelList = activeVariants.map((v, idx) => ({
            tier_index: [idx],
            original_price: Number(Number(v.price || numPrice).toFixed(2)),
            model_sku: String(v.sku || `${sku} ${v.color}`).trim().slice(0, 100),
            seller_stock: makeSellerStock(Math.max(1, parseInt(v.stock, 10) || 1)),
          }));

          const tierRes = await callShopeeJson({
            apiPath: '/api/v2/product/init_tier_variation',
            method: 'POST',
            payload: {
              item_id: Number(createdItemId),
              tier_variation: [
                {
                  name: 'Cor',
                  option_list: optionList,
                },
              ],
              model: modelList,
            },
            accessToken,
            shopId,
            partnerId,
            partnerKey,
            isTest,
          });
          const createdModels = Array.isArray(tierRes?.response?.model) ? tierRes.response.model : [];
          variationsCreated = createdModels.map((m, idx) => {
            const srcV = activeVariants[idx] || {};
            return {
              id: String(m.model_id),
              model_id: Number(m.model_id),
              name: srcV.color || `Cor ${idx + 1}`,
              label: srcV.color || `Cor ${idx + 1}`,
              sku: srcV.sku || m.model_sku || '',
              price: Number(srcV.price || numPrice),
              stock: Math.max(1, parseInt(srcV.stock, 10) || 1),
              stock_ml: Math.max(1, parseInt(srcV.stock, 10) || 1),
              ft_id: srcV.ftVarLink || null,
            };
          });
        } catch (varErr) {
          variationsWarning = `Anúncio criado na Shopee (#${createdItemId}), mas as variações de cor precisam ser ajustadas no Seller Center (${varErr?.message || String(varErr)}).`;
        }
      }

      // 4. Se foi criado no Preço Cadastro "De" com preço promocional alvo (ex: -30% OFF), já coloca em campanha de desconto na Shopee!
      let promoApplied = false;
      let promoReason = '';
      const cleanDeal = Number(Number(promoDealPrice || 0).toFixed(2));
      if (cleanDeal > 0 && cleanDeal < numPrice * 0.96) {
        try {
          let targetDiscountId = 0;
          try {
            const listRes = await callShopeeJson({
              apiPath: '/api/v2/discount/get_discount_list',
              method: 'GET',
              query: { discount_status: 'ongoing', page_no: 1, page_size: 20 },
              accessToken,
              shopId,
              partnerId,
              partnerKey,
              isTest,
            });
            const dList = Array.isArray(listRes?.response?.discount_list) ? listRes.response.discount_list : [];
            const ongoing = dList.find((d) => d?.discount_id);
            if (ongoing?.discount_id) targetDiscountId = Number(ongoing.discount_id);
          } catch {
            // cria nova campanha abaixo
          }

          if (!targetDiscountId) {
            const nowSec = Math.floor(Date.now() / 1000) + 120;
            const endSec = nowSec + 60 * 24 * 60 * 60;
            const newDisc = await callShopeeJson({
              apiPath: '/api/v2/discount/add_discount',
              method: 'POST',
              payload: {
                discount_name: `Oferta AM3D ${new Date().toISOString().slice(0, 10)}`,
                start_time: nowSec,
                end_time: endSec,
              },
              accessToken,
              shopId,
              partnerId,
              partnerKey,
              isTest,
            });
            targetDiscountId = Number(newDisc?.response?.discount_id || 0);
          }

          if (targetDiscountId) {
            const itemPromoPayload = variationsCreated.length > 0
              ? {
                  item_id: Number(createdItemId),
                  purchase_limit: 0,
                  model_list: variationsCreated.map((v) => ({
                    model_id: Number(v.model_id),
                    model_promotion_price: cleanDeal,
                  })),
                }
              : {
                  item_id: Number(createdItemId),
                  purchase_limit: 0,
                  item_promotion_price: cleanDeal,
                };

            const addDiscRes = await callShopeeJson({
              apiPath: '/api/v2/discount/add_discount_item',
              method: 'POST',
              payload: {
                discount_id: targetDiscountId,
                item_list: [itemPromoPayload],
              },
              accessToken,
              shopId,
              partnerId,
              partnerKey,
              isTest,
            });
            const errList = Array.isArray(addDiscRes?.response?.error_list) ? addDiscRes.response.error_list : [];
            if (errList.length > 0) {
              promoReason = errList.map((e) => e.fail_message || e.fail_error).join(' | ');
            } else {
              promoApplied = true;
            }
          }
        } catch (promoErr) {
          promoReason = promoErr?.message || 'Aplique a promoção pela aba IA & Ads → Shopee.';
        }
      }

      return res.status(200).json({
        ok: true,
        itemId: createdItemId,
        status: publishPaused ? 'paused' : 'active',
        permalink: `https://shopee.com.br/product/${shopId}/${createdItemId}`,
        thumbnail: firstThumbUrl,
        variationsCreated,
        variationsWarning,
        promoApplied,
        promoDealPrice: promoApplied ? cleanDeal : null,
        promoReason,
      });
    }

    return res.status(400).json({ ok: false, error: `Ação desconhecida: ${action}` });
  } catch (err) {
    console.error('[listing-generator] Erro:', err);
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
}
