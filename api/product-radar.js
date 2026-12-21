// ============================================================================
// RADAR DE PRODUTOS VENCEDORES & VALIDADOR PRÉ-IMPRESSÃO (A&M 3D)
// Ações suportadas via POST /api/product-radar:
//   - ml_trends         : busca tendências oficiais do Mercado Livre Brasil (/trends/MLB)
//   - ml_search_analyze : pesquisa concorrentes ao vivo no ML, checa risco de marca/IP,
//                         calcula Margem, Lucro/Hora na A1 e Score 0–100 (c/ fallback IA)
//   - ai_suggest_winners: usa Gemini para gerar 8 ideias de alto Lucro/Hora 100% seguras
//                         (3D rápido, Híbrido 3D+Acrílico, STLFlix ou Sazonal)
// ============================================================================

const TRADEMARK_PATTERNS = [
  { term: 'Nike', re: /\bnike\b/i },
  { term: 'Adidas', re: /\badidas\b/i },
  { term: 'Stanley', re: /\bstanley\b/i },
  { term: 'Pokémon', re: /\b(pokemon|pok[eé]mon|pikachu|mewtwo|charizard|bulbasaur|charmander|squirtle|gengar|eevee)\b/i },
  { term: 'DC / Batman / Superman', re: /\b(batman|superman|coringa|joker|mulher maravilha|liga da justi[çc]a)\b/i },
  { term: 'Marvel / Homem-Aranha', re: /\b(marvel|homem[\s-]*aranha|spider[\s-]*man|vingadores|avengers|iron[\s-]*man|homem de ferro|deadpool|wolverine|thor|hulk|groot)\b/i },
  { term: 'Disney / Stitch / Mickey', re: /\b(disney|mickey|minnie|stitch|lilo|frozen|elsa|princesas disney|winnie|ursinho pooh)\b/i },
  { term: 'Star Wars / Baby Yoda', re: /\b(star wars|baby yoda|grogu|yoda|darth vader|mandalorian|stormtrooper)\b/i },
  { term: 'Harry Potter', re: /\b(harry potter|hogwarts|grifin[oó]ria|sonserina|dobby)\b/i },
  { term: 'Nintendo / Mario / Zelda', re: /\b(nintendo|super mario|mario bros|luigi|bowser|zelda|kirby|donkey kong)\b/i },
  { term: 'Sanrio / Hello Kitty', re: /\b(sanrio|hello kitty|kuromi|cinnamoroll|my melody)\b/i },
  { term: 'Animes (Naruto / Dragon Ball / One Piece)', re: /\b(naruto|dragon ball|goku|vegeta|one piece|luffy|demon slayer|tanjiro|nezuko|jujutsu)\b/i },
  { term: 'Barbie / Hot Wheels / UNO (Mattel)', re: /\b(barbie|hot wheels|\buno\b)\b/i },
  { term: 'Sonic / Minecraft / Roblox / Labubu', re: /\b(sonic|minecraft|roblox|labubu|bob esponja|patrulha canina|bluey|funko|lego)\b/i },
];

function checkIpRisk(text = '', licenseStatus = '') {
  const clean = String(text || '');
  const matched = [];
  for (const p of TRADEMARK_PATTERNS) {
    if (p.re.test(clean)) matched.push(p.term);
  }
  if (matched.length > 0 || licenseStatus === 'marca_bloqueada') {
    const isSoftTitle = matched.length === 1 && matched[0].includes('UNO');
    return {
      level: isSoftTitle ? 'warning' : 'blocked',
      matched,
      message: isSoftTitle
        ? 'Atenção: "UNO" é marca registrada da Mattel. Use título genérico como "Caixa Organizadora para Cartas / Baralho"!'
        : `Risco ALTO de denúncia BPP/IP (${matched.join(', ')}). NÃO anunciar em Mercado Livre, Shopee ou TikTok Shop!`,
    };
  }
  if (licenseStatus === 'makerworld_validar') {
    return {
      level: 'caution',
      matched: [],
      message: 'Arquivo MakerWorld: confirme licença comercial ou assine o plano comercial do criador antes de escalar no ML Full.',
    };
  }
  return {
    level: 'safe',
    matched: [],
    message: 'Livre de marcas registradas conhecidas — pronto para análise de margem e demanda.',
  };
}

function calc3dEconomics({
  pesoGramas = 50,
  tempoHoras = 2,
  qtdMesa = 1,
  custoAcessorios = 0,
  precoKg = 95,
  custoHoraMaquina = 0.95, // energia + depreciação média A1
  custoEmbalagem = 2.0,
  impostoPerc = 4.5, // Simples Nacional Anexo II inicial
  taxaMlPerc = 16.5, // ML Clássico médio
  precoAlvoMercado = 0,
}) {
  const qtd = Math.max(1, Number(qtdMesa) || 1);
  const peso = Math.max(0, Number(pesoGramas) || 0);
  const tempoTotal = Math.max(0.05, Number(tempoHoras) || 0.5);
  const tempoUnit = tempoTotal / qtd;
  const pesoUnit = peso / qtd;
  const acessorio = Math.max(0, Number(custoAcessorios) || 0);

  const custoMaterial = (pesoUnit / 1000) * precoKg;
  const custoMaqEnergia = tempoUnit * custoHoraMaquina;
  const custoFisicoUnit = custoMaterial + custoMaqEnergia + acessorio;

  const taxaFixaForPrice = (price) => {
    if (price >= 79) return 18.5; // Frete grátis ML médio peça leve (<= 500g)
    if (price >= 50) return 6.75;
    if (price >= 29) return 6.5;
    return 6.25;
  };

  const calcMinPriceForMargin = (marginPct) => {
    const percTotal = (Number(impostoPerc) + Number(taxaMlPerc) + marginPct) / 100;
    if (percTotal >= 0.95) return 0;
    // Primeiro testa faixa < 79 (taxa fixa R$ 6.50)
    let p = (custoFisicoUnit + custoEmbalagem + 6.5) / (1 - percTotal);
    if (p >= 79) {
      // Acima de R$ 79 entra frete grátis ML (~R$ 18.50)
      p = (custoFisicoUnit + custoEmbalagem + 18.5) / (1 - percTotal);
    }
    return Number(Math.max(12, p).toFixed(2));
  };

  const precoPiso15 = calcMinPriceForMargin(15);
  const precoSaudavel30 = calcMinPriceForMargin(30);

  const evalPrice = Number(precoAlvoMercado) > 0 ? Number(precoAlvoMercado) : precoSaudavel30;
  const taxaFixaEval = taxaFixaForPrice(evalPrice);
  const impostoVal = evalPrice * (Number(impostoPerc) / 100);
  const comissaoVal = evalPrice * (Number(taxaMlPerc) / 100);
  const custoTotalVenda = custoFisicoUnit + custoEmbalagem + taxaFixaEval + impostoVal + comissaoVal;
  const lucroUnit = evalPrice - custoTotalVenda;
  const margemPerc = evalPrice > 0 ? (lucroUnit / evalPrice) * 100 : 0;
  const lucroHora = tempoUnit > 0 ? lucroUnit / tempoUnit : 0;
  const fatHora = tempoUnit > 0 ? evalPrice / tempoUnit : 0;

  // Lucro/hora no preço saudável (30%)
  const lucroSaudavel = precoSaudavel30 * 0.30;
  const lucroHoraSaudavel = tempoUnit > 0 ? lucroSaudavel / tempoUnit : 0;

  return {
    tempoUnitHoras: Number(tempoUnit.toFixed(2)),
    pesoUnitGramas: Number(pesoUnit.toFixed(1)),
    custoFisicoUnit: Number(custoFisicoUnit.toFixed(2)),
    custoEmbalagem: Number(custoEmbalagem.toFixed(2)),
    taxaFixaEval: Number(taxaFixaEval.toFixed(2)),
    precoPiso15,
    precoSaudavel30,
    evalPrice: Number(evalPrice.toFixed(2)),
    lucroUnit: Number(lucroUnit.toFixed(2)),
    margemPerc: Number(margemPerc.toFixed(1)),
    lucroHora: Number(lucroHora.toFixed(2)),
    fatHora: Number(fatHora.toFixed(2)),
    lucroHoraSaudavel: Number(lucroHoraSaudavel.toFixed(2)),
  };
}

function computeOpportunityScore({ econ, market, ipRisk, licenseStatus }) {
  if (ipRisk.level === 'blocked') {
    return {
      score: 5,
      veredito: 'marca_bloqueada',
      vereditoLabel: '🚫 BLOQUEADO (Risco de Marca / IP)',
      motivos: [ipRisk.message],
    };
  }

  let score = 0;
  const motivos = [];

  // 1. Lucro/Hora na A1 (peso 40 pts)
  if (econ.lucroHora >= 5.0) {
    score += 40;
    motivos.push(`Excelente retorno de máquina: R$ ${econ.lucroHora.toFixed(2)}/hora (nível dos seus maiores campeões!).`);
  } else if (econ.lucroHora >= 3.5) {
    score += 32;
    motivos.push(`Ótimo retorno de máquina: R$ ${econ.lucroHora.toFixed(2)}/hora — dentro da meta enxuta.`);
  } else if (econ.lucroHora >= 2.2) {
    score += 20;
    motivos.push(`Lucro/hora moderado (R$ ${econ.lucroHora.toFixed(2)}/h): avalie montar em Kit ou otimizar preenchimento/mesa.`);
  } else if (econ.lucroHora > 0) {
    score += 8;
    motivos.push(`Baixo retorno por hora de A1 (R$ ${econ.lucroHora.toFixed(2)}/h) — ocupa impressora demais pelo lucro.`);
  } else {
    motivos.push(`Prejuízo no preço médio de mercado (R$ ${econ.evalPrice.toFixed(2)}). Precisaria vender acima de R$ ${econ.precoPiso15.toFixed(2)}.`);
  }

  // 2. Margem Líquida no preço de mercado (peso 25 pts)
  if (econ.margemPerc >= 30) {
    score += 25;
    motivos.push(`Margem líquida saudável (${econ.margemPerc}%) já descontando Simples Nacional + taxa ML.`);
  } else if (econ.margemPerc >= 20) {
    score += 18;
    motivos.push(`Margem líquida boa (${econ.margemPerc}%), permite competir com folga p/ Ads.`);
  } else if (econ.margemPerc >= 12) {
    score += 9;
    motivos.push(`Margem apertada (${econ.margemPerc}%): ideal criar Kit (2x/3x) ou diferencial (acrílico/espelho/LED) para elevar o ticket.`);
  } else {
    motivos.push(`Margem abaixo da trava mínima de 15% (${econ.margemPerc}%) no preço médio do ML.`);
  }

  // 3. Concorrência & FULL no Mercado Livre (peso 20 pts)
  const totalRes = Number(market.totalResults || 0);
  const fullPct = Number(market.fullPct || 0);
  if (totalRes > 0 && totalRes <= 350) {
    score += 14;
    motivos.push(`Concorrência baixa/moderada no ML (${totalRes} anúncios encontrados) — ótima brecha para ranquear!`);
  } else if (totalRes > 350 && totalRes <= 2000) {
    score += 10;
    motivos.push(`Mercado validado com boa busca (${totalRes} anúncios) — dá para se destacar com fotos IA e kit.`);
  } else if (totalRes > 2000) {
    score += 5;
    motivos.push(`Nicho bem concorrido (${totalRes} anúncios) — só entre com diferencial forte (3D+Acrílico, kit exclusivo ou STLFlix).`);
  } else {
    score += 8;
  }

  if (fullPct <= 25) {
    score += 6;
    motivos.push(`Poucos concorrentes no ML FULL (${fullPct}%) — quando vocês entrarem no Full, passam na frente rápido!`);
  } else if (fullPct <= 55) {
    score += 3;
  } else {
    motivos.push(`Maioria dos concorrentes já está no FULL (${fullPct}%) — exige diferencial ou entrada no Full.`);
  }

  // 4. Segurança de Licença & Exclusividade (peso 15 pts)
  if (['licenciado_stlflix', 'autoral_3d_acrilico', 'autoral_meshy', 'licenca_comercial'].includes(licenseStatus)) {
    score += 15;
    if (licenseStatus === 'autoral_3d_acrilico') {
      motivos.push('Super vantagem competitiva: peça híbrida 3D + Acrílico 100% autoral (difícil de copiar e zero risco IP).');
    } else if (licenseStatus === 'licenciado_stlflix') {
      motivos.push('Licença comercial STLFlix ativa — 100% seguro para escalar no ML, Shopee, TikTok e Full.');
    }
  } else if (licenseStatus === 'makerworld_validar') {
    score += 5;
    motivos.push('Origem MakerWorld: se validar vendas, regularize a licença comercial do criador antes de enviar pro ML Full.');
  } else {
    score += 10;
  }

  if (ipRisk.level === 'warning') {
    score = Math.max(10, score - 12);
    motivos.unshift(ipRisk.message);
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  let veredito = 'rejeitado';
  let vereditoLabel = '🔴 NÃO VALE A HORA DE MÁQUINA';
  if (score >= 70 && econ.margemPerc >= 20 && econ.lucroHora >= 3.0) {
    veredito = 'aprovado';
    vereditoLabel = '🟢 APROVADO P/ PRODUZIR E ANUNCIAR';
  } else if (score >= 48 && econ.margemPerc >= 10) {
    veredito = 'kit';
    vereditoLabel = '🟡 SÓ VALE EM KIT / COM ACESSÓRIO';
  }

  return { score, veredito, vereditoLabel, motivos };
}

async function callGeminiJson({ apiKey, promptText, temperature = 0.7 }) {
  if (!apiKey) return null;
  const models = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite'];
  for (const m of models) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: { temperature, responseMimeType: 'application/json' },
        }),
      });
      if (!r.ok) continue;
      const j = await r.json().catch(() => ({}));
      const raw = j?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!raw) continue;
      return JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim());
    } catch {
      continue;
    }
  }
  return null;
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
    // 1. TENDÊNCIAS OFICIAIS DO MERCADO LIVRE BRASIL (/trends/MLB)
    // =========================================================================
    if (action === 'ml_trends') {
      const { accessToken = '', categoryId = '' } = body;
      const mlHeaders = {
        Accept: 'application/json',
        'User-Agent': 'AM3D-Control/1.0',
      };
      if (accessToken) mlHeaders.Authorization = `Bearer ${accessToken}`;

      const url = categoryId
        ? `https://api.mercadolibre.com/trends/MLB/${encodeURIComponent(categoryId)}`
        : 'https://api.mercadolibre.com/trends/MLB';

      let trends = [];
      let source = 'ml_live';
      try {
        const r = await fetch(url, { headers: mlHeaders });
        if (r.ok) {
          const data = await r.json().catch(() => []);
          if (Array.isArray(data)) {
            trends = data.slice(0, 30).map((t) => ({
              keyword: String(t.keyword || '').trim(),
              url: String(t.url || '').trim(),
            })).filter((t) => t.keyword);
          }
        } else {
          source = 'fallback';
        }
      } catch {
        source = 'fallback';
      }

      // Curadoria de termos de alta busca em 3D e 3D+Acrílico p/ testar em 1 clique
      const presets3d = [
        { keyword: 'organizador maquiagem acrilico', tag: '3D + Acrílico' },
        { keyword: 'porta pincel maquiagem moderno', tag: 'Utilidade Rápida' },
        { keyword: 'suporte fone headset mesa', tag: 'Escritório / Gamer' },
        { keyword: 'luminaria led acrilico personalizada', tag: '3D + Acrílico (Alto Ticket)' },
        { keyword: 'porta celular mesa escritorio', tag: 'Monocor Rápido' },
        { keyword: 'organizador mesa escritorio minimalista', tag: 'Kit Escritório' },
        { keyword: 'expositor carrinhos colecionaveis acrilico', tag: '3D + Acrílico' },
        { keyword: 'porta incenso cascata moderno', tag: 'Decoração' },
        { keyword: 'vaso robert plant suculenta 3d', tag: 'Decoração 3D' },
        { keyword: 'brinquedo articulado sensorial fidget 3d', tag: 'STLFlix / TikTok' },
        { keyword: 'porta medalhas suporte parede', tag: 'Esportes / 3D+Acrílico' },
        { keyword: 'porta controle remoto mesa moderno', tag: 'Utilidade Casa' },
      ];

      return res.status(200).json({
        ok: true,
        source,
        trends,
        presets3d,
      });
    }

    // =========================================================================
    // 2. BUSCAR NO MERCADO LIVRE + ANALISAR CONCORRÊNCIA + VALIDADOR 3D
    // =========================================================================
    if (action === 'ml_search_analyze') {
      const {
        query = '',
        accessToken = '',
        pesoGramas = 60,
        tempoHoras = 2.0,
        qtdMesa = 1,
        custoAcessorios = 0,
        impostoPerc = 4.5,
        taxaMlPerc = 16.5,
        licenseStatus = 'licenciado_stlflix',
        precoManualMercado = 0,
        geminiApiKey = '',
      } = body;

      const cleanQuery = String(query || '').trim();
      if (!cleanQuery) {
        return res.status(400).json({ ok: false, error: 'Informe um termo ou nome de produto para analisar.' });
      }

      const ipRisk = checkIpRisk(cleanQuery, licenseStatus);

      const mlHeaders = {
        Accept: 'application/json',
        'User-Agent': 'AM3D-Control/1.0',
      };
      if (accessToken) mlHeaders.Authorization = `Bearer ${accessToken}`;

      let mlSource = 'ml_live';
      let totalResults = 0;
      let items = [];

      // Tenta primeiro com token OAuth (mais estável em IPs de cloud), depois sem token se necessário
      const tryUrls = [
        `https://api.mercadolibre.com/sites/MLB/search?q=${encodeURIComponent(cleanQuery)}&limit=30`,
      ];

      for (const u of tryUrls) {
        try {
          let r = await fetch(u, { headers: mlHeaders });
          if (!r.ok && accessToken) {
            // Tenta sem header Authorization caso o token esteja com escopo restrito
            r = await fetch(u, { headers: { Accept: 'application/json', 'User-Agent': 'AM3D-Control/1.0' } });
          }
          if (r.ok) {
            const j = await r.json().catch(() => ({}));
            totalResults = Number(j?.paging?.total || 0);
            items = Array.isArray(j?.results) ? j.results : [];
            break;
          } else {
            mlSource = `ml_http_${r.status}`;
          }
        } catch {
          mlSource = 'ml_network_error';
        }
      }

      let market = {
        source: mlSource,
        totalResults,
        sampleCount: 0,
        avgPrice: 0,
        medianPrice: 0,
        minPrice: 0,
        maxPrice: 0,
        fullPct: 0,
        freeShippingPct: 0,
        uniqueSellers: 0,
        competitors: [],
        aiNote: '',
      };

      if (items.length > 0) {
        const prices = items.map((it) => Number(it.price || 0)).filter((p) => p > 0).sort((a, b) => a - b);
        const avgPrice = prices.length ? prices.reduce((s, p) => s + p, 0) / prices.length : 0;
        const medianPrice = prices.length ? prices[Math.floor(prices.length / 2)] : 0;
        const fullCount = items.filter((it) => it?.shipping?.logistic_type === 'fulfillment').length;
        const freeShipCount = items.filter((it) => Boolean(it?.shipping?.free_shipping)).length;
        const sellers = new Set(items.map((it) => it?.seller?.id || it?.seller?.nickname).filter(Boolean));

        market = {
          source: 'ml_live',
          totalResults,
          sampleCount: items.length,
          avgPrice: Number(avgPrice.toFixed(2)),
          medianPrice: Number(medianPrice.toFixed(2)),
          minPrice: Number((prices[0] || 0).toFixed(2)),
          maxPrice: Number((prices[prices.length - 1] || 0).toFixed(2)),
          fullPct: Number(((fullCount / items.length) * 100).toFixed(0)),
          freeShippingPct: Number(((freeShipCount / items.length) * 100).toFixed(0)),
          uniqueSellers: sellers.size,
          competitors: items.slice(0, 12).map((it) => ({
            id: it.id,
            title: it.title,
            price: Number(it.price || 0),
            thumbnail: String(it.thumbnail || '').replace(/^http:/, 'https:'),
            permalink: it.permalink,
            isFull: it?.shipping?.logistic_type === 'fulfillment',
            freeShipping: Boolean(it?.shipping?.free_shipping),
            seller: it?.seller?.nickname || '',
          })),
          aiNote: '',
        };
      } else {
        // Fallback inteligente via Gemini caso o ML bloqueie a busca ou não retorne itens
        const apiKey = String(geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
        const aiEst = await callGeminiJson({
          apiKey,
          temperature: 0.4,
          promptText: `Você é analista sênior de e-commerce brasileiro (Mercado Livre e Shopee) especialista em impressão 3D e acrílico.
Estime com realismo o mercado atual no Mercado Livre Brasil para o produto: "${cleanQuery}".
Retorne APENAS JSON válido:
{
  "preco_medio_brl": 59.90,
  "preco_min_brl": 34.90,
  "preco_max_brl": 99.90,
  "total_anuncios_est": 280,
  "full_pct_est": 25,
  "resumo_mercado": "1 frase curta explicando demanda, concorrência e como se diferenciar"
}`,
        });

        if (aiEst && Number(aiEst.preco_medio_brl) > 0) {
          market = {
            source: 'ai_estimate',
            totalResults: Number(aiEst.total_anuncios_est || 200),
            sampleCount: 0,
            avgPrice: Number(Number(aiEst.preco_medio_brl).toFixed(2)),
            medianPrice: Number(Number(aiEst.preco_medio_brl).toFixed(2)),
            minPrice: Number(Number(aiEst.preco_min_brl || aiEst.preco_medio_brl * 0.7).toFixed(2)),
            maxPrice: Number(Number(aiEst.preco_max_brl || aiEst.preco_medio_brl * 1.4).toFixed(2)),
            fullPct: Number(aiEst.full_pct_est || 20),
            freeShippingPct: 40,
            uniqueSellers: 0,
            competitors: [],
            aiNote: String(aiEst.resumo_mercado || 'Estimativa calculada por IA (API de busca pública do ML retornou bloqueio temporário — você também pode informar o preço de referência manualmente).'),
          };
        }
      }

      const refMarketPrice = Number(precoManualMercado) > 0
        ? Number(precoManualMercado)
        : (market.medianPrice || market.avgPrice || 0);

      const econ = calc3dEconomics({
        pesoGramas,
        tempoHoras,
        qtdMesa,
        custoAcessorios,
        impostoPerc,
        taxaMlPerc,
        precoAlvoMercado: refMarketPrice,
      });

      const evaluation = computeOpportunityScore({ econ, market, ipRisk, licenseStatus });

      return res.status(200).json({
        ok: true,
        query: cleanQuery,
        ipRisk,
        market,
        economics: econ,
        evaluation,
      });
    }

    // =========================================================================
    // 3. IA CAÇADORA DE VENCEDORES (IDEIAS 100% SEGURAS + 3D + ACRÍLICO)
    // =========================================================================
    if (action === 'ai_suggest_winners') {
      const {
        mode = 'geral_3d', // 'geral_3d' | 'hibrido_acrilico' | 'stlflix_tendencia' | 'sazonal'
        mesAlvo = '',
        topChampions = [],
        geminiApiKey = '',
      } = body;

      const apiKey = String(geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return res.status(400).json({
          ok: false,
          error: 'Chave Gemini API não configurada. Salve sua chave em Marketing & Insta IA → Tráfego & Conexão.',
        });
      }

      const modeInstructions = {
        geral_3d: 'Foque em utilidades rápidas monocor ou kits inteligentes (tempo de impressão 1h a 4h na Bambu Lab A1) com alto Lucro/Hora (>= R$ 4/h), alta procura no Mercado Livre e Shopee Brasil, SEM depender de personagens licenciados.',
        hibrido_acrilico: 'Foque em peças em impressão 3D que usem UM COMPLEMENTO SIMPLES de acrílico (ex.: um espelhinho acrílico, uma base retangular simples ou plaquinha lisa — coisa simples e rápida, SEM projetos complexos de acrílico!) com ticket atrativo (R$ 49 a R$ 119) e 100% autoral.',
        stlflix_tendencia: 'Foque em estilos de peças que bombam no catálogo STLFlix e no TikTok Shop Brasil (articulados criativos sem marca registrada, utilidades virais de mesa/cozinha/escritório, luminárias e itens decorativos fotogênicos para Reels) que tenham boa velocidade de impressão em mesa cheia.',
        sazonal: `Foque em produtos sazonais com altíssima procura nos próximos 45–60 dias no Brasil${mesAlvo ? ` (foco: ${mesAlvo})` : ''}, fáceis de produzir em lote na Bambu Lab A1 e 100% livres de marcas registradas.`,
      };

      const champsText = Array.isArray(topChampions) && topChampions.length > 0
        ? `Campeões reais que já vendem bem na loja hoje: ${topChampions.slice(0, 8).join(', ')}.`
        : 'Campeões atuais da loja: Porta Batom com Espelho, Kit Organizador Mesa Celular+Canetas, Caranguejo Articulado, Kit Anjos LED, Porta Incenso Samurai.';

      const promptText = `Você é consultor estratégico de e-commerce brasileiro (Mercado Livre, Shopee, TikTok Shop) especialista em produção enxuta com Bambu Lab A1 + empresa de acrílicos (A&M 3D).

CONTEXTO DA OPERAÇÃO:
- Equipe enxuta em tempo parcial (querem POUCOS produtos, porém MUITO lucrativos por hora de máquina).
- Meta: chegar a R$ 20k-25k/mês em e-commerce com catálogo enxuto (~60 FTs campeãs).
- REGRA INVIOLÁVEL DE PROPRIEDADE INTELECTUAL: PROIBIDO sugerir personagens ou marcas registradas (ZERO Pokémon, Nike, Stanley, Disney, Marvel, DC, Star Wars, Harry Potter, Barbie, UNO, Sanrio, etc.). Apenas ideias 100% autorais, utilidades genéricas, STLFlix ou híbridos 3D+Acrílico!
- ${champsText}

MISSÃO DESTA BUSCA:
${modeInstructions[mode] || modeInstructions.geral_3d}

Gere EXATAMENTE 8 ideias concretas, práticas e lucrativas de produtos para o Brasil.
Retorne APENAS JSON válido no formato:
{
  "ideas": [
    {
      "nome": "Nome claro e comercial do produto",
      "categoria": "Ex: Escritório / Beleza / Casa / Presentes / Pet / Esportes",
      "origem_sugerida": "autoral_3d_acrilico | licenciado_stlflix | autoral_meshy | licenca_comercial",
      "termo_busca_ml": "termo curto ideal para pesquisar concorrentes no Mercado Livre",
      "peso_est_g": 65,
      "tempo_est_h": 2.2,
      "custo_acessorio_est": 4.5,
      "preco_venda_est": 69.90,
      "porque_vende": "1 frase direta sobre a demanda real no Brasil",
      "diferencial_aem3d": "Como a A&M 3D se destaca (kit, espelho, acrílico, LED, variação de cor)"
    }
  ]
}`;

      const parsed = await callGeminiJson({ apiKey, promptText, temperature: 0.85 });
      const ideas = Array.isArray(parsed?.ideas) ? parsed.ideas : [];
      if (!ideas.length) {
        return res.status(502).json({
          ok: false,
          error: 'A IA não conseguiu gerar as ideias agora. Verifique sua chave Gemini API ou tente novamente.',
        });
      }

      // Enriquece cada ideia com cálculo real de Lucro/Hora (Simples 4,5%) e trava IP!
      const enriched = ideas.slice(0, 8).map((idea) => {
        const ip = checkIpRisk(idea.nome, idea.origem_sugerida);
        const econ = calc3dEconomics({
          pesoGramas: Number(idea.peso_est_g) || 60,
          tempoHoras: Number(idea.tempo_est_h) || 2,
          custoAcessorios: Number(idea.custo_acessorio_est) || 0,
          precoAlvoMercado: Number(idea.preco_venda_est) || 55,
          impostoPerc: 4.5,
        });
        return {
          ...idea,
          ipRisk: ip,
          economics: econ,
        };
      });

      return res.status(200).json({ ok: true, mode, ideas: enriched });
    }

    // =========================================================================
    // 4. GERADOR DE PLANO QUINZENAL AUTO-AJUSTÁVEL COM IA (5 MISSÕES CONCRETAS)
    // =========================================================================
    if (action === 'generate_biweekly_plan') {
      const {
        periodKey = '2027-01-Q1',
        periodLabel = 'Janeiro/2027 — 1ª Quinzena (01 a 15)',
        planMonthNum = 1,
        monthGoal = 5000,
        monthActual = 0,
        projectedMonth = 0,
        printersCount = 2,
        capacityPct = 0,
        readyFtsToLaunch = [],
        lowStockChampions = [],
        previousSprintSummary = '',
        userContextNote = '',
        nextSeasonalEvent = '',
        geminiApiKey = '',
      } = body;

      const topReady = (Array.isArray(readyFtsToLaunch) ? readyFtsToLaunch : []).slice(0, 6);
      const topLow = (Array.isArray(lowStockChampions) ? lowStockChampions : []).slice(0, 5);

      // Fallback determinístico super prático caso a IA esteja indisponível ou sem créditos
      const firstReady = topReady[0];
      const secondReady = topReady[1];
      const firstLow = topLow[0];
      const secondLow = topLow[1];

      const fallbackPlan = {
        version: 2,
        diagnostico: `Plano quinzenal dividido por sócio (${periodLabel}) para bater ${monthGoal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} no e-commerce com ritmo sustentável: Daniel cuida de sistema/modelos/anúncios, Cintia lidera garimpo/testes/conteúdo e Bruno comanda produção A1/montagem/estoque.`,
        recalibracao: {
          sugerirAjusteMeta: false,
          novaMetaSugerida: monthGoal,
          motivoAjuste: '',
        },
        missions: [
          // BLOCO DANIEL
          {
            id: `${periodKey}_d1`,
            ownerKey: 'daniel',
            owner: 'Daniel',
            category: 'anunciar',
            estimatedTime: '45 min',
            title: firstReady
              ? `Subir ${firstReady.id}${secondReady ? ` e ${secondReady.id}` : ''} no Gerador de Anúncios`
              : 'Subir 2 FTs licenciadas prontas no Gerador de Anúncios',
            detail: firstReady
              ? `Publicar ${firstReady.id} (${firstReady.name} — ${firstReady.estoque} un, R$ ${Number(firstReady.lucroHora || 0).toFixed(2)}/h)${secondReady ? ` e ${secondReady.id} (${secondReady.name})` : ''} no Site, ML e Shopee.`
              : 'Escolher 2 peças seguras (STLFlix ou autorais) de alto Lucro/Hora e publicar no Site + ML + Shopee.',
            actionRoute: firstReady ? `/gerador-anuncios?ft=${encodeURIComponent(firstReady.id)}` : '/gerador-anuncios',
            actionLabel: firstReady ? `Abrir ${firstReady.id} no Gerador →` : 'Abrir Gerador de Anúncios →',
          },
          {
            id: `${periodKey}_d2`,
            ownerKey: 'daniel',
            owner: 'Daniel',
            category: 'modelos',
            estimatedTime: '40 min',
            title: 'Ajustar modelos 3D e fatiamento das novas peças escolhidas pela Cintia',
            detail: 'Otimizar escala, encaixes e aproveitamento de mesa na Bambu Lab A1 para manter Lucro/Hora ≥ R$ 3,50 antes da produção em escala.',
            actionRoute: 'tool:validador',
            actionLabel: 'Abrir Validador →',
          },
          {
            id: `${periodKey}_d3`,
            ownerKey: 'daniel',
            owner: 'Daniel',
            category: 'gestao',
            estimatedTime: '30 min',
            title: planMonthNum <= 2
              ? 'Avançar abertura do CNPJ 3D (Simples Anexo II) e licenças'
              : 'Avançar marco do mês (TikTok Shop / ML Full) e revisar IA Ads',
            detail: planMonthNum <= 2
              ? 'Alinhar com o contador a abertura do CNPJ 3D (CNAE 2229-3/99) para liberar novo TikTok Shop (0% com. 60d) e ML Full, e checar o IA Ads.'
              : 'Revisar ROAS, travas de margem no IA Ads e avançar o passo principal do mês no plano de 12 meses.',
            actionRoute: '/ads-ia',
            actionLabel: 'Abrir IA Ads & Promoções →',
          },

          // BLOCO CINTIA
          {
            id: `${periodKey}_c1`,
            ownerKey: 'cintia',
            owner: 'Cintia',
            category: 'novo_produto',
            estimatedTime: '45 min',
            title: 'Garimpar 3–4 ideias novas (STLFlix / tendências) e passar no Validador',
            detail: `Selecionar novidades criativas livres de marca registrada (se fizer sentido, com complemento simples como espelho ou base lisa, sem projetos complexos de acrílico).${nextSeasonalEvent ? ` Olho em: ${nextSeasonalEvent}.` : ''}`,
            actionRoute: 'tool:radar',
            actionLabel: 'Abrir Radar & IA Caçadora →',
          },
          {
            id: `${periodKey}_c2`,
            ownerKey: 'cintia',
            owner: 'Cintia',
            category: 'teste',
            estimatedTime: '1–2 testes',
            title: 'Imprimir e testar 1–2 protótipos aprovados + definir cores campeãs',
            detail: 'Validar acabamento real, cores com maior apelo visual e praticidade na embalagem antes de liberar para o Bruno produzir lote.',
            actionRoute: 'tool:validador',
            actionLabel: 'Validar Peça Nova →',
          },
          {
            id: `${periodKey}_c3`,
            ownerKey: 'cintia',
            owner: 'Cintia',
            category: 'marketing',
            estimatedTime: '35 min',
            title: 'Criar 2 conteúdos (Carrossel IA + Reels/Vídeo Meshy) para Insta & TikTok',
            detail: 'Destacar acabamento 3D e novidades recém-testadas chamando o público para a loja aem3d.com.br.',
            actionRoute: '/marketing-ia',
            actionLabel: 'Abrir Marketing & Insta IA →',
          },

          // BLOCO BRUNO
          {
            id: `${periodKey}_b1`,
            ownerKey: 'bruno',
            owner: 'Bruno',
            category: 'producao',
            estimatedTime: 'Mesas 24h A1',
            title: firstLow
              ? `Repor estoque dos campeões (${firstLow.id}${secondLow ? ` e ${secondLow.id}` : ''})`
              : 'Manter estoque mínimo (5–8 un) dos Top 5 campeões de giro',
            detail: firstLow
              ? `Produzir lote de ${firstLow.id} (${firstLow.name}, hoje ${firstLow.estoque} un)${secondLow ? ` e ${secondLow.id} (${secondLow.name}, ${secondLow.estoque} un)` : ''} e manter divisão 50/50 ML/Shopee.`
              : 'Rodar mesas otimizadas nas A1 para nunca zerar estoque dos campeões no ML nem na Shopee.',
            actionRoute: '/estoque',
            actionLabel: 'Abrir Estoque & Produção →',
          },
          {
            id: `${periodKey}_b2`,
            ownerKey: 'bruno',
            owner: 'Bruno',
            category: 'estoque',
            estimatedTime: '30 min',
            title: 'Montagem, acabamento e controle de estoque físico + insumos',
            detail: 'Finalizar montagem de acessórios (espelhos/argolas), bater saldo físico com o sistema e checar estoque de filamentos e embalagens.',
            actionRoute: '/estoque',
            actionLabel: 'Conferir Estoque →',
          },
          {
            id: `${periodKey}_b3`,
            ownerKey: 'bruno',
            owner: 'Bruno',
            category: 'manutencao',
            estimatedTime: '25 min',
            title: 'Manutenção preventiva das impressoras A1 + rotina de Envios',
            detail: 'Limpeza das placas/bicos, checagem de lubrificação e acompanhamento da Central de Envios 10×15 para despacho sem atrasos.',
            actionRoute: '/envios',
            actionLabel: 'Abrir Central de Envios →',
          },
        ],
      };

      const apiKey = String(geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return res.status(200).json({ ok: true, source: 'fallback', plan: fallbackPlan });
      }

      const readyText = topReady.length
        ? topReady.map((f) => `${f.id} (${f.name}, estoque: ${f.estoque}un, lucro/h: R$${Number(f.lucroHora || 0).toFixed(2)}, licenca: ${f.licencaStatus})`).join(' | ')
        : 'Nenhuma FT pronta listada';
      const lowText = topLow.length
        ? topLow.map((f) => `${f.id} (${f.name}, estoque: ${f.estoque}un, vendas90d: ${f.sales90Qty})`).join(' | ')
        : 'Estoque dos campeões ok';

      const promptText = `Você é diretor estratégico da A&M 3D (impressão 3D com ${printersCount}x Bambu Lab A1 em tempo parcial).
Crie um PLANO QUINZENAL DIVIDIDO EM 3 BLOCOS POR SÓCIO (EXATAMENTE 9 a 10 missões objetivas no total: 3–4 para Daniel, 3 para Cintia, 3 para Bruno) para executarem em 15 dias sem sobrecarga!

PAPÉIS REAIS DOS 3 SÓCIOS:
- DANIEL ("daniel"): ajuste de modelos 3D/fatiamento, criação no sistema/Antigravity, subir anúncios no Gerador, controle de IA Ads, licenças e gestão (CNPJ / TikTok Shop / ML Full).
- CINTIA ("cintia"): muito criativa — adora achar peças novas (STLFlix, tendências), imprimir protótipos/testar novidades, definir cores e criar conteúdo visual (fotos/Reels/Carrosséis).
- BRUNO ("bruno"): produção nas impressoras A1, montagem/acabamento de peças, controle de estoque físico/insumos, manutenção das máquinas e envios diários.

DADOS REAIS DO SISTEMA AGORA:
- Período do plano: ${periodLabel} (Mês ${planMonthNum} do plano de 12 meses p/ chegar a R$ 20k-25k/mês SOMENTE em E-commerce)
- Meta E-commerce do mês: R$ ${monthGoal} | Já faturado no mês: R$ ${monthActual} | Projeção: R$ ${projectedMonth}
- Máquinas: ${printersCount}x Bambu Lab A1 (ocupação últimos 30d online: ${capacityPct}%)
- FTs prontas e seguras para anunciar: ${readyText}
- Campeões com estoque baixo para repor: ${lowText}
- Próxima data sazonal (45d): ${nextSeasonalEvent || 'Nenhuma imediata'}
- Resumo da quinzena anterior: ${previousSprintSummary || 'Primeira quinzena do plano'}
- Observação atual do Daniel: ${userContextNote || 'Sem observação extra'}

REGRAS OBRIGATÓRIAS:
1. Retorne EXATAMENTE 9 ou 10 missões: 3 ou 4 com ownerKey="daniel", 3 com ownerKey="cintia", 3 com ownerKey="bruno".
2. Inclua no bloco da Cintia testar/garimpar peça nova validada (3D rápido / STLFlix / Meshy Pro; se mencionar acrílico, APENAS como complemento simples como espelho ou base lisa — NUNCA projeto complexo de acrílico para não misturar as empresas!).
3. Cite códigos reais de FT (ex.: FT-221, FT-16) quando houver nos dados acima!
4. PROIBIDO sugerir marcas registradas/personagens (zero Pokémon, Nike, Stanley, Disney, etc.).
5. Em "actionRoute", use SOMENTE uma destas rotas válidas: "/gerador-anuncios", "/gerador-anuncios?ft=FT-XXX", "/estoque", "/marketing-ia", "/ads-ia", "/envios", "tool:validador", "tool:radar", "tool:fila" ou "".
6. Em "recalibracao", avalie com sinceridade se a meta do mês deve ser mantida (sugerirAjusteMeta: false) ou ajustada conforme o ritmo real e a observação do Daniel.

Retorne APENAS JSON válido:
{
  "diagnostico": "2 frases curtas, diretas e motivadoras sobre o foco exato destes 15 dias para os 3 sócios.",
  "recalibracao": {
    "sugerirAjusteMeta": false,
    "novaMetaSugerida": ${monthGoal},
    "motivoAjuste": ""
  },
  "missions": [
    {
      "id": "d1",
      "ownerKey": "daniel | cintia | bruno",
      "owner": "Daniel | Cintia | Bruno",
      "category": "anunciar | modelos | gestao | novo_produto | teste | marketing | producao | estoque | manutencao",
      "estimatedTime": "ex: 40 min",
      "title": "Título curto e direto da missão",
      "detail": "1-2 frases claras dizendo exatamente o que fazer.",
      "actionRoute": "/gerador-anuncios?ft=FT-221",
      "actionLabel": "Abrir no Gerador →"
    }
  ]
}`;

      const parsed = await callGeminiJson({ apiKey, promptText, temperature: 0.55 });
      if (parsed && Array.isArray(parsed.missions) && parsed.missions.length >= 6) {
        const cleanMissions = parsed.missions.slice(0, 12).map((m, idx) => {
          const rawOwner = String(m.ownerKey || m.owner || 'daniel').toLowerCase();
          const ownerKey = rawOwner.includes('cint') ? 'cintia' : rawOwner.includes('brun') ? 'bruno' : 'daniel';
          const ownerLabel = ownerKey === 'cintia' ? 'Cintia' : ownerKey === 'bruno' ? 'Bruno' : 'Daniel';
          return {
            id: `${periodKey}_${ownerKey[0]}${idx + 1}`,
            ownerKey,
            owner: ownerLabel,
            category: String(m.category || 'gestao'),
            estimatedTime: String(m.estimatedTime || '30 min'),
            title: String(m.title || `Etapa ${idx + 1}`).trim(),
            detail: String(m.detail || '').trim(),
            actionRoute: String(m.actionRoute || ''),
            actionLabel: String(m.actionLabel || (m.actionRoute ? 'Abrir tela →' : '')),
          };
        });
        return res.status(200).json({
          ok: true,
          source: 'ai',
          plan: {
            version: 2,
            diagnostico: String(parsed.diagnostico || fallbackPlan.diagnostico),
            recalibracao: {
              sugerirAjusteMeta: Boolean(parsed.recalibracao?.sugerirAjusteMeta),
              novaMetaSugerida: Number(parsed.recalibracao?.novaMetaSugerida || monthGoal),
              motivoAjuste: String(parsed.recalibracao?.motivoAjuste || ''),
            },
            missions: cleanMissions,
          },
        });
      }

      return res.status(200).json({ ok: true, source: 'fallback', plan: fallbackPlan });
    }

    return res.status(400).json({ ok: false, error: `Ação desconhecida: ${action}` });
  } catch (err) {
    console.error('[product-radar] Erro:', err);
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
}
