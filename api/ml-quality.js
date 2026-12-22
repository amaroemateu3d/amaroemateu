// ============================================================================
// MAPEADOR DE QUALIDADE & RANKING DO MERCADO LIVRE (SCORE 0–100 + LINKS DIRETOS)
// Consulta oficialmente GET /item/{id}/performance para todos os anúncios ativos,
// separa o que é GRÁTIS/TÉCNICO vs COMERCIAL e gera explicação prática + link
// direto do Mercado Livre para cada tarefa que o robô não pode fazer sozinho.
// ============================================================================

const ML_API_BASE = 'https://api.mercadolibre.com';

const GOAL_GUIDE_MAP = {
  UP_SHORTS: {
    kind: 'free_tech',
    impact: 'alto',
    explanation:
      'Suba um vídeo curto vertical (15s–60s) mostrando a peça girando ou em uso — pode usar um vídeo do Meshy Pro ou gravado no celular! Dá salto imediato na nota e nos cliques.',
  },
  UP_PICTURES: {
    kind: 'free_tech',
    impact: 'alto',
    explanation:
      'Adicione pelo menos 3 a 5 fotos nítidas 1200×1200 (capa fundo branco + ambientada + foto técnica de medidas). Use o Gerador de Anúncios se quiser criar rápido.',
  },
  UP_TECHNICAL_SPECIFICATIONS_MAIN: {
    kind: 'free_tech',
    impact: 'alto',
    explanation:
      'Preencha os campos principais da Ficha Técnica pelo link ao lado (Marca, Modelo, Material, Medidas). Melhora o filtro de busca do ML e reduz perguntas.',
  },
  UP_TECHNICAL_SPECIFICATIONS_SECONDARY: {
    kind: 'free_tech',
    impact: 'medio',
    explanation:
      'Complete as características secundárias da Ficha Técnica no link ao lado — ajuda o algoritmo a mostrar o anúncio em mais buscas específicas.',
  },
  UP_GTIN: {
    kind: 'free_tech',
    impact: 'medio',
    explanation:
      'Informe o código de barras EAN/GTIN (quando tiver GS1) ou confirme o motivo "Produto artesanal / sem código" pelo link ao lado.',
  },
  UP_TITLE: {
    kind: 'free_tech',
    impact: 'alto',
    explanation:
      'Enriqueça o título com palavras-chave reais de busca (entre 45 e 60 caracteres, sem palavras promocionais) pelo link ao lado.',
  },
  UP_STOCK_DEPOSITO: {
    kind: 'free_tech',
    impact: 'alto',
    explanation:
      'O ML penaliza anúncios com apenas 1 unidade! Produza mais peças e mantenha pelo menos 2+ unidades disponíveis no estoque.',
  },
  UP_STOCK_AVAILABILITY_TIME: {
    kind: 'free_tech',
    impact: 'alto',
    explanation:
      'Remova o "prazo de fabricação/disponibilidade" deixando como Pronta Entrega — anúncios com prazo perdem muita posição nas buscas.',
  },
  UP_PROMOTIONS: {
    kind: 'commercial',
    impact: 'alto',
    explanation:
      'Ative uma promoção de desconto (preço riscado "De / Por"). Dica de margem: se o preço atual já estiver apertado, suba primeiro o preço cheio (ex.: até R$ 78,90 p/ não disparar frete grátis) e aplique o desconto voltando ao preço alvo.',
  },
  UP_FINANCING: {
    kind: 'commercial',
    impact: 'medio',
    explanation:
      'Mudar de Clássico (11,5%) para Premium sem juros (16,5%) sobe a nota na hora — só faça se a margem continuar saudável (≥ 25%–30%) com +5% de taxa.',
  },
  UP_FREE_SHIPPING: {
    kind: 'commercial',
    impact: 'baixo',
    explanation:
      'Atenção à margem: Frete Grátis abaixo de R$ 79 custa ~R$ 18,50 do seu bolso! Só ative se o ticket for ≥ R$ 79 (ou em kits de maior valor).',
  },
  UP_ME_FLEX_ITEM_OPTIN: {
    kind: 'logistics',
    impact: 'opcional',
    explanation:
      'Envios Flex é entrega no mesmo dia por motoboy (normalmente só para capitais). Se você despacha em ponto de entrega no interior, pode ignorar tranquilamente — sem Flex você já chega a 80–90+ Profissional!',
  },
};

function classifyGoal(varObj, bucketType, itemId) {
  const key = String(varObj?.key || '').toUpperCase();
  const guide = GOAL_GUIDE_MAP[key] || null;
  const firstRule = Array.isArray(varObj?.rules) ? varObj.rules[0] : null;
  const wordings = firstRule?.wordings || {};

  const fallbackUrl =
    key === 'UP_PROMOTIONS'
      ? `https://www.mercadolivre.com.br/anuncios/lista/promos?search=${encodeURIComponent(itemId)}`
      : `https://www.mercadolivre.com.br/anuncios/lista?filters=OMNI_ACTIVE&search=${encodeURIComponent(itemId)}`;

  const kind = guide?.kind || (bucketType === 'USER_PRODUCT' ? 'free_tech' : 'commercial');
  const impact = guide?.impact || (kind === 'free_tech' ? 'alto' : 'medio');

  return {
    key,
    kind, // 'free_tech' | 'commercial' | 'logistics'
    impact,
    title: String(varObj?.title || firstRule?.key || key).trim(),
    mlTip: String(wordings?.title || '').trim(),
    explanation:
      guide?.explanation ||
      String(wordings?.title || 'Clique no link ao lado para ajustar esta recomendação diretamente no painel do Mercado Livre.').trim(),
    actionLabel: String(wordings?.label || 'Resolver no ML').trim(),
    actionUrl: String(wordings?.link || fallbackUrl).trim(),
  };
}

async function fetchSinglePerformance(item, mlHeaders) {
  const itemId = String(item?.ml_item_id || '').trim();
  if (!itemId) return null;
  try {
    const resp = await fetch(`${ML_API_BASE}/item/${encodeURIComponent(itemId)}/performance`, {
      headers: mlHeaders,
    });
    if (!resp.ok) {
      return {
        ml_item_id: itemId,
        ft_id: item.ft_id || '',
        title: item.title || itemId,
        thumbnail_url: item.thumbnail_url || '',
        permalink: item.permalink || `https://produto.mercadolivre.com.br/${itemId}`,
        price: Number(item.price || 0),
        price_promo: Number(item.price_promo || 0),
        stock_ml: Number(item.stock_ml || 0),
        score: null,
        level: 'unknown',
        levelWording: 'Sem cálculo',
        productScore: null,
        conditionsScore: null,
        completedCount: 0,
        pendingGoals: [],
        freeTechPendingCount: 0,
        commercialPendingCount: 0,
        error: `HTTP ${resp.status}`,
      };
    }

    const perf = await resp.json().catch(() => ({}));
    const buckets = Array.isArray(perf?.buckets) ? perf.buckets : [];
    const prodBucket = buckets.find((b) => b.type === 'USER_PRODUCT' || b.key === 'USER_PRODUCT');
    const itemBucket = buckets.find((b) => b.type === 'ITEM' || b.key === itemId);

    const pendingGoals = [];
    let completedCount = 0;

    for (const b of buckets) {
      const vars = Array.isArray(b?.variables) ? b.variables : [];
      for (const v of vars) {
        const st = String(v?.status || '').toUpperCase();
        if (st === 'COMPLETED') {
          completedCount++;
        } else if (st === 'PENDING') {
          pendingGoals.push(classifyGoal(v, b.type, itemId));
        }
      }
    }

    // Ordena objetivos: 1º Grátis/Técnicos, 2º Comerciais (Promoção/Sem Juros), 3º Logística opcional (Flex)
    const kindOrder = { free_tech: 0, commercial: 1, logistics: 2 };
    pendingGoals.sort((a, b) => (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9));

    const freeTechPendingCount = pendingGoals.filter((g) => g.kind === 'free_tech').length;
    const commercialPendingCount = pendingGoals.filter((g) => g.kind === 'commercial').length;

    return {
      ml_item_id: itemId,
      ft_id: item.ft_id || '',
      title: item.title || itemId,
      thumbnail_url: item.thumbnail_url || '',
      permalink: item.permalink || `https://produto.mercadolivre.com.br/${itemId}`,
      price: Number(item.price || 0),
      price_promo: Number(item.price_promo || 0),
      stock_ml: Number(item.stock_ml || 0),
      score: typeof perf?.score === 'number' ? perf.score : null,
      level: String(perf?.level || 'medium'),
      levelWording: String(perf?.level_wording || (perf?.score >= 80 ? 'Profissional' : perf?.score >= 60 ? 'Satisfatória' : 'Básica')),
      productScore: typeof prodBucket?.score === 'number' ? prodBucket.score : null,
      conditionsScore: typeof itemBucket?.score === 'number' ? itemBucket.score : null,
      completedCount,
      pendingGoals,
      freeTechPendingCount,
      commercialPendingCount,
      calculatedAt: perf?.calculated_at || null,
    };
  } catch (err) {
    return {
      ml_item_id: itemId,
      ft_id: item.ft_id || '',
      title: item.title || itemId,
      thumbnail_url: item.thumbnail_url || '',
      permalink: item.permalink || `https://produto.mercadolivre.com.br/${itemId}`,
      price: Number(item.price || 0),
      price_promo: Number(item.price_promo || 0),
      stock_ml: Number(item.stock_ml || 0),
      score: null,
      level: 'unknown',
      levelWording: 'Erro',
      productScore: null,
      conditionsScore: null,
      completedCount: 0,
      pendingGoals: [],
      freeTechPendingCount: 0,
      commercialPendingCount: 0,
      error: err?.message || String(err),
    };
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
    const { accessToken = '', items = [] } = body;

    if (!accessToken) {
      return res.status(400).json({ ok: false, error: 'Token do Mercado Livre não informado.' });
    }
    const cleanItems = (Array.isArray(items) ? items : [])
      .filter((it) => it?.ml_item_id && /^MLB/i.test(String(it.ml_item_id)))
      .slice(0, 120);

    if (cleanItems.length === 0) {
      return res.status(200).json({
        ok: true,
        summary: { total: 0, avgScore: 0, profissionais: 0, satisfatorias: 0, basicas: 0, withFreeFixes: 0, missingPromo: 0 },
        items: [],
      });
    }

    const mlHeaders = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    };

    // Processa em lotes de 8 paralelos para ser super rápido e respeitar rate-limit do ML
    const results = [];
    const batchSize = 8;
    for (let i = 0; i < cleanItems.length; i += batchSize) {
      const slice = cleanItems.slice(i, i + batchSize);
      const batchRes = await Promise.all(slice.map((it) => fetchSinglePerformance(it, mlHeaders)));
      results.push(...batchRes.filter(Boolean));
    }

    // Ordena por prioridade real de ganho: 1º quem tem ajustes GRÁTIS pendentes, 2º menor score
    results.sort((a, b) => {
      if ((b.freeTechPendingCount > 0 ? 1 : 0) !== (a.freeTechPendingCount > 0 ? 1 : 0)) {
        return (b.freeTechPendingCount > 0 ? 1 : 0) - (a.freeTechPendingCount > 0 ? 1 : 0);
      }
      const sa = a.score ?? 999;
      const sb = b.score ?? 999;
      return sa - sb;
    });

    const scored = results.filter((r) => typeof r.score === 'number');
    const avgScore = scored.length
      ? Math.round(scored.reduce((s, r) => s + r.score, 0) / scored.length)
      : 0;

    const summary = {
      total: results.length,
      avgScore,
      profissionais: scored.filter((r) => r.score >= 80).length,
      satisfatorias: scored.filter((r) => r.score >= 60 && r.score < 80).length,
      basicas: scored.filter((r) => r.score < 60).length,
      withFreeFixes: results.filter((r) => r.freeTechPendingCount > 0).length,
      missingPromo: results.filter((r) => r.pendingGoals.some((g) => g.key === 'UP_PROMOTIONS')).length,
    };

    return res.status(200).json({
      ok: true,
      mappedAt: new Date().toISOString(),
      summary,
      items: results,
    });
  } catch (err) {
    console.error('[ml-quality] Erro:', err);
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
}
