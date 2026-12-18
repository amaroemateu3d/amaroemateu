// ============================================================================
// GERADOR DE ANÚNCIOS COM IA (MERCADO LIVRE, SHOPEE & SITE OFICIAL — AM3D)
// Ações suportadas via POST /api/listing-generator:
//   - generate_marketplace_photo : cria foto 1:1 (Capa Fundo Branco ML, Ambientada, Close, Presente) via Gemini Image / Nano Banana
//   - suggest_photo_scenes       : gera 5 sugestões rotativas de cena de marketplace com base na foto + FT
//   - generate_listing_copy      : gera 3 títulos ML (<=60), 2 títulos Shopee (<=120), título Site, descrição e ficha técnica
//   - predict_ml_category        : consulta o Preditor Oficial do ML + atributos obrigatórios da categoria
//   - publish_ml_item            : cria anúncio no Mercado Livre (Pausado p/ revisão ou Ativo) + vincula na FT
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
1. "ml_titles": array com EXATAMENTE 3 opções de título SEO para Mercado Livre. CADA título deve ter entre 45 e 60 CARACTERES (NUNCA passe de 60 caracteres!), sem palavras promocionais proibidas ("oferta", "frete grátis", "promoção", "barato"), sem ALL CAPS, com palavras-chave reais que o cliente digita na busca do ML.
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
    // 4. PREDITOR DE CATEGORIA E ATRIBUTOS OBRIGATÓRIOS DO MERCADO LIVRE
    // =========================================================================
    if (action === 'predict_ml_category') {
      const { query = '', accessToken = '' } = body;
      const q = String(query || '').trim();
      if (!q) return res.status(400).json({ ok: false, error: 'Informe um título para consultar categorias do ML.' });

      const mlHeaders = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
      const predResp = await fetch(
        `https://api.mercadolibre.com/sites/MLB/domain_discovery/search?limit=5&q=${encodeURIComponent(q)}`,
        { headers: mlHeaders }
      );
      const predData = await predResp.json().catch(() => []);
      const categories = (Array.isArray(predData) ? predData : []).map((d) => ({
        category_id: d.category_id,
        category_name: d.category_name,
        domain_id: d.domain_id,
        domain_name: d.domain_name,
        attributes: Array.isArray(d.attributes) ? d.attributes : [],
      }));

      let requiredAttributes = [];
      let topCategoryPath = '';
      if (categories[0]?.category_id) {
        const [catResp, attrResp] = await Promise.all([
          fetch(`https://api.mercadolibre.com/categories/${categories[0].category_id}`, { headers: mlHeaders }),
          fetch(`https://api.mercadolibre.com/categories/${categories[0].category_id}/attributes`, { headers: mlHeaders }),
        ]);
        const catInfo = catResp.ok ? await catResp.json().catch(() => ({})) : {};
        const attrList = attrResp.ok ? await attrResp.json().catch(() => []) : [];
        if (Array.isArray(catInfo.path_from_root)) {
          topCategoryPath = catInfo.path_from_root.map((p) => p.name).join(' > ');
        }
        requiredAttributes = (Array.isArray(attrList) ? attrList : [])
          .filter((a) => a?.tags?.required || a?.tags?.catalog_required || a?.tags?.new_required)
          .filter((a) => !['GTIN', 'ITEM_CONDITION', 'SELLER_PACKAGE_HEIGHT', 'SELLER_PACKAGE_WIDTH', 'SELLER_PACKAGE_LENGTH', 'SELLER_PACKAGE_WEIGHT'].includes(a.id))
          .slice(0, 14)
          .map((a) => ({
            id: a.id,
            name: a.name,
            value_type: a.value_type,
            values: Array.isArray(a.values) ? a.values.slice(0, 15).map((v) => ({ id: v.id, name: v.name })) : [],
          }));
      }

      return res.status(200).json({
        ok: true,
        categories,
        topCategoryPath,
        requiredAttributes,
      });
    }

    // =========================================================================
    // 5. PUBLICAR ANÚNCIO DIRETO NO MERCADO LIVRE (PAUSADO OU ATIVO)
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

      const attrList = [
        { id: 'BRAND', value_name: String(attributes.brand || 'A&M 3D').trim() },
        { id: 'MODEL', value_name: String(attributes.model || clampTitle(title, 45)).trim() },
        { id: 'EMPTY_GTIN_REASON', value_id: '17055160' }, // Produto artesanal / sem código de barras
      ];
      if (sku) {
        attrList.push({ id: 'SELLER_SKU', value_name: String(sku).trim() });
      }
      if (attributes.color) {
        attrList.push({ id: 'COLOR', value_name: String(attributes.color).trim() });
      }
      if (attributes.material) {
        attrList.push({ id: 'MATERIAL', value_name: String(attributes.material).trim() });
      }

      // Atributos obrigatórios extras da categoria preenchidos pelo usuário
      const usedIds = new Set(attrList.map((a) => a.id));
      (Array.isArray(extraAttributes) ? extraAttributes : []).forEach((ea) => {
        if (ea?.id && ea?.value_name && !usedIds.has(ea.id)) {
          usedIds.add(ea.id);
          attrList.push({ id: ea.id, value_name: String(ea.value_name).trim() });
        }
      });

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

      const ensureAttr = (id, valueObj) => {
        if (usedIds.has(id)) return;
        usedIds.add(id);
        attrList.push({ id, ...valueObj });
      };

      ensureAttr('SELLER_PACKAGE_LENGTH', { value_name: `${pkgL} cm` });
      ensureAttr('SELLER_PACKAGE_WIDTH', { value_name: `${pkgW} cm` });
      ensureAttr('SELLER_PACKAGE_HEIGHT', { value_name: `${pkgH} cm` });
      ensureAttr('SELLER_PACKAGE_WEIGHT', { value_name: `${pkgWeightG} g` });

      const cleanTitle = clampTitle(title, 60);

      // Busca atributos obrigatórios da categoria no ML e auto-preenche qualquer campo burocrático faltante (ex.: Coleção, Linha, Personagem, Idade, Articulado, Dimensões)
      const buildSmartAttrValue = (attr) => {
        const id = String(attr.id || '').toUpperCase();
        const nameLower = String(attr.name || '').toLowerCase();
        const vt = String(attr.value_type || '').toLowerCase();
        const vals = Array.isArray(attr.values) ? attr.values : [];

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
          const yes = /articulad|flex|drag[ãa]o|esqueleto|caranguejo|dinossauro|t-rex/i.test(cleanTitle);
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

      let catAttrsAll = [];
      try {
        const attrResp = await fetch(`https://api.mercadolibre.com/categories/${encodeURIComponent(categoryId)}/attributes`, { headers: mlHeaders });
        if (attrResp.ok) {
          const list = await attrResp.json().catch(() => []);
          catAttrsAll = Array.isArray(list) ? list : [];
          const skipIds = new Set(['GTIN', 'ITEM_CONDITION', 'PACKAGE_HEIGHT', 'PACKAGE_WIDTH', 'PACKAGE_LENGTH', 'PACKAGE_WEIGHT']);
          for (const a of catAttrsAll) {
            if (!a?.id || usedIds.has(a.id) || skipIds.has(a.id)) continue;
            const tags = a.tags || {};
            if (tags.required || tags.catalog_required || tags.new_required) {
              ensureAttr(a.id, buildSmartAttrValue(a));
            }
          }
        }
      } catch {
        // segue normalmente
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

      const basePayload = {
        category_id: String(categoryId).trim(),
        price: Number(numPrice.toFixed(2)),
        currency_id: 'BRL',
        available_quantity: Math.max(1, parseInt(availableQuantity, 10) || 1),
        buying_mode: 'buy_it_now',
        condition: 'new',
        listing_type_id: listingTypeId || 'gold_special',
        pictures: cleanPics.slice(0, 10).map((source) => ({ source })),
        attributes: attrList,
        sale_terms: [
          { id: 'WARRANTY_TYPE', value_name: 'Garantia do vendedor' },
          { id: 'WARRANTY_TIME', value_name: '30 dias' },
        ],
      };
      if (sku && String(sku).trim()) {
        basePayload.seller_custom_field = String(sku).trim();
      }

      const tryCreateItem = async (payloadBase) => {
        const attempts = isUserProductSeller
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

      // Se o ML ainda reclamar de algum atributo condicional obrigatório (ex.: "Coleção" / "Personagem"), preenche automaticamente e tenta +1 vez!
      if ((!createResp?.ok || !created?.id) && catAttrsAll.length > 0 && Array.isArray(created?.cause)) {
        const causeText = created.cause.map((c) => `${c.code || ''} ${c.message || ''}`).join(' ').toLowerCase();
        let addedExtra = false;
        for (const a of catAttrsAll) {
          if (!a?.id || usedIds.has(a.id)) continue;
          const idLow = String(a.id).toLowerCase();
          const nameLow = String(a.name || '').toLowerCase();
          if (causeText.includes(idLow) || (nameLow.length >= 3 && causeText.includes(nameLow))) {
            ensureAttr(a.id, buildSmartAttrValue(a));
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
        return res.status(createResp?.status || 400).json({
          ok: false,
          error: `${created?.message || 'Erro ao criar anúncio no Mercado Livre'}${causes ? ` — ${causes}` : ''}`,
          raw: created,
        });
      }

      const itemId = created.id;

      // Adiciona descrição em texto puro
      if (description && String(description).trim()) {
        await fetch(`https://api.mercadolibre.com/items/${itemId}/description`, {
          method: 'POST',
          headers: mlHeaders,
          body: JSON.stringify({ plain_text: String(description).trim() }),
        }).catch(() => {});
      }

      // Se o usuário marcou "Criar Pausado para revisar antes de ativar", pausa imediatamente!
      let finalStatus = created.status || 'active';
      if (publishPaused) {
        const pauseResp = await fetch(`https://api.mercadolibre.com/items/${itemId}`, {
          method: 'PUT',
          headers: mlHeaders,
          body: JSON.stringify({ status: 'paused' }),
        });
        if (pauseResp.ok) {
          finalStatus = 'paused';
        }
      }

      return res.status(200).json({
        ok: true,
        itemId,
        permalink: created.permalink || `https://produto.mercadolivre.com.br/${itemId}`,
        status: finalStatus,
        thumbnail: created.secure_thumbnail || created.thumbnail || cleanPics[0],
        price: Number(created.price || numPrice),
      });
    }

    return res.status(400).json({ ok: false, error: `Ação desconhecida: ${action}` });
  } catch (err) {
    console.error('[listing-generator] Erro:', err);
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
}
