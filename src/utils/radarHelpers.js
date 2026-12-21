// ============================================================================
// HELPERS DO MÓDULO RADAR DE PRODUTOS & METAS E-COMMERCE (A&M 3D)
// ============================================================================

export const LICENSE_OPTIONS = [
  {
    value: 'licenciado_stlflix',
    label: '🟢 STLFlix (Licenciado)',
    shortLabel: 'STLFlix',
    safe: true,
    color: '#059669',
    bg: '#ecfdf5',
    border: '#a7f3d0',
    desc: 'Assinatura comercial STLFlix ativa — 100% liberado para ML, Shopee, TikTok e Full.',
  },
  {
    value: 'autoral_3d_acrilico',
    label: '💎 Autoral 3D + Acrílico',
    shortLabel: '3D + Acrílico',
    safe: true,
    color: '#7c3aed',
    bg: '#f5f3ff',
    border: '#ddd6fe',
    desc: 'Linha híbrida exclusiva A&M 3D + Empresa de Acrílicos — IP 100% próprio e difícil de copiar.',
  },
  {
    value: 'autoral_meshy',
    label: '🟢 Autoral / Meshy Pro / CC0',
    shortLabel: 'Autoral/CC0',
    safe: true,
    color: '#0284c7',
    bg: '#f0f9ff',
    border: '#bae6fd',
    desc: 'Modelagem própria, Meshy Pro (com direitos comerciais) ou licença CC0 / Domínio Público.',
  },
  {
    value: 'licenca_comercial',
    label: '🟢 Licença Comercial Paga',
    shortLabel: 'Lic. Paga',
    safe: true,
    color: '#15803d',
    bg: '#f0fdf4',
    border: '#bbf7d0',
    desc: 'Licença comercial adquirida diretamente do criador (Patreon / Thangs / MakerWorld Commercial).',
  },
  {
    value: 'makerworld_validar',
    label: '🟡 MakerWorld (Validar Licença)',
    shortLabel: 'MakerWorld ?',
    safe: false,
    color: '#b45309',
    bg: '#fffbeb',
    border: '#fde68a',
    desc: 'Baixado do MakerWorld sem confirmação de licença comercial — regularizar antes de escalar no ML Full.',
  },
  {
    value: 'somente_loja_fisica',
    label: '🏪 Só Loja Física / Picapau',
    shortLabel: 'Só Loja Física',
    safe: false,
    color: '#475569',
    bg: '#f1f5f9',
    border: '#cbd5e1',
    desc: 'Peça multicolorida/demorada pensada para consignado ou balcão — manter fora da fila online.',
  },
  {
    value: 'marca_bloqueada',
    label: '🔴 Marca Registrada (Bloqueado)',
    shortLabel: 'Bloqueado IP',
    safe: false,
    color: '#dc2626',
    bg: '#fef2f2',
    border: '#fecaca',
    desc: 'Personagem ou marca registrada (risco alto de suspensão BPP no ML/Shopee). NÃO subir online!',
  },
];

export const LICENSE_MAP = Object.fromEntries(LICENSE_OPTIONS.map((o) => [o.value, o]));

const TRADEMARK_RULES = [
  { term: 'Nike', re: /\bnike\b/i },
  { term: 'Adidas', re: /\badidas\b/i },
  { term: 'Stanley', re: /\bstanley\b/i },
  { term: 'Pokémon', re: /\b(pokemon|pok[eé]mon|pikachu|mewtwo|charizard|bulbasaur|charmander|squirtle|gengar|eevee)\b/i },
  { term: 'DC / Batman', re: /\b(batman|superman|coringa|joker|mulher maravilha)\b/i },
  { term: 'Marvel', re: /\b(marvel|homem[\s-]*aranha|spider[\s-]*man|vingadores|avengers|iron[\s-]*man|deadpool|wolverine|groot)\b/i },
  { term: 'Disney / Stitch', re: /\b(disney|mickey|minnie|stitch|lilo|frozen|elsa)\b/i },
  { term: 'Star Wars / Baby Yoda', re: /\b(star wars|baby yoda|grogu|yoda|darth vader|mandalorian)\b/i },
  { term: 'Harry Potter', re: /\b(harry potter|hogwarts|dobby)\b/i },
  { term: 'Nintendo / Mario', re: /\b(nintendo|super mario|mario bros|luigi|zelda|kirby)\b/i },
  { term: 'Sanrio / Hello Kitty', re: /\b(sanrio|hello kitty|kuromi|cinnamoroll)\b/i },
  { term: 'Anime (Naruto/DBZ/OP)', re: /\b(naruto|dragon ball|goku|one piece|luffy|demon slayer)\b/i },
  { term: 'Barbie / Hot Wheels / UNO', re: /\b(barbie|hot wheels|\buno\b)\b/i },
  { term: 'Sonic / Minecraft / Roblox / Labubu', re: /\b(sonic|minecraft|roblox|labubu|bob esponja|patrulha canina|bluey|funko|lego)\b/i },
];

export function detectTrademarkRisk(name = '') {
  const s = String(name || '');
  const hits = [];
  for (const r of TRADEMARK_RULES) {
    if (r.re.test(s)) hits.push(r.term);
  }
  if (!hits.length) return { level: 'none', hits: [], tip: '' };
  const isOnlyUno = hits.length === 1 && hits[0].includes('UNO');
  return {
    level: isOnlyUno ? 'warning' : 'blocked',
    hits,
    tip: isOnlyUno
      ? 'Evite a palavra "UNO" no título (use "Caixa Organizadora para Cartas / Baralho").'
      : `Marca registrada detectada (${hits.join(', ')}) — risco de denúncia BPP!`,
  };
}

export function inferDefaultLicense(ftName = '', savedStatus = '') {
  if (savedStatus && LICENSE_MAP[savedStatus]) return savedStatus;
  const risk = detectTrademarkRisk(ftName);
  if (risk.level === 'blocked') return 'marca_bloqueada';
  if (/stlflix/i.test(ftName)) return 'licenciado_stlflix';
  if (/acr[ií]lico/i.test(ftName)) return 'autoral_3d_acrilico';
  return 'makerworld_validar';
}

// Roteiro padrão 12 Meses — Versão 2 Enxuta (100% E-commerce: R$ 5k → R$ 25k/mês)
export const DEFAULT_12M_PLAN = [
  { mes: 1, fase: 'Arrumar a Casa', meta: 5000, maquinas: 2, ftsAlvo: 44, marco: 'Abrir CNPJ 3D • Classificar licenças das FTs • Assinar AvantPro' },
  { mes: 2, fase: 'Fila Prioritária', meta: 7000, maquinas: 2, ftsAlvo: 50, marco: 'Subir 1–2 FTs validadas/sem (STLFlix + utilidades rápidas monocor)' },
  { mes: 3, fase: 'Novo TikTok Shop', meta: 9500, maquinas: 2, ftsAlvo: 54, marco: 'Abrir TikTok Shop novo no CNPJ 3D (0% com. 60d!) + Certificado A1 + EAN GS1' },
  { mes: 4, fase: 'Entrada no ML Full', meta: 12000, maquinas: 2, ftsAlvo: 57, marco: 'Enviar Top 5–8 campeões 100% licenciados para o Mercado Livre FULL' },
  { mes: 5, fase: '3ª Máquina + Expansão', meta: 13500, maquinas: 3, ftsAlvo: 60, marco: 'Comprar 3ª Bambu Lab A1 sem AMS (~R$ 2.500) + escalar campeões' },
  { mes: 6, fase: 'Consolidação 6M', meta: 15000, maquinas: 3, ftsAlvo: 62, marco: 'META 6 MESES: R$ 15k/mês online • Lucro líq. ~R$ 4.500/mês' },
  { mes: 7, fase: 'Escala Full + TikTok', meta: 16500, maquinas: 3, ftsAlvo: 64, marco: 'Top 10 campeões no ML Full + Reels semanais com Meshy Pro' },
  { mes: 8, fase: 'Site & Kits Campeões', meta: 18000, maquinas: 3, ftsAlvo: 66, marco: 'Kits de maior ticket + tráfego constante para o site aem3d.com.br' },
  { mes: 9, fase: 'Pré-Alta Temporada', meta: 19500, maquinas: 3, ftsAlvo: 68, marco: 'Preparar estoque + anúncios de Dia das Crianças / Black Friday' },
  { mes: 10, fase: '4ª A1 (se >75% uso)', meta: 21000, maquinas: 4, ftsAlvo: 70, marco: 'Avaliar 4ª A1 sem AMS + Top 12–15 SKUs no ML Full' },
  { mes: 11, fase: 'Black Friday & Kits', meta: 23000, maquinas: 4, ftsAlvo: 72, marco: 'Campanhas de Kits presenteáveis nos 4 canais online' },
  { mes: 12, fase: 'Meta 1 Ano Batida!', meta: 25000, maquinas: 4, ftsAlvo: 75, marco: 'META 12 MESES: R$ 20k–25k/mês online • Lucro líq. ~R$ 6k–7,5k/mês' },
];

export const WEEKLY_CHECKLIST_ITEMS = [
  { id: 'validar_produtos', label: 'Validar 1–2 novas peças no Validador antes de imprimir (Lucro/h ≥ R$ 3,50 + IP seguro)' },
  { id: 'subir_anuncios', label: 'Subir 1–2 anúncios enxutos e validados pelo Gerador de Anúncios (Site + ML + Shopee)' },
  { id: 'reels_marketing', label: 'Publicar 2–3 Reels / Carrosséis no Insta & TikTok (com Meshy Pro ou Fotos IA)' },
  { id: 'revisar_ads', label: 'Revisão rápida (10 min) em IA Ads & Promoções (checar pisos, ROAS e estoque 50/50)' },
  { id: 'marco_mes', label: 'Avançar 1 passo no marco estratégico do mês (CNPJ / TikTok / ML Full / 3D+Acrílico)' },
];

export function getIsoWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export const MONTH_NAMES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export function buildBiweeklyPeriods(planYear = 2027) {
  const list = [];
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    const name = MONTH_NAMES_PT[m - 1];
    list.push({
      key: `${planYear}-${mm}-Q1`,
      year: planYear,
      month: m,
      half: 1,
      shortLabel: `${name.slice(0, 3)}/${planYear} • 1ª Quinz.`,
      label: `${name}/${planYear} — 1ª Quinzena (dias 01 a 15)`,
    });
    list.push({
      key: `${planYear}-${mm}-Q2`,
      year: planYear,
      month: m,
      half: 2,
      shortLabel: `${name.slice(0, 3)}/${planYear} • 2ª Quinz.`,
      label: `${name}/${planYear} — 2ª Quinzena (dias 16 a fim do mês)`,
    });
  }
  return list;
}

export function getDefaultBiweeklyKey(now = new Date(), planYear = 2027) {
  const y = now.getFullYear();
  if (y < planYear) return `${planYear}-01-Q1`;
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const q = now.getDate() <= 15 ? 'Q1' : 'Q2';
  return `${planYear}-${m}-${q}`;
}

export const PARTNER_BLOCKS = [
  {
    key: 'daniel',
    name: 'Daniel',
    emoji: '💻',
    role: 'Ajuste de Modelos 3D, Sistema/Antigravity, Anúncios & Gestão',
    accent: '#2563eb',
    bg: 'rgba(37,99,235,0.08)',
    border: 'rgba(37,99,235,0.35)',
  },
  {
    key: 'cintia',
    name: 'Cintia',
    emoji: '✨',
    role: 'Garimpo Criativo, Impressões-Teste de Peças Novas & Conteúdo',
    accent: '#db2777',
    bg: 'rgba(219,39,119,0.08)',
    border: 'rgba(219,39,119,0.35)',
  },
  {
    key: 'bruno',
    name: 'Bruno',
    emoji: '🏭',
    role: 'Produção A1, Montagem, Estoque, Impressoras & Envios',
    accent: '#d97706',
    bg: 'rgba(217,119,6,0.08)',
    border: 'rgba(217,119,6,0.35)',
  },
];

export const PARTNER_MAP = Object.fromEntries(PARTNER_BLOCKS.map((p) => [p.key, p]));

export function normalizeOwnerKey(owner = '', category = '') {
  const s = String(owner || '').toLowerCase();
  if (s.includes('cintia') || s.includes('cíntia')) return 'cintia';
  if (s.includes('bruno') && !s.includes('daniel')) return 'bruno';
  if (s.includes('daniel')) return 'daniel';
  const cat = String(category || '').toLowerCase();
  if (cat === 'producao' || cat === 'estoque' || cat === 'manutencao') return 'bruno';
  if (cat === 'marketing' || cat === 'novo_produto' || cat === 'teste') return 'cintia';
  return 'daniel';
}

export const INITIAL_JAN_Q1_PLAN = {
  periodKey: '2027-01-Q1',
  version: 2,
  generatedAt: '2026-12-21T00:00:00Z',
  source: 'inicial',
  diagnostico:
    'Plano dividido por sócio para facilitar a execução em tempo parcial: Daniel foca em anúncios, modelos e gestão; Cintia lidera garimpo criativo, testes de peças novas e conteúdo; Bruno comanda produção na A1, montagem, estoque e manutenção das máquinas.',
  recalibracao: {
    sugerirAjusteMeta: false,
    novaMetaSugerida: 5000,
    motivoAjuste: '',
  },
  missions: [
    // === BLOCO DANIEL (4 etapas) ===
    {
      id: '2027-01-Q1_d1',
      ownerKey: 'daniel',
      owner: 'Daniel',
      category: 'anunciar',
      estimatedTime: '45 min',
      title: 'Subir 2 FTs STLFlix com estoque parado (FT-221 e FT-220)',
      detail: 'Usar o Gerador de Anúncios para publicar FT-221 (Kit Mini Jesus + Banquinho — 10 un) e FT-220 (Kit Mini Jesus + Trono — 6 un) no Site, ML (já com Família de cor se tiver) e Shopee.',
      actionRoute: '/gerador-anuncios?ft=FT-221',
      actionLabel: 'Abrir FT-221 no Gerador →',
    },
    {
      id: '2027-01-Q1_d2',
      ownerKey: 'daniel',
      owner: 'Daniel',
      category: 'modelos',
      estimatedTime: '40 min',
      title: 'Ajustar modelos 3D e fatiamento das 2 novas peças da Cintia',
      detail: 'Revisar escala, encaixes, preenchimento e tempo de mesa no fatiador para garantir Lucro/Hora ≥ R$ 3,50 na A1 antes de entrar em produção fixa.',
      actionRoute: 'tool:validador',
      actionLabel: 'Validar Lucro/Hora →',
    },
    {
      id: '2027-01-Q1_d3',
      ownerKey: 'daniel',
      owner: 'Daniel',
      category: 'gestao',
      estimatedTime: '30 min',
      title: 'Avançar abertura do CNPJ 3D (Simples Anexo II) com contador',
      detail: 'Confirmar CNAE Indústria 2229-3/99 (4,5% inicial) para liberar a nova conta TikTok Shop (0% com. por 60 dias) e entrada no ML Full nos próximos meses.',
      actionRoute: '',
      actionLabel: '',
    },
    {
      id: '2027-01-Q1_d4',
      ownerKey: 'daniel',
      owner: 'Daniel',
      category: 'gestao',
      estimatedTime: '20 min',
      title: 'Revisar IA Ads, travas de margem e selos de licença das FTs',
      detail: 'Conferir ROAS/pisos no IA Ads e marcar a origem/licença (STLFlix vs MakerWorld vs Só Loja Física) das Top 15 FTs na Fila Prioritária.',
      actionRoute: '/ads-ia',
      actionLabel: 'Abrir IA Ads & Promoções →',
    },

    // === BLOCO CINTIA (3 etapas) ===
    {
      id: '2027-01-Q1_c1',
      ownerKey: 'cintia',
      owner: 'Cintia',
      category: 'novo_produto',
      estimatedTime: '45 min',
      title: 'Garimpar 3 a 4 ideias novas com potencial online (STLFlix / tendências)',
      detail: 'Buscar peças criativas e rápidas sem marca registrada (podendo incluir complemento simples como espelho ou base lisa, sem complicar) e mandar para validação antes de produzir em lote.',
      actionRoute: 'tool:radar',
      actionLabel: 'Abrir Radar & IA Caçadora →',
    },
    {
      id: '2027-01-Q1_c2',
      ownerKey: 'cintia',
      owner: 'Cintia',
      category: 'teste',
      estimatedTime: '1–2 testes',
      title: 'Imprimir e testar 1–2 protótipos aprovados + definir paleta de cores',
      detail: 'Avaliar acabamento real, resistência, facilidade de embalar e escolher as 2–3 melhores cores comerciais para fotografar e anunciar.',
      actionRoute: 'tool:validador',
      actionLabel: 'Abrir Validador →',
    },
    {
      id: '2027-01-Q1_c3',
      ownerKey: 'cintia',
      owner: 'Cintia',
      category: 'marketing',
      estimatedTime: '35 min',
      title: 'Criar 2 conteúdos dos campeões ou novidades (Insta & TikTok)',
      detail: 'Tirar fotos caprichadas no celular e gerar 1 Carrossel IA + 1 vídeo curto (Meshy Pro ou Reels mostrando o acabamento) levando tráfego para aem3d.com.br.',
      actionRoute: '/marketing-ia',
      actionLabel: 'Abrir Marketing & Insta IA →',
    },

    // === BLOCO BRUNO (3 etapas) ===
    {
      id: '2027-01-Q1_b1',
      ownerKey: 'bruno',
      owner: 'Bruno',
      category: 'producao',
      estimatedTime: 'Mesas 24h A1',
      title: 'Repor estoque mínimo dos campeões de giro (FT-16 e FT-131)',
      detail: 'Manter 5 a 8 unidades prontas dos itens que mais vendem no ML e Shopee, rodando mesas cheias nas duas A1 e aplicando divisão 50/50 para nunca zerar anúncio.',
      actionRoute: '/estoque',
      actionLabel: 'Abrir Estoque & Produção →',
    },
    {
      id: '2027-01-Q1_b2',
      ownerKey: 'bruno',
      owner: 'Bruno',
      category: 'estoque',
      estimatedTime: '30 min',
      title: 'Montagem, acabamento e conferência de estoque físico + insumos',
      detail: 'Montar acessórios das peças prontas (espelhos, argolas, colagem), conferir saldo físico vs sistema e checar estoque de caixas, plástico bolha e filamentos principais.',
      actionRoute: '/estoque',
      actionLabel: 'Conferir Estoque →',
    },
    {
      id: '2027-01-Q1_b3',
      ownerKey: 'bruno',
      owner: 'Bruno',
      category: 'manutencao',
      estimatedTime: '25 min',
      title: 'Manutenção preventiva das 2 Bambu Lab A1 + rotina de envios 10×15',
      detail: 'Limpeza das placas PEI, conferência de bicos/lubrificação dos eixos e acompanhamento diário da Central de Envios para despacho rápido no ponto de entrega.',
      actionRoute: '/envios',
      actionLabel: 'Abrir Central de Envios →',
    },
  ],
};

// Calendário Sazonal Brasil (alerta ideal 45 a 65 dias antes da data!)
export function getUpcomingSeasonalEvents(now = new Date()) {
  const year = now.getFullYear();
  const events = [
    { name: 'Volta às Aulas', month: 2, day: 1, ideas: 'Organizadores de mesa, porta-canetas, suporte de celular e kits escolares 3D+Acrílico' },
    { name: 'Dia da Mulher', month: 3, day: 8, ideas: 'Porta-batom c/ espelho, porta-pincéis maquiagem, espelhos e lembranças femininas' },
    { name: 'Páscoa', month: 4, day: 5, ideas: 'Porta-chocolate/Ferrero, coelhos articulados STLFlix, caixinhas e kits presenteáveis' },
    { name: 'Dia das Mães', month: 5, day: 10, ideas: 'Luminárias afetivas 3D+Acrílico, porta-retratos, vasos decorativos e kits maquiagem' },
    { name: 'Dia dos Namorados', month: 6, day: 12, ideas: 'Luminárias LED personalizadas 3D+Acrílico, porta-fotos coração, esculturas casal' },
    { name: 'Dia dos Pais', month: 8, day: 9, ideas: 'Suporte headset/controle, organizador escritório, porta-medalhas/tênis, placas 3D+Acrílico' },
    { name: 'Dia das Crianças', month: 10, day: 12, ideas: 'Articulados STLFlix, dinossauros, fidgets sensoriais, kits criativos sem marca registrada' },
    { name: 'Halloween', month: 10, day: 31, ideas: 'Decoração mesa/luminárias temáticas, articulados e lembrancinhas em lote' },
    { name: 'Black Friday', month: 11, day: 27, ideas: 'Kits de alto ticket dos seus Top 10 campeões com estoque reforçado no ML Full' },
    { name: 'Natal', month: 12, day: 25, ideas: 'Luminárias natalinas, presépios minimalistas, enfeites árvore em kit e presentes afetivos' },
  ];

  const list = events.map((ev) => {
    let target = new Date(year, ev.month - 1, ev.day);
    if (target.getTime() < now.getTime() - 2 * 86400000) {
      target = new Date(year + 1, ev.month - 1, ev.day);
    }
    const daysLeft = Math.ceil((target.getTime() - now.getTime()) / 86400000);
    return {
      ...ev,
      targetDate: target,
      dateLabel: target.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
      daysLeft,
      urgency: daysLeft <= 25 ? 'agora' : daysLeft <= 65 ? 'preparar' : 'futuro',
    };
  });

  return list.sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 4);
}

// Parser flexível de CSV/TSV (AvantPro, Mercado Livre, Shopee, Excel PT-BR com ";" ou ",")
export function parseAvantProCsv(rawText = '') {
  const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!text) return [];

  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  // Detecta delimitador predominante (; ou , ou TAB)
  const headerLine = lines[0];
  const counts = {
    ';': (headerLine.match(/;/g) || []).length,
    ',': (headerLine.match(/,/g) || []).length,
    '\t': (headerLine.match(/\t/g) || []).length,
  };
  const sep = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];

  const splitRow = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === sep && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const normHeader = (h) =>
    String(h || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const headers = splitRow(headerLine).map(normHeader);

  const findCol = (patterns) => {
    for (const pat of patterns) {
      const idx = headers.findIndex((h) => pat.test(h));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const colTitle = findCol([/^(titulo|nome|produto|anuncio|title|item|name)$/, /(titulo|produto|anuncio|nome)/]);
  const colPrice = findCol([/^(preco|valor|price)$/, /(preco|valor unit|price)/]);
  const colSalesMonth = findCol([/(vendas.*30|vendas.*mes|vendas mensais|qtd.*30|monthly.*sales)/, /^(vendas|sales|vendidos)$/]);
  const colSalesDay = findCol([/(vendas.*dia|diaria|daily)/]);
  const colRevenue = findCol([/(faturamento|receita|revenue)/]);
  const colFull = findCol([/(full|logistica|envio|fulfillment)/]);
  const colLink = findCol([/(link|url|permalink)/]);
  const colVisits = findCol([/(visitas|cliques|views)/]);
  const colSellers = findCol([/(vendedores|concorrentes|anuncios|sellers)/]);

  const parseBrNum = (val) => {
    if (val === undefined || val === null) return 0;
    let s = String(val).replace(/R\$|\s|%|\+/gi, '').trim();
    if (!s) return 0;
    // Se tem ponto e vírgula (ex: 1.234,56), remove pontos de milhar e troca vírgula
    if (s.includes(',') && s.includes('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (s.includes(',')) {
      s = s.replace(',', '.');
    }
    const n = Number(s.replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const parsed = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitRow(lines[i]);
    if (cols.length < 2) continue;

    const nome = colTitle >= 0 ? cols[colTitle] : cols[0];
    if (!nome || nome.length < 2) continue;

    const preco = colPrice >= 0 ? parseBrNum(cols[colPrice]) : 0;
    let vendasMes = colSalesMonth >= 0 ? Math.round(parseBrNum(cols[colSalesMonth])) : 0;
    const vendasDia = colSalesDay >= 0 ? parseBrNum(cols[colSalesDay]) : 0;
    if (!vendasMes && vendasDia > 0) vendasMes = Math.round(vendasDia * 30);
    const faturamento = colRevenue >= 0 ? parseBrNum(cols[colRevenue]) : preco * vendasMes;
    const fullStr = colFull >= 0 ? String(cols[colFull] || '').toLowerCase() : '';
    const isFull = /sim|true|full|1|yes|fulfillment/i.test(fullStr);
    const link = colLink >= 0 ? cols[colLink] : '';
    const visitas = colVisits >= 0 ? Math.round(parseBrNum(cols[colVisits])) : 0;
    const concorrentes = colSellers >= 0 ? Math.round(parseBrNum(cols[colSellers])) : 0;

    parsed.push({
      rowId: `csv_${i}_${Date.now()}`,
      nome,
      preco,
      vendasMes,
      vendasDia: vendasDia || (vendasMes ? Number((vendasMes / 30).toFixed(1)) : 0),
      faturamento,
      isFull,
      link,
      visitas,
      concorrentes,
      pesoGramas: 60,
      tempoHoras: 2.0,
      custoAcessorios: 0,
      licencaStatus: inferDefaultLicense(nome),
    });
  }

  return parsed;
}

export function calcQuick3dReturn({
  precoVenda = 0,
  pesoGramas = 60,
  tempoHoras = 2,
  custoAcessorios = 0,
  impostoPerc = 4.5,
  taxaMlPerc = 16.5,
  custoEmbalagem = 2.0,
}) {
  const p = Number(precoVenda) || 0;
  const peso = Number(pesoGramas) || 0;
  const h = Math.max(0.1, Number(tempoHoras) || 1);
  const acess = Number(custoAcessorios) || 0;
  const custoFisico = (peso / 1000) * 95 + h * 0.95 + acess;
  const taxaFixa = p >= 79 ? 18.5 : p >= 50 ? 6.75 : 6.5;
  const taxasVar = p * ((Number(impostoPerc) + Number(taxaMlPerc)) / 100);
  const lucro = p > 0 ? p - (custoFisico + custoEmbalagem + taxaFixa + taxasVar) : 0;
  const margem = p > 0 ? (lucro / p) * 100 : 0;
  const lucroHora = lucro / h;
  return {
    custoFisico: Number(custoFisico.toFixed(2)),
    lucro: Number(lucro.toFixed(2)),
    margem: Number(margem.toFixed(1)),
    lucroHora: Number(lucroHora.toFixed(2)),
  };
}
