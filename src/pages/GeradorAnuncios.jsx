import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Sparkles, Package, Image as ImageIcon, FileText, DollarSign, Rocket,
  Search, Plus, Check, ChevronLeft, ChevronRight, ZoomIn, X, Download,
  Copy, Trash2, UploadCloud, ExternalLink, AlertCircle, CheckCircle2,
  PauseCircle, PlayCircle, RefreshCw, Megaphone, Edit3, Star, Lock
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { useAuth } from '../contexts/AuthContext';
import { getResultados, parseNumber, parseTime, formatTime } from '../utils/financeCalculators';
import { fetchLojaCategorias } from '../services/lojaAdmin';
import { getValidMlToken, upsertMlListingsToDb } from '../services/mercadolivre';
import { getValidShopeeToken, getShopeeAppCredentials, upsertShopeeListingsToDb } from '../services/shopee';
import { detectTrademarkRisk } from '../utils/radarHelpers';
import ListingEditApplyPanel from '../components/ads/ListingEditApplyPanel';
import {
  generateDimensionsInfographic,
  normalizeToSquareMarketplaceBlob,
  parseDimensionParts,
} from '../services/listingImageGenerator';

const DEFAULT_EMPRESA_ID = 'a0d8e8fc-66de-4e31-8c4d-eb4044c3c3a9';

const fmtBRL = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const formatColorTitle = (raw) => {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean
    .split(' ')
    .map((w) => (w.length <= 2 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ')
    .replace(/^./, (c) => c.toUpperCase());
};

// Categorias 3D/Decoração já verificadas na API do ML que ACEITAM variação de Cor (COLOR + MAIN_COLOR)
const ML_COLOR_CATEGORY_SHORTCUTS = [
  { id: 'MLB455181', label: 'Figuras Decorativas > Outros', note: 'Ideal p/ articulados, bichinhos e esculturas 3D' },
  { id: 'MLB186814', label: 'Figuras Decorativas > Estatuetas', note: 'Ideal p/ miniaturas e peças decorativas' },
  { id: 'MLB186818', label: 'Enfeites e Decoração > Outros', note: 'Geral de decoração e mesa' },
  { id: 'MLB182082', label: 'Organizadores de Maquiagem', note: 'Porta-batom, pincéis e beleza' },
];

const ML_DECOR_CAT_IDS = new Set(['MLB455181', 'MLB186814', 'MLB186818', 'MLB1637']);
const ML_TOY_DOMAIN_TRIGGERS = [
  { label: 'Fidget Toy', re: /\bfidget\s*toys?\b/gi },
  { label: 'Fidget', re: /\bfidgets?\b/gi },
  { label: 'Brinquedo', re: /\bbrinquedos?\b/gi },
  { label: 'Anti-stress / Antiestresse', re: /\banti[\s-]*stress(?:e)?\b/gi },
  { label: 'Boneco / Boneca', re: /\bbonec[oa]s?\b/gi },
  { label: 'Infantil', re: /\binfantil(?:is)?\b/gi },
  { label: 'Criança(s)', re: /\bcrian[çc]as?\b/gi },
];
const ML_PROMO_TITLE_TRIGGERS = [
  { label: 'Promoção', re: /\bpromo[çc][ãa]o\b/gi },
  { label: 'Oferta', re: /\boferta\b/gi },
  { label: 'Frete Grátis', re: /\bfrete\s*gr[áa]tis\b/gi },
  { label: 'Barato', re: /\bbarat[oa]\b/gi },
  { label: 'Desconto', re: /\bdesconto\b/gi },
  { label: 'Liquidação', re: /\bliquida[çc][ãa]o\b/gi },
  { label: 'Pronta Entrega', re: /\bpronta\s*entrega\b/gi },
  { label: 'Envio Imediato', re: /\benvio\s*imediato\b/gi },
  { label: 'Lançamento', re: /\blan[çc]amento\b/gi },
];

function analyzeMlModerationRisks({ title = '', description = '', categoryId = '', categoryPath = '' }) {
  const cleanTitle = String(title || '').trim();
  const cleanDesc = String(description || '').trim();
  const cid = String(categoryId || '').trim().toUpperCase();
  const pathLow = String(categoryPath || '').toLowerCase();

  const isDecorCategory =
    ML_DECOR_CAT_IDS.has(cid) ||
    /casa,?\s*m[óo]veis|enfeites|figuras\s+decorativas|estatuetas|decora[çc][ãa]o/i.test(pathLow);

  const domainTitleHits = [];
  const domainDescHits = [];
  if (isDecorCategory) {
    ML_TOY_DOMAIN_TRIGGERS.forEach((tr) => {
      if (new RegExp(tr.re.source, tr.re.flags).test(cleanTitle)) domainTitleHits.push(tr.label);
      if (new RegExp(tr.re.source, tr.re.flags).test(cleanDesc)) domainDescHits.push(tr.label);
    });
  }

  const promoTitleHits = [];
  ML_PROMO_TITLE_TRIGGERS.forEach((tr) => {
    if (new RegExp(tr.re.source, tr.re.flags).test(cleanTitle)) promoTitleHits.push(tr.label);
  });

  const trademarkRisk = detectTrademarkRisk(cleanTitle);
  const hasDomainConflict = domainTitleHits.length > 0;
  const hasHighRisk = hasDomainConflict || trademarkRisk.level === 'blocked';
  const hasAnyWarning =
    hasHighRisk || domainDescHits.length > 0 || promoTitleHits.length > 0 || trademarkRisk.level === 'warning';

  return {
    isDecorCategory,
    domainTitleHits,
    domainDescHits,
    promoTitleHits,
    trademarkRisk,
    hasDomainConflict,
    hasHighRisk,
    hasAnyWarning,
  };
}

function sanitizeListingForMlDecor({ title = '', description = '', stripToyWords = true }) {
  let nextTitle = String(title || '').trim();
  let nextDesc = String(description || '');

  ML_PROMO_TITLE_TRIGGERS.forEach((tr) => {
    nextTitle = nextTitle.replace(new RegExp(tr.re.source, tr.re.flags), ' ');
  });

  if (stripToyWords) {
    ML_TOY_DOMAIN_TRIGGERS.forEach((tr) => {
      nextTitle = nextTitle.replace(new RegExp(tr.re.source, tr.re.flags), ' ');
    });
    nextTitle = nextTitle.replace(/\bsensorial\b/gi, ' ');
    nextTitle = nextTitle.replace(/\s+/g, ' ').replace(/^[\s\-–—,+:|/]+|[\s\-–—,+:|/]+$/g, '').trim();

    if (!/decorativ|enfeite|estatueta|miniatura/i.test(nextTitle)) {
      const candidate = `${nextTitle} Decorativo 3D Enfeite Mesa`.trim();
      nextTitle = candidate.length <= 60 ? candidate : `${nextTitle} Decorativo 3D`.slice(0, 60).trim();
    } else if (!/\b3d\b/i.test(nextTitle) && nextTitle.length + 3 <= 60) {
      nextTitle = `${nextTitle} 3D`;
    }

    // Limpa também a descrição para o robô de moderação do ML não sinalizar domínio de brinquedo
    nextDesc = nextDesc
      .replace(/\bdivertido\s+fidget\s*toys?\b/gi, 'item decorativo articulado')
      .replace(/\bfidget\s*toys?\b/gi, 'peça decorativa articulada')
      .replace(/\bfidgets?\b/gi, 'articulado decorativo')
      .replace(/\bbrinquedos?\b/gi, 'peça decorativa')
      .replace(/\banti[\s-]*stress(?:e)?\b/gi, 'relaxante para mesa')
      .replace(/\bquartos?\s+infantil(?:is)?\b/gi, 'estantes, mesas e quartos')
      .replace(/\binfantil(?:is)?\b/gi, 'criativo')
      .replace(/\bpara\s+crian[çc]as?\b/gi, 'para colecionadores e decoração')
      .replace(/\bcrian[çc]as?\b/gi, 'colecionadores');
  }

  nextTitle = nextTitle.replace(/\s+/g, ' ').trim();
  if (nextTitle.length > 60) {
    const cut = nextTitle.slice(0, 60);
    const sp = cut.lastIndexOf(' ');
    nextTitle = (sp > 35 ? cut.slice(0, sp) : cut).trim();
  }

  return { title: nextTitle, description: nextDesc };
}

// Resolve quais fotos da galeria vão para uma variação de cor específica
function getVariantPhotoIndices(variant, galleryPhotos = []) {
  const total = galleryPhotos.length;
  if (total === 0) return [];

  if (Array.isArray(variant?.selectedPhotoIndices) && variant.selectedPhotoIndices.length > 0) {
    const valid = variant.selectedPhotoIndices.filter((i) => i >= 0 && i < total);
    if (valid.length > 0) return valid;
  }

  // Se existem fotos etiquetadas com cor, seleciona automaticamente as da MESMA cor + compartilhadas (ex: Medidas)!
  const vColor = String(variant?.color || '').trim().toLowerCase();
  const hasAnyTagged = galleryPhotos.some((g) => Boolean(String(g.variantColor || '').trim()));
  if (vColor && hasAnyTagged) {
    const matched = galleryPhotos
      .map((g, idx) => ({ g, idx }))
      .filter(({ g }) => {
        const gc = String(g.variantColor || '').trim().toLowerCase();
        return !gc || gc === vColor || g.mode === 'infographic';
      })
      .map(({ idx }) => idx);
    if (matched.length > 0) return matched;
  }

  return galleryPhotos.map((_, idx) => idx);
}

function buildInitialColorVariants(ftId, variacoesEstoque = [], coresText = '', fallbackStock = 3) {
  const baseSku = String(ftId || '').replace('-', ' ').trim();
  if (Array.isArray(variacoesEstoque) && variacoesEstoque.length > 0) {
    return variacoesEstoque
      .filter((v) => String(v?.nome || '').trim())
      .map((v, idx) => {
        const cor = formatColorTitle(v.nome);
        const st = Math.max(1, parseNumber(v.estoqueGalpao) + parseNumber(v.estoqueCasa) || 1);
        return {
          id: v.id || `cv_${idx}`,
          varId: v.id || '',
          color: cor,
          sku: String(v.sku || `${baseSku} ${v.nome}`).trim(),
          stock: String(st),
          coverPhotoIdx: idx,
          selectedPhotoIndices: null,
          enabled: true,
        };
      });
  }
  const splitColors = String(coresText || '')
    .split(/[,;/]|(?:\s+ou\s+)/i)
    .map((c) => formatColorTitle(c))
    .filter(Boolean);
  if (splitColors.length > 0) {
    return splitColors.map((cor, idx) => ({
      id: `cv_${idx}`,
      varId: '',
      color: cor,
      sku: `${baseSku} ${cor.toUpperCase()}`.trim(),
      stock: String(Math.max(1, Number(fallbackStock) || 1)),
      coverPhotoIdx: idx,
      selectedPhotoIndices: null,
      enabled: true,
    }));
  }
  return [];
}

const AI_PHOTO_SLOTS = [
  {
    key: 'white_bg',
    label: 'Foto 1 — Capa Fundo Branco Puro (#FFFFFF)',
    badge: 'Obrigatória ML',
    desc: 'Remove o fundo do celular, limpa luz e sombras e deixa a peça impecável no padrão oficial do Mercado Livre.',
    defaultEnabled: true,
    hasCustomScene: false,
  },
  {
    key: 'lifestyle',
    label: 'Foto 2 — Ambientada / Lifestyle',
    badge: 'Alta Conversão',
    desc: 'Coloca a peça em um cenário real bonito (mesa, estante, escritório) para gerar desejo de compra.',
    defaultEnabled: true,
    hasCustomScene: true,
  },
  {
    key: 'detail',
    label: 'Foto 3 — Close / Detalhe Acabamento 3D',
    badge: 'Qualidade',
    desc: 'Aproxima a peça destacando a textura fina, relevo e qualidade da impressão 3D.',
    defaultEnabled: false,
    hasCustomScene: true,
  },
  {
    key: 'gift',
    label: 'Foto 4 — Uso Real / Sugestão de Presente',
    badge: 'Opcional',
    desc: 'Ambiente acolhedor valorizando o produto como opção criativa de presente.',
    defaultEnabled: false,
    hasCustomScene: true,
  },
];

// Monta as taxas efetivas de um canal mesclando: Padrão Global -> Override da FT -> Regra padrão de segurança ML (taxa fixa/envio mínima se vier 0)
function buildEffectiveChannelFees(chId, globalDef = {}, ftOverride = {}) {
  const pick = (key, fallback = 0) => {
    const ovVal = ftOverride?.[key];
    if (ovVal !== undefined && ovVal !== null && String(ovVal).trim() !== '') {
      return parseNumber(ovVal);
    }
    const gVal = globalDef?.[key];
    if (gVal !== undefined && gVal !== null && String(gVal).trim() !== '') {
      return parseNumber(gVal);
    }
    return fallback;
  };

  const taxaMLPerc = pick('taxaMLPerc', chId === 'shopee' ? 20 : chId === 'ml' ? 16.5 : 5.94);
  const custoEmbalagem = pick('custoEmbalagem', 1.5);
  const impostosNF = pick('impostosNF', 0);
  const custoExtra = pick('custoExtra', 0);
  const custoEnvioPerc = pick('custoEnvioPerc', 0);
  let custoEnvio = pick('custoEnvio', 0);
  let taxaFixaVenda = pick('taxaFixaVenda', chId === 'shopee' ? 4 : 0);

  // No ML, o padrão global fica com envio/taxa fixa 0 porque cada FT tem seu envio individual.
  // Se a FT ainda não tiver nem envio nem taxa fixa cadastrados no ML, já pré-preenche R$ 6,75 (faixa < R$ 79) para não subprecificar!
  if (chId === 'ml' && custoEnvio <= 0 && taxaFixaVenda <= 0) {
    custoEnvio = 6.75;
  }

  return {
    taxaMLPerc: String(taxaMLPerc),
    taxaFixaEnvio: String(Number((custoEnvio + taxaFixaVenda).toFixed(2))),
    custoEmbalagem: String(custoEmbalagem),
    impostosNF: String(impostosNF),
    custoExtra: String(custoExtra),
    custoEnvioPerc: String(custoEnvioPerc),
  };
}

// Resolve preço saudável (30% margem) e piso (15%) para um canal específico usando a calculadora oficial getResultados()
function solveChannelPrices(rawFt, channelFees = {}, chId = 'site') {
  const taxaFixaEnvioNum = parseNumber(channelFees.taxaFixaEnvio);
  const base = {
    ...rawFt,
    custoEmbalagem: parseNumber(channelFees.custoEmbalagem),
    custoExtra: parseNumber(channelFees.custoExtra),
    // No ML salvamos em custoEnvio (padrão de Vendas Multi-Canal); na Shopee em taxaFixaVenda
    custoEnvio: chId === 'ml' ? taxaFixaEnvioNum : 0,
    custoEnvioPerc: parseNumber(channelFees.custoEnvioPerc),
    taxaFixaVenda: chId === 'ml' ? 0 : taxaFixaEnvioNum,
    impostosNF: parseNumber(channelFees.impostosNF),
    taxaMLPerc: parseNumber(channelFees.taxaMLPerc),
  };
  const probe = getResultados({ ...base, precoVendaManual: '100' });
  const custoBase = Number(probe.custoFisicoUnit || 0) + Number(probe.custosExtras || 0) + parseNumber(base.taxaFixaVenda);
  const taxasPerc = (parseNumber(base.impostosNF) + parseNumber(base.taxaMLPerc) + parseNumber(base.custoEnvioPerc)) / 100;

  const calcForMargin = (marginPct) => {
    const denom = 1 - taxasPerc - marginPct / 100;
    if (denom <= 0.05) return Math.max(10, custoBase * 2);
    return Number((custoBase / denom).toFixed(2));
  };

  const piso15 = calcForMargin(15);
  const saudavel30 = calcForMargin(30);
  const cadastroDe = Number((saudavel30 / 0.7).toFixed(2)); // Preço cheio p/ entrar com 30% OFF
  return {
    custoUnitario: Number(probe.custoFisicoUnit || 0),
    piso15,
    saudavel30,
    cadastroDe,
    baseCalc: base,
    fees: {
      taxaMLPerc: parseNumber(base.taxaMLPerc),
      taxaFixaEnvio: taxaFixaEnvioNum,
      custoEmbalagem: parseNumber(base.custoEmbalagem),
      impostosNF: parseNumber(base.impostosNF),
      custoEnvioPerc: parseNumber(base.custoEnvioPerc),
    },
  };
}

export default function GeradorAnuncios() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const empresaId = profile?.empresa_id || DEFAULT_EMPRESA_ID;

  const [loading, setLoading] = useState(true);
  const [editorMode, setEditorMode] = useState(() => (searchParams.get('mode') === 'edit' ? 'edit' : 'create')); // 'create' | 'edit'
  const [step, setStep] = useState(1); // 1..5 (no modo edit: 1, 2, 3, 5)
  const [lightbox, setLightbox] = useState(null);
  const [recoveredBanner, setRecoveredBanner] = useState('');

  // Modo Editar Anúncio Existente (estado ao vivo ML + Shopee + Site)
  const [editChannelFilter, setEditChannelFilter] = useState('announced'); // 'announced' | 'ml' | 'shopee' | 'site'
  const [loadingLiveListings, setLoadingLiveListings] = useState(false);
  const [liveLoadWarning, setLiveLoadWarning] = useState('');
  const [liveMlItems, setLiveMlItems] = useState([]);
  const [liveShopeeItems, setLiveShopeeItems] = useState([]);
  const [liveInitialSnapshot, setLiveInitialSnapshot] = useState(null);
  const [editTargets, setEditTargets] = useState({ ml: true, shopee: true, site: true });
  const [editFields, setEditFields] = useState({ photos: true, title: false, description: false, attributes: false });
  const [applyingEdits, setApplyingEdits] = useState(false);
  const [editApplyProgress, setEditApplyProgress] = useState('');
  const [editApplyResults, setEditApplyResults] = useState([]);

  // Dados carregados do Supabase
  const [ftsList, setFtsList] = useState([]);
  const [listingsList, setListingsList] = useState([]);
  const [overridesMap, setOverridesMap] = useState({ site: {}, ml: {}, shopee: {} });
  const [channelDefaults, setChannelDefaults] = useState({});
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [lojaCategorias, setLojaCategorias] = useState([]);

  // Passo 1: Seleção de FT ou Criação do Zero
  const [ftFilter, setFtFilter] = useState('unannounced'); // 'unannounced' | 'no_site' | 'all'
  const [ftSearch, setFtSearch] = useState('');
  const [creatingNewFt, setCreatingNewFt] = useState(false);
  const [selectedFtId, setSelectedFtId] = useState('');
  const [savingFt, setSavingFt] = useState(false);
  const [ftForm, setFtForm] = useState({
    indiceFt: '',
    nomePeca: '',
    quantidade: '1',
    pesoGramas: '50',
    tempoImpressao: '02:00',
    precoKgMaterial: '95',
    material: 'PLA Premium',
    medidaSemCaixa: '',
    medidaComCaixa: '',
    pesoComCaixa: '',
    estoqueInicial: '5',
    coresText: '',
  });

  // Passo 2: Fotos (Uploads do Celular + IA Nano Banana + Infográfico Grátis)
  const [sourcePhotos, setSourcePhotos] = useState([]); // [{ id, url, isLocal, label }]
  const [selectedSourceIdx, setSelectedSourceIdx] = useState(0);
  const [enabledAiSlots, setEnabledAiSlots] = useState({
    white_bg: true,
    lifestyle: true,
    detail: false,
    gift: false,
  });
  const [includeInfographic, setIncludeInfographic] = useState(true);
  const [dimPhotoOpts, setDimPhotoOpts] = useState({
    larguraCm: '',
    alturaCm: '',
    profundidadeCm: '',
    extraDetail: '',
    showLogo: true,
    showDetailsFooter: true,
  });
  const [generatingDimOnly, setGeneratingDimOnly] = useState(false);
  const [aiSlotPrompts, setAiSlotPrompts] = useState({
    white_bg: '',
    lifestyle: '',
    detail: '',
    gift: '',
  });
  const [sceneSuggestions, setSceneSuggestions] = useState({}); // { [slotKey]: { ideas, cursor, loading } }
  const [generatingPhotos, setGeneratingPhotos] = useState(false);
  const [generatingPhotoStatus, setGeneratingPhotoStatus] = useState('');
  const [finalPhotos, setFinalPhotos] = useState([]); // [{ id, label, dataUrl, blob, mode, isAi, prompt, publicUrl, variantColor }]
  const [refiningPhotoId, setRefiningPhotoId] = useState(null);
  const [refineInputs, setRefineInputs] = useState({});
  // Passo 2B: Estúdio de Variações de Cor (gerar 1ª cor e clonar as mesmas cenas trocando só a cor!)
  const [basePhotoColor, setBasePhotoColor] = useState('');
  const [cloneTargetColor, setCloneTargetColor] = useState('');
  const [cloneRefPhoto, setCloneRefPhoto] = useState(null); // { url, isLocal, label }
  const [cloneSelectedIds, setCloneSelectedIds] = useState([]);
  const [cloningColorPhotos, setCloningColorPhotos] = useState(false);
  const [cloningColorStatus, setCloningColorStatus] = useState('');

  // Passo 3: Títulos SEO, Descrição & Ficha Técnica
  const [generatingCopy, setGeneratingCopy] = useState(false);
  const [extraCopyNotes, setExtraCopyNotes] = useState('');
  const [mlTitleOptions, setMlTitleOptions] = useState([]);
  const [shopeeTitleOptions, setShopeeTitleOptions] = useState([]);
  const [copyForm, setCopyForm] = useState({
    mlTitle: '',
    shopeeTitle: '',
    siteTitle: '',
    description: '',
    brand: 'A&M 3D',
    model: '',
    material: 'PLA',
    color: '',
    warranty: '30 dias contra defeitos de fabricação',
    siteCategoryIds: [],
  });

  // Passo 4: Precificação & Taxas por Canal (editáveis e transparentes!)
  const [pricingForm, setPricingForm] = useState({
    sitePrice: '',
    mlPrice: '',
    mlBasePrice: '',
    shopeePrice: '',
    shopeeBasePrice: '',
    stockQty: '5',
  });
  const [channelFees, setChannelFees] = useState({
    site: buildEffectiveChannelFees('site'),
    ml: buildEffectiveChannelFees('ml'),
    shopee: buildEffectiveChannelFees('shopee'),
  });

  // Passo 5: Publicação (Site + ML Pausado/Ativo + Kit Shopee)
  const [publishingSite, setPublishingSite] = useState(false);
  const [sitePublishedUrl, setSitePublishedUrl] = useState('');
  const [mlCategoryQuery, setMlCategoryQuery] = useState('');
  const [predictingMlCat, setPredictingMlCat] = useState(false);
  const [loadingMlCatMeta, setLoadingMlCatMeta] = useState(false);
  const [mlCategories, setMlCategories] = useState([]);
  const [selectedMlCatId, setSelectedMlCatId] = useState('');
  const [mlCatPath, setMlCatPath] = useState('');
  const [mlCatAllowsColor, setMlCatAllowsColor] = useState(null); // true | false | null
  const [mlRequiredAttrs, setMlRequiredAttrs] = useState([]);
  const [mlExtraAttrValues, setMlExtraAttrValues] = useState({});
  const [mlUseColorFamily, setMlUseColorFamily] = useState(false);
  const [mlColorVariants, setMlColorVariants] = useState([]); // [{ id, varId, color, sku, stock, coverPhotoIdx, enabled }]
  const [mlListingType, setMlListingType] = useState('gold_special'); // Clássico
  const [mlUseBasePrice, setMlUseBasePrice] = useState(true); // PADRÃO: criar no Cadastro "De" p/ rodar com ~30% OFF e bater margem de 30%!
  const [mlPublishPaused, setMlPublishPaused] = useState(true); // PADRÃO: entrar PAUSADO p/ revisão!
  const [publishingMl, setPublishingMl] = useState(false);
  const [applyingMlDiscount, setApplyingMlDiscount] = useState(false);
  const [mlPublishedInfo, setMlPublishedInfo] = useState(null);
  const [savingShopeePrice, setSavingShopeePrice] = useState(false);
  const [shopeeCategories, setShopeeCategories] = useState([]);
  const [shopeeCategoryQuery, setShopeeCategoryQuery] = useState('');
  const [shopeeMetaError, setShopeeMetaError] = useState('');
  const [selectedShopeeCatId, setSelectedShopeeCatId] = useState('');
  const [shopeeLogistics, setShopeeLogistics] = useState([]);
  const [loadingShopeeMeta, setLoadingShopeeMeta] = useState(false);
  const [shopeePublishPaused, setShopeePublishPaused] = useState(true); // PADRÃO: entrar PAUSADO (UNLIST) p/ revisão!
  const [shopeeUseBasePrice, setShopeeUseBasePrice] = useState(true); // PADRÃO: preço Cadastro "De"
  const [publishingShopee, setPublishingShopee] = useState(false);
  const [shopeePublishedInfo, setShopeePublishedInfo] = useState(null);
  const [mirrorFilter, setMirrorFilter] = useState('ml_to_shopee'); // 'ml_to_shopee' | 'shopee_to_ml' | 'all'
  const [cloningBusyId, setCloningBusyId] = useState('');
  const [mirrorBanner, setMirrorBanner] = useState('');
  const [copiedFlag, setCopiedFlag] = useState('');

  const inputStyle = {
    width: '100%',
    padding: '0.62rem 0.85rem',
    borderRadius: '10px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-primary)',
    color: 'var(--text-primary)',
    fontSize: '0.9rem',
    boxSizing: 'border-box',
  };

  const copyText = (txt, key) => {
    if (!txt) return;
    navigator.clipboard.writeText(String(txt)).then(() => {
      setCopiedFlag(key);
      setTimeout(() => setCopiedFlag(''), 1800);
    });
  };

  const loadInitialData = async () => {
    setLoading(true);
    try {
      const [ftsRes, listRes, ovRes, defRes, cats] = await Promise.all([
        supabase
          .from('fichas_tecnicas')
          .select('id, name, estoque, data')
          .eq('empresa_id', empresaId)
          .order('id', { ascending: true }),
        supabase
          .from('marketplace_listings')
          .select('platform, ml_item_id, ft_id, status, title, price, permalink, thumbnail_url, variations')
          .eq('empresa_id', empresaId),
        supabase.from('ecommerce_overrides').select('channel_id, ft_id, settings'),
        supabase.from('ecommerce_channel_defaults').select('channel_id, settings'),
        fetchLojaCategorias().catch(() => []),
      ]);

      const fts = (ftsRes.data || []).map((row) => {
        const d = row.data || {};
        const vars = Array.isArray(d.variacoesEstoque) ? d.variacoesEstoque : [];
        const est = vars.length > 0
          ? vars.reduce((s, v) => s + parseNumber(v.estoqueGalpao) + parseNumber(v.estoqueCasa), 0)
          : (parseNumber(d.estoqueGalpao) + parseNumber(d.estoqueCasa) || parseNumber(row.estoque));
        return {
          id: row.id,
          name: d.nomePeca || row.name || row.id,
          estoque: est,
          data: d,
        };
      });
      setFtsList(
        fts.sort((a, b) => (a.id || '').localeCompare(b.id || '', undefined, { numeric: true }))
      );
      setListingsList(listRes.data || []);
      setLojaCategorias(Array.isArray(cats) ? cats : []);

      const ovMap = { site: {}, ml: {}, shopee: {} };
      (ovRes.data || []).forEach((o) => {
        if (!ovMap[o.channel_id]) ovMap[o.channel_id] = {};
        ovMap[o.channel_id][o.ft_id] = o.settings || {};
      });
      setOverridesMap(ovMap);

      const defs = {};
      (defRes.data || []).forEach((d) => {
        defs[d.channel_id] = d.settings || {};
      });
      setChannelDefaults(defs);
      setGeminiApiKey(String(defs.marketing_config?.geminiApiKey || '').trim());

      // Se veio ?mode=edit&ft=FT-XXX (ou ?mode=edit&ml=MLB... / &shopee=...) pela URL, abre direto o Editor Ao Vivo!
      const urlMode = searchParams.get('mode') || '';
      const urlMl = searchParams.get('ml') || '';
      const urlShopee = searchParams.get('shopee') || '';
      const rawListings = listRes.data || [];

      let urlFt = searchParams.get('ft') || '';
      if (!urlFt && (urlMl || urlShopee)) {
        const targetId = String(urlMl || urlShopee).trim();
        const hit = rawListings.find((l) => String(l.ml_item_id || '').trim() === targetId);
        if (hit) {
          const baseFt = String(hit.ft_id || '').split('__var__')[0].trim()
            || (Array.isArray(hit.variations) ? String(hit.variations.find((v) => v?.ft_id)?.ft_id || '').split('__var__')[0].trim() : '');
          if (baseFt) urlFt = baseFt;
        }
      }

      if (urlMode === 'edit' && urlFt) {
        setEditorMode('edit');
        const found = fts.find((f) => f.id === urlFt);
        if (found) {
          setLoading(false);
          handleLoadLiveListingsForEdit(found, ovMap, rawListings, defs, urlMl || urlShopee);
          return;
        }
      } else if (urlMode === 'edit') {
        setEditorMode('edit');
      } else {
        const lastFt = urlFt || localStorage.getItem('am3d_gerador_last_ft') || '';
        if (lastFt) {
          const found = fts.find((f) => f.id === lastFt);
          if (found) {
            hydrateFromFt(found, ovMap, rawListings, defs);
          }
        }
      }
    } catch (err) {
      console.error('[GeradorAnuncios] Erro ao carregar:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInitialData();
  }, [empresaId]);

  // Mapeia em quais canais cada FT já está anunciada (incluindo listas de IDs ML & Shopee para edição ao vivo!)
  const channelPresenceByFt = useMemo(() => {
    const map = {};
    const ensure = (id) => {
      if (!map[id]) map[id] = { site: false, ml: false, shopee: false, mlIds: [], shopeeIds: [], thumb: '' };
      return map[id];
    };
    Object.entries(overridesMap.site || {}).forEach(([ftId, st]) => {
      if (st?.cadastrado) {
        const entry = ensure(ftId);
        entry.site = true;
        if (!entry.thumb && Array.isArray(st.fotosLoja) && st.fotosLoja[0]) entry.thumb = st.fotosLoja[0];
      }
    });
    listingsList.forEach((l) => {
      const st = String(l.status || '');
      const isLiveOrPaused = ['active', 'paused', 'under_review', 'NORMAL', 'UNLIST'].includes(st);
      if (!isLiveOrPaused) return;
      const isShp = l.platform === 'shopee';
      const itemId = String(l.ml_item_id || '').trim();
      const register = (ftKey) => {
        if (!ftKey) return;
        const entry = ensure(ftKey);
        if (st === 'active' || st === 'NORMAL') {
          entry[isShp ? 'shopee' : 'ml'] = true;
        }
        if (itemId) {
          const arr = isShp ? entry.shopeeIds : entry.mlIds;
          if (!arr.includes(itemId)) arr.push(itemId);
          if (!entry.thumb && l.thumbnail_url) entry.thumb = l.thumbnail_url;
        }
      };
      const base = String(l.ft_id || '').split('__var__')[0].trim();
      register(base);
      if (Array.isArray(l.variations)) {
        l.variations.forEach((v) => {
          const vf = String(v?.ft_id || '').split('__var__')[0].trim();
          register(vf);
        });
      }
    });
    return map;
  }, [overridesMap, listingsList]);

  const ftCounts = useMemo(() => {
    let unannounced = 0;
    let noSite = 0;
    let announced = 0;
    let withMl = 0;
    let withShopee = 0;
    let withSite = 0;
    let onlyMl = 0;
    let onlyShopee = 0;
    ftsList.forEach((f) => {
      const p = channelPresenceByFt[f.id] || {};
      const hasMl = (p.mlIds?.length || 0) > 0;
      const hasShp = (p.shopeeIds?.length || 0) > 0;
      if (!p.ml && !p.shopee) unannounced++;
      if (!p.site) noSite++;
      if (hasMl || hasShp || p.site) announced++;
      if (hasMl) withMl++;
      if (hasShp) withShopee++;
      if (p.site) withSite++;
      if (hasMl && !hasShp) onlyMl++;
      if (hasShp && !hasMl) onlyShopee++;
    });
    return { total: ftsList.length, unannounced, noSite, announced, withMl, withShopee, withSite, onlyMl, onlyShopee, mirrorTotal: onlyMl + onlyShopee };
  }, [ftsList, channelPresenceByFt]);

  const filteredFts = useMemo(() => {
    const q = ftSearch.trim().toLowerCase();
    const list = ftsList.filter((f) => {
      const p = channelPresenceByFt[f.id] || {};
      const hasMl = (p.mlIds?.length || 0) > 0;
      const hasShp = (p.shopeeIds?.length || 0) > 0;
      if (editorMode === 'edit') {
        if (editChannelFilter === 'announced' && !hasMl && !hasShp && !p.site) return false;
        if (editChannelFilter === 'ml' && !hasMl) return false;
        if (editChannelFilter === 'shopee' && !hasShp) return false;
        if (editChannelFilter === 'site' && !p.site) return false;
      } else if (editorMode === 'mirror') {
        if (mirrorFilter === 'ml_to_shopee' && !(hasMl && !hasShp)) return false;
        if (mirrorFilter === 'shopee_to_ml' && !(hasShp && !hasMl)) return false;
        if (mirrorFilter === 'all' && !((hasMl && !hasShp) || (hasShp && !hasMl))) return false;
      } else {
        if (ftFilter === 'unannounced' && (p.ml || p.shopee)) return false;
        if (ftFilter === 'no_site' && p.site) return false;
      }
      if (q) {
        const matchId =
          f.id.toLowerCase().includes(q) ||
          f.name.toLowerCase().includes(q) ||
          (p.mlIds || []).some((id) => id.toLowerCase().includes(q)) ||
          (p.shopeeIds || []).some((id) => id.toLowerCase().includes(q));
        return matchId;
      }
      return true;
    });
    if (editorMode === 'mirror') {
      return [...list].sort((a, b) => Number(b.estoque || 0) - Number(a.estoque || 0));
    }
    return list;
  }, [ftsList, channelPresenceByFt, editorMode, editChannelFilter, mirrorFilter, ftFilter, ftSearch]);

  const selectedFtObj = useMemo(
    () => ftsList.find((f) => f.id === selectedFtId) || null,
    [ftsList, selectedFtId]
  );

  // Cálculo unitário real quando a mesa da impressora imprime 2+ peças juntas (ex: 155g / 2 = 78g por peça!)
  const unitMetrics = useMemo(() => {
    const plateQty = Math.max(1, Math.round(parseNumber(ftForm.quantidade) || 1));
    const totalPlateWeight = Math.max(0, parseNumber(ftForm.pesoGramas));
    const unitWeightGrams = totalPlateWeight > 0 ? Math.round(totalPlateWeight / plateQty) : 0;
    const totalHours = parseTime(ftForm.tempoImpressao);
    const unitTimeStr = totalHours > 0 ? formatTime(totalHours / plateQty) : '';
    return { plateQty, totalPlateWeight, unitWeightGrams, unitTimeStr };
  }, [ftForm.quantidade, ftForm.pesoGramas, ftForm.tempoImpressao]);

  // Lista de nomes de cores disponíveis da FT (para etiquetar e clonar fotos)
  const availableColorNames = useMemo(() => {
    const names = [];
    const seen = new Set();
    const push = (c) => {
      const f = formatColorTitle(c);
      if (f && !seen.has(f.toLowerCase())) {
        seen.add(f.toLowerCase());
        names.push(f);
      }
    };
    mlColorVariants.forEach((v) => push(v.color));
    String(ftForm.coresText || '')
      .split(/[,;/]|(?:\s+ou\s+)/i)
      .forEach((c) => push(c));
    return names;
  }, [mlColorVariants, ftForm.coresText]);

  // Sobe imediatamente um blob gerado para o Supabase Storage (backup automático na nuvem!)
  const uploadSinglePhotoToCloud = async (blob, ftIdArg, suffix = 'ia') => {
    try {
      const ftSlug = String(ftIdArg || selectedFtId || 'novo').replace(/[^a-zA-Z0-9_-]/g, '_');
      const path = `${empresaId}/${ftSlug}/anuncio_${Date.now()}_${suffix}.jpg`;
      const { error: upErr } = await supabase.storage
        .from('produtos')
        .upload(path, blob, { contentType: 'image/jpeg', upsert: true });
      if (upErr) return null;
      const { data: pubData } = supabase.storage.from('produtos').getPublicUrl(path);
      return pubData?.publicUrl || null;
    } catch {
      return null;
    }
  };

  // Recupera fotos já salvas na nuvem para esta FT (ex.: se o usuário saiu da tela ou deu F5!)
  const fetchCloudPhotosForFt = async (ftIdArg) => {
    try {
      const ftSlug = String(ftIdArg || '').replace(/[^a-zA-Z0-9_-]/g, '_');
      if (!ftSlug) return [];
      const folder = `${empresaId}/${ftSlug}`;
      const { data: files, error } = await supabase.storage
        .from('produtos')
        .list(folder, { limit: 30, sortBy: { column: 'created_at', order: 'asc' } });
      if (error || !Array.isArray(files)) return [];
      return files
        .filter((f) => f?.name && /\.(jpg|jpeg|png|webp)$/i.test(f.name))
        .map((f, idx) => {
          const { data: pubData } = supabase.storage.from('produtos').getPublicUrl(`${folder}/${f.name}`);
          const url = pubData?.publicUrl || '';
          const fname = String(f.name || '').toLowerCase();
          const isInfo = fname.includes('_info.');
          const isWhite = fname.includes('_white_bg');
          const varMatch = fname.match(/_var_([a-z0-9]+)_/);
          const detectedColor = varMatch?.[1] ? formatColorTitle(varMatch[1]) : '';
          return {
            id: `cloud_${f.name}`,
            label: isInfo
              ? 'Foto Técnica — Medidas & Detalhes'
              : detectedColor
              ? `Foto ${detectedColor} (${idx + 1})`
              : `Foto Salva na Nuvem ${idx + 1}`,
            mode: isInfo ? 'infographic' : isWhite ? 'white_bg' : idx === 0 ? 'white_bg' : 'lifestyle',
            isAi: !isInfo,
            prompt: '',
            variantColor: isInfo ? '' : detectedColor,
            dataUrl: url,
            blob: null,
            publicUrl: url,
          };
        })
        .filter((p) => Boolean(p.publicUrl));
    } catch {
      return [];
    }
  };

  const clearDraftForCurrentFt = () => {
    if (!selectedFtId) return;
    localStorage.removeItem(`am3d_gerador_draft_${selectedFtId}`);
    setRecoveredBanner('');
  };

  const hydrateFromFt = (ftObj, ovMapArg = overridesMap, listingsArg = listingsList, defsArg = channelDefaults, opts = {}) => {
    if (!ftObj) return;
    setCreatingNewFt(false);
    setSelectedFtId(ftObj.id);
    setRecoveredBanner('');
    try {
      localStorage.setItem('am3d_gerador_last_ft', ftObj.id);
    } catch {}
    const d = ftObj.data || {};
    const siteOv = ovMapArg.site?.[ftObj.id] || {};
    const mlOv = ovMapArg.ml?.[ftObj.id] || {};
    const shopeeOv = ovMapArg.shopee?.[ftObj.id] || {};

    const varsNames = Array.isArray(d.variacoesEstoque) && d.variacoesEstoque.length > 0
      ? d.variacoesEstoque.map((v) => v.nome).filter(Boolean).join(', ')
      : '';

    setFtForm({
      indiceFt: ftObj.id,
      nomePeca: d.nomePeca || ftObj.name || '',
      quantidade: String(d.quantidade || '1'),
      pesoGramas: String(d.pesoGramas || '50'),
      tempoImpressao: String(d.tempoImpressao || '02:00'),
      precoKgMaterial: String(d.precoKgMaterial || '95'),
      material: String(d.material || 'PLA Premium'),
      medidaSemCaixa: String(d.medidaSemCaixa || ''),
      medidaComCaixa: String(siteOv.medidaComCaixa || d.medidaComCaixa || ''),
      pesoComCaixa: String(siteOv.pesoComCaixa || d.pesoComCaixa || ''),
      estoqueInicial: String(Math.max(0, Number(ftObj.estoque || 0))),
      coresText: varsNames,
    });
    const parsedDim = parseDimensionParts(d.medidaSemCaixa || '');
    setDimPhotoOpts({
      larguraCm: parsedDim.largura,
      alturaCm: parsedDim.altura,
      profundidadeCm: parsedDim.profundidade,
      extraDetail: '',
      showLogo: true,
      showDetailsFooter: true,
    });

    // Coleta fotos já existentes no Site ou ML como fotos base iniciais
    const existingPhotos = [];
    const seenUrls = new Set();
    const pushPhoto = (url, label) => {
      const clean = String(url || '').trim();
      if (!clean || seenUrls.has(clean)) return;
      seenUrls.add(clean);
      existingPhotos.push({ id: `src_${existingPhotos.length}`, url: clean, isLocal: false, label });
    };
    (Array.isArray(siteOv.fotosLoja) ? siteOv.fotosLoja : []).forEach((u, i) => pushPhoto(u, `Foto Site ${i + 1}`));
    listingsArg
      .filter((l) => String(l.ft_id || '').split('__var__')[0] === ftObj.id && l.thumbnail_url)
      .forEach((l, i) => pushPhoto(l.thumbnail_url.replace('-I.', '-O.'), `Foto ${l.platform.toUpperCase()} ${i + 1}`));

    setSourcePhotos(existingPhotos);
    setSelectedSourceIdx(0);
    setFinalPhotos([]);
    setSceneSuggestions({});
    setSitePublishedUrl('');
    setMlPublishedInfo(null);
    setMlCategories([]);
    setSelectedMlCatId('');
    setMlCatPath('');
    setMlCatAllowsColor(null);
    setMlRequiredAttrs([]);

    // Carrega variações de cor da FT para publicação automática em Família ML!
    const initVars = buildInitialColorVariants(ftObj.id, d.variacoesEstoque, varsNames, ftObj.estoque || 3);
    setMlColorVariants(initVars);
    setMlUseColorFamily(initVars.length >= 2);
    setBasePhotoColor(initVars.length >= 2 ? initVars[0].color : '');
    setCloneTargetColor(initVars.length >= 2 ? initVars[1].color : '');
    setCloneRefPhoto(null);
    setCloneSelectedIds([]);

    // Preenche textos iniciais
    const baseName = d.nomePeca || ftObj.name || '';
    setCopyForm({
      mlTitle: baseName.slice(0, 60),
      shopeeTitle: baseName.slice(0, 120),
      siteTitle: siteOv.tituloLoja || baseName,
      description: siteOv.descricaoLoja || '',
      brand: 'A&M 3D',
      model: baseName.slice(0, 45),
      material: 'PLA',
      color: varsNames ? varsNames.split(',')[0].trim() : '',
      warranty: '30 dias contra defeitos de fabricação',
      siteCategoryIds: Array.isArray(siteOv.categoriasLoja) ? siteOv.categoriasLoja : [],
    });
    setMlCategoryQuery(baseName);

    // Monta taxas efetivas (Global + Override da FT + proteção taxa fixa ML) e calcula preços saudáveis!
    const effSite = buildEffectiveChannelFees('site', defsArg.site, siteOv);
    const effMl = buildEffectiveChannelFees('ml', defsArg.ml, mlOv);
    const effShopee = buildEffectiveChannelFees('shopee', defsArg.shopee, shopeeOv);
    setChannelFees({ site: effSite, ml: effMl, shopee: effShopee });
    setMlListingType(parseNumber(effMl.taxaMLPerc) >= 15 ? 'gold_pro' : 'gold_special');

    const pSite = solveChannelPrices(d, effSite, 'site');
    const pMl = solveChannelPrices(d, effMl, 'ml');
    const pShopee = solveChannelPrices(d, effShopee, 'shopee');

    const defaultPricing = {
      sitePrice: String(parseNumber(siteOv.precoVendaManual) > 0 ? parseNumber(siteOv.precoVendaManual).toFixed(2) : pSite.saudavel30.toFixed(2)),
      mlPrice: String(parseNumber(mlOv.precoVendaManual) > 0 ? parseNumber(mlOv.precoVendaManual).toFixed(2) : pMl.saudavel30.toFixed(2)),
      mlBasePrice: String(pMl.cadastroDe.toFixed(2)),
      shopeePrice: String(parseNumber(shopeeOv.precoVendaManual) > 0 ? parseNumber(shopeeOv.precoVendaManual).toFixed(2) : pShopee.saudavel30.toFixed(2)),
      shopeeBasePrice: String(pShopee.cadastroDe.toFixed(2)),
      stockQty: String(Math.max(1, Number(ftObj.estoque || 5))),
    };
    setPricingForm(defaultPricing);

    // 1) Restaura rascunho automático salvo no navegador para esta FT (apenas no modo Criar Novo!)
    let restoredPhotos = [];
    if (!opts?.skipLocalDraft) {
      try {
        const rawDraft = localStorage.getItem(`am3d_gerador_draft_${ftObj.id}`);
        if (rawDraft) {
          const draft = JSON.parse(rawDraft);
          if (draft?.copyForm) setCopyForm((prev) => ({ ...prev, ...draft.copyForm }));
          if (Array.isArray(draft?.mlTitleOptions)) setMlTitleOptions(draft.mlTitleOptions);
          if (Array.isArray(draft?.shopeeTitleOptions)) setShopeeTitleOptions(draft.shopeeTitleOptions);
          if (draft?.channelFees) setChannelFees(draft.channelFees);
          if (draft?.pricingForm) setPricingForm((prev) => ({ ...prev, ...draft.pricingForm }));
          if (draft?.mlCategoryQuery) setMlCategoryQuery(draft.mlCategoryQuery);
          if (draft?.selectedMlCatId) setSelectedMlCatId(draft.selectedMlCatId);
          if (typeof draft?.mlUseColorFamily === 'boolean') setMlUseColorFamily(draft.mlUseColorFamily);
          if (Array.isArray(draft?.mlColorVariants) && draft.mlColorVariants.length > 0) {
            setMlColorVariants(draft.mlColorVariants);
          }
          if (Array.isArray(draft?.finalPhotos) && draft.finalPhotos.length > 0) {
            restoredPhotos = draft.finalPhotos.filter((p) => p?.publicUrl);
            setFinalPhotos(restoredPhotos);
          }
          if (draft?.step && draft.step >= 2 && draft.step <= 5) {
            setStep(draft.step);
          }
          setRecoveredBanner(`💾 Rascunho de ${ftObj.id} restaurado automaticamente onde você parou!`);
        }
      } catch {}

      // 2) Busca também fotos já salvas no Supabase Storage (nuvem) para esta FT!
      fetchCloudPhotosForFt(ftObj.id).then((cloudPhotos) => {
        if (!cloudPhotos.length) return;
        setFinalPhotos((prev) => {
          const seen = new Set(prev.map((p) => p.publicUrl).filter(Boolean));
          const missing = cloudPhotos.filter((cp) => !seen.has(cp.publicUrl));
          if (!missing.length) return prev;
          setRecoveredBanner(
            `☁️ ${cloudPhotos.length} foto(s) IA de ${ftObj.id} recuperadas automaticamente da nuvem!`
          );
          return [...prev, ...missing];
        });
      });
    }
  };

  // =========================================================================
  // MODO EDITAR EXISTENTE: CARREGA DADOS AO VIVO DE ML, SHOPEE E SITE
  // =========================================================================
  const handleLoadLiveListingsForEdit = async (
    ftObj,
    ovMapArg = overridesMap,
    listingsArg = listingsList,
    defsArg = channelDefaults,
    focusItemId = ''
  ) => {
    if (!ftObj) return;
    setEditorMode('edit');
    hydrateFromFt(ftObj, ovMapArg, listingsArg, defsArg, { skipLocalDraft: true });
    setSearchParams({ mode: 'edit', ft: ftObj.id });
    setLoadingLiveListings(true);
    setLiveLoadWarning('');
    setEditApplyResults([]);

    try {
      const mlIds = [];
      const shopeeIds = [];
      (listingsArg || []).forEach((l) => {
        const st = String(l.status || '');
        if (!['active', 'paused', 'under_review', 'NORMAL', 'UNLIST'].includes(st)) return;
        const baseFt = String(l.ft_id || '').split('__var__')[0].trim();
        const inVars = Array.isArray(l.variations)
          && l.variations.some((v) => String(v?.ft_id || '').split('__var__')[0].trim() === ftObj.id);
        if (baseFt !== ftObj.id && !inVars) return;
        const id = String(l.ml_item_id || '').trim();
        if (!id) return;
        if (l.platform === 'shopee') {
          if (!shopeeIds.includes(id)) shopeeIds.push(id);
        } else {
          if (!mlIds.includes(id)) mlIds.push(id);
        }
      });

      const warnings = [];
      let fetchedMl = [];
      let fetchedMlCatMeta = null;
      let fetchedShopee = [];

      const tasks = [];

      if (mlIds.length > 0) {
        tasks.push(
          (async () => {
            try {
              const tokObj = await getValidMlToken(empresaId);
              if (!tokObj?.access_token) throw new Error('Mercado Livre não conectado.');
              const r = await fetch('/api/listing-generator', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'fetch_ml_item_details',
                  accessToken: tokObj.access_token,
                  itemIds: mlIds,
                }),
              });
              const d = await r.json();
              if (!r.ok || !d.ok) throw new Error(d.error || 'Erro ao ler anúncios do ML.');
              fetchedMl = (d.items || []).filter((x) => x.ok);
              fetchedMlCatMeta = d.categoryMeta || null;
              const failed = (d.items || []).filter((x) => !x.ok);
              if (failed.length > 0) {
                warnings.push(`ML: ${failed.length} anúncio(s) não pôde ser lido (${failed[0].error}).`);
              }
            } catch (e) {
              warnings.push(`ML: ${e?.message || String(e)}`);
            }
          })()
        );
      }

      if (shopeeIds.length > 0) {
        tasks.push(
          (async () => {
            try {
              const shpTok = await getValidShopeeToken(empresaId);
              const shpCreds = getShopeeAppCredentials();
              if (!shpTok?.access_token || !shpTok?.ml_user_id) {
                throw new Error('Shopee não conectada.');
              }
              const r = await fetch('/api/listing-generator', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'fetch_shopee_item_details',
                  accessToken: shpTok.access_token,
                  shopId: shpTok.ml_user_id,
                  partnerId: shpCreds.partnerId,
                  partnerKey: shpCreds.partnerKey,
                  isTest: shpCreds.isTest,
                  itemIds: shopeeIds,
                }),
              });
              const d = await r.json();
              if (!r.ok || !d.ok) throw new Error(d.error || 'Erro ao ler anúncios da Shopee.');
              fetchedShopee = (d.items || []).filter((x) => x.ok);
            } catch (e) {
              warnings.push(`Shopee: ${e?.message || String(e)}`);
            }
          })()
        );
      }

      await Promise.all(tasks);

      // Marca quais itens entram selecionados para atualização
      const focusClean = String(focusItemId || '').trim();
      const mlWithSel = fetchedMl.map((it) => ({
        ...it,
        selectedForUpdate: !focusClean || !fetchedMl.some((x) => x.id === focusClean) || it.id === focusClean,
      }));
      const shpWithSel = fetchedShopee.map((it) => ({
        ...it,
        selectedForUpdate: !focusClean || !fetchedShopee.some((x) => x.item_id === focusClean) || it.item_id === focusClean,
      }));

      setLiveMlItems(mlWithSel);
      setLiveShopeeItems(shpWithSel);

      if (fetchedMlCatMeta) {
        setSelectedMlCatId(fetchedMlCatMeta.category_id || '');
        setMlCatPath(fetchedMlCatMeta.path || '');
        setMlCatAllowsColor(Boolean(fetchedMlCatMeta.allowsColorVariation));
      } else if (mlWithSel[0]?.category_id) {
        setSelectedMlCatId(mlWithSel[0].category_id);
      }

      // Monta galeria ao vivo unificada (preservando mlPicId e shopeeImageId para manter fotos intactas!)
      const liveGallery = [];
      const seenUrl = new Set();
      const pushLivePic = ({ url, label, origin, mlPicId = '', shopeeImageId = '', variantColor = '' }) => {
        const clean = String(url || '').trim();
        if (!clean || seenUrl.has(clean)) return;
        seenUrl.add(clean);
        liveGallery.push({
          id: `live_${origin}_${liveGallery.length}_${Date.now()}`,
          label,
          mode: liveGallery.length === 0 ? 'white_bg' : 'original',
          isAi: false,
          isExistingLive: true,
          liveOrigin: origin,
          mlPicId,
          shopeeImageId,
          prompt: '',
          variantColor,
          dataUrl: clean,
          blob: null,
          publicUrl: clean,
        });
      };

      const siteOv = ovMapArg.site?.[ftObj.id] || {};
      const isMultiMl = mlWithSel.length >= 2;

      mlWithSel.forEach((it) => {
        const colTag = isMultiMl ? (it.color || '') : '';
        (it.pictures || []).forEach((p, idx) => {
          pushLivePic({
            url: p.url,
            label: `📌 No ar (ML${colTag ? ` • ${colTag}` : ''}) #${idx + 1}`,
            origin: 'ML',
            mlPicId: p.id || '',
            variantColor: colTag,
          });
        });
      });

      // Se não havia fotos do ML, puxa da Shopee (ou acrescenta shopeeImageId se a URL já existir / se só tem Shopee)
      if (shpWithSel.length > 0) {
        if (liveGallery.length === 0) {
          shpWithSel[0].pictures.forEach((p, idx) => {
            pushLivePic({
              url: p.url,
              label: `📌 No ar (Shopee) #${idx + 1}`,
              origin: 'Shopee',
              shopeeImageId: p.id || '',
            });
          });
        } else {
          // Adiciona as fotos exclusivas da Shopee que não estejam na galeria ainda, só se forem diferentes
          shpWithSel[0].pictures.forEach((p, idx) => {
            if (!seenUrl.has(p.url) && liveGallery.length < 10 && mlWithSel.length === 0) {
              pushLivePic({
                url: p.url,
                label: `📌 No ar (Shopee) #${idx + 1}`,
                origin: 'Shopee',
                shopeeImageId: p.id || '',
              });
            }
          });
        }
      }

      if (liveGallery.length === 0 && Array.isArray(siteOv.fotosLoja)) {
        siteOv.fotosLoja.forEach((u, idx) => {
          pushLivePic({
            url: u,
            label: `📌 No ar (Site) #${idx + 1}`,
            origin: 'Site',
          });
        });
      }

      setFinalPhotos(liveGallery);
      setSourcePhotos(
        liveGallery.slice(0, 8).map((g, i) => ({
          id: `live_src_${i}_${Date.now()}`,
          url: g.publicUrl,
          isLocal: false,
          label: g.label,
        }))
      );
      setSelectedSourceIdx(0);

      // Se é família multi-cor ML (2+ MLBs), vincula cada MLB às suas fotos atuais no seletor por cor!
      if (isMultiMl) {
        const mappedVars = mlWithSel.map((it, idx) => {
          const itemUrls = new Set((it.pictures || []).map((p) => p.url));
          const idxs = liveGallery
            .map((g, gi) => (itemUrls.has(g.publicUrl) ? gi : -1))
            .filter((gi) => gi >= 0);
          return {
            id: `live_var_${it.id}`,
            mlItemId: it.id,
            varId: '',
            color: it.color || `Cor ${idx + 1}`,
            sku: it.sku || `${ftObj.id.replace('-', ' ')} ${it.color || ''}`.trim(),
            stock: String(Math.max(1, Number(it.available_quantity || 1))),
            coverPhotoIdx: idxs[0] ?? 0,
            selectedPhotoIndices: idxs.length > 0 ? idxs : null,
            enabled: true,
          };
        });
        setMlColorVariants(mappedVars);
        setMlUseColorFamily(true);
      }

      // Carrega textos atuais dos canais
      const primaryMl = mlWithSel[0] || null;
      const primaryShp = shpWithSel[0] || null;
      const baseName = ftObj.data?.nomePeca || ftObj.name || '';
      const loadedMlTitle = primaryMl?.title || baseName.slice(0, 60);
      const loadedShpTitle = primaryShp?.item_name || baseName.slice(0, 120);
      const loadedSiteTitle = siteOv.tituloLoja || baseName;
      const loadedDesc = primaryMl?.description || primaryShp?.description || siteOv.descricaoLoja || '';

      setCopyForm((prev) => ({
        ...prev,
        mlTitle: loadedMlTitle,
        shopeeTitle: loadedShpTitle,
        siteTitle: loadedSiteTitle,
        description: loadedDesc,
        brand: primaryMl?.attributes?.brand || prev.brand || 'A&M 3D',
        model: primaryMl?.attributes?.model || prev.model || baseName.slice(0, 45),
        material: primaryMl?.attributes?.material || prev.material || 'PLA',
        color: primaryMl?.attributes?.color || prev.color || '',
      }));

      setLiveInitialSnapshot({
        mlTitle: loadedMlTitle,
        shopeeTitle: loadedShpTitle,
        siteTitle: loadedSiteTitle,
        description: loadedDesc,
        photoCount: liveGallery.length,
        firstPhotoUrl: liveGallery[0]?.publicUrl || '',
      });

      setEditTargets({
        ml: mlWithSel.length > 0,
        shopee: shpWithSel.length > 0,
        site: true,
      });
      setEditFields({
        photos: true,
        title: false,
        description: false,
        attributes: false,
      });

      if (warnings.length > 0) setLiveLoadWarning(warnings.join(' | '));
      setStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      alert('Erro ao carregar dados ao vivo do anúncio: ' + (err?.message || String(err)));
    } finally {
      setLoadingLiveListings(false);
    }
  };

  // =========================================================================
  // MODO EDITAR EXISTENTE: APLICAR ALTERAÇÕES AO VIVO (ML + SHOPEE + SITE)
  // =========================================================================
  const handleApplyLiveEdits = async () => {
    if (!selectedFtId) return;
    setApplyingEdits(true);
    setEditApplyResults([]);
    const results = [];

    try {
      // 1) Garante URLs públicas no Supabase Storage para todas as fotos novas (preservando mlPicId e shopeeImageId!)
      let resolvedPhotos = finalPhotos;
      if (editFields.photos) {
        setEditApplyProgress('Subindo novas fotos para a nuvem...');
        const ftSlug = String(selectedFtId || 'edit').replace(/[^a-zA-Z0-9_-]/g, '_');
        const nextList = [];
        for (let i = 0; i < finalPhotos.length; i++) {
          const ph = finalPhotos[i];
          if (ph.publicUrl && /^https?:\/\//i.test(ph.publicUrl)) {
            nextList.push(ph);
            continue;
          }
          const uploadBlob = ph.blob || (await normalizeToSquareMarketplaceBlob(ph.dataUrl, 1200, 0.92));
          const path = `${empresaId}/${ftSlug}/edit_${Date.now()}_${i + 1}.jpg`;
          const { error: upErr } = await supabase.storage
            .from('produtos')
            .upload(path, uploadBlob, { contentType: 'image/jpeg', upsert: true });
          if (upErr) throw upErr;
          const { data: pubData } = supabase.storage.from('produtos').getPublicUrl(path);
          nextList.push({ ...ph, publicUrl: pubData?.publicUrl || ph.dataUrl, dataUrl: pubData?.publicUrl || ph.dataUrl });
        }
        resolvedPhotos = nextList;
        setFinalPhotos(nextList);
      }

      // 2) Atualizar Mercado Livre (1 ou mais MLBs da família)
      const selectedMl = liveMlItems.filter((it) => it.selectedForUpdate !== false);
      if (editTargets.ml && selectedMl.length > 0) {
        setEditApplyProgress(`Atualizando ${selectedMl.length} anúncio(s) no Mercado Livre...`);
        try {
          const tokObj = await getValidMlToken(empresaId);
          if (!tokObj?.access_token) throw new Error('Mercado Livre não conectado.');

          const galleryMeta = resolvedPhotos.map((p, idx) => ({
            idx,
            variantColor: p.variantColor || '',
            mode: p.mode || '',
          }));

          const mlUpdatesPayload = selectedMl.map((it) => {
            let picsForItem = resolvedPhotos;
            if (liveMlItems.length >= 2) {
              const matchedVar = mlColorVariants.find(
                (v) =>
                  v.mlItemId === it.id ||
                  (it.color && String(v.color || '').toLowerCase() === String(it.color).toLowerCase())
              );
              if (matchedVar) {
                const idxs = getVariantPhotoIndices(matchedVar, galleryMeta);
                const cIdx = Number(matchedVar.coverPhotoIdx);
                const cover = idxs.includes(cIdx) ? cIdx : (idxs[0] ?? 0);
                const ordered = [cover, ...idxs.filter((x) => x !== cover)];
                const chosen = ordered.map((i) => resolvedPhotos[i]).filter(Boolean);
                if (chosen.length > 0) picsForItem = chosen;
              }
            }

            return {
              itemId: it.id,
              title: copyForm.mlTitle,
              description: copyForm.description,
              pictures: picsForItem.slice(0, 10).map((p) => ({
                mlPicId: p.mlPicId || '',
                url: p.publicUrl || p.dataUrl,
              })),
              attributes: {
                brand: copyForm.brand,
                model: copyForm.model,
                material: copyForm.material,
              },
              updatePhotos: editFields.photos,
              updateTitle: editFields.title,
              updateDescription: editFields.description,
              updateAttributes: editFields.attributes,
            };
          });

          const r = await fetch('/api/listing-generator', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'update_ml_item',
              accessToken: tokObj.access_token,
              updates: mlUpdatesPayload,
            }),
          });
          const d = await r.json();
          if (!r.ok && !Array.isArray(d?.results)) {
            throw new Error(d?.error || 'Falha ao atualizar Mercado Livre.');
          }

          for (const resItem of d.results || []) {
            const orig = selectedMl.find((x) => x.id === resItem.itemId);
            results.push({
              channel: 'ml',
              itemId: resItem.itemId,
              ok: Boolean(resItem.ok),
              label: `🟡 Mercado Livre — ${resItem.itemId}${orig?.color ? ` (${orig.color})` : ''}`,
              summary: resItem.ok
                ? `Atualizado com sucesso: ${(resItem.updatedFields || []).join(', ') || 'sem mudanças pendentes'}.`
                : '',
              error: resItem.error || '',
              warnings: resItem.warnings || [],
              permalink: orig?.permalink || `https://produto.mercadolivre.com.br/${resItem.itemId}`,
            });

            // Atualiza thumbnail/título no cache local (marketplace_listings)
            if (resItem.ok) {
              const dbPatch = {};
              if (resItem.thumbnail) dbPatch.thumbnail_url = resItem.thumbnail;
              if (editFields.title && orig?.canEditTitle && copyForm.mlTitle.trim()) {
                dbPatch.title = copyForm.mlTitle.trim();
              }
              if (Object.keys(dbPatch).length > 0) {
                supabase
                  .from('marketplace_listings')
                  .update(dbPatch)
                  .eq('empresa_id', empresaId)
                  .eq('ml_item_id', resItem.itemId)
                  .then(() => {})
                  .catch(() => {});
              }
            }
          }
        } catch (err) {
          results.push({
            channel: 'ml',
            ok: false,
            label: '🟡 Mercado Livre',
            error: err?.message || String(err),
          });
        }
      }

      // 3) Atualizar Shopee (API v2 direta com upload_image + update_item!)
      const selectedShp = liveShopeeItems.filter((it) => it.selectedForUpdate !== false);
      if (editTargets.shopee && selectedShp.length > 0) {
        try {
          const shpTok = await getValidShopeeToken(empresaId);
          const shpCreds = getShopeeAppCredentials();
          if (!shpTok?.access_token || !shpTok?.ml_user_id) {
            throw new Error('Conta Shopee não conectada.');
          }
          for (let si = 0; si < selectedShp.length; si++) {
            const sh = selectedShp[si];
            setEditApplyProgress(`Enviando fotos e atualizando Shopee #${sh.item_id} (${si + 1}/${selectedShp.length})...`);
            try {
              const r = await fetch('/api/listing-generator', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'update_shopee_item',
                  accessToken: shpTok.access_token,
                  shopId: shpTok.ml_user_id,
                  partnerId: shpCreds.partnerId,
                  partnerKey: shpCreds.partnerKey,
                  isTest: shpCreds.isTest,
                  itemId: sh.item_id,
                  title: copyForm.shopeeTitle,
                  description: copyForm.description,
                  descriptionType: sh.description_type || 'normal',
                  pictures: resolvedPhotos.slice(0, 9).map((p) => ({
                    shopeeImageId: p.shopeeImageId || '',
                    url: p.publicUrl || p.dataUrl,
                  })),
                  updatePhotos: editFields.photos,
                  updateTitle: editFields.title,
                  updateDescription: editFields.description,
                }),
              });
              const d = await r.json();
              if (!r.ok || !d.ok) throw new Error(d?.error || `HTTP ${r.status}`);
              results.push({
                channel: 'shopee',
                itemId: sh.item_id,
                ok: true,
                label: `🟠 Shopee — #${sh.item_id}`,
                summary: `Atualizado com sucesso: ${(d.updatedFields || []).join(', ')}.`,
              });

              const dbPatch = {};
              if (d.thumbnail) dbPatch.thumbnail_url = d.thumbnail;
              if (editFields.title && copyForm.shopeeTitle.trim()) dbPatch.title = copyForm.shopeeTitle.trim();
              if (Object.keys(dbPatch).length > 0) {
                supabase
                  .from('marketplace_listings')
                  .update(dbPatch)
                  .eq('empresa_id', empresaId)
                  .eq('ml_item_id', String(sh.item_id))
                  .then(() => {})
                  .catch(() => {});
              }
            } catch (shErr) {
              results.push({
                channel: 'shopee',
                itemId: sh.item_id,
                ok: false,
                label: `🟠 Shopee — #${sh.item_id}`,
                error: shErr?.message || String(shErr),
              });
            }
          }
        } catch (err) {
          results.push({
            channel: 'shopee',
            ok: false,
            label: '🟠 Shopee',
            error: err?.message || String(err),
          });
        }
      }

      // 4) Atualizar Site Oficial (aem3d.com.br) & Ficha Técnica SEM mexer em preço!
      if (editTargets.site) {
        setEditApplyProgress('Atualizando Site Oficial (aem3d.com.br)...');
        try {
          const prevSite = overridesMap.site?.[selectedFtId] || {};
          const publicUrls = resolvedPhotos.map((p) => p.publicUrl || p.dataUrl).filter(Boolean);
          const nextSite = { ...prevSite };
          const changedSite = [];

          if (editFields.photos && publicUrls.length > 0) {
            nextSite.fotosLoja = publicUrls;
            changedSite.push(`fotos (${publicUrls.length})`);

            // Atualiza variacoesLoja preservando fotos por cor se houver variações!
            const ftVarsList = Array.isArray(selectedFtObj?.data?.variacoesEstoque) ? selectedFtObj.data.variacoesEstoque : [];
            const activeColorVars = mlColorVariants.filter((v) => v.enabled !== false && String(v.color || '').trim());
            if (activeColorVars.length > 0) {
              const galleryMeta = resolvedPhotos.map((p, idx) => ({ idx, variantColor: p.variantColor || '', mode: p.mode || '' }));
              nextSite.variacoesLoja = activeColorVars.map((v, idx) => {
                const matchedFtVar = ftVarsList.find(
                  (fv) =>
                    (v.varId && fv.id === v.varId) ||
                    String(fv.nome || '').trim().toLowerCase() === String(v.color || '').trim().toLowerCase()
                );
                const selectedIdxs = getVariantPhotoIndices(v, galleryMeta).filter((i) => i >= 0 && i < publicUrls.length);
                const fallbackIdxs = selectedIdxs.length > 0 ? selectedIdxs : publicUrls.map((_, i) => i);
                const cIdx = Number(v.coverPhotoIdx);
                const coverIdx = fallbackIdxs.includes(cIdx) ? cIdx : fallbackIdxs[0];
                const orderedIdxs = [coverIdx, ...fallbackIdxs.filter((i) => i !== coverIdx)];
                const varPics = orderedIdxs.map((i) => publicUrls[i]).filter(Boolean);
                const stockNum = matchedFtVar
                  ? Math.max(0, parseNumber(matchedFtVar.estoqueCasa) + parseNumber(matchedFtVar.estoqueGalpao))
                  : Math.max(0, parseInt(v.stock, 10) || 1);
                return {
                  id: matchedFtVar?.id || v.varId || v.id || `var_${idx + 1}`,
                  variacaoEstoqueId: matchedFtVar?.id || v.varId || '',
                  nome: String(matchedFtVar?.nome || v.color).trim(),
                  sku: String(v.sku || matchedFtVar?.sku || `${selectedFtId.replace('-', ' ')} ${v.color}`).trim(),
                  foto: varPics[0] || publicUrls[0] || '',
                  fotos: varPics.length > 0 ? varPics : publicUrls,
                  estoque: stockNum,
                  ativo: true,
                };
              });
            }
          }

          if (editFields.title && copyForm.siteTitle.trim()) {
            nextSite.tituloLoja = copyForm.siteTitle.trim();
            changedSite.push('título');
          }
          if (editFields.description && copyForm.description.trim()) {
            nextSite.descricaoLoja = copyForm.description.trim();
            changedSite.push('descrição');
          }

          const { error: siteErr } = await supabase
            .from('ecommerce_overrides')
            .upsert(
              { channel_id: 'site', ft_id: selectedFtId, settings: nextSite },
              { onConflict: 'channel_id,ft_id' }
            );
          if (siteErr) throw siteErr;

          setOverridesMap((prev) => ({
            ...prev,
            site: { ...(prev.site || {}), [selectedFtId]: nextSite },
          }));

          results.push({
            channel: 'site',
            ok: true,
            label: `🌐 Site Oficial (aem3d.com.br) — ${selectedFtId}`,
            summary: `Atualizado instantaneamente: ${changedSite.join(', ') || 'sincronizado'}.`,
            permalink: `https://aem3d.com.br/?produto=${encodeURIComponent(selectedFtId)}`,
          });
        } catch (err) {
          results.push({
            channel: 'site',
            ok: false,
            label: '🌐 Site Oficial',
            error: err?.message || String(err),
          });
        }
      }

      setEditApplyResults(results);
    } catch (err) {
      alert('Erro ao aplicar alterações: ' + (err?.message || String(err)));
    } finally {
      setApplyingEdits(false);
      setEditApplyProgress('');
    }
  };

  const handleStartNewFtFromZero = () => {
    // Descobre o próximo código FT-XXX sequencial
    let maxNum = 0;
    ftsList.forEach((f) => {
      const m = String(f.id || '').match(/^FT-(\d+)$/i);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    });
    const nextCode = `FT-${maxNum + 1}`;
    setCreatingNewFt(true);
    setSelectedFtId('');
    setFtForm({
      indiceFt: nextCode,
      nomePeca: '',
      quantidade: '1',
      pesoGramas: '60',
      tempoImpressao: '02:30',
      precoKgMaterial: '95',
      material: 'PLA Premium',
      medidaSemCaixa: '',
      medidaComCaixa: '',
      pesoComCaixa: '',
      estoqueInicial: '5',
      coresText: '',
    });
    setSourcePhotos([]);
    setFinalPhotos([]);
    setSitePublishedUrl('');
    setMlPublishedInfo(null);
    setChannelFees({
      site: buildEffectiveChannelFees('site', channelDefaults.site, {}),
      ml: buildEffectiveChannelFees('ml', channelDefaults.ml, {}),
      shopee: buildEffectiveChannelFees('shopee', channelDefaults.shopee, {}),
    });
    setPricingForm({
      sitePrice: '',
      mlPrice: '',
      mlBasePrice: '',
      shopeePrice: '',
      shopeeBasePrice: '',
      stockQty: '5',
    });
  };

  const handleSaveFtAndContinue = async () => {
    if (!ftForm.nomePeca.trim()) {
      return alert('Informe o nome da peça antes de continuar.');
    }
    setSavingFt(true);
    try {
      const ftId = ftForm.indiceFt.trim() || selectedFtId;
      const existingRaw = selectedFtObj?.data || {};
      const coresArr = ftForm.coresText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);

      // Mantém variacoesEstoque existentes ou cria novas se o usuário listou cores
      let nextVars = Array.isArray(existingRaw.variacoesEstoque) ? existingRaw.variacoesEstoque : [];
      if (coresArr.length > 0 && nextVars.length === 0) {
        const initQty = Math.max(1, parseInt(ftForm.estoqueInicial, 10) || 1);
        nextVars = coresArr.map((cor, i) => ({
          id: `v_${Date.now()}_${i}`,
          nome: cor,
          sku: `${ftId.replace('-', ' ')} ${cor}`,
          estoqueGalpao: initQty,
          estoqueCasa: 0,
        }));
      }

      const totalStock = nextVars.length > 0
        ? nextVars.reduce((s, v) => s + parseNumber(v.estoqueGalpao) + parseNumber(v.estoqueCasa), 0)
        : Math.max(0, parseInt(ftForm.estoqueInicial, 10) || 0);

      const updatedData = {
        ...existingRaw,
        indiceFt: ftId,
        nomePeca: ftForm.nomePeca.trim(),
        quantidade: String(ftForm.quantidade || '1'),
        pesoGramas: String(ftForm.pesoGramas || '50'),
        tempoImpressao: String(ftForm.tempoImpressao || '02:00'),
        precoKgMaterial: String(ftForm.precoKgMaterial || '95'),
        custoKwh: existingRaw.custoKwh || '0.95',
        custoDepreciacao: existingRaw.custoDepreciacao || '0.50',
        material: ftForm.material || 'PLA Premium',
        medidaSemCaixa: ftForm.medidaSemCaixa.trim(),
        medidaComCaixa: ftForm.medidaComCaixa.trim(),
        pesoComCaixa: ftForm.pesoComCaixa.trim(),
        estoqueGalpao: totalStock,
        estoqueCasa: 0,
        variacoesEstoque: nextVars,
      };

      const { error } = await supabase
        .from('fichas_tecnicas')
        .upsert(
          {
            id: ftId,
            empresa_id: empresaId,
            name: updatedData.nomePeca,
            estoque: totalStock,
            data: updatedData,
          },
          { onConflict: 'id,empresa_id' }
        );
      if (error) throw error;

      const updatedObj = { id: ftId, name: updatedData.nomePeca, estoque: totalStock, data: updatedData };
      setFtsList((prev) => {
        const exists = prev.some((f) => f.id === ftId);
        return exists ? prev.map((f) => (f.id === ftId ? updatedObj : f)) : [...prev, updatedObj];
      });
      setSelectedFtId(ftId);
      setCreatingNewFt(false);
      setSearchParams({ ft: ftId });

      // Recalcula preços sugeridos com as taxas efetivas (incluindo proteção de taxa fixa/envio ML)
      const effSite = buildEffectiveChannelFees('site', channelDefaults.site, overridesMap.site?.[ftId]);
      const effMl = buildEffectiveChannelFees('ml', channelDefaults.ml, overridesMap.ml?.[ftId]);
      const effShopee = buildEffectiveChannelFees('shopee', channelDefaults.shopee, overridesMap.shopee?.[ftId]);
      setChannelFees({ site: effSite, ml: effMl, shopee: effShopee });
      setMlListingType(parseNumber(effMl.taxaMLPerc) >= 15 ? 'gold_pro' : 'gold_special');

      const pSite = solveChannelPrices(updatedData, effSite, 'site');
      const pMl = solveChannelPrices(updatedData, effMl, 'ml');
      const pShopee = solveChannelPrices(updatedData, effShopee, 'shopee');

      setPricingForm((prev) => ({
        sitePrice: prev.sitePrice || pSite.saudavel30.toFixed(2),
        mlPrice: prev.mlPrice || pMl.saudavel30.toFixed(2),
        mlBasePrice: pMl.cadastroDe.toFixed(2),
        shopeePrice: prev.shopeePrice || pShopee.saudavel30.toFixed(2),
        shopeeBasePrice: pShopee.cadastroDe.toFixed(2),
        stockQty: String(Math.max(1, totalStock || 5)),
      }));
      setCopyForm((prev) => ({
        ...prev,
        mlTitle: prev.mlTitle || updatedData.nomePeca.slice(0, 60),
        shopeeTitle: prev.shopeeTitle || updatedData.nomePeca.slice(0, 120),
        siteTitle: prev.siteTitle || updatedData.nomePeca,
        model: prev.model || updatedData.nomePeca.slice(0, 45),
      }));
      const nextColorVars = buildInitialColorVariants(ftId, nextVars, ftForm.coresText, totalStock || 3);
      if (nextColorVars.length > 0) {
        setMlColorVariants(nextColorVars);
        setMlUseColorFamily(nextColorVars.length >= 2);
      }
      const parsedSaveDim = parseDimensionParts(updatedData.medidaSemCaixa || '');
      setDimPhotoOpts((prev) => ({
        ...prev,
        larguraCm: prev.larguraCm || parsedSaveDim.largura,
        alturaCm: prev.alturaCm || parsedSaveDim.altura,
        profundidadeCm: prev.profundidadeCm || parsedSaveDim.profundidade,
      }));
      setMlCategoryQuery(updatedData.nomePeca);
      setStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      alert('Erro ao salvar Ficha Técnica: ' + (err?.message || String(err)));
    } finally {
      setSavingFt(false);
    }
  };

  // Upload de fotos do celular/PC no Passo 2
  const handleAddLocalPhotos = async (fileList) => {
    const files = Array.from(fileList || []).slice(0, 6);
    if (files.length === 0) return;
    const readAsDataUrl = (file) =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

    const added = [];
    for (const f of files) {
      try {
        const dataUrl = await readAsDataUrl(f);
        added.push({
          id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          url: dataUrl,
          isLocal: true,
          label: f.name,
        });
      } catch {
        // ignore
      }
    }
    if (added.length > 0) {
      setSourcePhotos((prev) => [...added, ...prev].slice(0, 10));
      setSelectedSourceIdx(0);
    }
  };

  // Trocar sugestão de cena por IA (5 ideias rotativas!)
  const handleCyclePhotoScene = async (slotKey, forceNew = false) => {
    const existing = sceneSuggestions[slotKey];
    if (!forceNew && existing?.ideas?.length > 0) {
      const nextIdx = (existing.cursor + 1) % existing.ideas.length;
      setSceneSuggestions((p) => ({ ...p, [slotKey]: { ...existing, cursor: nextIdx } }));
      setAiSlotPrompts((p) => ({ ...p, [slotKey]: existing.ideas[nextIdx] }));
      return;
    }

    const activeRef = sourcePhotos[selectedSourceIdx] || sourcePhotos[0];
    setSceneSuggestions((p) => ({ ...p, [slotKey]: { ...(p[slotKey] || {}), loading: true } }));
    try {
      const resp = await fetch('/api/listing-generator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'suggest_photo_scenes',
          product: {
            nome: ftForm.nomePeca,
            medidas: ftForm.medidaSemCaixa,
            descricao: copyForm.description,
          },
          imageUrl: activeRef && !activeRef.isLocal ? activeRef.url : '',
          imageDataUrl: activeRef && activeRef.isLocal ? activeRef.url : '',
          photoMode: slotKey,
          existingIdeas: existing?.ideas || [],
          geminiApiKey,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok || !data.suggestions?.length) {
        throw new Error(data.error || 'Falha ao gerar sugestões de cena.');
      }
      setSceneSuggestions((p) => ({
        ...p,
        [slotKey]: { ideas: data.suggestions, cursor: 0, loading: false },
      }));
      setAiSlotPrompts((p) => ({ ...p, [slotKey]: data.suggestions[0] }));
    } catch (err) {
      setSceneSuggestions((p) => ({ ...p, [slotKey]: { ...(p[slotKey] || {}), loading: false } }));
      alert('Erro ao sugerir cena: ' + err.message);
    }
  };

  // Gerar todas as Fotos IA selecionadas + Infográfico Grátis de Medidas
  const handleGenerateMarketplacePhotos = async () => {
    const refPhoto = sourcePhotos[selectedSourceIdx] || sourcePhotos[0];
    if (!refPhoto) {
      return alert('Envie pelo menos 1 foto real da peça (mesmo tirada no celular) antes de gerar as imagens!');
    }
    const activeSlots = AI_PHOTO_SLOTS.filter((s) => enabledAiSlots[s.key]);
    if (activeSlots.length === 0 && !includeInfographic) {
      return alert('Marque pelo menos 1 foto IA ou o Infográfico de Medidas para gerar.');
    }
    if (activeSlots.length > 0 && !geminiApiKey) {
      return alert('Cole sua Chave Gemini API na aba Marketing & Insta IA → Tráfego & Conexão para gerar fotos com IA (ou desmarque as fotos IA para usar só o Infográfico + suas fotos reais).');
    }

    setGeneratingPhotos(true);
    const created = [];
    try {
      for (let i = 0; i < activeSlots.length; i++) {
        const slot = activeSlots[i];
        setGeneratingPhotoStatus(`Gerando ${slot.label} (${i + 1}/${activeSlots.length})...`);
        const resp = await fetch('/api/listing-generator', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'generate_marketplace_photo',
            product: {
              nome: ftForm.nomePeca,
              medidas: ftForm.medidaSemCaixa,
              material: ftForm.material,
            },
            imageUrl: !refPhoto.isLocal ? refPhoto.url : '',
            imageDataUrl: refPhoto.isLocal ? refPhoto.url : '',
            photoMode: slot.key,
            customPrompt: aiSlotPrompts[slot.key] || '',
            geminiApiKey,
          }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok || !data.dataUrl) {
          throw new Error(data.error || `Falha ao gerar ${slot.label}`);
        }
        const squareBlob = await normalizeToSquareMarketplaceBlob(data.dataUrl, 1200, 0.92);
        const colorSlug = basePhotoColor ? `_${basePhotoColor.toLowerCase().replace(/[^a-z0-9]+/g, '')}` : '';
        const cloudUrl = await uploadSinglePhotoToCloud(squareBlob, selectedFtId || ftForm.indiceFt, `${slot.key}${colorSlug}`);
        created.push({
          id: `gen_${slot.key}_${Date.now()}_${i}`,
          label: `${slot.label}${basePhotoColor ? ` (${basePhotoColor})` : ''}`,
          mode: slot.key,
          isAi: true,
          prompt: aiSlotPrompts[slot.key] || '',
          variantColor: basePhotoColor || '',
          dataUrl: cloudUrl || URL.createObjectURL(squareBlob),
          blob: squareBlob,
          publicUrl: cloudUrl,
        });
      }

      if (includeInfographic) {
        setGeneratingPhotoStatus('Montando Foto Técnica de Medidas com linhas finas e Logo (Grátis)...');
        // Usa a Capa Fundo Branco recém-criada se existir, senão a foto base selecionada!
        const bestForInfo = created.find((c) => c.mode === 'white_bg')?.dataUrl || refPhoto.url;
        const info = await generateDimensionsInfographic({
          photoUrl: bestForInfo,
          productName: ftForm.nomePeca,
          medidasSemCaixa: ftForm.medidaSemCaixa,
          larguraCm: dimPhotoOpts.larguraCm,
          alturaCm: dimPhotoOpts.alturaCm,
          profundidadeCm: dimPhotoOpts.profundidadeCm,
          pesoGramas: unitMetrics.unitWeightGrams ? String(unitMetrics.unitWeightGrams) : ftForm.pesoGramas,
          material: ftForm.material,
          cor: ftForm.coresText,
          extraDetail: dimPhotoOpts.extraDetail,
          showLogo: dimPhotoOpts.showLogo,
          showDetailsFooter: dimPhotoOpts.showDetailsFooter,
        });
        const infoCloudUrl = await uploadSinglePhotoToCloud(info.blob, selectedFtId || ftForm.indiceFt, 'info');
        created.push({
          id: `info_${Date.now()}`,
          label: 'Foto Técnica — Medidas & Detalhes (Grátis)',
          mode: 'infographic',
          isAi: false,
          prompt: '',
          variantColor: '', // compartilhada entre todas as variações
          dataUrl: infoCloudUrl || info.dataUrl,
          blob: info.blob,
          publicUrl: infoCloudUrl,
        });
      }

      if (editorMode === 'edit') {
        setFinalPhotos((prev) => [...created, ...prev]);
        setEditFields((p) => ({ ...p, photos: true }));
      } else {
        setFinalPhotos((prev) => [...created, ...prev.filter((p) => p.mode === 'original')]);
      }
      // Pré-seleciona automaticamente as fotos IA geradas para o clonador de nova cor!
      setCloneSelectedIds(created.filter((c) => c.isAi).map((c) => c.id));
    } catch (err) {
      alert('Erro ao gerar fotos: ' + (err?.message || String(err)));
    } finally {
      setGeneratingPhotos(false);
      setGeneratingPhotoStatus('');
    }
  };

  // Gera ou atualiza SOMENTE a Foto Técnica de Medidas (instantâneo, grátis, sem regerar fotos IA!)
  const handleGenerateDimensionsPhotoOnly = async () => {
    const whiteBgPhoto = finalPhotos.find((p) => p.mode === 'white_bg');
    const refPhoto = sourcePhotos[selectedSourceIdx] || sourcePhotos[0];
    const bestUrl = whiteBgPhoto?.publicUrl || whiteBgPhoto?.dataUrl || refPhoto?.url || finalPhotos[0]?.dataUrl;
    if (!bestUrl) {
      return alert('Suba ou gere pelo menos 1 foto primeiro para montar a foto de medidas!');
    }
    setGeneratingDimOnly(true);
    try {
      const info = await generateDimensionsInfographic({
        photoUrl: bestUrl,
        productName: ftForm.nomePeca,
        medidasSemCaixa: ftForm.medidaSemCaixa,
        larguraCm: dimPhotoOpts.larguraCm,
        alturaCm: dimPhotoOpts.alturaCm,
        profundidadeCm: dimPhotoOpts.profundidadeCm,
        pesoGramas: unitMetrics.unitWeightGrams ? String(unitMetrics.unitWeightGrams) : ftForm.pesoGramas,
        material: ftForm.material,
        cor: ftForm.coresText,
        extraDetail: dimPhotoOpts.extraDetail,
        showLogo: dimPhotoOpts.showLogo,
        showDetailsFooter: dimPhotoOpts.showDetailsFooter,
      });
      const infoCloudUrl = await uploadSinglePhotoToCloud(info.blob, selectedFtId || ftForm.indiceFt, 'info');
      const newPhotoObj = {
        id: `info_${Date.now()}`,
        label: 'Foto Técnica — Medidas & Detalhes (Grátis)',
        mode: 'infographic',
        isAi: false,
        prompt: '',
        variantColor: '',
        dataUrl: infoCloudUrl || info.dataUrl,
        blob: info.blob,
        publicUrl: infoCloudUrl,
      };
      setFinalPhotos((prev) => {
        const withoutOld = prev.filter((p) => p.mode !== 'infographic');
        return [...withoutOld, newPhotoObj];
      });
    } catch (err) {
      alert('Erro ao gerar foto de medidas: ' + (err?.message || String(err)));
    } finally {
      setGeneratingDimOnly(false);
    }
  };

  // Upload de foto real da NOVA COR para o clonador de cenários IA
  const handleSelectCloneRefFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCloneRefPhoto({
        url: String(reader.result || ''),
        isLocal: true,
        label: file.name,
      });
    };
    reader.readAsDataURL(file);
  };

  // Clona TODAS as fotos selecionadas trocando APENAS a cor da peça (mantendo cenário/ângulo/luz idênticos!)
  const handleClonePhotosForNewColor = async () => {
    const cleanTargetColor = formatColorTitle(cloneTargetColor);
    if (!cleanTargetColor && !cloneRefPhoto) {
      return alert('Informe o nome da nova cor (ex.: Amarelo) e/ou suba 1 foto real da nova variação!');
    }
    if (!geminiApiKey) {
      return alert('Chave Gemini API não configurada. Cole sua chave em Marketing & Insta IA → Tráfego & Conexão.');
    }

    const candidates = finalPhotos.filter((p) => p.mode !== 'infographic');
    const chosenPhotos = cloneSelectedIds.length > 0
      ? candidates.filter((p) => cloneSelectedIds.includes(p.id))
      : candidates.filter((p) => p.isAi);

    if (chosenPhotos.length === 0) {
      return alert('Selecione pelo menos 1 foto pronta acima para clonar na nova cor!');
    }

    setCloningColorPhotos(true);
    const cloned = [];
    try {
      for (let i = 0; i < chosenPhotos.length; i++) {
        const srcPh = chosenPhotos[i];
        setCloningColorStatus(`Clonando foto ${i + 1}/${chosenPhotos.length} para ${cleanTargetColor || 'nova cor'}...`);

        const sceneSrc = srcPh.publicUrl || srcPh.dataUrl;
        const isSceneDataUrl = String(sceneSrc || '').startsWith('data:');
        const resp = await fetch('/api/listing-generator', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'recolor_marketplace_photo',
            product: { nome: ftForm.nomePeca },
            sceneImageUrl: !isSceneDataUrl ? sceneSrc : '',
            sceneImageDataUrl: isSceneDataUrl ? sceneSrc : '',
            variantImageUrl: cloneRefPhoto && !cloneRefPhoto.isLocal ? cloneRefPhoto.url : '',
            variantImageDataUrl: cloneRefPhoto && cloneRefPhoto.isLocal ? cloneRefPhoto.url : '',
            newColorName: cleanTargetColor,
            photoMode: srcPh.mode || 'lifestyle',
            geminiApiKey,
          }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok || !data.dataUrl) {
          throw new Error(data.error || `Falha ao clonar foto ${i + 1}`);
        }
        const squareBlob = await normalizeToSquareMarketplaceBlob(data.dataUrl, 1200, 0.92);
        const slug = (cleanTargetColor || 'cor').toLowerCase().replace(/[^a-z0-9]+/g, '');
        const cloudUrl = await uploadSinglePhotoToCloud(squareBlob, selectedFtId || ftForm.indiceFt, `var_${slug}_${srcPh.mode || 'foto'}`);
        const baseLabel = String(srcPh.label || 'Foto').replace(/\s*\([^)]*\)\s*$/, '').trim();
        cloned.push({
          id: `clone_${slug}_${Date.now()}_${i}`,
          label: `${baseLabel} (${cleanTargetColor || 'Nova Cor'})`,
          mode: srcPh.mode || 'lifestyle',
          isAi: true,
          prompt: `Mesmo cenário trocando cor para ${cleanTargetColor}`,
          variantColor: cleanTargetColor,
          dataUrl: cloudUrl || URL.createObjectURL(squareBlob),
          blob: squareBlob,
          publicUrl: cloudUrl,
        });
      }

      setFinalPhotos((prev) => [...prev, ...cloned]);
      // Garante que essa cor exista no bloco de variações ML do Passo 5!
      if (cleanTargetColor) {
        setMlColorVariants((prev) => {
          const exists = prev.some((v) => String(v.color || '').trim().toLowerCase() === cleanTargetColor.toLowerCase());
          if (exists) return prev;
          const baseSku = String(selectedFtId || ftForm.indiceFt || '').replace('-', ' ').trim();
          return [
            ...prev,
            {
              id: `cv_${Date.now()}`,
              varId: '',
              color: cleanTargetColor,
              sku: `${baseSku} ${cleanTargetColor.toUpperCase()}`.trim(),
              stock: '2',
              coverPhotoIdx: 0,
              selectedPhotoIndices: null,
              enabled: true,
            },
          ];
        });
      }
      alert(`🎨 ${cloned.length} foto(s) clonadas com o mesmo cenário para a cor "${cleanTargetColor}"! Elas já foram vinculadas automaticamente à variação no Passo 5.`);
    } catch (err) {
      alert('Erro ao clonar fotos para nova cor: ' + (err?.message || String(err)));
    } finally {
      setCloningColorPhotos(false);
      setCloningColorStatus('');
    }
  };

  // Refazer só 1 foto IA inline
  const handleRefineSinglePhoto = async (photo) => {
    const refPhoto = sourcePhotos[selectedSourceIdx] || sourcePhotos[0];
    if (!refPhoto || !geminiApiKey) return;
    setRefiningPhotoId(photo.id);
    try {
      const nextPrompt = refineInputs[photo.id] ?? photo.prompt ?? '';
      const resp = await fetch('/api/listing-generator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_marketplace_photo',
          product: { nome: ftForm.nomePeca, medidas: ftForm.medidaSemCaixa, material: ftForm.material },
          imageUrl: !refPhoto.isLocal ? refPhoto.url : '',
          imageDataUrl: refPhoto.isLocal ? refPhoto.url : '',
          photoMode: photo.mode,
          customPrompt: nextPrompt,
          geminiApiKey,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok || !data.dataUrl) throw new Error(data.error || 'Erro ao refazer foto.');
      const squareBlob = await normalizeToSquareMarketplaceBlob(data.dataUrl, 1200, 0.92);
      const cloudUrl = await uploadSinglePhotoToCloud(squareBlob, selectedFtId || ftForm.indiceFt, `${photo.mode}_ref`);
      setFinalPhotos((prev) =>
        prev.map((p) =>
          p.id === photo.id
            ? { ...p, dataUrl: cloudUrl || URL.createObjectURL(squareBlob), blob: squareBlob, prompt: nextPrompt, publicUrl: cloudUrl }
            : p
        )
      );
    } catch (err) {
      alert('Erro ao refazer foto: ' + err.message);
    } finally {
      setRefiningPhotoId(null);
    }
  };

  const handleUseOriginalPhotosDirectly = async () => {
    if (sourcePhotos.length === 0) return alert('Envie pelo menos 1 foto primeiro.');
    const added = [];
    for (let i = 0; i < sourcePhotos.length; i++) {
      const sp = sourcePhotos[i];
      try {
        const blob = await normalizeToSquareMarketplaceBlob(sp.url, 1200, 0.92);
        added.push({
          id: `orig_${Date.now()}_${i}`,
          label: `Foto Real ${i + 1}`,
          mode: 'original',
          isAi: false,
          prompt: '',
          dataUrl: URL.createObjectURL(blob),
          blob,
          publicUrl: !sp.isLocal ? sp.url : null,
        });
      } catch {
        // ignore
      }
    }
    setFinalPhotos((prev) => [...prev, ...added]);
  };

  const moveFinalPhoto = (idx, dir) => {
    setFinalPhotos((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
    if (editorMode === 'edit') setEditFields((p) => ({ ...p, photos: true }));
  };

  const makeCoverPhoto = (idx) => {
    if (idx <= 0) return;
    setFinalPhotos((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.unshift(item);
      return copy;
    });
    if (editorMode === 'edit') setEditFields((p) => ({ ...p, photos: true }));
  };

  const useFinalPhotoAsAiBase = (ph) => {
    const url = ph?.publicUrl || ph?.dataUrl;
    if (!url) return;
    setSourcePhotos((prev) => {
      const existingIdx = prev.findIndex((s) => s.url === url);
      if (existingIdx >= 0) {
        setSelectedSourceIdx(existingIdx);
        return prev;
      }
      const next = [{ id: `from_live_${Date.now()}`, url, isLocal: false, label: ph.label || 'Foto Base' }, ...prev].slice(0, 10);
      setSelectedSourceIdx(0);
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const downloadBlob = (blob, filename) => {
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  };

  const handleDownloadAllPhotos = () => {
    const list = finalPhotos.length > 0 ? finalPhotos : [];
    if (list.length === 0) return alert('Gere ou adicione fotos primeiro no Passo 2.');
    list.forEach((ph, idx) => {
      setTimeout(() => {
        if (ph.blob) {
          downloadBlob(ph.blob, `AM3D_${selectedFtId || 'anuncio'}_foto${idx + 1}.jpg`);
        } else if (ph.dataUrl) {
          window.open(ph.dataUrl, '_blank');
        }
      }, idx * 250);
    });
  };

  // Passo 3: Gerar Títulos SEO, Descrição e Atributos com IA
  const handleGenerateListingCopy = async () => {
    setGeneratingCopy(true);
    try {
      const refPhoto = sourcePhotos[selectedSourceIdx] || sourcePhotos[0];
      const resp = await fetch('/api/listing-generator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_listing_copy',
          product: {
            nome: ftForm.nomePeca,
            medidas: ftForm.medidaSemCaixa,
            peso: unitMetrics.unitWeightGrams ? String(unitMetrics.unitWeightGrams) : ftForm.pesoGramas,
            material: ftForm.material,
            cores: ftForm.coresText.split(',').map((c) => c.trim()).filter(Boolean),
          },
          imageUrl: refPhoto && !refPhoto.isLocal ? refPhoto.url : '',
          imageDataUrl: refPhoto && refPhoto.isLocal ? refPhoto.url : '',
          extraNotes: extraCopyNotes,
          geminiApiKey,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || 'Falha ao gerar textos SEO.');
      setMlTitleOptions(data.ml_titles || []);
      setShopeeTitleOptions(data.shopee_titles || []);
      setCopyForm((prev) => ({
        ...prev,
        mlTitle: data.ml_titles?.[0] || prev.mlTitle,
        shopeeTitle: data.shopee_titles?.[0] || prev.shopeeTitle,
        siteTitle: data.site_title || prev.siteTitle,
        description: data.description || prev.description,
        brand: data.attributes?.brand || prev.brand,
        model: data.attributes?.model || prev.model,
        material: data.attributes?.material || prev.material,
        color: data.attributes?.color || prev.color,
        warranty: data.attributes?.warranty || prev.warranty,
      }));
      if (editorMode === 'edit') {
        setEditFields((p) => ({ ...p, description: true, title: true }));
      }
      if (data.ml_titles?.[0]) setMlCategoryQuery(data.ml_titles[0]);
    } catch (err) {
      alert('Erro ao gerar textos com IA: ' + err.message);
    } finally {
      setGeneratingCopy(false);
    }
  };

  // Garante upload de todas as fotos finais para o Supabase Storage (URLs públicas 1200x1200 JPEG)
  const ensurePublicPhotoUrls = async () => {
    const listToUpload = finalPhotos.length > 0
      ? finalPhotos
      : sourcePhotos.map((sp, i) => ({
          id: sp.id,
          label: sp.label || `Foto ${i + 1}`,
          dataUrl: sp.url,
          blob: null,
          publicUrl: !sp.isLocal ? sp.url : null,
        }));

    if (listToUpload.length === 0) {
      throw new Error('Adicione ou gere pelo menos 1 foto no Passo 2 antes de publicar.');
    }

    const ftSlug = String(selectedFtId || ftForm.indiceFt || 'novo').replace(/[^a-zA-Z0-9_-]/g, '_');
    const updated = [];
    const urls = [];

    for (let i = 0; i < listToUpload.length; i++) {
      const ph = listToUpload[i];
      if (ph.publicUrl && /^https?:\/\//i.test(ph.publicUrl)) {
        updated.push(ph);
        urls.push(ph.publicUrl);
        continue;
      }
      const uploadBlob = ph.blob || (await normalizeToSquareMarketplaceBlob(ph.dataUrl, 1200, 0.92));
      const path = `${empresaId}/${ftSlug}/anuncio_${Date.now()}_${i + 1}.jpg`;
      const { error: upErr } = await supabase.storage
        .from('produtos')
        .upload(path, uploadBlob, { contentType: 'image/jpeg', upsert: true });
      if (upErr) throw upErr;
      const { data: pubData } = supabase.storage.from('produtos').getPublicUrl(path);
      const pubUrl = pubData?.publicUrl;
      if (pubUrl) {
        updated.push({ ...ph, publicUrl: pubUrl });
        urls.push(pubUrl);
      }
    }

    if (finalPhotos.length > 0) setFinalPhotos(updated);
    return urls;
  };

  // Passo 5A: Publicar 100% Automático no Site Oficial (aem3d.com.br) — já com fotos por variação!
  const handlePublishToSite = async () => {
    if (!selectedFtId) return alert('Salve a FT no Passo 1 primeiro.');
    setPublishingSite(true);
    try {
      const publicUrls = await ensurePublicPhotoUrls();
      const prevSite = overridesMap.site?.[selectedFtId] || {};

      // Monta variacoesLoja com foto capa + galeria individual de cada cor para o Site trocar a foto ao clicar na variação!
      const galleryMeta = finalPhotos.length > 0
        ? finalPhotos.map((p, idx) => ({ idx, variantColor: p.variantColor || '', mode: p.mode || '' }))
        : sourcePhotos.map((p, idx) => ({ idx, variantColor: '', mode: 'original' }));

      const ftVarsList = Array.isArray(selectedFtObj?.data?.variacoesEstoque)
        ? selectedFtObj.data.variacoesEstoque
        : [];
      const activeColorVars = mlColorVariants.filter((v) => v.enabled !== false && String(v.color || '').trim());

      let variacoesLoja = prevSite.variacoesLoja || [];
      if (activeColorVars.length > 0) {
        variacoesLoja = activeColorVars.map((v, idx) => {
          const matchedFtVar = ftVarsList.find(
            (fv) =>
              (v.varId && fv.id === v.varId) ||
              String(fv.nome || '').trim().toLowerCase() === String(v.color || '').trim().toLowerCase()
          );
          const selectedIdxs = getVariantPhotoIndices(v, galleryMeta).filter((i) => i >= 0 && i < publicUrls.length);
          const fallbackIdxs = selectedIdxs.length > 0 ? selectedIdxs : publicUrls.map((_, i) => i);
          const cIdx = Number(v.coverPhotoIdx);
          const coverIdx = fallbackIdxs.includes(cIdx) ? cIdx : fallbackIdxs[0];
          const orderedIdxs = [coverIdx, ...fallbackIdxs.filter((i) => i !== coverIdx)];
          const varPics = orderedIdxs.map((i) => publicUrls[i]).filter(Boolean);
          const stockNum = matchedFtVar
            ? Math.max(0, parseNumber(matchedFtVar.estoqueCasa) + parseNumber(matchedFtVar.estoqueGalpao))
            : Math.max(0, parseInt(v.stock, 10) || 1);

          return {
            id: matchedFtVar?.id || v.varId || v.id || `var_${idx + 1}`,
            variacaoEstoqueId: matchedFtVar?.id || v.varId || '',
            nome: String(matchedFtVar?.nome || v.color).trim(),
            sku: String(v.sku || matchedFtVar?.sku || `${selectedFtId.replace('-', ' ')} ${v.color}`).trim(),
            foto: varPics[0] || publicUrls[0] || '',
            fotos: varPics.length > 0 ? varPics : publicUrls,
            estoque: stockNum,
            ativo: true,
          };
        });
      }

      const nextSettings = {
        ...prevSite,
        cadastrado: true,
        tituloLoja: copyForm.siteTitle.trim() || ftForm.nomePeca,
        descricaoLoja: copyForm.description.trim(),
        fotosLoja: publicUrls,
        ...(variacoesLoja.length > 0 ? { variacoesLoja } : {}),
        categoriasLoja: copyForm.siteCategoryIds,
        precoVendaManual: String(parseNumber(pricingForm.sitePrice).toFixed(2)),
        taxaMLPerc: String(parseNumber(channelFees.site?.taxaMLPerc)),
        taxaFixaVenda: String(parseNumber(channelFees.site?.taxaFixaEnvio)),
        custoEmbalagem: String(parseNumber(channelFees.site?.custoEmbalagem)),
        impostosNF: String(parseNumber(channelFees.site?.impostosNF)),
        medidaComCaixa: ftForm.medidaComCaixa.trim(),
        pesoComCaixa: ftForm.pesoComCaixa.trim(),
      };

      const { error } = await supabase
        .from('ecommerce_overrides')
        .upsert(
          { channel_id: 'site', ft_id: selectedFtId, settings: nextSettings },
          { onConflict: 'channel_id,ft_id' }
        );
      if (error) throw error;

      setOverridesMap((prev) => ({
        ...prev,
        site: { ...(prev.site || {}), [selectedFtId]: nextSettings },
      }));
      const url = `https://aem3d.com.br/?produto=${encodeURIComponent(selectedFtId)}`;
      setSitePublishedUrl(url);
      alert(
        `🚀 Produto ${selectedFtId} publicado no Site Oficial (aem3d.com.br) com ${publicUrls.length} foto(s)${
          variacoesLoja.length > 0 ? ` e ${variacoesLoja.length} variações com troca automática de foto!` : '!'
        }`
      );
    } catch (err) {
      alert('Erro ao publicar no Site: ' + (err?.message || String(err)));
    } finally {
      setPublishingSite(false);
    }
  };

  // Passo 5B: Selecionar categoria ML (carrega caminho, selo de variação de cor e atributos obrigatórios)
  const handleSelectMlCategory = async (catId, preloadedList = null) => {
    const cid = String(catId || '').trim();
    setSelectedMlCatId(cid);
    if (!cid) {
      setMlCatPath('');
      setMlCatAllowsColor(null);
      setMlRequiredAttrs([]);
      return;
    }

    const list = preloadedList || mlCategories;
    const found = list.find((c) => c.category_id === cid);
    if (found && typeof found.allowsColorVariation === 'boolean' && found.path) {
      setMlCatPath(found.path);
      setMlCatAllowsColor(found.allowsColorVariation);
      setMlRequiredAttrs(found.requiredAttributes || []);
      return;
    }

    setLoadingMlCatMeta(true);
    try {
      let token = '';
      try {
        const tokObj = await getValidMlToken(empresaId);
        token = tokObj?.access_token || '';
      } catch {
        // segue sem token
      }
      const resp = await fetch('/api/listing-generator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get_ml_category_meta', categoryId: cid, accessToken: token }),
      });
      const data = await resp.json();
      if (resp.ok && data.ok && data.meta) {
        const m = data.meta;
        setMlCatPath(m.path || '');
        setMlCatAllowsColor(Boolean(m.allowsColorVariation));
        setMlRequiredAttrs(m.requiredAttributes || []);
        setMlCategories((prev) => {
          const exists = prev.some((c) => c.category_id === cid);
          const enriched = {
            category_id: m.category_id,
            category_name: m.category_name,
            domain_name: m.path ? m.path.split(' > ').slice(-2, -1)[0] || '' : '',
            path: m.path,
            allowsColorVariation: Boolean(m.allowsColorVariation),
            requiredAttributes: m.requiredAttributes || [],
          };
          return exists
            ? prev.map((c) => (c.category_id === cid ? { ...c, ...enriched } : c))
            : [enriched, ...prev];
        });
      }
    } catch {
      // ignora silenciosamente
    } finally {
      setLoadingMlCatMeta(false);
    }
  };

  // Passo 5B: Preditor de Categoria ML (já checa suporte a variação de cor em cada categoria!)
  const handlePredictMlCategory = async (overrideQ = null) => {
    const q = String(overrideQ ?? mlCategoryQuery ?? copyForm.mlTitle ?? ftForm.nomePeca).trim();
    if (!q) return;
    setPredictingMlCat(true);
    try {
      let token = '';
      try {
        const tokObj = await getValidMlToken(empresaId);
        token = tokObj?.access_token || '';
      } catch {
        // preditor funciona mesmo sem token em fallback
      }
      const resp = await fetch('/api/listing-generator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'predict_ml_category', query: q, accessToken: token }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || 'Erro ao buscar categoria no ML.');
      const cats = data.categories || [];
      setMlCategories(cats);
      if (cats.length > 0) {
        // Se o produto usa Família multi-cor, já pré-seleciona automaticamente a 1ª categoria que ACEITA variação de cor!
        const preferred =
          (mlUseColorFamily ? cats.find((c) => c.allowsColorVariation) : null) || cats[0];
        setSelectedMlCatId(preferred.category_id);
        setMlCatPath(preferred.path || data.topCategoryPath || '');
        setMlCatAllowsColor(Boolean(preferred.allowsColorVariation));
        setMlRequiredAttrs(preferred.requiredAttributes || data.requiredAttributes || []);
      } else {
        setMlCatPath('');
        setMlCatAllowsColor(null);
        setMlRequiredAttrs([]);
      }
    } catch (err) {
      alert('Erro ao consultar categoria ML: ' + err.message);
    } finally {
      setPredictingMlCat(false);
    }
  };

  // Passo 5B: Publicar Direto no Mercado Livre (Simples OU Família Multi-Cor!)
  const handlePublishToMl = async () => {
    if (!selectedFtId) return alert('Salve a FT no Passo 1 primeiro.');
    if (!selectedMlCatId) return alert('Busque e selecione uma Categoria do Mercado Livre primeiro.');
    if (!copyForm.mlTitle.trim()) return alert('Preencha o título do Mercado Livre no Passo 3.');

    const chosenPrice = mlUseBasePrice ? parseNumber(pricingForm.mlBasePrice) : parseNumber(pricingForm.mlPrice);
    if (chosenPrice <= 0) return alert('Informe um preço válido no Passo 4.');

    const activeVariants = mlUseColorFamily
      ? mlColorVariants
          .filter((v) => v.enabled !== false && String(v.color || '').trim())
          .map((v) => ({
            ...v,
            color: formatColorTitle(v.color),
            sku: String(v.sku || `${selectedFtId.replace('-', ' ')} ${v.color}`).trim(),
            stockNum: Math.max(1, parseInt(v.stock, 10) || 1),
          }))
      : [];

    const isMultiColor = mlUseColorFamily && activeVariants.length >= 2;
    if (isMultiColor && mlCatAllowsColor === false) {
      return alert(
        `A categoria ${selectedMlCatId} NÃO permite variação de cor no Mercado Livre!\n\nTroque para uma categoria com o selo "🎨 Aceita Cor" (ex.: MLB455181 Figuras Decorativas > Outros ou MLB186814 Estatuetas) antes de publicar.`
      );
    }

    // Escudo Anti-Bloqueio ML: alerta forte antes de enviar se houver gatilho de moderação de domínio ou marca registrada!
    if (mlShield.hasHighRisk) {
      const reasons = [];
      if (mlShield.domainTitleHits.length > 0) {
        reasons.push(
          `• CONFLITO DE CATEGORIA (Robô ML finaliza o anúncio!): O título contém "${mlShield.domainTitleHits.join(', ')}" mas a categoria é de Decoração (${selectedMlCatId}).`
        );
      }
      if (mlShield.trademarkRisk.level === 'blocked') {
        reasons.push(`• MARCA REGISTRADA (BPP): ${mlShield.trademarkRisk.tip}`);
      }
      const proceedDespiteRisk = window.confirm(
        `🛡️ ALERTA DO ESCUDO ANTI-BLOQUEIO ML!\n\n${reasons.join('\n')}\n\nRecomendado: clique em CANCELAR e use o botão "✨ Adaptar Título & Descrição Automaticamente" acima para evitar bloqueio do ML.\n\nDeseja publicar mesmo assumindo o risco de moderação?`
      );
      if (!proceedDespiteRisk) return;
    }

    const modeMsg = mlPublishPaused
      ? '⏸️ PAUSADO (para você revisar no Mercado Livre antes de ativar)'
      : '🟢 JÁ ATIVO AO VIVO (disponível para venda imediatamente!)';

    const confirmBody = isMultiColor
      ? `Confirmar criação em FAMÍLIA MULTI-COR no Mercado Livre?\n\n• Família: ${copyForm.mlTitle.trim()}\n• Categoria: ${selectedMlCatId}\n• Preço: ${fmtBRL(chosenPrice)}\n• Serão criados ${activeVariants.length} anúncios agrupados na mesma Família:\n${activeVariants
          .map((v) => `   - ${v.color} (${v.stockNum} un) • SKU: ${v.sku}`)
          .join('\n')}\n• Status inicial: ${modeMsg}`
      : `Confirmar criação de anúncio no Mercado Livre?\n\n• Produto: ${selectedFtId} — ${copyForm.mlTitle.trim()}\n• Categoria: ${selectedMlCatId}\n• Preço: ${fmtBRL(chosenPrice)}\n• Estoque: ${pricingForm.stockQty} un\n• Status inicial: ${modeMsg}`;

    const ok = window.confirm(confirmBody);
    if (!ok) return;

    setPublishingMl(true);
    try {
      const tokObj = await getValidMlToken(empresaId);
      if (!tokObj?.access_token) {
        throw new Error('Mercado Livre não conectado. Conecte sua conta em Vendas Multi-Canal.');
      }
      const publicUrls = await ensurePublicPhotoUrls();
      const skuStr = selectedFtId.replace('-', ' ');
      const extraAttrsArr = Object.entries(mlExtraAttrValues)
        .filter(([, v]) => String(v || '').trim())
        .map(([id, value_name]) => ({ id, value_name: String(value_name).trim() }));

      // Para cada cor da Família, usa APENAS as fotos selecionadas para aquela cor (com a Capa escolhida em 1º lugar!)
      const galleryMeta = finalPhotos.length > 0
        ? finalPhotos.map((p, idx) => ({ idx, variantColor: p.variantColor || '', mode: p.mode || '' }))
        : sourcePhotos.map((p, idx) => ({ idx, variantColor: '', mode: 'original' }));

      const colorVariantsPayload = isMultiColor
        ? activeVariants.map((v) => {
            const selectedIdxs = getVariantPhotoIndices(v, galleryMeta).filter((i) => i >= 0 && i < publicUrls.length);
            const fallbackIdxs = selectedIdxs.length > 0 ? selectedIdxs : publicUrls.map((_, i) => i);
            const cIdx = Number(v.coverPhotoIdx);
            const coverIdx = fallbackIdxs.includes(cIdx) ? cIdx : fallbackIdxs[0];
            const orderedIdxs = [coverIdx, ...fallbackIdxs.filter((i) => i !== coverIdx)];
            const orderedPics = orderedIdxs.map((i) => publicUrls[i]).filter(Boolean);
            return {
              color: v.color,
              sku: v.sku,
              availableQuantity: v.stockNum,
              pictureUrls: orderedPics.length > 0 ? orderedPics : publicUrls,
              varId: v.varId || '',
            };
          })
        : [];

      const resp = await fetch('/api/listing-generator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'publish_ml_item',
          accessToken: tokObj.access_token,
          title: copyForm.mlTitle.trim(),
          categoryId: selectedMlCatId,
          price: chosenPrice,
          availableQuantity: Math.max(1, parseInt(pricingForm.stockQty, 10) || 1),
          listingTypeId: mlListingType,
          description: copyForm.description.trim(),
          pictureUrls: publicUrls,
          sku: skuStr,
          attributes: {
            brand: copyForm.brand,
            model: copyForm.model,
            material: copyForm.material,
            color: isMultiColor ? activeVariants[0].color : copyForm.color,
          },
          packageInfo: {
            medidaComCaixa: ftForm.medidaComCaixa,
            medidaSemCaixa: ftForm.medidaSemCaixa,
            pesoComCaixa: ftForm.pesoComCaixa,
            pesoGramas: unitMetrics.unitWeightGrams ? String(unitMetrics.unitWeightGrams) : ftForm.pesoGramas,
          },
          extraAttributes: extraAttrsArr,
          publishPaused: mlPublishPaused,
          promoDealPrice: mlUseBasePrice ? parseNumber(pricingForm.mlPrice) : 0,
          colorVariants: colorVariantsPayload,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Falha ao publicar no Mercado Livre.');
      }

      // Salva vínculo automático de TODOS os MLBs criados (1 no modo simples, N no modo Família!)
      const ftVarsList = Array.isArray(selectedFtObj?.data?.variacoesEstoque)
        ? selectedFtObj.data.variacoesEstoque
        : [];
      const createdList = Array.isArray(data.items) && data.items.length > 0
        ? data.items
        : [
            {
              itemId: data.itemId,
              color: copyForm.color,
              sku: skuStr,
              availableQuantity: Math.max(1, parseInt(pricingForm.stockQty, 10) || 1),
              permalink: data.permalink,
              status: data.status,
              thumbnail: data.thumbnail || publicUrls[0],
              price: data.price,
              varId: '',
            },
          ];

      const rowsToUpsert = createdList.map((it) => {
        let linkedFtId = selectedFtId;
        if (it.varId) {
          linkedFtId = `${selectedFtId}__var__${it.varId}`;
        } else if (isMultiColor && it.color && ftVarsList.length > 0) {
          const matchedVar = ftVarsList.find(
            (fv) => String(fv.nome || '').trim().toLowerCase() === String(it.color).trim().toLowerCase()
          );
          if (matchedVar?.id) linkedFtId = `${selectedFtId}__var__${matchedVar.id}`;
        }
        return {
          ml_item_id: it.itemId,
          title: isMultiColor && it.color ? `${copyForm.mlTitle.trim()} - ${it.color}` : copyForm.mlTitle.trim(),
          sku: it.sku || skuStr,
          thumbnail_url: it.thumbnail || publicUrls[0],
          permalink: it.permalink,
          status: it.status,
          price: it.price,
          price_promo: it.promoApplied ? Number(it.promoDealPrice || 0) : 0,
          stock_ml: Math.max(1, parseInt(it.availableQuantity, 10) || 1),
          ft_id: linkedFtId,
          variations: [],
        };
      });

      await upsertMlListingsToDb(rowsToUpsert, empresaId);

      const prevMlOv = overridesMap.ml?.[selectedFtId] || {};
      await supabase.from('ecommerce_overrides').upsert(
        {
          channel_id: 'ml',
          ft_id: selectedFtId,
          settings: {
            ...prevMlOv,
            cadastrado: true,
            precoVendaManual: String(parseNumber(pricingForm.mlPrice).toFixed(2)),
            taxaMLPerc: String(parseNumber(channelFees.ml?.taxaMLPerc)),
            custoEnvio: String(parseNumber(channelFees.ml?.taxaFixaEnvio)),
            custoEmbalagem: String(parseNumber(channelFees.ml?.custoEmbalagem)),
            impostosNF: String(parseNumber(channelFees.ml?.impostosNF)),
          },
        },
        { onConflict: 'channel_id,ft_id' }
      );

      setMlPublishedInfo(data);
      if (isMultiColor) {
        const failMsg = Array.isArray(data.errors) && data.errors.length > 0
          ? `\n\n⚠️ ${data.errors.length} cor(es) com erro: ${data.errors.map((e) => `${e.color}: ${e.error}`).join(' | ')}`
          : '';
        alert(
          `✅ Família Multi-Cor criada no Mercado Livre (${createdList.length} cores agrupadas${data.familyId ? ` • Família #${data.familyId}` : ''})!\n\n${createdList
            .map((it) => `• ${it.color}: ${it.itemId} (${it.status === 'paused' ? 'PAUSADO' : 'ATIVO'})`)
            .join('\n')}${failMsg}`
        );
      } else {
        alert(
          `✅ Anúncio ${data.itemId} criado no Mercado Livre (${data.status === 'paused' ? 'PAUSADO para revisão' : 'ATIVO'}) e vinculado automaticamente à ${selectedFtId}!`
        );
      }
    } catch (err) {
      alert('Erro ao publicar no Mercado Livre: ' + (err?.message || String(err)));
    } finally {
      setPublishingMl(false);
    }
  };

  // Aplica o desconto alvo (ex: 30% OFF -> preço de venda saudável) nos anúncios ML recém-criados
  const handleApplyMlDiscountNow = async () => {
    const items = Array.isArray(mlPublishedInfo?.items) && mlPublishedInfo.items.length > 0
      ? mlPublishedInfo.items
      : mlPublishedInfo?.itemId
      ? [mlPublishedInfo]
      : [];
    const targetDeal = parseNumber(pricingForm.mlPrice);
    if (items.length === 0 || targetDeal <= 0) return;

    setApplyingMlDiscount(true);
    try {
      const tokObj = await getValidMlToken(empresaId);
      if (!tokObj?.access_token) throw new Error('Mercado Livre não conectado.');
      const resp = await fetch('/api/listing-generator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply_ml_discount',
          accessToken: tokObj.access_token,
          itemIds: items.map((x) => x.itemId),
          dealPrice: targetDeal,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || 'Erro ao aplicar promoção.');

      const resMap = Object.fromEntries((data.results || []).map((r) => [r.itemId, r]));
      setMlPublishedInfo((prev) => {
        if (!prev) return prev;
        const nextItems = (Array.isArray(prev.items) ? prev.items : [prev]).map((it) => {
          const r = resMap[it.itemId];
          if (!r) return it;
          return {
            ...it,
            promoApplied: Boolean(r.applied),
            promoDealPrice: r.applied ? targetDeal : 0,
            promoReason: r.applied ? '' : r.reason || '',
          };
        });
        return { ...prev, items: nextItems };
      });

      if (data.appliedCount > 0) {
        alert(`🏷️ Promoção aplicada com sucesso em ${data.appliedCount}/${items.length} anúncio(s) para ${fmtBRL(targetDeal)}!`);
      } else {
        const firstReason = data.results?.[0]?.reason || 'O ML ainda não liberou promoção para o anúncio (verifique se já está Ativo).';
        alert(`⚠️ O Mercado Livre ainda não liberou o desconto agora:\n${firstReason}\n\nSem problema: assim que o anúncio estiver ativo e elegível, o robô de IA Ads & Promoções aplica o desconto automaticamente!`);
      }
    } catch (err) {
      alert('Erro ao aplicar desconto no ML: ' + (err?.message || String(err)));
    } finally {
      setApplyingMlDiscount(false);
    }
  };

  // Salva preço alvo da Shopee no sistema (ecommerce_overrides) para o kit Shopee
  const handleSaveShopeeOverride = async () => {
    if (!selectedFtId) return;
    setSavingShopeePrice(true);
    try {
      const prevSh = overridesMap.shopee?.[selectedFtId] || {};
      const nextSh = {
        ...prevSh,
        precoVendaManual: String(parseNumber(pricingForm.shopeePrice).toFixed(2)),
        taxaMLPerc: String(parseNumber(channelFees.shopee?.taxaMLPerc)),
        taxaFixaVenda: String(parseNumber(channelFees.shopee?.taxaFixaEnvio)),
        custoEmbalagem: String(parseNumber(channelFees.shopee?.custoEmbalagem)),
        impostosNF: String(parseNumber(channelFees.shopee?.impostosNF)),
      };
      const { error } = await supabase
        .from('ecommerce_overrides')
        .upsert({ channel_id: 'shopee', ft_id: selectedFtId, settings: nextSh }, { onConflict: 'channel_id,ft_id' });
      if (error) throw error;
      setOverridesMap((p) => ({ ...p, shopee: { ...(p.shopee || {}), [selectedFtId]: nextSh } }));
      alert('✅ Preço alvo da Shopee salvo no sistema! (A publicação direta via API Shopee entra na Fase 2.)');
    } catch (err) {
      alert('Erro ao salvar preço Shopee: ' + err.message);
    } finally {
      setSavingShopeePrice(false);
    }
  };

  // Atualiza uma taxa do canal e, opcionalmente, recalcula automaticamente o preço alvo (30%)
  const updateChannelFee = (chKey, patch, autoRecalcPrice = false) => {
    setChannelFees((prev) => {
      const nextChFees = { ...(prev[chKey] || {}), ...patch };
      const nextAll = { ...prev, [chKey]: nextChFees };
      if (autoRecalcPrice) {
        const rawFt = {
          ...(selectedFtObj?.data || {}),
          pesoGramas: ftForm.pesoGramas,
          tempoImpressao: ftForm.tempoImpressao,
          quantidade: ftForm.quantidade,
          precoKgMaterial: ftForm.precoKgMaterial,
          custoKwh: selectedFtObj?.data?.custoKwh || '0.95',
          custoDepreciacao: selectedFtObj?.data?.custoDepreciacao || '0.50',
        };
        const solved = solveChannelPrices(rawFt, nextChFees, chKey);
        setPricingForm((pf) => {
          const updated = { ...pf };
          if (chKey === 'site') updated.sitePrice = solved.saudavel30.toFixed(2);
          if (chKey === 'ml') {
            updated.mlPrice = solved.saudavel30.toFixed(2);
            updated.mlBasePrice = solved.cadastroDe.toFixed(2);
          }
          if (chKey === 'shopee') {
            updated.shopeePrice = solved.saudavel30.toFixed(2);
            updated.shopeeBasePrice = solved.cadastroDe.toFixed(2);
          }
          return updated;
        });
      }
      return nextAll;
    });
  };

  // Escudo Anti-Bloqueio de Moderação ML (ao vivo no Passo 5!)
  const mlShield = useMemo(
    () =>
      analyzeMlModerationRisks({
        title: copyForm.mlTitle,
        description: copyForm.description,
        categoryId: selectedMlCatId,
        categoryPath: mlCatPath,
      }),
    [copyForm.mlTitle, copyForm.description, selectedMlCatId, mlCatPath]
  );

  const handleApplyAntiBlockFix = () => {
    const fixed = sanitizeListingForMlDecor({
      title: copyForm.mlTitle,
      description: copyForm.description,
      stripToyWords: mlShield.isDecorCategory,
    });
    setCopyForm((prev) => ({
      ...prev,
      mlTitle: fixed.title || prev.mlTitle,
      description: fixed.description,
    }));
    if (fixed.title) {
      setMlCategoryQuery(fixed.title);
      handlePredictMlCategory(fixed.title);
    }
  };

  // Cálculos ao vivo para o Passo 4 (com detalhamento transparente das taxas de venda!)
  const liveChannelCalc = useMemo(() => {
    const rawFt = {
      ...(selectedFtObj?.data || {}),
      pesoGramas: ftForm.pesoGramas,
      tempoImpressao: ftForm.tempoImpressao,
      quantidade: ftForm.quantidade,
      precoKgMaterial: ftForm.precoKgMaterial,
      custoKwh: selectedFtObj?.data?.custoKwh || '0.95',
      custoDepreciacao: selectedFtObj?.data?.custoDepreciacao || '0.50',
    };
    const buildSummary = (chId, currentPriceStr) => {
      const solved = solveChannelPrices(rawFt, channelFees[chId], chId);
      const chosen = parseNumber(currentPriceStr) || solved.saudavel30;
      const res = getResultados({ ...solved.baseCalc, precoVendaManual: String(chosen) });
      const comissaoVal = chosen * (solved.fees.taxaMLPerc / 100);
      const impostoVal = chosen * (solved.fees.impostosNF / 100);
      const fretePercVal = chosen * (solved.fees.custoEnvioPerc / 100);
      const taxaFixaVal = solved.fees.taxaFixaEnvio;
      const totalTaxasCanal = comissaoVal + impostoVal + fretePercVal + taxaFixaVal;
      return {
        ...solved,
        chosen,
        margemAtual: Number(res.margemContribuicaoPerc || 0),
        lucroAtual: Number(res.lucroLiquido || 0),
        breakdown: {
          custoFisico: solved.custoUnitario,
          embalagem: solved.fees.custoEmbalagem,
          comissaoVal,
          taxaFixaVal,
          impostoVal,
          totalTaxasCanal,
          totalTaxasPerc: chosen > 0 ? (totalTaxasCanal / chosen) * 100 : 0,
        },
      };
    };
    return {
      site: buildSummary('site', pricingForm.sitePrice),
      ml: buildSummary('ml', pricingForm.mlPrice),
      shopee: buildSummary('shopee', pricingForm.shopeePrice),
    };
  }, [selectedFtObj, ftForm, channelFees, pricingForm]);

  // Salva rascunho automático no navegador sempre que houver alteração na FT em andamento (apenas no modo Criar Novo)
  useEffect(() => {
    if (loading || !selectedFtId || editorMode === 'edit') return;
    try {
      const serializablePhotos = finalPhotos
        .filter((p) => Boolean(p?.publicUrl))
        .map((p) => ({
          id: p.id,
          label: p.label,
          mode: p.mode,
          isAi: Boolean(p.isAi),
          prompt: p.prompt || '',
          variantColor: p.variantColor || '',
          dataUrl: p.publicUrl,
          blob: null,
          publicUrl: p.publicUrl,
        }));
      const draftPayload = {
        step,
        copyForm,
        mlTitleOptions,
        shopeeTitleOptions,
        pricingForm,
        channelFees,
        mlCategoryQuery,
        selectedMlCatId,
        mlUseColorFamily,
        mlColorVariants,
        finalPhotos: serializablePhotos,
        savedAt: Date.now(),
      };
      localStorage.setItem(`am3d_gerador_draft_${selectedFtId}`, JSON.stringify(draftPayload));
    } catch {
      // ignora se localStorage estiver cheio
    }
  }, [loading, selectedFtId, step, copyForm, mlTitleOptions, shopeeTitleOptions, pricingForm, channelFees, mlCategoryQuery, selectedMlCatId, mlUseColorFamily, mlColorVariants, finalPhotos]);

  // =========================================================================
  // CARREGAR METADADOS SHOPEE (CATEGORIAS RECOMENDADAS + LOGÍSTICA) E PUBLICAR VIA API v2
  // =========================================================================
  const handleLoadShopeePublishMeta = async (titleHint = '', { forceSelectFirst = false } = {}) => {
    setLoadingShopeeMeta(true);
    setShopeeMetaError('');
    try {
      const shpTok = await getValidShopeeToken(empresaId);
      const shpCreds = getShopeeAppCredentials();
      if (!shpTok?.access_token || !shpTok?.ml_user_id) {
        setShopeeMetaError('Conta Shopee não conectada. Conecte em Estoque > Anúncios Shopee.');
        return;
      }
      const sampleIds = (listingsList || [])
        .filter((l) => l.platform === 'shopee' && l.ml_item_id)
        .map((l) => String(l.ml_item_id))
        .slice(0, 12);
      const queryText = String(titleHint || shopeeCategoryQuery || copyForm.shopeeTitle || ftForm.nomePeca || '').trim();
      if (queryText && !shopeeCategoryQuery) setShopeeCategoryQuery(queryText);

      const resp = await fetch('/api/listing-generator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'get_shopee_publish_meta',
          accessToken: shpTok.access_token,
          shopId: shpTok.ml_user_id,
          partnerId: shpCreds.partnerId,
          partnerKey: shpCreds.partnerKey,
          isTest: shpCreds.isTest,
          itemName: String(copyForm.shopeeTitle || ftForm.nomePeca || queryText).trim(),
          searchQuery: queryText,
          sampleItemIds: sampleIds,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setShopeeMetaError(data?.error || `Falha HTTP ${resp.status} ao buscar categorias Shopee.`);
        return;
      }
      setShopeeLogistics(Array.isArray(data.logistics) ? data.logistics : []);
      const cats = Array.isArray(data.categories) ? data.categories : [];
      setShopeeCategories(cats);
      if (cats.length > 0 && (forceSelectFirst || !selectedShopeeCatId || !cats.some((c) => String(c.category_id) === String(selectedShopeeCatId)))) {
        setSelectedShopeeCatId(String(cats[0].category_id));
      } else if (cats.length === 0) {
        setShopeeMetaError('Nenhuma categoria encontrada para esse termo — tente uma palavra mais simples (ex: suporte, organizador, decoração).');
      }
    } catch (e) {
      console.warn('[Shopee Meta]', e);
      setShopeeMetaError(e?.message || 'Erro ao carregar categorias da Shopee.');
    } finally {
      setLoadingShopeeMeta(false);
    }
  };

  // Auto-carrega categorias da Shopee ao entrar ou restaurar o Passo 5!
  useEffect(() => {
    if (
      !loading &&
      editorMode !== 'edit' &&
      step === 5 &&
      selectedFtId &&
      shopeeCategories.length === 0 &&
      !loadingShopeeMeta &&
      !shopeeMetaError
    ) {
      const hint = copyForm.shopeeTitle || copyForm.mlTitle || ftForm.nomePeca || '';
      if (hint) {
        setShopeeCategoryQuery(hint);
        handleLoadShopeePublishMeta(hint);
      }
    }
  }, [loading, editorMode, step, selectedFtId, shopeeCategories.length, loadingShopeeMeta, shopeeMetaError]);

  const handlePublishToShopee = async () => {
    if (!selectedFtId) return alert('Selecione uma FT primeiro.');
    if (!selectedShopeeCatId) {
      return alert('Selecione uma categoria da Shopee (clique em "Carregar Categorias" se a lista estiver vazia).');
    }
    const chosenPrice = shopeeUseBasePrice
      ? parseNumber(pricingForm.shopeeBasePrice) || parseNumber(pricingForm.shopeePrice)
      : parseNumber(pricingForm.shopeePrice);
    if (!(chosenPrice > 0)) {
      return alert('Informe um preço válido para a Shopee no Passo 4.');
    }

    setPublishingShopee(true);
    setShopeePublishedInfo(null);
    try {
      const shpTok = await getValidShopeeToken(empresaId);
      const shpCreds = getShopeeAppCredentials();
      if (!shpTok?.access_token || !shpTok?.ml_user_id) {
        throw new Error('Conta Shopee não conectada. Conecte primeiro na aba Estoque > Anúncios Shopee.');
      }

      const publicUrls = await ensurePublicPhotoUrls();
      if (publicUrls.length === 0) {
        throw new Error('Adicione ao menos 1 foto no Passo 2 antes de publicar na Shopee.');
      }

      const picturesPayload = publicUrls.slice(0, 9).map((url, idx) => ({
        url,
        shopeeImageId: finalPhotos[idx]?.shopeeImageId || '',
      }));

      const rawDim = parseDimensionParts(ftForm.medidaComCaixa || ftForm.medidaSemCaixa || '');
      const dims = {
        length: Math.max(10, Math.round(parseNumber(rawDim?.largura) || 16)),
        width: Math.max(8, Math.round(parseNumber(rawDim?.profundidade || rawDim?.largura) || 12)),
        height: Math.max(4, Math.round(parseNumber(rawDim?.altura) || 10)),
      };
      const weightG = parseNumber(ftForm.pesoComCaixa) || unitMetrics.unitWeightGrams || parseNumber(ftForm.pesoGramas) || 180;
      const weightKg = Math.max(0.05, Number((weightG / 1000).toFixed(3)));
      const baseSku = selectedFtId.replace('-', ' ').trim();

      const ftVarsList = Array.isArray(selectedFtObj?.data?.variacoesEstoque)
        ? selectedFtObj.data.variacoesEstoque
        : [];
      const activeVars = mlColorVariants
        .filter((v) => v.enabled !== false && String(v.color || '').trim())
        .map((v, idx) => {
          const matchedFv = ftVarsList.find(
            (fv) => String(fv.id) === String(v.varId) || String(fv.nome || '').trim().toLowerCase() === String(v.color).trim().toLowerCase()
          );
          return {
            color: v.color,
            sku: v.sku || `${baseSku} ${v.color}`.trim(),
            stock: Math.max(1, parseInt(v.stock, 10) || 1),
            price: chosenPrice,
            imageUrl: publicUrls[Number(v.coverPhotoIdx)] || publicUrls[idx] || publicUrls[0],
            ftVarLink: matchedFv?.id ? `${selectedFtId}__var__${matchedFv.id}` : selectedFtId,
          };
        });

      const resp = await fetch('/api/listing-generator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'publish_shopee_item',
          accessToken: shpTok.access_token,
          shopId: shpTok.ml_user_id,
          partnerId: shpCreds.partnerId,
          partnerKey: shpCreds.partnerKey,
          isTest: shpCreds.isTest,
          title: (copyForm.shopeeTitle || copyForm.mlTitle || ftForm.nomePeca).trim(),
          description: copyForm.description.trim(),
          categoryId: Number(selectedShopeeCatId),
          price: chosenPrice,
          stock: Math.max(1, parseInt(pricingForm.stockQty, 10) || 1),
          sku: baseSku,
          weightKg,
          dimensionsCm: dims,
          pictures: picturesPayload,
          logisticIds: shopeeLogistics.map((l) => l.logistic_id),
          publishPaused: shopeePublishPaused,
          promoDealPrice: shopeeUseBasePrice ? parseNumber(pricingForm.shopeePrice) : 0,
          colorVariants: activeVars.length >= 2 ? activeVars : [],
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Falha ao publicar na Shopee.');
      }

      const newShopeeRow = {
        empresa_id: empresaId,
        platform: 'shopee',
        ml_item_id: String(data.itemId),
        title: (copyForm.shopeeTitle || copyForm.mlTitle || ftForm.nomePeca).trim(),
        sku: baseSku,
        thumbnail_url: data.thumbnail || publicUrls[0],
        permalink: data.permalink,
        status: data.status || (shopeePublishPaused ? 'paused' : 'active'),
        price: chosenPrice,
        price_promo: data.promoApplied ? Number(data.promoDealPrice || 0) : null,
        stock_ml: activeVars.length >= 2
          ? activeVars.reduce((acc, v) => acc + v.stock, 0)
          : Math.max(1, parseInt(pricingForm.stockQty, 10) || 1),
        logistic_type: 'shopee_standard',
        ft_id: selectedFtId,
        variations: Array.isArray(data.variationsCreated) ? data.variationsCreated : [],
        updated_at: new Date().toISOString(),
      };
      await upsertShopeeListingsToDb([newShopeeRow], empresaId);
      setListingsList((prev) => [...prev, newShopeeRow]);

      const prevShpOv = overridesMap.shopee?.[selectedFtId] || {};
      await supabase.from('ecommerce_overrides').upsert(
        {
          channel_id: 'shopee',
          ft_id: selectedFtId,
          settings: {
            ...prevShpOv,
            cadastrado: true,
            precoVendaManual: String(parseNumber(pricingForm.shopeePrice).toFixed(2)),
            taxaMLPerc: String(parseNumber(channelFees.shopee?.taxaMLPerc)),
            taxaFixaVenda: String(parseNumber(channelFees.shopee?.taxaFixaEnvio)),
            custoEmbalagem: String(parseNumber(channelFees.shopee?.custoEmbalagem)),
            impostosNF: String(parseNumber(channelFees.shopee?.impostosNF)),
          },
        },
        { onConflict: 'channel_id,ft_id' }
      );

      setShopeePublishedInfo(data);
      const promoNote = data.promoApplied
        ? `\n• 🏷️ Promoção automática aplicada: De ${fmtBRL(chosenPrice)} por ${fmtBRL(data.promoDealPrice)}!`
        : shopeeUseBasePrice && data.promoReason
        ? `\n• ⚠️ Promoção não entrou automaticamente (${data.promoReason}) — você pode aplicar em 1 clique na aba IA & Ads → Shopee.`
        : '';
      const varNote = data.variationsCreated?.length > 0
        ? `\n• ${data.variationsCreated.length} variações de cor criadas e vinculadas!`
        : data.variationsWarning
        ? `\n⚠️ ${data.variationsWarning}`
        : '';
      alert(
        `✅ Anúncio criado na Shopee (${data.status === 'paused' ? 'PAUSADO / RASCUNHO' : 'ATIVO'})!\n\nID Shopee: #${data.itemId}${promoNote}${varNote}`
      );
    } catch (err) {
      alert('Erro ao publicar na Shopee: ' + (err?.message || String(err)));
    } finally {
      setPublishingShopee(false);
    }
  };

  // =========================================================================
  // ESPELHAR / CLONAR 1 CLIQUE: ML -> SHOPEE OU SHOPEE -> ML
  // =========================================================================
  const handleCloneAcrossChannels = async (ftObj, direction = 'ml_to_shopee') => {
    if (!ftObj) return;
    setCloningBusyId(ftObj.id);
    setMirrorBanner('');
    setShopeePublishedInfo(null);
    setMlPublishedInfo(null);

    try {
      hydrateFromFt(ftObj, overridesMap, listingsList, channelDefaults, { skipLocalDraft: true });
      const pres = channelPresenceByFt[ftObj.id] || {};
      const clonedPhotos = [];
      const seenUrls = new Set();
      const pushPic = ({ url, label, mlPicId = '', shopeeImageId = '', variantColor = '' }) => {
        const clean = String(url || '').trim();
        if (!clean || seenUrls.has(clean)) return;
        seenUrls.add(clean);
        clonedPhotos.push({
          id: `clone_${clonedPhotos.length}_${Date.now()}`,
          label,
          mode: clonedPhotos.length === 0 ? 'white_bg' : 'original',
          isAi: false,
          isExistingLive: true,
          mlPicId,
          shopeeImageId,
          prompt: '',
          variantColor,
          dataUrl: clean,
          blob: null,
          publicUrl: clean,
        });
      };

      let clonedTitle = ftObj.name || '';
      let clonedDesc = '';

      if (direction === 'ml_to_shopee' && (pres.mlIds?.length || 0) > 0) {
        const tokObj = await getValidMlToken(empresaId);
        if (!tokObj?.access_token) throw new Error('Mercado Livre não conectado.');
        const r = await fetch('/api/listing-generator', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'fetch_ml_item_details',
            accessToken: tokObj.access_token,
            itemIds: pres.mlIds,
          }),
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Erro ao ler anúncio origem no ML.');
        const okItems = (d.items || []).filter((x) => x.ok);
        if (okItems.length > 0) {
          clonedTitle = okItems[0].family_name || okItems[0].title || clonedTitle;
          clonedDesc = okItems[0].description || '';
          const isMulti = okItems.length >= 2;
          okItems.forEach((it) => {
            const colTag = isMulti ? (it.color || '') : '';
            (it.pictures || []).forEach((p, idx) => {
              pushPic({
                url: p.url,
                label: `📋 Clonada do ML${colTag ? ` (${colTag})` : ''} #${idx + 1}`,
                mlPicId: p.id || '',
                variantColor: colTag,
              });
            });
          });
          if (isMulti) {
            const builtVars = okItems.map((it, idx) => ({
              id: `clone_v_${idx}`,
              varId: '',
              color: it.color || `Cor ${idx + 1}`,
              sku: it.sku || `${ftObj.id.replace('-', ' ')} ${it.color || idx + 1}`,
              stock: String(Math.max(1, Number(it.available_quantity || 2))),
              coverPhotoIdx: Math.max(0, clonedPhotos.findIndex((p) => p.variantColor === it.color)),
              selectedPhotoIndices: null,
              enabled: true,
            }));
            setMlColorVariants(builtVars);
            setMlUseColorFamily(true);
          }
        }
      } else if (direction === 'shopee_to_ml' && (pres.shopeeIds?.length || 0) > 0) {
        const shpTok = await getValidShopeeToken(empresaId);
        const shpCreds = getShopeeAppCredentials();
        if (!shpTok?.access_token || !shpTok?.ml_user_id) throw new Error('Shopee não conectada.');
        const r = await fetch('/api/listing-generator', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'fetch_shopee_item_details',
            accessToken: shpTok.access_token,
            shopId: shpTok.ml_user_id,
            partnerId: shpCreds.partnerId,
            partnerKey: shpCreds.partnerKey,
            isTest: shpCreds.isTest,
            itemIds: pres.shopeeIds.slice(0, 1),
          }),
        });
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || 'Erro ao ler anúncio origem na Shopee.');
        const okItem = (d.items || []).find((x) => x.ok);
        if (okItem) {
          clonedTitle = okItem.item_name || clonedTitle;
          clonedDesc = okItem.description || '';
          (okItem.pictures || []).forEach((p, idx) => {
            pushPic({
              url: p.url,
              label: `📋 Clonada da Shopee #${idx + 1}`,
              shopeeImageId: p.id || '',
            });
          });
        }
      }

      if (clonedPhotos.length > 0) {
        setFinalPhotos(clonedPhotos);
      }

      const safeMlTitle = clonedTitle.length > 60 ? clonedTitle.slice(0, 60).trim() : clonedTitle;
      const safeShopeeTitle = clonedTitle.slice(0, 120).trim();
      setCopyForm((prev) => ({
        ...prev,
        mlTitle: safeMlTitle || prev.mlTitle,
        shopeeTitle: safeShopeeTitle || prev.shopeeTitle,
        siteTitle: safeShopeeTitle || prev.siteTitle,
        description: clonedDesc || prev.description,
      }));

      setEditorMode('create');
      setStep(5);
      setMirrorBanner(
        direction === 'ml_to_shopee'
          ? `🔄 Espelhamento ML → Shopee pronto para ${ftObj.id}! ${clonedPhotos.length} foto(s), título, descrição e preço calculado carregados. Escolha a categoria no Card 3 (Shopee) e clique em Criar Anúncio!`
          : `🔄 Espelhamento Shopee → ML pronto para ${ftObj.id}! ${clonedPhotos.length} foto(s), título, descrição e preço calculado carregados. Confira o Card 2 (Mercado Livre) e clique em Criar Anúncio!`
      );

      if (direction === 'ml_to_shopee') {
        setSelectedShopeeCatId('');
        handleLoadShopeePublishMeta(safeShopeeTitle);
      } else {
        setMlCategoryQuery(safeMlTitle);
        handlePredictMlCategory(safeMlTitle);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      alert('Erro ao clonar anúncio: ' + (err?.message || String(err)));
    } finally {
      setCloningBusyId('');
    }
  };

  const goToStep = (n) => {
    if (n > 1 && !selectedFtId && !ftForm.nomePeca.trim()) return;
    setStep(n);
    if (editorMode === 'create' && n === 5) {
      if (mlCategories.length === 0 && (copyForm.mlTitle || ftForm.nomePeca)) {
        handlePredictMlCategory(copyForm.mlTitle || ftForm.nomePeca);
      }
      if (shopeeCategories.length === 0 && (copyForm.shopeeTitle || ftForm.nomePeca)) {
        handleLoadShopeePublishMeta(copyForm.shopeeTitle || ftForm.nomePeca);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const switchEditorMode = (nextMode) => {
    if (nextMode === editorMode) return;
    setEditorMode(nextMode);
    setStep(1);
    setEditApplyResults([]);
    setLiveLoadWarning('');
    setMirrorBanner('');
    if (nextMode === 'edit') {
      setSearchParams({ mode: 'edit' });
    } else if (nextMode === 'mirror') {
      setSearchParams({ mode: 'mirror' });
    } else {
      setSearchParams(selectedFtId ? { ft: selectedFtId } : {});
    }
  };

  const stepsMeta = editorMode === 'edit'
    ? [
        { num: 1, icon: <Search size={16} />, title: '1. Escolher Anúncio', sub: 'ML, Shopee ou Site no ar' },
        { num: 2, icon: <ImageIcon size={16} />, title: '2. Fotos (No Ar + IA)', sub: 'Trocar capa, gerar IA & medidas' },
        { num: 3, icon: <FileText size={16} />, title: '3. Títulos & Descrição', sub: 'Opcional — editar ou melhorar IA' },
        { num: 5, icon: <Rocket size={16} />, title: '4. Revisar & Aplicar', sub: 'Atualizar ML, Shopee e Site ao vivo' },
      ]
    : [
        { num: 1, icon: <Package size={16} />, title: '1. Produto & FT', sub: 'Escolher FT ou criar do 0' },
        { num: 2, icon: <ImageIcon size={16} />, title: '2. Fotos IA (1:1)', sub: 'Fundo branco + cenas + medidas' },
        { num: 3, icon: <FileText size={16} />, title: '3. Textos SEO IA', sub: 'Títulos ML, Shopee & descrição' },
        { num: 4, icon: <DollarSign size={16} />, title: '4. Preços & Margem', sub: 'Site, ML e Shopee lado a lado' },
        { num: 5, icon: <Rocket size={16} />, title: '5. Revisar & Publicar', sub: 'Site 1-clique + ML Pausado/Ativo' },
      ];

  return (
    <div style={{ padding: '1.25rem 1.5rem 2.5rem', maxWidth: '1480px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Cabeçalho + Alternador Criar Novo / Editar Existente */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.55rem', display: 'flex', alignItems: 'center', gap: '10px' }}>
            {editorMode === 'edit' ? <Edit3 size={25} color="#059669" /> : <Rocket size={26} color="#7c3aed" />}
            {editorMode === 'edit' ? 'Editor de Anúncios Ao Vivo com IA' : 'Gerador de Anúncios com IA'}
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            {editorMode === 'edit'
              ? <>Atualize <strong>fotos com IA, foto de medidas, títulos e descrições</strong> de anúncios que já estão no ar no <strong>ML, Shopee e Site</strong> sem perder vendas nem promoções.</>
              : <>Transforme suas FTs paradas em anúncios profissionais para <strong>Site Oficial, Mercado Livre e Shopee</strong> em minutos.</>}
          </p>
        </div>

        {/* Alternador de Modo (Criar vs Editar) */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div
            style={{
              display: 'inline-flex',
              padding: '4px',
              borderRadius: '12px',
              background: 'var(--bg-secondary)',
              border: '1.5px solid var(--border-color)',
              gap: '4px',
            }}
          >
            <button
              type="button"
              onClick={() => switchEditorMode('create')}
              style={{
                padding: '8px 15px',
                borderRadius: '9px',
                border: 'none',
                fontWeight: 800,
                fontSize: '0.84rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: editorMode === 'create' ? 'linear-gradient(135deg, #7c3aed, #2563eb)' : 'transparent',
                color: editorMode === 'create' ? '#fff' : 'var(--text-primary)',
              }}
            >
              <Rocket size={15} /> Criar Novo ({ftCounts.unannounced})
            </button>
            <button
              type="button"
              onClick={() => switchEditorMode('edit')}
              style={{
                padding: '8px 15px',
                borderRadius: '9px',
                border: 'none',
                fontWeight: 800,
                fontSize: '0.84rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: editorMode === 'edit' ? 'linear-gradient(135deg, #059669, #10b981)' : 'transparent',
                color: editorMode === 'edit' ? '#fff' : 'var(--text-primary)',
              }}
            >
              <Edit3 size={15} /> Editar Existente ({ftCounts.announced})
            </button>
            <button
              type="button"
              onClick={() => switchEditorMode('mirror')}
              style={{
                padding: '8px 15px',
                borderRadius: '9px',
                border: 'none',
                fontWeight: 800,
                fontSize: '0.84rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: editorMode === 'mirror' ? 'linear-gradient(135deg, #ea580c, #eab308)' : 'transparent',
                color: editorMode === 'mirror' ? '#fff' : 'var(--text-primary)',
              }}
            >
              <RefreshCw size={15} /> Espelhar ML ↔ Shopee ({ftCounts.mirrorTotal})
            </button>
          </div>
        </div>
      </div>

      {/* Banner de Espelhamento ML <-> Shopee */}
      {mirrorBanner && (
        <div
          style={{
            padding: '0.75rem 1.05rem',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, rgba(234,88,12,0.12), rgba(234,179,8,0.12))',
            border: '1.5px solid rgba(234,88,12,0.42)',
            color: '#9a3412',
            fontSize: '0.85rem',
            fontWeight: 800,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <span>{mirrorBanner}</span>
          <button
            type="button"
            onClick={() => setMirrorBanner('')}
            style={{ background: 'transparent', border: 'none', color: '#9a3412', fontWeight: 800, cursor: 'pointer', textDecoration: 'underline', fontSize: '0.78rem' }}
          >
            Fechar
          </button>
        </div>
      )}

      {/* Aviso de carregamento ao vivo no modo Editar */}
      {editorMode === 'edit' && liveLoadWarning && (
        <div style={{ padding: '0.7rem 1rem', borderRadius: '12px', background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.4)', color: '#92400e', fontSize: '0.82rem', fontWeight: 700 }}>
          ⚠️ Aviso ao carregar alguns canais: {liveLoadWarning}
        </div>
      )}

      {/* Aviso de rascunho / fotos recuperadas da nuvem */}
      {recoveredBanner && (
        <div
          style={{
            padding: '0.7rem 1rem',
            borderRadius: '12px',
            background: 'rgba(16,185,129,0.12)',
            border: '1px solid rgba(16,185,129,0.35)',
            color: '#047857',
            fontSize: '0.84rem',
            fontWeight: 700,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <span>{recoveredBanner}</span>
          <button
            type="button"
            onClick={clearDraftForCurrentFt}
            style={{ background: 'transparent', border: 'none', color: '#047857', fontWeight: 800, cursor: 'pointer', fontSize: '0.78rem', textDecoration: 'underline' }}
          >
            Dispensar aviso
          </button>
        </div>
      )}

      {/* Barra de 5 Passos Clicáveis */}
      <div className="card" style={{ padding: '0.85rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '10px' }}>
        {stepsMeta.map((st) => {
          const isActive = step === st.num;
          const isDone = step > st.num;
          const isLocked = st.num > 1 && !selectedFtId;
          return (
            <button
              key={st.num}
              type="button"
              disabled={isLocked}
              onClick={() => goToStep(st.num)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '0.7rem 0.9rem',
                borderRadius: '12px',
                border: isActive
                  ? '1.5px solid #7c3aed'
                  : isDone
                  ? '1.5px solid rgba(16,185,129,0.45)'
                  : '1px solid var(--border-color)',
                background: isActive
                  ? 'linear-gradient(135deg, #7c3aed, #2563eb)'
                  : isDone
                  ? 'rgba(16,185,129,0.08)'
                  : 'var(--bg-secondary)',
                color: isActive ? '#ffffff' : 'var(--text-primary)',
                cursor: isLocked ? 'not-allowed' : 'pointer',
                opacity: isLocked ? 0.5 : 1,
                textAlign: 'left',
              }}
            >
              <span
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  background: isActive ? 'rgba(255,255,255,0.22)' : isDone ? '#10b981' : 'var(--bg-primary)',
                  color: isActive || isDone ? '#fff' : '#7c3aed',
                }}
              >
                {isDone ? <Check size={15} /> : st.icon}
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.84rem', fontWeight: 800, lineHeight: 1.2 }}>{st.title}</div>
                <div style={{ fontSize: '0.71rem', color: isActive ? 'rgba(255,255,255,0.88)' : 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {st.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Faixa de contexto ativo nos Passos 2..5 */}
      {step > 1 && selectedFtId && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '0.7rem 1rem', borderRadius: '12px', background: editorMode === 'edit' ? 'rgba(16,185,129,0.09)' : 'rgba(124,58,237,0.08)', border: editorMode === 'edit' ? '1.5px solid rgba(16,185,129,0.35)' : '1px solid rgba(124,58,237,0.25)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {(finalPhotos[0]?.dataUrl || sourcePhotos[0]?.url) && (
              <img src={finalPhotos[0]?.dataUrl || sourcePhotos[0]?.url} alt="" style={{ width: '44px', height: '44px', borderRadius: '8px', objectFit: 'cover', background: '#fff' }} />
            )}
            <div>
              <div style={{ fontSize: '0.92rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                {editorMode === 'edit' && (
                  <span style={{ fontSize: '0.68rem', fontWeight: 900, padding: '2px 7px', borderRadius: '6px', background: '#059669', color: '#fff' }}>
                    ✏️ EDITANDO AO VIVO
                  </span>
                )}
                <span>{selectedFtId} — {ftForm.nomePeca}</span>
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {editorMode === 'mirror' ? (
                  <>
                    <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(234,88,12,0.08)', border: '1px solid rgba(234,88,12,0.3)', fontSize: '0.82rem', color: '#9a3412', fontWeight: 700 }}>
                      🚀 <strong>Espelhamento em 1 clique:</strong> Escolha um produto anunciado em apenas 1 marketplace. O sistema puxa automaticamente <strong>fotos, título, descrição, variações, medidas e calcula o preço com 30% de margem</strong> para publicar direto pela API no outro canal!
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {[
                          { key: 'ml_to_shopee', label: `🟡 Só no ML → Clonar p/ Shopee (${ftCounts.onlyMl})` },
                          { key: 'shopee_to_ml', label: `🟠 Só na Shopee → Clonar p/ ML (${ftCounts.onlyShopee})` },
                          { key: 'all', label: `🔄 Todos (${ftCounts.mirrorTotal})` },
                        ].map((f) => (
                          <button
                            key={f.key}
                            type="button"
                            onClick={() => setMirrorFilter(f.key)}
                            style={{
                              padding: '8px 14px',
                              borderRadius: '999px',
                              fontSize: '0.82rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              border: mirrorFilter === f.key ? '1.5px solid #ea580c' : '1px solid var(--border-color)',
                              background: mirrorFilter === f.key ? '#ea580c' : 'var(--bg-secondary)',
                              color: mirrorFilter === f.key ? '#fff' : 'var(--text-primary)',
                            }}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        placeholder="🔍 Buscar por FT, nome ou MLB..."
                        value={ftSearch}
                        onChange={(e) => setFtSearch(e.target.value)}
                        style={{ ...inputStyle, width: '300px' }}
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '10px', maxHeight: '540px', overflowY: 'auto', paddingRight: '4px' }}>
                      {filteredFts.map((f) => {
                        const pres = channelPresenceByFt[f.id] || {};
                        const hasMl = (pres.mlIds?.length || 0) > 0;
                        const dir = hasMl ? 'ml_to_shopee' : 'shopee_to_ml';
                        const isCloningThis = cloningBusyId === f.id;
                        return (
                          <div
                            key={f.id}
                            style={{
                              padding: '12px',
                              borderRadius: '11px',
                              border: '1px solid var(--border-color)',
                              background: 'var(--bg-secondary)',
                              display: 'flex',
                              gap: '10px',
                              alignItems: 'center',
                            }}
                          >
                            {pres.thumb ? (
                              <img src={pres.thumb} alt="" style={{ width: '60px', height: '60px', borderRadius: '9px', objectFit: 'cover', background: '#fff', flexShrink: 0, border: '1px solid var(--border-color)' }} />
                            ) : (
                              <div style={{ width: '60px', height: '60px', borderRadius: '9px', background: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>📦</div>
                            )}
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '5px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.76rem', fontWeight: 900, color: '#ea580c' }}>{f.id}</span>
                                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: f.estoque > 0 ? '#059669' : 'var(--text-secondary)' }}>
                                  📦 {f.estoque} un
                                </span>
                              </div>
                              <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.25, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                                {f.name}
                              </div>
                              <button
                                type="button"
                                disabled={Boolean(cloningBusyId)}
                                onClick={() => handleCloneAcrossChannels(f, dir)}
                                style={{
                                  marginTop: '2px',
                                  padding: '6px 10px',
                                  borderRadius: '8px',
                                  border: 'none',
                                  background: dir === 'ml_to_shopee'
                                    ? 'linear-gradient(135deg, #ea580c, #f97316)'
                                    : 'linear-gradient(135deg, #eab308, #ca8a04)',
                                  color: dir === 'ml_to_shopee' ? '#fff' : '#0f172a',
                                  fontWeight: 900,
                                  fontSize: '0.76rem',
                                  cursor: cloningBusyId ? 'wait' : 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '5px',
                                }}
                              >
                                <RefreshCw size={13} className={isCloningThis ? 'spin' : ''} />
                                {isCloningThis
                                  ? 'Clonando fotos e dados...'
                                  : dir === 'ml_to_shopee'
                                  ? 'Clonar ML → Shopee (1 clique)'
                                  : 'Clonar Shopee → ML (1 clique)'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      {filteredFts.length === 0 && (
                        <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                          ✅ Nenhum produto pendente de espelhamento neste filtro!
                        </div>
                      )}
                    </div>
                  </>
                ) : editorMode === 'edit' ? (
                  <>
                    <span>🟡 ML: <strong>{liveMlItems.length}</strong></span>
                    <span>• 🟠 Shopee: <strong>{liveShopeeItems.length}</strong></span>
                    <span>• 🌐 Site: <strong>Sim</strong></span>
                    <span>• 🖼️ {finalPhotos.length} foto(s) na galeria</span>
                  </>
                ) : (
                  <>
                    {ftForm.medidaSemCaixa ? `📐 ${ftForm.medidaSemCaixa} • ` : ''}
                    {ftForm.material} • Estoque: {pricingForm.stockQty} un • {finalPhotos.length || sourcePhotos.length} foto(s)
                  </>
                )}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            {editorMode === 'edit' && step !== 5 && (
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => goToStep(5)}
                style={{ background: '#059669', borderColor: '#059669', fontWeight: 800 }}
              >
                🚀 Ir p/ Aplicar Alterações →
              </button>
            )}
            <button type="button" className="btn-outline btn-sm" onClick={() => setStep(1)}>
              {editorMode === 'edit' ? 'Trocar Anúncio' : 'Trocar FT'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          Carregando FTs, preços de canais e categorias da loja...
        </div>
      ) : (
        <>
          {/* ==============================================================
              PASSO 1: ESCOLHER FT EXISTENTE OU CRIAR DO ZERO
          ============================================================== */}
          {step === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {editorMode === 'mirror' ? (
                  <>
                    <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(234,88,12,0.08)', border: '1px solid rgba(234,88,12,0.3)', fontSize: '0.82rem', color: '#9a3412', fontWeight: 700 }}>
                      🚀 <strong>Espelhamento em 1 clique:</strong> Escolha um produto anunciado em apenas 1 marketplace. O sistema puxa automaticamente <strong>fotos, título, descrição, variações, medidas e calcula o preço com 30% de margem</strong> para publicar direto pela API no outro canal!
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {[
                          { key: 'ml_to_shopee', label: `🟡 Só no ML → Clonar p/ Shopee (${ftCounts.onlyMl})` },
                          { key: 'shopee_to_ml', label: `🟠 Só na Shopee → Clonar p/ ML (${ftCounts.onlyShopee})` },
                          { key: 'all', label: `🔄 Todos (${ftCounts.mirrorTotal})` },
                        ].map((f) => (
                          <button
                            key={f.key}
                            type="button"
                            onClick={() => setMirrorFilter(f.key)}
                            style={{
                              padding: '8px 14px',
                              borderRadius: '999px',
                              fontSize: '0.82rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              border: mirrorFilter === f.key ? '1.5px solid #ea580c' : '1px solid var(--border-color)',
                              background: mirrorFilter === f.key ? '#ea580c' : 'var(--bg-secondary)',
                              color: mirrorFilter === f.key ? '#fff' : 'var(--text-primary)',
                            }}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        placeholder="🔍 Buscar por FT, nome ou MLB..."
                        value={ftSearch}
                        onChange={(e) => setFtSearch(e.target.value)}
                        style={{ ...inputStyle, width: '300px' }}
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '10px', maxHeight: '540px', overflowY: 'auto', paddingRight: '4px' }}>
                      {filteredFts.map((f) => {
                        const pres = channelPresenceByFt[f.id] || {};
                        const hasMl = (pres.mlIds?.length || 0) > 0;
                        const dir = hasMl ? 'ml_to_shopee' : 'shopee_to_ml';
                        const isCloningThis = cloningBusyId === f.id;
                        return (
                          <div
                            key={f.id}
                            style={{
                              padding: '12px',
                              borderRadius: '11px',
                              border: '1px solid var(--border-color)',
                              background: 'var(--bg-secondary)',
                              display: 'flex',
                              gap: '10px',
                              alignItems: 'center',
                            }}
                          >
                            {pres.thumb ? (
                              <img src={pres.thumb} alt="" style={{ width: '60px', height: '60px', borderRadius: '9px', objectFit: 'cover', background: '#fff', flexShrink: 0, border: '1px solid var(--border-color)' }} />
                            ) : (
                              <div style={{ width: '60px', height: '60px', borderRadius: '9px', background: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>📦</div>
                            )}
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '5px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.76rem', fontWeight: 900, color: '#ea580c' }}>{f.id}</span>
                                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: f.estoque > 0 ? '#059669' : 'var(--text-secondary)' }}>
                                  📦 {f.estoque} un
                                </span>
                              </div>
                              <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.25, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                                {f.name}
                              </div>
                              <button
                                type="button"
                                disabled={Boolean(cloningBusyId)}
                                onClick={() => handleCloneAcrossChannels(f, dir)}
                                style={{
                                  marginTop: '2px',
                                  padding: '6px 10px',
                                  borderRadius: '8px',
                                  border: 'none',
                                  background: dir === 'ml_to_shopee'
                                    ? 'linear-gradient(135deg, #ea580c, #f97316)'
                                    : 'linear-gradient(135deg, #eab308, #ca8a04)',
                                  color: dir === 'ml_to_shopee' ? '#fff' : '#0f172a',
                                  fontWeight: 900,
                                  fontSize: '0.76rem',
                                  cursor: cloningBusyId ? 'wait' : 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '5px',
                                }}
                              >
                                <RefreshCw size={13} className={isCloningThis ? 'spin' : ''} />
                                {isCloningThis
                                  ? 'Clonando fotos e dados...'
                                  : dir === 'ml_to_shopee'
                                  ? 'Clonar ML → Shopee (1 clique)'
                                  : 'Clonar Shopee → ML (1 clique)'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      {filteredFts.length === 0 && (
                        <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                          ✅ Nenhum produto pendente de espelhamento neste filtro!
                        </div>
                      )}
                    </div>
                  </>
                ) : editorMode === 'edit' ? (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {[
                          { key: 'announced', label: `⭐ Todos com Anúncio (${ftCounts.announced})` },
                          { key: 'ml', label: `🟡 Mercado Livre (${ftCounts.withMl})` },
                          { key: 'shopee', label: `🟠 Shopee (${ftCounts.withShopee})` },
                          { key: 'site', label: `🌐 Site Oficial (${ftCounts.withSite})` },
                        ].map((f) => (
                          <button
                            key={f.key}
                            type="button"
                            onClick={() => setEditChannelFilter(f.key)}
                            style={{
                              padding: '8px 14px',
                              borderRadius: '999px',
                              fontSize: '0.82rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              border: editChannelFilter === f.key ? '1.5px solid #059669' : '1px solid var(--border-color)',
                              background: editChannelFilter === f.key ? '#059669' : 'var(--bg-secondary)',
                              color: editChannelFilter === f.key ? '#fff' : 'var(--text-primary)',
                            }}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        placeholder="🔍 Buscar por FT, nome ou código MLB / Shopee..."
                        value={ftSearch}
                        onChange={(e) => setFtSearch(e.target.value)}
                        style={{ ...inputStyle, width: '320px' }}
                      />
                    </div>

                    {loadingLiveListings && (
                      <div style={{ padding: '1rem', borderRadius: '11px', background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.35)', color: '#047857', fontWeight: 800, textAlign: 'center' }}>
                        ⏳ Buscando fotos, títulos e descrições ao vivo do Mercado Livre, Shopee e Site...
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '10px', maxHeight: '520px', overflowY: 'auto', paddingRight: '4px' }}>
                      {filteredFts.map((f) => {
                        const pres = channelPresenceByFt[f.id] || {};
                        const isSel = selectedFtId === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            disabled={loadingLiveListings}
                            onClick={() => handleLoadLiveListingsForEdit(f)}
                            style={{
                              padding: '11px',
                              borderRadius: '11px',
                              border: isSel ? '2px solid #059669' : '1px solid var(--border-color)',
                              background: isSel ? 'rgba(16,185,129,0.09)' : 'var(--bg-secondary)',
                              cursor: loadingLiveListings ? 'wait' : 'pointer',
                              textAlign: 'left',
                              display: 'flex',
                              gap: '10px',
                              alignItems: 'center',
                            }}
                          >
                            {pres.thumb ? (
                              <img src={pres.thumb} alt="" style={{ width: '58px', height: '58px', borderRadius: '9px', objectFit: 'cover', background: '#fff', flexShrink: 0, border: '1px solid var(--border-color)' }} />
                            ) : (
                              <div style={{ width: '58px', height: '58px', borderRadius: '9px', background: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>📦</div>
                            )}
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.76rem', fontWeight: 900, color: '#059669' }}>{f.id}</span>
                                <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#7c3aed' }}>✏️ Editar →</span>
                              </div>
                              <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.25, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                                {f.name}
                              </div>
                              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                {(pres.mlIds?.length || 0) > 0 && (
                                  <span style={{ fontSize: '0.67rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(234,179,8,0.22)', color: '#a16207', fontWeight: 800 }}>
                                    🟡 ML ({pres.mlIds.length})
                                  </span>
                                )}
                                {(pres.shopeeIds?.length || 0) > 0 && (
                                  <span style={{ fontSize: '0.67rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(234,88,12,0.16)', color: '#c2410c', fontWeight: 800 }}>
                                    🟠 Shopee ({pres.shopeeIds.length})
                                  </span>
                                )}
                                {pres.site && (
                                  <span style={{ fontSize: '0.67rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(16,185,129,0.15)', color: '#059669', fontWeight: 800 }}>
                                    🌐 Site
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {[
                          { key: 'unannounced', label: `📌 Ainda não anunciadas (${ftCounts.unannounced})` },
                          { key: 'no_site', label: `🌐 Faltam no Site (${ftCounts.noSite})` },
                          { key: 'all', label: `📋 Todas as FTs (${ftCounts.total})` },
                        ].map((f) => (
                          <button
                            key={f.key}
                            type="button"
                            onClick={() => setFtFilter(f.key)}
                            style={{
                              padding: '8px 14px',
                              borderRadius: '999px',
                              fontSize: '0.82rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              border: ftFilter === f.key ? '1.5px solid #7c3aed' : '1px solid var(--border-color)',
                              background: ftFilter === f.key ? '#7c3aed' : 'var(--bg-secondary)',
                              color: ftFilter === f.key ? '#fff' : 'var(--text-primary)',
                            }}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <input
                          type="text"
                          placeholder="🔍 Buscar por FT ou nome..."
                          value={ftSearch}
                          onChange={(e) => setFtSearch(e.target.value)}
                          style={{ ...inputStyle, width: '280px' }}
                        />
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={handleStartNewFtFromZero}
                          style={{ background: 'linear-gradient(135deg, #059669, #10b981)', border: 'none', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                        >
                          <Plus size={16} /> Criar Nova FT do Zero
                        </button>
                      </div>
                    </div>

                    {/* Grade de FTs */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '10px', maxHeight: '320px', overflowY: 'auto', paddingRight: '4px' }}>
                      {filteredFts.map((f) => {
                        const pres = channelPresenceByFt[f.id] || {};
                        const isSel = selectedFtId === f.id && !creatingNewFt;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => hydrateFromFt(f)}
                            style={{
                              padding: '12px',
                              borderRadius: '11px',
                              border: isSel ? '2px solid #7c3aed' : '1px solid var(--border-color)',
                              background: isSel ? 'rgba(124,58,237,0.10)' : 'var(--bg-secondary)',
                              cursor: 'pointer',
                              textAlign: 'left',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '5px',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                              <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#7c3aed' }}>{f.id}</span>
                              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: f.estoque > 0 ? '#059669' : 'var(--text-secondary)' }}>
                                📦 {f.estoque} un
                              </span>
                            </div>
                            <div style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.25 }}>
                              {f.name}
                            </div>
                            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '2px' }}>
                              <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', background: pres.site ? 'rgba(16,185,129,0.15)' : 'var(--bg-primary)', color: pres.site ? '#059669' : 'var(--text-muted)', fontWeight: 700 }}>
                                {pres.site ? '✅ Site' : '— Site'}
                              </span>
                              <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', background: pres.ml ? 'rgba(234,179,8,0.2)' : 'var(--bg-primary)', color: pres.ml ? '#a16207' : 'var(--text-muted)', fontWeight: 700 }}>
                                {pres.ml ? '✅ ML' : '— ML'}
                              </span>
                              <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', background: pres.shopee ? 'rgba(234,88,12,0.15)' : 'var(--bg-primary)', color: pres.shopee ? '#c2410c' : 'var(--text-muted)', fontWeight: 700 }}>
                                {pres.shopee ? '✅ Shopee' : '— Shopee'}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              {/* Formulário Técnico da FT Selecionada ou Nova FT (apenas no modo Criar Novo) */}
              {editorMode === 'create' && (selectedFtId || creatingNewFt) && (
                <div className="card" style={{ padding: '1.35rem', border: '1.5px solid rgba(124,58,237,0.32)', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                  <h3 style={{ margin: 0, fontSize: '1.08rem' }}>
                    {creatingNewFt ? `✨ Nova Ficha Técnica (${ftForm.indiceFt})` : `📦 Dados Técnicos de ${ftForm.indiceFt}`}
                  </h3>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                    <div style={{ gridColumn: 'span 2' }}>
                      <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Nome da Peça *</label>
                      <input type="text" value={ftForm.nomePeca} onChange={(e) => setFtForm((p) => ({ ...p, nomePeca: e.target.value }))} placeholder="Ex.: Organizador de Mesa Geométrico 3D" style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Material</label>
                      <input type="text" value={ftForm.material} onChange={(e) => setFtForm((p) => ({ ...p, material: e.target.value }))} placeholder="PLA Premium" style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>📐 Medidas da Peça (sem caixa)</label>
                      <input type="text" value={ftForm.medidaSemCaixa} onChange={(e) => setFtForm((p) => ({ ...p, medidaSemCaixa: e.target.value }))} placeholder="Ex.: 12 x 8 x 10 cm" style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>📦 Medidas Embalado (C×L×A cm)</label>
                      <input type="text" value={ftForm.medidaComCaixa} onChange={(e) => setFtForm((p) => ({ ...p, medidaComCaixa: e.target.value }))} placeholder="Ex.: 16 x 12 x 12 cm" style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>⚖️ Peso Embalado (g)</label>
                      <input type="text" value={ftForm.pesoComCaixa} onChange={(e) => setFtForm((p) => ({ ...p, pesoComCaixa: e.target.value }))} placeholder="Ex.: 180" style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>🔢 Qtd na Mesa (un)</label>
                      <input type="number" min="1" value={ftForm.quantidade} onChange={(e) => setFtForm((p) => ({ ...p, quantidade: e.target.value }))} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                        Peso Filamento {unitMetrics.plateQty > 1 ? `Mesa (${unitMetrics.plateQty} un)` : '(g)'}
                      </label>
                      <input type="text" value={ftForm.pesoGramas} onChange={(e) => setFtForm((p) => ({ ...p, pesoGramas: e.target.value }))} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                        Tempo Impressão {unitMetrics.plateQty > 1 ? `Mesa (${unitMetrics.plateQty} un)` : '(HH:MM)'}
                      </label>
                      <input type="text" value={ftForm.tempoImpressao} onChange={(e) => setFtForm((p) => ({ ...p, tempoImpressao: e.target.value }))} placeholder="02:30" style={inputStyle} />
                    </div>
                    {unitMetrics.plateQty > 1 && (
                      <div style={{ gridColumn: '1 / -1', padding: '8px 12px', borderRadius: '10px', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.35)', color: '#047857', fontSize: '0.82rem', fontWeight: 800 }}>
                        ⚖️ Mesa fatiada com {unitMetrics.plateQty} peças — cálculo unitário automático aplicado em todo o anúncio (Medidas, Descrição e Frete): <strong>~{unitMetrics.unitWeightGrams} g/peça</strong>{unitMetrics.unitTimeStr ? ` • ${unitMetrics.unitTimeStr}/peça` : ''}!
                      </div>
                    )}
                    <div>
                      <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Estoque Inicial (un)</label>
                      <input type="number" min="0" value={ftForm.estoqueInicial} onChange={(e) => setFtForm((p) => ({ ...p, estoqueInicial: e.target.value }))} style={inputStyle} />
                    </div>
                    <div style={{ gridColumn: 'span 2' }}>
                      <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>🎨 Cores / Variações (opcional — separe por vírgula)</label>
                      <input type="text" value={ftForm.coresText} onChange={(e) => setFtForm((p) => ({ ...p, coresText: e.target.value }))} placeholder="Ex.: Preto, Branco, Rosa (deixe vazio se cor única)" style={inputStyle} />
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={savingFt}
                      onClick={handleSaveFtAndContinue}
                      style={{ background: 'linear-gradient(135deg, #7c3aed, #2563eb)', border: 'none', padding: '0.85rem 1.8rem', fontSize: '0.96rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                    >
                      {savingFt ? 'Salvando FT...' : <>Salvar Dados &amp; Ir p/ Fotos IA <ChevronRight size={18} /></>}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==============================================================
              PASSO 2: ESTÚDIO DE FOTOS DE MARKETPLACE (IA PAGA + INFOGRÁFICO)
          ============================================================== */}
          {step === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Upload / Escolha da Foto Real do Celular */}
              <div className="card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.08rem' }}>1. Suba Foto(s) Real da Peça (mesmo do celular!)</h3>
                    <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                      A IA usa sua foto real como referência para criar fotos de estúdio <strong>1200×1200</strong> preservando 100% do produto.
                    </p>
                  </div>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 18px',
                      borderRadius: '10px',
                      background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
                      color: '#fff',
                      fontWeight: 800,
                      fontSize: '0.88rem',
                      cursor: 'pointer',
                    }}
                  >
                    <UploadCloud size={18} /> Enviar Fotos do Celular / PC
                    <input type="file" accept="image/*" multiple onChange={(e) => { handleAddLocalPhotos(e.target.files); e.target.value = ''; }} style={{ display: 'none' }} />
                  </label>
                </div>

                {availableColorNames.length >= 2 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', padding: '9px 12px', borderRadius: '10px', background: 'rgba(124,58,237,0.06)', border: '1px solid rgba(124,58,237,0.25)' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#5b21b6' }}>🎨 Qual variação de cor está na foto base acima?</span>
                    {availableColorNames.map((cName) => {
                      const active = basePhotoColor.toLowerCase() === cName.toLowerCase();
                      return (
                        <button
                          key={cName}
                          type="button"
                          onClick={() => setBasePhotoColor(cName)}
                          style={{
                            padding: '4px 11px',
                            borderRadius: '99px',
                            fontSize: '0.76rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            border: active ? '2px solid #7c3aed' : '1px solid var(--border-color)',
                            background: active ? '#7c3aed' : 'var(--bg-primary)',
                            color: active ? '#fff' : 'var(--text-primary)',
                          }}
                        >
                          {active ? '✓ ' : ''}{cName}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setBasePhotoColor('')}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '99px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: !basePhotoColor ? '2px solid #475569' : '1px solid var(--border-color)',
                        background: !basePhotoColor ? '#475569' : 'var(--bg-primary)',
                        color: !basePhotoColor ? '#fff' : 'var(--text-secondary)',
                      }}
                    >
                      Geral / Todas
                    </button>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                      (Gere primeiro esta cor; depois clone as mesmas fotos para a próxima cor logo abaixo!)
                    </span>
                  </div>
                )}

                {sourcePhotos.length === 0 ? (
                  <div style={{ padding: '2rem', borderRadius: '12px', border: '2px dashed var(--border-color)', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                    📷 Nenhuma foto carregada ainda — clique no botão acima para subir 1 ou mais fotos reais de <strong>{ftForm.nomePeca}</strong>!
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                      Clique na melhor foto real para servir de base principal à IA ({sourcePhotos.length} carregadas):
                    </div>
                    <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                      {sourcePhotos.map((sp, idx) => {
                        const isSel = selectedSourceIdx === idx;
                        return (
                          <div key={sp.id} style={{ position: 'relative' }}>
                            <button
                              type="button"
                              onClick={() => setSelectedSourceIdx(idx)}
                              style={{
                                padding: 0,
                                width: '104px',
                                height: '104px',
                                borderRadius: '12px',
                                overflow: 'hidden',
                                border: isSel ? '3px solid #7c3aed' : '2px solid var(--border-color)',
                                cursor: 'pointer',
                                background: '#fff',
                              }}
                            >
                              <img src={sp.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            </button>
                            {isSel && (
                              <span style={{ position: 'absolute', top: '5px', left: '5px', background: '#7c3aed', color: '#fff', fontSize: '0.68rem', fontWeight: 800, padding: '2px 6px', borderRadius: '6px' }}>
                                Base IA
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setSourcePhotos((p) => p.filter((_, i) => i !== idx))}
                              style={{ position: 'absolute', top: '5px', right: '5px', width: '22px', height: '22px', borderRadius: '50%', border: 'none', background: 'rgba(15,23,42,0.75)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                              title="Remover foto"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Configurar Fotos Pagas por IA (Nano Banana) + Infográfico Grátis */}
              <div className="card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.08rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Sparkles size={20} color="#ec4899" /> 2. Gerar Kit de Fotos Profissionais com IA (Nano Banana • 1200×1200)
                  </h3>
                  <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    Usa o <strong>mesmo motor de IA de alta qualidade do Instagram</strong>, mas no formato quadrado oficial de Marketplace e sem textos proibidos!
                  </p>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '14px' }}>
                  {AI_PHOTO_SLOTS.map((slot) => {
                    const checked = Boolean(enabledAiSlots[slot.key]);
                    const sug = sceneSuggestions[slot.key];
                    const hasSug = Array.isArray(sug?.ideas) && sug.ideas.length > 0;
                    return (
                      <div
                        key={slot.key}
                        style={{
                          padding: '1rem',
                          borderRadius: '14px',
                          border: checked ? '2px solid rgba(124,58,237,0.45)' : '1px solid var(--border-color)',
                          background: checked ? 'rgba(124,58,237,0.05)' : 'var(--bg-secondary)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => setEnabledAiSlots((p) => ({ ...p, [slot.key]: e.target.checked }))}
                            style={{ width: '19px', height: '19px', accentColor: '#7c3aed', marginTop: '2px' }}
                          />
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: '0.9rem' }}>{slot.label}</strong>
                              <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '999px', background: 'rgba(124,58,237,0.14)', color: '#7c3aed', fontWeight: 800 }}>
                                {slot.badge}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '3px' }}>{slot.desc}</div>
                          </div>
                        </label>

                        {checked && slot.hasCustomScene && (
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '5px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Cena desejada (opcional):</span>
                              <div style={{ display: 'flex', gap: '5px' }}>
                                <button
                                  type="button"
                                  className="btn-outline btn-sm"
                                  disabled={sug?.loading}
                                  onClick={() => handleCyclePhotoScene(slot.key, false)}
                                  style={{ padding: '3px 9px', fontSize: '0.74rem', fontWeight: 800, borderColor: '#7c3aed', color: '#7c3aed' }}
                                >
                                  {sug?.loading ? '⏳ Sugerindo...' : hasSug ? `🔄 Trocar sugestão (${(sug.cursor || 0) + 1}/${sug.ideas.length})` : '✨ Sugerir cena IA'}
                                </button>
                                {hasSug && (
                                  <button type="button" className="btn-outline btn-sm" onClick={() => handleCyclePhotoScene(slot.key, true)} style={{ padding: '3px 7px', fontSize: '0.71rem' }}>
                                    ✨ +5
                                  </button>
                                )}
                              </div>
                            </div>
                            <textarea
                              rows={2}
                              value={aiSlotPrompts[slot.key] || ''}
                              onChange={(e) => setAiSlotPrompts((p) => ({ ...p, [slot.key]: e.target.value }))}
                              placeholder="Deixe vazio para a IA criar automaticamente ou clique em ✨ Sugerir cena IA..."
                              style={{ ...inputStyle, fontSize: '0.84rem', fontFamily: 'inherit', resize: 'vertical' }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Bloco Foto Técnica Minimalista de Medidas (linhas finas + losangos + Logo A&M 3D + detalhes) */}
                <div style={{ padding: '12px 14px', borderRadius: '12px', background: 'rgba(16,185,129,0.07)', border: '1.5px solid rgba(16,185,129,0.35)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '0.88rem', fontWeight: 800 }}>
                      <input type="checkbox" checked={includeInfographic} onChange={(e) => setIncludeInfographic(e.target.checked)} style={{ width: '18px', height: '18px', accentColor: '#059669' }} />
                      <span>📐 Incluir Foto Técnica de Medidas (estilo limpo c/ linhas finas, losangos e Logo A&amp;M 3D — 100% Grátis!)</span>
                    </label>
                    {includeInfographic && (
                      <button
                        type="button"
                        className="btn-outline btn-sm"
                        disabled={generatingDimOnly || (sourcePhotos.length === 0 && finalPhotos.length === 0)}
                        onClick={handleGenerateDimensionsPhotoOnly}
                        style={{ borderColor: '#059669', color: '#047857', fontWeight: 800, background: '#ecfdf5' }}
                      >
                        {generatingDimOnly ? '⏳ Gerando...' : '⚡ Gerar / Atualizar só Medidas'}
                      </button>
                    )}
                  </div>

                  {includeInfographic && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '6px', borderTop: '1px dashed rgba(16,185,129,0.35)' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px', alignItems: 'end' }}>
                        <div>
                          <label style={{ fontSize: '0.73rem', fontWeight: 800, color: 'var(--text-secondary)', display: 'block', marginBottom: '3px' }}>↔️ Largura (embaixo, cm)</label>
                          <input
                            type="text"
                            placeholder="Ex: 22"
                            value={dimPhotoOpts.larguraCm}
                            onChange={(e) => setDimPhotoOpts((p) => ({ ...p, larguraCm: e.target.value }))}
                            style={{ ...inputStyle, padding: '0.42rem 0.65rem', fontSize: '0.84rem', fontWeight: 700 }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.73rem', fontWeight: 800, color: 'var(--text-secondary)', display: 'block', marginBottom: '3px' }}>↕️ Altura (direita, cm)</label>
                          <input
                            type="text"
                            placeholder="Ex: 25"
                            value={dimPhotoOpts.alturaCm}
                            onChange={(e) => setDimPhotoOpts((p) => ({ ...p, alturaCm: e.target.value }))}
                            style={{ ...inputStyle, padding: '0.42rem 0.65rem', fontSize: '0.84rem', fontWeight: 700 }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.73rem', fontWeight: 800, color: 'var(--text-secondary)', display: 'block', marginBottom: '3px' }}>📦 Profundidade (rodapé, cm)</label>
                          <input
                            type="text"
                            placeholder="Opcional (ex: 6)"
                            value={dimPhotoOpts.profundidadeCm}
                            onChange={(e) => setDimPhotoOpts((p) => ({ ...p, profundidadeCm: e.target.value }))}
                            style={{ ...inputStyle, padding: '0.42rem 0.65rem', fontSize: '0.84rem' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.73rem', fontWeight: 800, color: 'var(--text-secondary)', display: 'block', marginBottom: '3px' }}>✨ Detalhe extra (opcional)</label>
                          <input
                            type="text"
                            placeholder="Ex: Articulado / Com espelho"
                            value={dimPhotoOpts.extraDetail}
                            onChange={(e) => setDimPhotoOpts((p) => ({ ...p, extraDetail: e.target.value }))}
                            style={{ ...inputStyle, padding: '0.42rem 0.65rem', fontSize: '0.82rem' }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', alignItems: 'center', fontSize: '0.78rem', fontWeight: 700 }}>
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          onClick={() => setDimPhotoOpts((p) => ({ ...p, larguraCm: p.alturaCm, alturaCm: p.larguraCm }))}
                          style={{ padding: '3px 9px', fontSize: '0.74rem' }}
                          title="Troca Largura com Altura"
                        >
                          ⇄ Inverter Largura / Altura
                        </button>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={dimPhotoOpts.showLogo}
                            onChange={(e) => setDimPhotoOpts((p) => ({ ...p, showLogo: e.target.checked }))}
                          />
                          🏷️ Incluir Logo A&amp;M 3D
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={dimPhotoOpts.showDetailsFooter}
                            onChange={(e) => setDimPhotoOpts((p) => ({ ...p, showDetailsFooter: e.target.checked }))}
                          />
                          📋 Rodapé discreto (Material / Peso / Profundidade)
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <button type="button" className="btn-outline" onClick={handleUseOriginalPhotosDirectly} disabled={sourcePhotos.length === 0}>
                    📷 Usar só minhas fotos reais sem IA
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={generatingPhotos || sourcePhotos.length === 0}
                    onClick={handleGenerateMarketplacePhotos}
                    style={{ background: 'linear-gradient(135deg, #6366f1, #a855f7, #ec4899)', border: 'none', padding: '0.85rem 1.6rem', fontSize: '0.95rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                  >
                    <Sparkles size={18} />
                    {generatingPhotos ? generatingPhotoStatus || 'Gerando fotos com IA...' : '✨ Gerar Kit de Fotos Profissionais'}
                  </button>
                </div>
              </div>

              {/* Galeria Grande das Fotos Prontas para o Anúncio */}
              {finalPhotos.length > 0 && (
                <div className="card" style={{ padding: '1.35rem', border: '1.5px solid rgba(16,185,129,0.35)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '1rem' }}>
                    <h3 style={{ margin: 0, fontSize: '1.08rem' }}>
                      ✅ Fotos Prontas do Anúncio ({finalPhotos.length} • 1200×1200) — A #1 será a Capa!
                    </h3>
                    <button type="button" className="btn-outline btn-sm" onClick={handleDownloadAllPhotos}>
                      <Download size={14} /> Baixar Todas
                    </button>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: '16px' }}>
                    {finalPhotos.map((ph, idx) => (
                      <div key={ph.id} style={{ padding: '10px', borderRadius: '12px', background: 'var(--bg-secondary)', border: idx === 0 ? '2px solid #059669' : '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div style={{ position: 'relative', cursor: 'zoom-in', borderRadius: '8px', overflow: 'hidden' }} onClick={() => setLightbox({ url: ph.dataUrl, label: ph.label })}>
                          <img src={ph.dataUrl} alt={ph.label} style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', display: 'block', background: '#fff' }} />
                          <span style={{ position: 'absolute', top: '8px', left: '8px', padding: '3px 9px', borderRadius: '999px', background: idx === 0 ? '#059669' : 'rgba(15,23,42,0.78)', color: '#fff', fontSize: '0.73rem', fontWeight: 800 }}>
                            {idx === 0 ? '⭐ #1 CAPA' : `#${idx + 1}`}
                          </span>
                          <span
                            style={{
                              position: 'absolute',
                              top: '8px',
                              right: '8px',
                              padding: '3px 8px',
                              borderRadius: '999px',
                              background: ph.isExistingLive ? 'rgba(37,99,235,0.88)' : ph.mode === 'infographic' ? 'rgba(5,150,105,0.88)' : 'rgba(124,58,237,0.9)',
                              color: '#fff',
                              fontSize: '0.68rem',
                              fontWeight: 800,
                            }}
                          >
                            {ph.isExistingLive ? `📌 No ar (${ph.liveOrigin || 'Atual'})` : ph.mode === 'infographic' ? '📐 Medidas' : '✨ Nova IA'}
                          </span>
                          <span style={{ position: 'absolute', bottom: '8px', right: '8px', padding: '3px 8px', borderRadius: '6px', background: 'rgba(15,23,42,0.75)', color: '#fff', fontSize: '0.72rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <ZoomIn size={12} /> Ampliar
                          </span>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>{ph.label}</div>
                          {availableColorNames.length >= 2 && (
                            <select
                              title="Vincular esta foto a uma variação de cor"
                              value={ph.variantColor || ''}
                              onChange={(e) => {
                                const nextCol = e.target.value;
                                setFinalPhotos((prev) =>
                                  prev.map((item) => (item.id === ph.id ? { ...item, variantColor: nextCol } : item))
                                );
                              }}
                              style={{
                                padding: '2px 6px',
                                borderRadius: '99px',
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                border: ph.variantColor ? '1px solid #7c3aed' : '1px solid var(--border-color)',
                                background: ph.variantColor ? 'rgba(124,58,237,0.12)' : 'var(--bg-primary)',
                                color: ph.variantColor ? '#6d28d9' : 'var(--text-secondary)',
                                cursor: 'pointer',
                              }}
                            >
                              <option value="">🌐 Todas</option>
                              {availableColorNames.map((cn) => (
                                <option key={cn} value={cn}>🎨 {cn}</option>
                              ))}
                            </select>
                          )}
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <button type="button" className="btn-outline btn-sm" disabled={idx === 0} onClick={() => moveFinalPhoto(idx, -1)} style={{ padding: '4px 8px' }}><ChevronLeft size={14} /></button>
                            <button type="button" className="btn-outline btn-sm" disabled={idx === finalPhotos.length - 1} onClick={() => moveFinalPhoto(idx, 1)} style={{ padding: '4px 8px' }}><ChevronRight size={14} /></button>
                            {idx > 0 && (
                              <button type="button" className="btn-outline btn-sm" onClick={() => makeCoverPhoto(idx)} title="Colocar como #1 Capa" style={{ padding: '4px 7px', fontSize: '0.71rem', fontWeight: 800, color: '#047857', borderColor: 'rgba(16,185,129,0.5)' }}>
                                <Star size={12} /> Capa
                              </button>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            {ph.isExistingLive && (
                              <button
                                type="button"
                                className="btn-outline btn-sm"
                                onClick={() => useFinalPhotoAsAiBase(ph)}
                                title="Usar esta foto atual como referência para a IA gerar uma nova foto de estúdio"
                                style={{ padding: '4px 7px', fontSize: '0.7rem', fontWeight: 800, color: '#7c3aed', borderColor: 'rgba(124,58,237,0.45)' }}
                              >
                                ✨ Base IA
                              </button>
                            )}
                            <button type="button" className="btn-outline btn-sm" onClick={() => (ph.blob ? downloadBlob(ph.blob, `AM3D_${selectedFtId}_foto${idx + 1}.jpg`) : window.open(ph.publicUrl || ph.dataUrl, '_blank'))}><Download size={13} /></button>
                            <button
                              type="button"
                              className="btn-outline btn-sm"
                              onClick={() => {
                                setFinalPhotos((p) => p.filter((x) => x.id !== ph.id));
                                if (editorMode === 'edit') setEditFields((ef) => ({ ...ef, photos: true }));
                              }}
                              style={{ color: '#dc2626' }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        {ph.isAi && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', paddingTop: '6px', borderTop: '1px dashed var(--border-color)' }}>
                            <input
                              type="text"
                              value={refineInputs[ph.id] ?? ph.prompt ?? ''}
                              onChange={(e) => setRefineInputs((p) => ({ ...p, [ph.id]: e.target.value }))}
                              placeholder="Ajuste p/ refazer só esta foto..."
                              style={{ ...inputStyle, padding: '0.42rem 0.6rem', fontSize: '0.8rem' }}
                            />
                            <button
                              type="button"
                              className="btn-outline btn-sm"
                              disabled={refiningPhotoId !== null}
                              onClick={() => handleRefineSinglePhoto(ph)}
                              style={{ borderColor: '#7c3aed', color: '#7c3aed', fontWeight: 700 }}
                            >
                              {refiningPhotoId === ph.id ? '⏳ Refazendo...' : '🔄 Refazer só esta foto'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* PASSO 2B: CLONAR MESMO KIT DE FOTOS PARA OUTRA VARIAÇÃO DE COR (IA TROCA SÓ A COR!) */}
              {finalPhotos.filter((p) => p.mode !== 'infographic').length > 0 && (
                <div className="card" style={{ padding: '1.35rem', border: '1.5px solid rgba(124,58,237,0.35)', background: 'rgba(124,58,237,0.03)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#6d28d9', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      🎨 3. Clonar Fotos Iguais para Outra Cor / Variação (IA troca só a cor!)
                    </h3>
                    <p style={{ margin: '3px 0 0', fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                      Já aprovou as fotos da primeira cor? Escolha a nova variação, suba <strong>1 foto real da nova cor</strong> (ex.: Estrela Amarela) e a IA recria exatamente os <strong>mesmos cenários, ângulos e luz</strong> trocando apenas a cor da peça!
                    </p>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px', alignItems: 'start' }}>
                    {/* Nome da Nova Cor + Atalhos das cores da FT */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 800 }}>Nova Cor / Variação:</label>
                      <input
                        type="text"
                        placeholder="Ex.: Amarelo, Azul, Lilás..."
                        value={cloneTargetColor}
                        onChange={(e) => setCloneTargetColor(e.target.value)}
                        style={{ ...inputStyle, fontWeight: 700 }}
                      />
                      {availableColorNames.length > 0 && (
                        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                          {availableColorNames.map((cn) => (
                            <button
                              key={cn}
                              type="button"
                              onClick={() => setCloneTargetColor(cn)}
                              style={{
                                padding: '3px 9px',
                                borderRadius: '99px',
                                fontSize: '0.73rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                                border: cloneTargetColor.toLowerCase() === cn.toLowerCase() ? '1.5px solid #7c3aed' : '1px solid var(--border-color)',
                                background: cloneTargetColor.toLowerCase() === cn.toLowerCase() ? '#7c3aed' : 'var(--bg-primary)',
                                color: cloneTargetColor.toLowerCase() === cn.toLowerCase() ? '#fff' : 'var(--text-primary)',
                              }}
                            >
                              {cn}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Upload da foto real da nova cor */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 800 }}>Foto real da nova cor (recomendado p/ fidelidade 100%):</label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <label
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '8px 14px',
                            borderRadius: '10px',
                            background: '#7c3aed',
                            color: '#fff',
                            fontWeight: 800,
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                          }}
                        >
                          <UploadCloud size={16} /> {cloneRefPhoto ? 'Trocar Foto Real' : 'Subir Foto da Nova Cor'}
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              handleSelectCloneRefFile(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                            style={{ display: 'none' }}
                          />
                        </label>
                        {cloneRefPhoto && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <img
                              src={cloneRefPhoto.url}
                              alt="Nova cor"
                              style={{ width: '54px', height: '54px', borderRadius: '9px', objectFit: 'cover', border: '2px solid #7c3aed' }}
                            />
                            <button
                              type="button"
                              onClick={() => setCloneRefPhoto(null)}
                              style={{ background: 'transparent', border: 'none', color: '#dc2626', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                            >
                              Remover
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Miniaturas clicáveis para escolher quais fotos prontas clonar */}
                  <div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px' }}>
                      Clique nas fotos prontas que deseja clonar para <strong>{cloneTargetColor || 'a nova cor'}</strong>:
                    </div>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      {finalPhotos
                        .filter((p) => p.mode !== 'infographic')
                        .map((ph) => {
                          const isChecked = cloneSelectedIds.includes(ph.id);
                          return (
                            <button
                              key={ph.id}
                              type="button"
                              onClick={() =>
                                setCloneSelectedIds((prev) =>
                                  prev.includes(ph.id) ? prev.filter((id) => id !== ph.id) : [...prev, ph.id]
                                )
                              }
                              style={{
                                position: 'relative',
                                padding: 0,
                                width: '86px',
                                height: '86px',
                                borderRadius: '10px',
                                overflow: 'hidden',
                                border: isChecked ? '3px solid #7c3aed' : '2px solid var(--border-color)',
                                opacity: isChecked ? 1 : 0.55,
                                cursor: 'pointer',
                                background: '#fff',
                              }}
                              title={ph.label}
                            >
                              <img src={ph.publicUrl || ph.dataUrl} alt={ph.label} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              <span
                                style={{
                                  position: 'absolute',
                                  top: '4px',
                                  left: '4px',
                                  width: '20px',
                                  height: '20px',
                                  borderRadius: '50%',
                                  background: isChecked ? '#7c3aed' : 'rgba(15,23,42,0.55)',
                                  color: '#fff',
                                  fontSize: '0.7rem',
                                  fontWeight: 900,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                {isChecked ? '✓' : '+'}
                              </span>
                              {ph.variantColor && (
                                <span style={{ position: 'absolute', bottom: '2px', left: '2px', right: '2px', background: 'rgba(15,23,42,0.75)', color: '#fff', fontSize: '0.62rem', fontWeight: 800, padding: '1px 3px', borderRadius: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {ph.variantColor}
                                </span>
                              )}
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={cloningColorPhotos || (!cloneTargetColor.trim() && !cloneRefPhoto)}
                      onClick={handleClonePhotosForNewColor}
                      style={{ background: 'linear-gradient(135deg, #7c3aed, #ec4899)', border: 'none', padding: '0.75rem 1.4rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                    >
                      <Sparkles size={17} />
                      {cloningColorPhotos
                        ? cloningColorStatus || 'Clonando cenas na nova cor...'
                        : `🎨 Gerar ${cloneSelectedIds.length || ''} Foto(s) Iguais na Cor ${cloneTargetColor || 'Nova'} (IA)`}
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                <button type="button" className="btn-outline" onClick={() => goToStep(1)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <ChevronLeft size={16} /> {editorMode === 'edit' ? 'Voltar: Escolher Anúncio' : 'Voltar: Dados da FT'}
                </button>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  {editorMode === 'edit' && (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => goToStep(5)}
                      style={{ background: 'linear-gradient(135deg, #059669, #10b981)', border: 'none', padding: '0.85rem 1.5rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                    >
                      <Rocket size={17} /> Ir Direto p/ Aplicar Fotos
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => goToStep(3)}
                    style={{ background: 'linear-gradient(135deg, #7c3aed, #2563eb)', border: 'none', padding: '0.85rem 1.8rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                  >
                    {editorMode === 'edit' ? 'Editar Títulos & Descrição (Opcional)' : 'Próximo: Títulos SEO & Descrição IA'} <ChevronRight size={18} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==============================================================
              PASSO 3: TÍTULOS SEO, DESCRIÇÃO & FICHA TÉCNICA COM IA
          ============================================================== */}
          {step === 3 && (
            <div className="card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px' }}>
                <div style={{ flex: 1, minWidth: '280px' }}>
                  <h3 style={{ margin: '0 0 6px', fontSize: '1.1rem' }}>✍️ Títulos SEO, Descrição &amp; Ficha Técnica</h3>
                  <input
                    type="text"
                    value={extraCopyNotes}
                    onChange={(e) => setExtraCopyNotes(e.target.value)}
                    placeholder="💬 Algum destaque especial para a IA citar? (ex.: ideal para presente, encaixa em qualquer mesa...)"
                    style={inputStyle}
                  />
                </div>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={generatingCopy}
                  onClick={handleGenerateListingCopy}
                  style={{ background: 'linear-gradient(135deg, #7c3aed, #ec4899)', border: 'none', padding: '0.78rem 1.4rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                >
                  <Sparkles size={17} />
                  {generatingCopy ? 'IA escrevendo anúncio SEO...' : '✨ Gerar Títulos & Descrição com IA'}
                </button>
              </div>

              {/* Títulos por Canal */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '14px' }}>
                {/* Mercado Livre (<=60) */}
                <div style={{ padding: '1rem', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ fontSize: '0.86rem', fontWeight: 800 }}>🟡 Título Mercado Livre (máx. 60 caracteres)</label>
                    <span style={{ fontSize: '0.76rem', fontWeight: 800, color: copyForm.mlTitle.length > 60 ? '#dc2626' : '#059669' }}>
                      {copyForm.mlTitle.length} / 60
                    </span>
                  </div>
                  <input
                    type="text"
                    maxLength={60}
                    value={copyForm.mlTitle}
                    onChange={(e) => {
                      setCopyForm((p) => ({ ...p, mlTitle: e.target.value }));
                      setMlCategoryQuery(e.target.value);
                      if (editorMode === 'edit') setEditFields((ef) => ({ ...ef, title: true }));
                    }}
                    style={inputStyle}
                  />
                  {editorMode === 'edit' && liveMlItems.length > 0 && liveMlItems.every((it) => !it.canEditTitle) && (
                    <div style={{ fontSize: '0.73rem', color: '#92400e', background: 'rgba(245,158,11,0.12)', padding: '6px 8px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '5px', fontWeight: 700 }}>
                      <Lock size={13} /> Título travado no ML pois o anúncio já possui vendas (Shopee e Site continuam 100% editáveis!).
                    </div>
                  )}
                  {mlTitleOptions.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                      <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', fontWeight: 700 }}>Opções sugeridas pela IA (clique p/ usar):</span>
                      {mlTitleOptions.map((t, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => { setCopyForm((p) => ({ ...p, mlTitle: t })); setMlCategoryQuery(t); }}
                          style={{ padding: '6px 10px', borderRadius: '8px', border: copyForm.mlTitle === t ? '1.5px solid #7c3aed' : '1px solid var(--border-color)', background: 'var(--bg-primary)', textAlign: 'left', fontSize: '0.8rem', cursor: 'pointer', color: 'var(--text-primary)' }}
                        >
                          {t} <span style={{ color: 'var(--text-secondary)' }}>({t.length}ch)</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Shopee (<=120) */}
                <div style={{ padding: '1rem', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ fontSize: '0.86rem', fontWeight: 800 }}>🟠 Título Shopee (máx. 120 caracteres)</label>
                    <span style={{ fontSize: '0.76rem', fontWeight: 800, color: copyForm.shopeeTitle.length > 120 ? '#dc2626' : '#059669' }}>
                      {copyForm.shopeeTitle.length} / 120
                    </span>
                  </div>
                  <input
                    type="text"
                    maxLength={120}
                    value={copyForm.shopeeTitle}
                    onChange={(e) => {
                      setCopyForm((p) => ({ ...p, shopeeTitle: e.target.value }));
                      if (editorMode === 'edit') setEditFields((ef) => ({ ...ef, title: true }));
                    }}
                    style={inputStyle}
                  />
                  {shopeeTitleOptions.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                      <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', fontWeight: 700 }}>Sugestões Shopee (clique p/ usar):</span>
                      {shopeeTitleOptions.map((t, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setCopyForm((p) => ({ ...p, shopeeTitle: t }))}
                          style={{ padding: '6px 10px', borderRadius: '8px', border: copyForm.shopeeTitle === t ? '1.5px solid #ea580c' : '1px solid var(--border-color)', background: 'var(--bg-primary)', textAlign: 'left', fontSize: '0.8rem', cursor: 'pointer', color: 'var(--text-primary)' }}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Site Oficial: Título + Categorias */}
              <div style={{ padding: '1rem', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.86rem', fontWeight: 800, display: 'block', marginBottom: '5px' }}>🌐 Título no Site Oficial (aem3d.com.br)</label>
                  <input type="text" value={copyForm.siteTitle} onChange={(e) => setCopyForm((p) => ({ ...p, siteTitle: e.target.value }))} style={inputStyle} />
                </div>
                {lojaCategorias.length > 0 && (
                  <div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>Categorias no Site:</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
                      {lojaCategorias.map((cat) => {
                        const sel = copyForm.siteCategoryIds.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() =>
                              setCopyForm((p) => ({
                                ...p,
                                siteCategoryIds: sel
                                  ? p.siteCategoryIds.filter((id) => id !== cat.id)
                                  : [...p.siteCategoryIds, cat.id],
                              }))
                            }
                            style={{
                              padding: '5px 12px',
                              borderRadius: '999px',
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              border: sel ? '1.5px solid #7c3aed' : '1px solid var(--border-color)',
                              background: sel ? '#7c3aed' : 'var(--bg-primary)',
                              color: sel ? '#fff' : 'var(--text-primary)',
                            }}
                          >
                            {sel ? '✓ ' : ''}{cat.nome}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Descrição Completa */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '0.88rem', fontWeight: 800 }}>📄 Descrição Completa do Anúncio (texto limpo p/ ML, Shopee e Site)</label>
                  <button type="button" className="btn-outline btn-sm" onClick={() => copyText(copyForm.description, 'desc')}>
                    {copiedFlag === 'desc' ? '✅ Copiada!' : '📋 Copiar Descrição'}
                  </button>
                </div>
                <textarea
                  rows={11}
                  value={copyForm.description}
                  onChange={(e) => {
                    setCopyForm((p) => ({ ...p, description: e.target.value }));
                    if (editorMode === 'edit') setEditFields((ef) => ({ ...ef, description: true }));
                  }}
                  placeholder='Clique em "✨ Gerar Títulos & Descrição com IA" acima para criar a descrição completa...'
                  style={{ ...inputStyle, fontFamily: 'inherit', lineHeight: 1.55, resize: 'vertical', fontSize: '0.92rem' }}
                />
              </div>

              {/* Atributos / Ficha Técnica */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Marca</label>
                  <input type="text" value={copyForm.brand} onChange={(e) => setCopyForm((p) => ({ ...p, brand: e.target.value }))} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Modelo</label>
                  <input type="text" value={copyForm.model} onChange={(e) => setCopyForm((p) => ({ ...p, model: e.target.value }))} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Material</label>
                  <input type="text" value={copyForm.material} onChange={(e) => setCopyForm((p) => ({ ...p, material: e.target.value }))} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Cor Principal</label>
                  <input type="text" value={copyForm.color} onChange={(e) => setCopyForm((p) => ({ ...p, color: e.target.value }))} style={inputStyle} />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', paddingTop: '0.75rem', borderTop: '1px solid var(--border-color)' }}>
                <button type="button" className="btn-outline" onClick={() => goToStep(2)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <ChevronLeft size={16} /> Voltar: Fotos
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => goToStep(editorMode === 'edit' ? 5 : 4)}
                  style={{ background: editorMode === 'edit' ? 'linear-gradient(135deg, #059669, #10b981)' : 'linear-gradient(135deg, #7c3aed, #2563eb)', border: 'none', padding: '0.85rem 1.8rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                >
                  {editorMode === 'edit' ? 'Próximo: Revisar & Aplicar nos Canais' : 'Próximo: Preços & Margem'} <ChevronRight size={18} />
                </button>
              </div>
            </div>
          )}

          {/* ==============================================================
              PASSO 4: PRECIFICAÇÃO INTELIGENTE NOS 3 CANAIS
          ============================================================== */}
          {step === 4 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.1rem' }}>💰 Precificação Inteligente com Travas de Margem</h3>
                    <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                      Custo físico unitário da {selectedFtId}: <strong>{fmtBRL(liveChannelCalc.ml.custoUnitario)}</strong> • Alvo saudável automático: <strong>30% de margem líquida</strong>.
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label style={{ fontSize: '0.84rem', fontWeight: 800 }}>📦 Estoque p/ publicar:</label>
                    <input
                      type="number"
                      min="1"
                      value={pricingForm.stockQty}
                      onChange={(e) => setPricingForm((p) => ({ ...p, stockQty: e.target.value }))}
                      style={{ ...inputStyle, width: '90px', fontWeight: 800, textAlign: 'center' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: '14px' }}>
                  {[
                    { key: 'site', title: '🌐 Site Oficial (aem3d.com.br)', color: '#7c3aed', field: 'sitePrice', calc: liveChannelCalc.site },
                    { key: 'ml', title: '🟡 Mercado Livre', color: '#ca8a04', field: 'mlPrice', baseField: 'mlBasePrice', calc: liveChannelCalc.ml },
                    { key: 'shopee', title: '🟠 Shopee', color: '#ea580c', field: 'shopeePrice', baseField: 'shopeeBasePrice', calc: liveChannelCalc.shopee },
                  ].map((ch) => {
                    const lowMargin = ch.calc.margemAtual < 15;
                    const healthy = ch.calc.margemAtual >= 29.5;
                    const curFees = channelFees[ch.key] || {};
                    const bd = ch.calc.breakdown;
                    const miniInput = {
                      width: '100%',
                      padding: '0.36rem 0.5rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border-color)',
                      background: 'var(--bg-primary)',
                      color: 'var(--text-primary)',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                    };
                    return (
                      <div key={ch.key} style={{ padding: '1.15rem', borderRadius: '14px', background: 'var(--bg-secondary)', border: `1.5px solid ${lowMargin ? '#dc2626' : 'var(--border-color)'}`, display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <h4 style={{ margin: 0, fontSize: '1rem', color: ch.color }}>{ch.title}</h4>

                        {/* Atalhos rápidos de faixa de taxa (ML e Shopee) */}
                        {ch.key === 'ml' && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  setMlListingType('gold_special');
                                  updateChannelFee('ml', { taxaMLPerc: '11.5' }, true);
                                }}
                                style={{
                                  flex: 1,
                                  padding: '4px 8px',
                                  borderRadius: '8px',
                                  fontSize: '0.74rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                  border: parseNumber(curFees.taxaMLPerc) < 15 ? '1.5px solid #ca8a04' : '1px solid var(--border-color)',
                                  background: parseNumber(curFees.taxaMLPerc) < 15 ? 'rgba(234,179,8,0.18)' : 'var(--bg-primary)',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                Clássico (11,5%)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMlListingType('gold_pro');
                                  updateChannelFee('ml', { taxaMLPerc: '16.5' }, true);
                                }}
                                style={{
                                  flex: 1,
                                  padding: '4px 8px',
                                  borderRadius: '8px',
                                  fontSize: '0.74rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                  border: parseNumber(curFees.taxaMLPerc) >= 15 ? '1.5px solid #ca8a04' : '1px solid var(--border-color)',
                                  background: parseNumber(curFees.taxaMLPerc) >= 15 ? 'rgba(234,179,8,0.18)' : 'var(--bg-primary)',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                Premium (16,5%)
                              </button>
                            </div>
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                              {[
                                { label: 'Taxa R$ 6,75', val: '6.75' },
                                { label: 'Envio R$ 8,45', val: '8.45' },
                                { label: 'Envio R$ 13,85', val: '13.85' },
                                { label: '≥R$79 Frete R$ 18,50', val: '18.50' },
                              ].map((preset) => (
                                <button
                                  key={preset.val}
                                  type="button"
                                  onClick={() => updateChannelFee('ml', { taxaFixaEnvio: preset.val }, true)}
                                  style={{
                                    padding: '3px 7px',
                                    borderRadius: '99px',
                                    fontSize: '0.7rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    border: Math.abs(parseNumber(curFees.taxaFixaEnvio) - parseNumber(preset.val)) < 0.05 ? '1.5px solid #ca8a04' : '1px solid var(--border-color)',
                                    background: Math.abs(parseNumber(curFees.taxaFixaEnvio) - parseNumber(preset.val)) < 0.05 ? 'rgba(234,179,8,0.2)' : 'var(--bg-primary)',
                                    color: 'var(--text-primary)',
                                  }}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {ch.key === 'shopee' && (
                          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            {[
                              { label: 'Até R$79 (20% + R$4)', pct: '20', fix: '4' },
                              { label: 'R$80–99 (14% + R$16)', pct: '14', fix: '16' },
                              { label: 'R$100–199 (14% + R$20)', pct: '14', fix: '20' },
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => updateChannelFee('shopee', { taxaMLPerc: preset.pct, taxaFixaEnvio: preset.fix }, true)}
                                style={{
                                  padding: '3px 7px',
                                  borderRadius: '99px',
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  border: parseNumber(curFees.taxaMLPerc) === parseNumber(preset.pct) && parseNumber(curFees.taxaFixaEnvio) === parseNumber(preset.fix) ? '1.5px solid #ea580c' : '1px solid var(--border-color)',
                                  background: parseNumber(curFees.taxaMLPerc) === parseNumber(preset.pct) && parseNumber(curFees.taxaFixaEnvio) === parseNumber(preset.fix) ? 'rgba(234,88,12,0.16)' : 'var(--bg-primary)',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Campos editáveis das taxas do canal */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', padding: '8px', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                          <div>
                            <label style={{ fontSize: '0.67rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '2px' }}>Comissão %</label>
                            <input
                              type="number"
                              step="0.1"
                              value={curFees.taxaMLPerc ?? ''}
                              onChange={(e) => updateChannelFee(ch.key, { taxaMLPerc: e.target.value }, false)}
                              style={miniInput}
                            />
                          </div>
                          <div>
                            <label style={{ fontSize: '0.67rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '2px' }}>
                              {ch.key === 'ml' ? 'Taxa/Envio R$' : 'Taxa Fixa R$'}
                            </label>
                            <input
                              type="number"
                              step="0.25"
                              value={curFees.taxaFixaEnvio ?? ''}
                              onChange={(e) => updateChannelFee(ch.key, { taxaFixaEnvio: e.target.value }, false)}
                              style={miniInput}
                            />
                          </div>
                          <div>
                            <label style={{ fontSize: '0.67rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '2px' }}>Embal. R$</label>
                            <input
                              type="number"
                              step="0.25"
                              value={curFees.custoEmbalagem ?? ''}
                              onChange={(e) => updateChannelFee(ch.key, { custoEmbalagem: e.target.value }, false)}
                              style={miniInput}
                            />
                          </div>
                          <div>
                            <label style={{ fontSize: '0.67rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '2px' }}>NF %</label>
                            <input
                              type="number"
                              step="0.5"
                              value={curFees.impostosNF ?? ''}
                              onChange={(e) => updateChannelFee(ch.key, { impostosNF: e.target.value }, false)}
                              style={miniInput}
                            />
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          <span>🛡️ Piso (15%): <strong>{fmtBRL(ch.calc.piso15)}</strong></span>
                          <span>🟢 Saudável (30%): <strong>{fmtBRL(ch.calc.saudavel30)}</strong></span>
                        </div>

                        <div>
                          <label style={{ fontSize: '0.82rem', fontWeight: 800, display: 'block', marginBottom: '4px' }}>
                            Preço Final de Venda (R$)
                          </label>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <input
                              type="number"
                              step="0.01"
                              value={pricingForm[ch.field]}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPricingForm((p) => {
                                  const next = { ...p, [ch.field]: val };
                                  if (ch.baseField && parseNumber(val) > 0) {
                                    next[ch.baseField] = (parseNumber(val) / 0.7).toFixed(2);
                                  }
                                  return next;
                                });
                              }}
                              style={{ ...inputStyle, fontWeight: 800, fontSize: '1rem' }}
                            />
                            <button
                              type="button"
                              className="btn-outline btn-sm"
                              onClick={() =>
                                setPricingForm((p) => ({
                                  ...p,
                                  [ch.field]: ch.calc.saudavel30.toFixed(2),
                                  ...(ch.baseField ? { [ch.baseField]: ch.calc.cadastroDe.toFixed(2) } : {}),
                                }))
                              }
                              title="Aplicar preço saudável (30%)"
                            >
                              30%
                            </button>
                          </div>
                        </div>

                        {ch.baseField && (
                          <div>
                            <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px', color: 'var(--text-secondary)' }}>
                              Preço Cadastro "De" (p/ rodar com ~30% OFF)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={pricingForm[ch.baseField]}
                              onChange={(e) => setPricingForm((p) => ({ ...p, [ch.baseField]: e.target.value }))}
                              style={{ ...inputStyle, fontSize: '0.88rem' }}
                            />
                          </div>
                        )}

                        {/* Raio-X transparente das taxas descontadas nesta venda */}
                        <div style={{ padding: '8px 10px', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px dashed var(--border-color)', fontSize: '0.76rem', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                            <span>Peça ({fmtBRL(bd.custoFisico)}) + Embalagem ({fmtBRL(bd.embalagem)})</span>
                            <strong>-{fmtBRL(bd.custoFisico + bd.embalagem)}</strong>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                            <span>Comissão canal ({ch.calc.fees.taxaMLPerc}%)</span>
                            <strong style={{ color: '#dc2626' }}>-{fmtBRL(bd.comissaoVal)}</strong>
                          </div>
                          {bd.taxaFixaVal > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                              <span>{ch.key === 'ml' ? 'Taxa fixa / Envio ML' : 'Taxa fixa canal'}</span>
                              <strong style={{ color: '#dc2626' }}>-{fmtBRL(bd.taxaFixaVal)}</strong>
                            </div>
                          )}
                          {bd.impostoVal > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                              <span>Imposto NF ({ch.calc.fees.impostosNF}%)</span>
                              <strong style={{ color: '#dc2626' }}>-{fmtBRL(bd.impostoVal)}</strong>
                            </div>
                          )}
                          <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-color)', paddingTop: '4px', marginTop: '2px', fontWeight: 800 }}>
                            <span>Total Taxas de Venda ({bd.totalTaxasPerc.toFixed(1)}%)</span>
                            <span style={{ color: '#b91c1c' }}>-{fmtBRL(bd.totalTaxasCanal)}</span>
                          </div>
                        </div>

                        <div
                          style={{
                            padding: '10px 12px',
                            borderRadius: '10px',
                            background: lowMargin ? 'rgba(220,38,38,0.12)' : healthy ? 'rgba(16,185,129,0.12)' : 'rgba(245,158,11,0.12)',
                            color: lowMargin ? '#dc2626' : healthy ? '#059669' : '#b45309',
                            fontWeight: 800,
                            fontSize: '0.86rem',
                            display: 'flex',
                            justifyContent: 'space-between',
                          }}
                        >
                          <span>Margem: {ch.calc.margemAtual.toFixed(1)}%</span>
                          <span>Lucro: {fmtBRL(ch.calc.lucroAtual)}/un</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', paddingTop: '0.75rem', borderTop: '1px solid var(--border-color)' }}>
                  <button type="button" className="btn-outline" onClick={() => goToStep(3)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <ChevronLeft size={16} /> Voltar: Textos SEO
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => goToStep(5)}
                    style={{ background: 'linear-gradient(135deg, #059669, #10b981)', border: 'none', padding: '0.85rem 1.8rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                  >
                    Próximo: Revisar &amp; Publicar <ChevronRight size={18} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==============================================================
              PASSO 5: REVISÃO & PUBLICAÇÃO (MODO CRIAR) OU APLICAR AO VIVO (MODO EDITAR)
          ============================================================== */}
          {step === 5 && editorMode === 'edit' && (
            <ListingEditApplyPanel
              selectedFtId={selectedFtId}
              ftForm={ftForm}
              finalPhotos={finalPhotos}
              copyForm={copyForm}
              liveMlItems={liveMlItems}
              setLiveMlItems={setLiveMlItems}
              liveShopeeItems={liveShopeeItems}
              setLiveShopeeItems={setLiveShopeeItems}
              liveInitialSnapshot={liveInitialSnapshot}
              editTargets={editTargets}
              setEditTargets={setEditTargets}
              editFields={editFields}
              setEditFields={setEditFields}
              mlShield={mlShield}
              onApplyAntiBlockFix={handleApplyAntiBlockFix}
              mlColorVariants={mlColorVariants}
              setMlColorVariants={setMlColorVariants}
              getVariantPhotoIndices={getVariantPhotoIndices}
              setLightbox={setLightbox}
              applyingEdits={applyingEdits}
              editApplyProgress={editApplyProgress}
              editApplyResults={editApplyResults}
              onApplyEdits={handleApplyLiveEdits}
              onBackToStep={goToStep}
              onReloadLive={() => selectedFtObj && handleLoadLiveListingsForEdit(selectedFtObj)}
              loadingLiveListings={loadingLiveListings}
            />
          )}

          {step === 5 && editorMode === 'create' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.25rem', alignItems: 'start' }}>
                {/* CARD 1: SITE OFICIAL (100% AUTOMÁTICO) */}
                <div className="card" style={{ padding: '1.3rem', border: '1.5px solid rgba(124,58,237,0.35)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#7c3aed' }}>🌐 1. Site Oficial (aem3d.com.br)</h3>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    Publicação <strong>100% automática</strong>: sobe todas as fotos 1200×1200 na nuvem, vincula categorias, descrição e preço ({fmtBRL(pricingForm.sitePrice)}).
                  </div>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={publishingSite}
                    onClick={handlePublishToSite}
                    style={{ background: 'linear-gradient(135deg, #7c3aed, #ec4899)', border: 'none', padding: '0.85rem', fontWeight: 800 }}
                  >
                    {publishingSite ? '⏳ Subindo fotos e publicando...' : '🚀 Publicar Agora no Site Oficial'}
                  </button>
                  {sitePublishedUrl && (
                    <a href={sitePublishedUrl} target="_blank" rel="noreferrer" style={{ fontSize: '0.84rem', color: '#059669', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <CheckCircle2 size={16} /> No ar! Ver produto no site <ExternalLink size={14} />
                    </a>
                  )}
                </div>

                {/* CARD 2: MERCADO LIVRE (API OFICIAL — SIMPLES OU FAMÍLIA MULTI-COR!) */}
                <div className="card" style={{ padding: '1.3rem', border: '1.5px solid rgba(234,179,8,0.5)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#a16207' }}>🟡 2. Mercado Livre (API Oficial)</h3>

                  {/* Preditor de Categoria + Selo de Variação de Cor */}
                  <div>
                    <label style={{ fontSize: '0.8rem', fontWeight: 800, display: 'block', marginBottom: '4px' }}>Categoria do Mercado Livre:</label>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <input type="text" value={mlCategoryQuery} onChange={(e) => setMlCategoryQuery(e.target.value)} placeholder="Buscar categoria (ex: figura decorativa, estatueta)..." style={{ ...inputStyle, fontSize: '0.84rem' }} />
                      <button type="button" className="btn-outline btn-sm" disabled={predictingMlCat} onClick={() => handlePredictMlCategory()}>
                        {predictingMlCat ? '...' : <><Search size={14} /> Buscar</>}
                      </button>
                    </div>
                    {mlCategories.length > 0 && (
                      <select
                        value={selectedMlCatId}
                        onChange={(e) => handleSelectMlCategory(e.target.value)}
                        style={{ ...inputStyle, marginTop: '6px', fontSize: '0.82rem', fontWeight: 700 }}
                      >
                        {mlCategories.map((c) => (
                          <option key={c.category_id} value={c.category_id}>
                            {c.allowsColorVariation ? '🎨 [Aceita Cor] ' : '⚠️ [Sem Cor] '}
                            {c.category_id} — {c.category_name} {c.domain_name ? `(${c.domain_name})` : ''}
                          </option>
                        ))}
                      </select>
                    )}
                    {mlCatPath && <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: '4px' }}>📁 {mlCatPath}</div>}

                    {/* Selo claro de compatibilidade com Variação de Cor */}
                    {selectedMlCatId && mlCatAllowsColor !== null && (
                      <div
                        style={{
                          marginTop: '6px',
                          padding: '7px 10px',
                          borderRadius: '9px',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          background: mlCatAllowsColor ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.1)',
                          border: `1px solid ${mlCatAllowsColor ? 'rgba(16,185,129,0.4)' : 'rgba(239,68,68,0.35)'}`,
                          color: mlCatAllowsColor ? '#047857' : '#b91c1c',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px',
                        }}
                      >
                        <span>
                          {loadingMlCatMeta
                            ? '⏳ Verificando regras da categoria...'
                            : mlCatAllowsColor
                            ? '🎨 Categoria ACEITA variação de cor no ML (Família liberada!)'
                            : '⚠️ Esta categoria NÃO permite variação de cor no ML! Se o produto tiver 2+ cores, troque para uma categoria compatível abaixo:'}
                        </span>
                        {!mlCatAllowsColor && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                            {ML_COLOR_CATEGORY_SHORTCUTS.map((sc) => (
                              <button
                                key={sc.id}
                                type="button"
                                onClick={() => handleSelectMlCategory(sc.id)}
                                title={sc.note}
                                style={{
                                  padding: '4px 8px',
                                  borderRadius: '99px',
                                  border: '1px solid rgba(16,185,129,0.55)',
                                  background: '#ecfdf5',
                                  color: '#065f46',
                                  fontSize: '0.71rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                🎨 {sc.id} ({sc.label})
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* BLOCO DE VARIAÇÕES DE COR (MODELO FAMÍLIA USER PRODUCTS ML) */}
                  {(() => {
                    const galleryPhotos = finalPhotos.length > 0
                      ? finalPhotos.map((p, idx) => ({ idx, url: p.publicUrl || p.dataUrl, label: p.label || `Foto ${idx + 1}`, variantColor: p.variantColor || '', mode: p.mode || '' }))
                      : sourcePhotos.map((p, idx) => ({ idx, url: p.url, label: p.label || `Foto ${idx + 1}`, variantColor: '', mode: 'original' }));
                    const activeCount = mlColorVariants.filter((v) => v.enabled !== false && String(v.color || '').trim()).length;

                    return (
                      <div
                        style={{
                          padding: '10px',
                          borderRadius: '11px',
                          background: mlUseColorFamily ? 'rgba(124,58,237,0.07)' : 'var(--bg-secondary)',
                          border: `1.5px solid ${mlUseColorFamily ? 'rgba(124,58,237,0.4)' : 'var(--border-color)'}`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 800, cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={mlUseColorFamily}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setMlUseColorFamily(checked);
                                if (checked && mlColorVariants.length < 2) {
                                  const baseSku = selectedFtId.replace('-', ' ');
                                  const seeded = mlColorVariants.length === 1
                                    ? [
                                        ...mlColorVariants,
                                        { id: `cv_${Date.now()}`, varId: '', color: '', sku: `${baseSku} `, stock: '2', coverPhotoIdx: Math.min(1, Math.max(0, galleryPhotos.length - 1)), selectedPhotoIndices: null, enabled: true },
                                      ]
                                    : [
                                        { id: `cv_${Date.now()}_1`, varId: '', color: copyForm.color || 'Preto', sku: `${baseSku} PRETO`, stock: pricingForm.stockQty || '2', coverPhotoIdx: 0, selectedPhotoIndices: null, enabled: true },
                                        { id: `cv_${Date.now()}_2`, varId: '', color: 'Branco', sku: `${baseSku} BRANCO`, stock: '2', coverPhotoIdx: Math.min(1, Math.max(0, galleryPhotos.length - 1)), selectedPhotoIndices: null, enabled: true },
                                      ];
                                  setMlColorVariants(seeded);
                                }
                              }}
                            />
                            🎨 Publicar com Variações de Cor (Família ML)
                          </label>
                          {mlUseColorFamily && (
                            <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '2px 7px', borderRadius: '99px', background: '#7c3aed', color: '#fff' }}>
                              {activeCount} cor(es)
                            </span>
                          )}
                        </div>

                        {mlUseColorFamily && (
                          <>
                            <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                              Clique nas miniaturas de cada cor para escolher <strong>exatamente quais fotos entram naquela variação</strong> e clique em <strong>⭐ Capa</strong> para definir a foto principal!
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                              {mlColorVariants.map((v, idx) => {
                                const selIndices = getVariantPhotoIndices(v, galleryPhotos);
                                const activeCoverIdx = selIndices.includes(Number(v.coverPhotoIdx))
                                  ? Number(v.coverPhotoIdx)
                                  : (selIndices[0] ?? 0);

                                const togglePhotoForVar = (photoIdx) => {
                                  setMlColorVariants((prev) =>
                                    prev.map((item, i) => {
                                      if (i !== idx) return item;
                                      const cur = getVariantPhotoIndices(item, galleryPhotos);
                                      let next;
                                      if (cur.includes(photoIdx)) {
                                        if (cur.length <= 1) return item; // mantém pelo menos 1 foto
                                        next = cur.filter((x) => x !== photoIdx);
                                      } else {
                                        next = [...cur, photoIdx].sort((a, b) => a - b);
                                      }
                                      const nextCover = next.includes(Number(item.coverPhotoIdx)) ? Number(item.coverPhotoIdx) : next[0];
                                      return { ...item, selectedPhotoIndices: next, coverPhotoIdx: nextCover };
                                    })
                                  );
                                };

                                const setCoverForVar = (photoIdx) => {
                                  setMlColorVariants((prev) =>
                                    prev.map((item, i) => {
                                      if (i !== idx) return item;
                                      const cur = getVariantPhotoIndices(item, galleryPhotos);
                                      const next = cur.includes(photoIdx) ? cur : [photoIdx, ...cur];
                                      return { ...item, selectedPhotoIndices: next, coverPhotoIdx: photoIdx };
                                    })
                                  );
                                };

                                return (
                                  <div
                                    key={v.id || idx}
                                    style={{
                                      padding: '10px',
                                      borderRadius: '10px',
                                      background: 'var(--bg-primary)',
                                      border: '1.5px solid var(--border-color)',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: '8px',
                                    }}
                                  >
                                    {/* Linha 1: Cor + SKU + Estoque + Remover */}
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr 64px 28px', gap: '6px', alignItems: 'center' }}>
                                      <div>
                                        <span style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '2px' }}>Cor</span>
                                        <input
                                          type="text"
                                          placeholder="Ex: Rosa"
                                          value={v.color}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setMlColorVariants((prev) =>
                                              prev.map((item, i) => (i === idx ? { ...item, color: val } : item))
                                            );
                                          }}
                                          style={{ ...inputStyle, padding: '0.35rem 0.5rem', fontSize: '0.8rem', fontWeight: 800 }}
                                        />
                                      </div>
                                      <div>
                                        <span style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '2px' }}>SKU</span>
                                        <input
                                          type="text"
                                          placeholder="SKU"
                                          value={v.sku}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setMlColorVariants((prev) =>
                                              prev.map((item, i) => (i === idx ? { ...item, sku: val } : item))
                                            );
                                          }}
                                          style={{ ...inputStyle, padding: '0.35rem 0.5rem', fontSize: '0.76rem' }}
                                        />
                                      </div>
                                      <div>
                                        <span style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '2px' }}>Estoque</span>
                                        <input
                                          type="number"
                                          min="1"
                                          title="Estoque desta cor"
                                          value={v.stock}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setMlColorVariants((prev) =>
                                              prev.map((item, i) => (i === idx ? { ...item, stock: val } : item))
                                            );
                                          }}
                                          style={{ ...inputStyle, padding: '0.35rem 0.35rem', fontSize: '0.8rem', textAlign: 'center', fontWeight: 800 }}
                                        />
                                      </div>
                                      <button
                                        type="button"
                                        title="Remover cor"
                                        onClick={() =>
                                          setMlColorVariants((prev) => prev.filter((_, i) => i !== idx))
                                        }
                                        style={{ background: 'transparent', border: 'none', color: '#dc2626', cursor: 'pointer', padding: '4px', marginTop: '14px' }}
                                      >
                                        <Trash2 size={15} />
                                      </button>
                                    </div>

                                    {/* Linha 2: Seletor Visual de Miniaturas (ver e escolher quais fotos vão nesta variação!) */}
                                    {galleryPhotos.length > 0 && (
                                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', paddingTop: '4px', borderTop: '1px dashed var(--border-color)' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                                          <span>🖼️ Fotos de <strong>{v.color || 'esta cor'}</strong> ({selIndices.length} selecionadas):</span>
                                          <span>⭐ Capa: #{activeCoverIdx + 1}</span>
                                        </div>
                                        <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap' }}>
                                          {galleryPhotos.map((gp) => {
                                            const isSelected = selIndices.includes(gp.idx);
                                            const isCover = isSelected && activeCoverIdx === gp.idx;
                                            return (
                                              <div
                                                key={gp.idx}
                                                style={{
                                                  position: 'relative',
                                                  width: '68px',
                                                  display: 'flex',
                                                  flexDirection: 'column',
                                                  alignItems: 'center',
                                                  gap: '3px',
                                                }}
                                              >
                                                <button
                                                  type="button"
                                                  onClick={() => togglePhotoForVar(gp.idx)}
                                                  title={`Clique para ${isSelected ? 'remover' : 'incluir'} foto #${gp.idx + 1} (${gp.label})`}
                                                  style={{
                                                    position: 'relative',
                                                    width: '68px',
                                                    height: '68px',
                                                    padding: 0,
                                                    borderRadius: '9px',
                                                    overflow: 'hidden',
                                                    border: isCover
                                                      ? '2.5px solid #059669'
                                                      : isSelected
                                                      ? '2.5px solid #7c3aed'
                                                      : '1.5px solid var(--border-color)',
                                                    opacity: isSelected ? 1 : 0.38,
                                                    cursor: 'pointer',
                                                    background: '#fff',
                                                  }}
                                                >
                                                  <img src={gp.url} alt={gp.label} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                  <span
                                                    style={{
                                                      position: 'absolute',
                                                      top: '3px',
                                                      left: '3px',
                                                      width: '17px',
                                                      height: '17px',
                                                      borderRadius: '50%',
                                                      background: isCover ? '#059669' : isSelected ? '#7c3aed' : 'rgba(15,23,42,0.55)',
                                                      color: '#fff',
                                                      fontSize: '0.62rem',
                                                      fontWeight: 900,
                                                      display: 'flex',
                                                      alignItems: 'center',
                                                      justifyContent: 'center',
                                                    }}
                                                  >
                                                    {isSelected ? '✓' : ''}
                                                  </span>
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => setLightbox({ url: gp.url, label: `#${gp.idx + 1} — ${gp.label}` })}
                                                  title="Ampliar foto"
                                                  style={{
                                                    position: 'absolute',
                                                    top: '3px',
                                                    right: '3px',
                                                    width: '18px',
                                                    height: '18px',
                                                    borderRadius: '5px',
                                                    border: 'none',
                                                    background: 'rgba(15,23,42,0.72)',
                                                    color: '#fff',
                                                    cursor: 'pointer',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    padding: 0,
                                                  }}
                                                >
                                                  <ZoomIn size={10} />
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => setCoverForVar(gp.idx)}
                                                  style={{
                                                    width: '100%',
                                                    padding: '2px 3px',
                                                    borderRadius: '5px',
                                                    border: isCover ? '1px solid #059669' : '1px solid var(--border-color)',
                                                    background: isCover ? '#ecfdf5' : 'var(--bg-secondary)',
                                                    color: isCover ? '#047857' : 'var(--text-secondary)',
                                                    fontSize: '0.62rem',
                                                    fontWeight: 800,
                                                    cursor: 'pointer',
                                                  }}
                                                >
                                                  {isCover ? '⭐ Capa' : 'Usar capa'}
                                                </button>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            <button
                              type="button"
                              className="btn-outline btn-sm"
                              onClick={() => {
                                const baseSku = selectedFtId.replace('-', ' ');
                                setMlColorVariants((prev) => [
                                  ...prev,
                                  {
                                    id: `cv_${Date.now()}`,
                                    varId: '',
                                    color: '',
                                    sku: `${baseSku} `,
                                    stock: '2',
                                    coverPhotoIdx: Math.min(prev.length, Math.max(0, galleryPhotos.length - 1)),
                                    selectedPhotoIndices: null,
                                    enabled: true,
                                  },
                                ]);
                              }}
                              style={{ alignSelf: 'flex-start', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            >
                              <Plus size={13} /> Adicionar outra cor
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {/* Atributos obrigatórios extras se a categoria exigir */}
                  {mlRequiredAttrs.length > 0 && (
                    <div style={{ padding: '10px', borderRadius: '10px', background: 'var(--bg-secondary)', display: 'flex', flexDirection: 'column', gap: '7px' }}>
                      <span style={{ fontSize: '0.76rem', fontWeight: 800 }}>📋 Atributos sugeridos da categoria:</span>
                      {mlRequiredAttrs.slice(0, 5).map((a) => (
                        <div key={a.id} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.76rem', minWidth: '105px', fontWeight: 700 }}>{a.name}:</span>
                          <input
                            type="text"
                            value={mlExtraAttrValues[a.id] || ''}
                            onChange={(e) => setMlExtraAttrValues((p) => ({ ...p, [a.id]: e.target.value }))}
                            placeholder={a.values?.[0]?.name || 'Preencher se aplicável'}
                            style={{ ...inputStyle, padding: '0.35rem 0.6rem', fontSize: '0.8rem' }}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Tipo + Preço */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>Tipo de Exposição</label>
                      <select value={mlListingType} onChange={(e) => setMlListingType(e.target.value)} style={{ ...inputStyle, fontSize: '0.82rem' }}>
                        <option value="gold_special">Clássico (menor taxa)</option>
                        <option value="gold_pro">Premium (sem juros)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>Valor ao Criar</label>
                      <select value={mlUseBasePrice ? 'base' : 'sale'} onChange={(e) => setMlUseBasePrice(e.target.value === 'base')} style={{ ...inputStyle, fontSize: '0.82rem', fontWeight: 700 }}>
                        <option value="base">Cadastro "De" ({fmtBRL(pricingForm.mlBasePrice)}) — Padrão 30% OFF</option>
                        <option value="sale">Venda Direta ({fmtBRL(pricingForm.mlPrice)})</option>
                      </select>
                    </div>
                  </div>
                  <div style={{ fontSize: '0.73rem', padding: '6px 9px', borderRadius: '8px', background: mlUseBasePrice ? 'rgba(16,185,129,0.09)' : 'var(--bg-secondary)', border: `1px solid ${mlUseBasePrice ? 'rgba(16,185,129,0.35)' : 'var(--border-color)'}`, color: mlUseBasePrice ? '#047857' : 'var(--text-secondary)', lineHeight: 1.4 }}>
                    {mlUseBasePrice ? (
                      <>
                        🏷️ <strong>Padrão 30% OFF:</strong> nasce em <strong>{fmtBRL(pricingForm.mlBasePrice)}</strong> para cair em <strong>{fmtBRL(pricingForm.mlPrice)}</strong> (margem 30%) com desconto — o robô de <strong>IA Ads &amp; Promoções</strong> ajusta automaticamente assim que o ML liberar!
                      </>
                    ) : (
                      <>⚡ Cria direto no preço final de venda (<strong>{fmtBRL(pricingForm.mlPrice)}</strong>) sem preço riscado inicial.</>
                    )}
                  </div>

                  {/* CONFIRMAÇÃO EXPLÍCITA: PAUSADO vs ATIVO */}
                  <div style={{ padding: '10px', borderRadius: '10px', background: mlPublishPaused ? 'rgba(245,158,11,0.12)' : 'rgba(16,185,129,0.12)', border: `1.5px solid ${mlPublishPaused ? 'rgba(245,158,11,0.45)' : 'rgba(16,185,129,0.45)'}`, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 800 }}>🔒 Modo de entrada no Mercado Livre:</span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setMlPublishPaused(true)}
                        style={{ flex: 1, padding: '7px 8px', borderRadius: '8px', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer', border: mlPublishPaused ? '2px solid #d97706' : '1px solid var(--border-color)', background: mlPublishPaused ? '#fef3c7' : 'var(--bg-primary)', color: '#92400e', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}
                      >
                        <PauseCircle size={15} /> Pausado (Revisar)
                      </button>
                      <button
                        type="button"
                        onClick={() => setMlPublishPaused(false)}
                        style={{ flex: 1, padding: '7px 8px', borderRadius: '8px', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer', border: !mlPublishPaused ? '2px solid #059669' : '1px solid var(--border-color)', background: !mlPublishPaused ? '#d1fae5' : 'var(--bg-primary)', color: '#065f46', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}
                      >
                        <PlayCircle size={15} /> Já Ativo (Auto)
                      </button>
                    </div>
                  </div>

                  {/* ESCUDO ANTI-BLOQUEIO ML (PREVINE MODERAÇÃO DE DOMÍNIO, PROMO PROIBIDA E MARCA BPP!) */}
                  {selectedMlCatId && (
                    <div
                      style={{
                        padding: '10px 11px',
                        borderRadius: '10px',
                        background: mlShield.hasHighRisk
                          ? 'rgba(239,68,68,0.11)'
                          : mlShield.hasAnyWarning
                          ? 'rgba(245,158,11,0.12)'
                          : 'rgba(16,185,129,0.09)',
                        border: `1.5px solid ${
                          mlShield.hasHighRisk
                            ? 'rgba(239,68,68,0.5)'
                            : mlShield.hasAnyWarning
                            ? 'rgba(245,158,11,0.45)'
                            : 'rgba(16,185,129,0.35)'
                        }`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        fontSize: '0.75rem',
                      }}
                    >
                      <div
                        style={{
                          fontWeight: 800,
                          color: mlShield.hasHighRisk ? '#b91c1c' : mlShield.hasAnyWarning ? '#92400e' : '#047857',
                        }}
                      >
                        {mlShield.hasHighRisk
                          ? '🛡️ ESCUDO ANTI-BLOQUEIO ML — Risco ALTO de moderação!'
                          : mlShield.hasAnyWarning
                          ? '🛡️ Escudo Anti-Bloqueio ML — Atenção recomendada:'
                          : '🛡️ Escudo Anti-Bloqueio ML — Título e categoria harmonizados!'}
                      </div>

                      {mlShield.domainTitleHits.length > 0 && (
                        <div style={{ color: '#991b1b', lineHeight: 1.4 }}>
                          🚫 <strong>Conflito de Domínio no Título:</strong> as palavras{' '}
                          <strong>{mlShield.domainTitleHits.join(', ')}</strong> fazem o robô do ML finalizar anúncios em{' '}
                          <em>Decoração ({selectedMlCatId})</em> como "categoria incorreta"!
                        </div>
                      )}
                      {mlShield.domainDescHits.length > 0 && (
                        <div style={{ color: '#92400e', lineHeight: 1.4 }}>
                          ⚠️ <strong>Descrição com gatilhos de Brinquedo:</strong> encontrado{' '}
                          <strong>{mlShield.domainDescHits.join(', ')}</strong> na descrição (recomendado adaptar p/ Decoração).
                        </div>
                      )}
                      {mlShield.promoTitleHits.length > 0 && (
                        <div style={{ color: '#92400e', lineHeight: 1.4 }}>
                          ⚠️ <strong>Palavras promocionais no título:</strong>{' '}
                          <strong>{mlShield.promoTitleHits.join(', ')}</strong> podem sofrer moderação no ML.
                        </div>
                      )}
                      {mlShield.trademarkRisk.level !== 'none' && (
                        <div style={{ color: '#991b1b', lineHeight: 1.4 }}>
                          🚫 <strong>Risco de Marca Registrada (BPP):</strong> {mlShield.trademarkRisk.tip}
                        </div>
                      )}

                      {(mlShield.domainTitleHits.length > 0 || mlShield.domainDescHits.length > 0 || mlShield.promoTitleHits.length > 0) && (
                        <button
                          type="button"
                          onClick={handleApplyAntiBlockFix}
                          style={{
                            marginTop: '2px',
                            padding: '7px 10px',
                            borderRadius: '8px',
                            border: 'none',
                            background: 'linear-gradient(135deg, #7c3aed, #2563eb)',
                            color: '#fff',
                            fontWeight: 800,
                            fontSize: '0.76rem',
                            cursor: 'pointer',
                            textAlign: 'center',
                          }}
                        >
                          ✨ Adaptar Título &amp; Descrição p/ Decoração (Remover Gatilhos)
                        </button>
                      )}
                    </div>
                  )}

                  {(() => {
                    const activeVarCount = mlUseColorFamily
                      ? mlColorVariants.filter((v) => v.enabled !== false && String(v.color || '').trim()).length
                      : 0;
                    const isFam = mlUseColorFamily && activeVarCount >= 2;
                    const blockedByCat = isFam && mlCatAllowsColor === false;
                    return (
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={publishingMl || !selectedMlCatId || blockedByCat}
                        onClick={handlePublishToMl}
                        style={{ background: blockedByCat ? '#94a3b8' : '#eab308', color: '#0f172a', border: 'none', padding: '0.85rem', fontWeight: 900 }}
                      >
                        {publishingMl
                          ? (isFam ? `⏳ Criando Família (${activeVarCount} cores) no ML...` : '⏳ Criando anúncio no ML...')
                          : blockedByCat
                          ? '⚠️ Troque p/ uma categoria que Aceita Cor acima'
                          : isFam
                          ? (mlPublishPaused ? `⏸️ Criar Família (${activeVarCount} cores) PAUSADA no ML` : `🟢 Publicar Família (${activeVarCount} cores) ATIVA no ML`)
                          : (mlPublishPaused ? '⏸️ Criar Anúncio PAUSADO no ML' : '🟢 Publicar Anúncio ATIVO no ML')}
                      </button>
                    );
                  })()}

                  {mlPublishedInfo && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '9px 10px', borderRadius: '9px', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.35)' }}>
                      {mlPublishedInfo.isFamily && mlPublishedInfo.familyId && (
                        <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#047857' }}>
                          🎨 Família agrupada no ML (#{mlPublishedInfo.familyId})
                        </div>
                      )}
                      {(Array.isArray(mlPublishedInfo.items) && mlPublishedInfo.items.length > 0
                        ? mlPublishedInfo.items
                        : [mlPublishedInfo]
                      ).map((it) => (
                        <div key={it.itemId} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <a href={it.permalink} target="_blank" rel="noreferrer" style={{ fontSize: '0.8rem', color: '#059669', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                            <CheckCircle2 size={15} /> {it.color ? `${it.color} — ` : ''}{it.itemId} ({it.status})
                            {it.promoApplied ? ` • 🏷️ Promo ${fmtBRL(it.promoDealPrice)}` : ''} <ExternalLink size={13} />
                          </a>
                          {it.promoReason && (
                            <span style={{ fontSize: '0.7rem', color: '#475569', paddingLeft: '20px' }}>{it.promoReason}</span>
                          )}
                        </div>
                      ))}
                      {mlUseBasePrice && !(Array.isArray(mlPublishedInfo.items) ? mlPublishedInfo.items : [mlPublishedInfo]).every((x) => x.promoApplied) && (
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          disabled={applyingMlDiscount}
                          onClick={handleApplyMlDiscountNow}
                          style={{ marginTop: '4px', borderColor: '#059669', color: '#047857', background: '#ecfdf5', fontWeight: 800, fontSize: '0.75rem' }}
                        >
                          {applyingMlDiscount
                            ? '⏳ Aplicando desconto no ML...'
                            : `🏷️ Tentar aplicar 30% OFF (${fmtBRL(pricingForm.mlPrice)}) agora`}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* CARD 3: SHOPEE (API OFICIAL + KIT PRONTO) */}
                <div className="card" style={{ padding: '1.3rem', border: '1.5px solid rgba(234,88,12,0.5)', display: 'flex', flexDirection: 'column', gap: '11px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#ea580c' }}>🟠 3. Shopee (API Oficial)</h3>
                    <button
                      type="button"
                      className="btn-outline btn-sm"
                      disabled={loadingShopeeMeta}
                      onClick={() => handleLoadShopeePublishMeta(copyForm.shopeeTitle || ftForm.nomePeca)}
                      style={{ fontSize: '0.73rem', padding: '4px 8px' }}
                    >
                      {loadingShopeeMeta ? '⏳...' : '🔄 Categorias'}
                    </button>
                  </div>

                  {/* Categoria Shopee (com busca na árvore completa + recomendadas + da loja) */}
                  <div>
                    <label style={{ fontSize: '0.8rem', fontWeight: 800, display: 'block', marginBottom: '4px' }}>Categoria na Shopee:</label>
                    <div style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
                      <input
                        type="text"
                        value={shopeeCategoryQuery}
                        onChange={(e) => setShopeeCategoryQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleLoadShopeePublishMeta(shopeeCategoryQuery, { forceSelectFirst: true });
                          }
                        }}
                        placeholder="Buscar categoria (ex: suporte, organizador, decoração)..."
                        style={{ ...inputStyle, fontSize: '0.82rem' }}
                      />
                      <button
                        type="button"
                        className="btn-outline btn-sm"
                        disabled={loadingShopeeMeta}
                        onClick={() => handleLoadShopeePublishMeta(shopeeCategoryQuery, { forceSelectFirst: true })}
                        style={{ whiteSpace: 'nowrap' }}
                      >
                        {loadingShopeeMeta ? '⏳...' : <><Search size={14} /> Buscar</>}
                      </button>
                    </div>
                    <select
                      value={selectedShopeeCatId}
                      onChange={(e) => setSelectedShopeeCatId(e.target.value)}
                      style={{ ...inputStyle, fontSize: '0.8rem', fontWeight: 700 }}
                    >
                      <option value="">{loadingShopeeMeta ? '⏳ Carregando categorias Shopee...' : '-- Selecione a categoria Shopee --'}</option>
                      {shopeeCategories.map((c) => (
                        <option key={c.category_id} value={String(c.category_id)}>
                          {c.source === 'recommended' ? '⭐ ' : c.source === 'shop_proven' ? '🏪 ' : '📁 '}
                          {c.label} (#{c.category_id})
                        </option>
                      ))}
                    </select>
                    {shopeeMetaError && (
                      <div style={{ fontSize: '0.73rem', color: '#b91c1c', marginTop: '4px', fontWeight: 700 }}>
                        ⚠️ {shopeeMetaError}
                      </div>
                    )}
                    {shopeeLogistics.length > 0 && (
                      <div style={{ fontSize: '0.71rem', color: '#047857', marginTop: '4px', fontWeight: 700 }}>
                        🚚 {shopeeLogistics.length} canal(is) de frete ativo(s) pronto(s)
                      </div>
                    )}
                  </div>

                  {/* Preço Cadastro vs Direto */}
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => setShopeeUseBasePrice(true)}
                      style={{ flex: 1, padding: '6px 8px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer', border: shopeeUseBasePrice ? '2px solid #ea580c' : '1px solid var(--border-color)', background: shopeeUseBasePrice ? '#fff7ed' : 'var(--bg-primary)', color: '#9a3412' }}
                    >
                      Cadastro "De" ({fmtBRL(pricingForm.shopeeBasePrice)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setShopeeUseBasePrice(false)}
                      style={{ flex: 1, padding: '6px 8px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer', border: !shopeeUseBasePrice ? '2px solid #059669' : '1px solid var(--border-color)', background: !shopeeUseBasePrice ? '#ecfdf5' : 'var(--bg-primary)', color: '#065f46' }}
                    >
                      Preço Direto ({fmtBRL(pricingForm.shopeePrice)})
                    </button>
                  </div>
                  {shopeeUseBasePrice && (
                    <div style={{ padding: '7px 9px', borderRadius: '8px', background: 'rgba(16,185,129,0.09)', border: '1px solid rgba(16,185,129,0.32)', fontSize: '0.73rem', color: '#065f46', lineHeight: 1.4 }}>
                      🏷️ <strong>Padrão 30% OFF:</strong> nasce em <strong>{fmtBRL(pricingForm.shopeeBasePrice)}</strong> e já entra automaticamente na campanha de desconto por <strong>{fmtBRL(pricingForm.shopeePrice)}</strong> (margem 30%)!
                    </div>
                  )}

                  {/* Modo de Entrada Pausado vs Ativo */}
                  <div style={{ padding: '9px', borderRadius: '10px', background: shopeePublishPaused ? 'rgba(245,158,11,0.12)' : 'rgba(16,185,129,0.12)', border: `1.5px solid ${shopeePublishPaused ? 'rgba(245,158,11,0.45)' : 'rgba(16,185,129,0.45)'}`, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 800 }}>🔒 Modo de entrada na Shopee:</span>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => setShopeePublishPaused(true)}
                        style={{ flex: 1, padding: '6px 8px', borderRadius: '8px', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer', border: shopeePublishPaused ? '2px solid #d97706' : '1px solid var(--border-color)', background: shopeePublishPaused ? '#fef3c7' : 'var(--bg-primary)', color: '#92400e', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                      >
                        <PauseCircle size={14} /> Pausado (Revisar)
                      </button>
                      <button
                        type="button"
                        onClick={() => setShopeePublishPaused(false)}
                        style={{ flex: 1, padding: '6px 8px', borderRadius: '8px', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer', border: !shopeePublishPaused ? '2px solid #059669' : '1px solid var(--border-color)', background: !shopeePublishPaused ? '#d1fae5' : 'var(--bg-primary)', color: '#065f46', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                      >
                        <PlayCircle size={14} /> Já Ativo
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn-primary"
                    disabled={publishingShopee || !selectedShopeeCatId}
                    onClick={handlePublishToShopee}
                    style={{ background: !selectedShopeeCatId ? '#94a3b8' : 'linear-gradient(135deg, #ea580c, #f97316)', color: '#fff', border: 'none', padding: '0.85rem', fontWeight: 900 }}
                  >
                    {publishingShopee
                      ? '⏳ Subindo fotos e criando na Shopee...'
                      : shopeePublishPaused
                      ? '⏸️ Criar Anúncio PAUSADO na Shopee'
                      : '🟢 Publicar Anúncio ATIVO na Shopee'}
                  </button>

                  {shopeePublishedInfo && (
                    <div style={{ padding: '9px 10px', borderRadius: '9px', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.35)', fontSize: '0.8rem', fontWeight: 800, color: '#047857', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <a href={shopeePublishedInfo.permalink} target="_blank" rel="noreferrer" style={{ color: '#059669', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <CheckCircle2 size={15} /> Shopee #{shopeePublishedInfo.itemId} ({shopeePublishedInfo.status}) <ExternalLink size={13} />
                      </a>
                      {shopeePublishedInfo.variationsCreated?.length > 0 && (
                        <span style={{ fontSize: '0.72rem' }}>🎨 {shopeePublishedInfo.variationsCreated.length} variações de cor criadas!</span>
                      )}
                      {shopeePublishedInfo.variationsWarning && (
                        <span style={{ fontSize: '0.72rem', color: '#b45309' }}>⚠️ {shopeePublishedInfo.variationsWarning}</span>
                      )}
                    </div>
                  )}

                  {/* Kit Copiar & Baixar (Fallback p/ Shopee/TikTok) */}
                  <details style={{ marginTop: '2px' }}>
                    <summary style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                      📋 Atalhos Copiar / Baixar Fotos (TikTok &amp; Manual)
                    </summary>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>
                      <button type="button" className="btn-outline btn-sm" onClick={() => copyText(copyForm.shopeeTitle, 'sh_title')} style={{ justifyContent: 'space-between', display: 'flex' }}>
                        <span>📋 Título Shopee ({copyForm.shopeeTitle.length}ch)</span>
                        <strong>{copiedFlag === 'sh_title' ? '✅' : 'Copiar'}</strong>
                      </button>
                      <button type="button" className="btn-outline btn-sm" onClick={() => copyText(copyForm.description, 'sh_desc')} style={{ justifyContent: 'space-between', display: 'flex' }}>
                        <span>📄 Descrição Completa</span>
                        <strong>{copiedFlag === 'sh_desc' ? '✅' : 'Copiar'}</strong>
                      </button>
                      <button
                        type="button"
                        className="btn-outline btn-sm"
                        onClick={() => copyText(`SKU: ${selectedFtId.replace('-', ' ')} | Preço Cadastro (De): R$ ${pricingForm.shopeeBasePrice} | Preço Promo: R$ ${pricingForm.shopeePrice} | Estoque: ${pricingForm.stockQty}`, 'sh_price')}
                        style={{ justifyContent: 'space-between', display: 'flex' }}
                      >
                        <span>💰 SKU &amp; Preços ({fmtBRL(pricingForm.shopeePrice)})</span>
                        <strong>{copiedFlag === 'sh_price' ? '✅' : 'Copiar'}</strong>
                      </button>
                      <button type="button" className="btn-outline btn-sm" onClick={handleDownloadAllPhotos}>
                        <Download size={14} /> Baixar Todas as Fotos (1200×1200)
                      </button>
                      <button type="button" className="btn-outline btn-sm" disabled={savingShopeePrice} onClick={handleSaveShopeeOverride}>
                        {savingShopeePrice ? 'Salvando...' : '💾 Salvar Preço Alvo na Aba Shopee'}
                      </button>
                    </div>
                  </details>
                </div>
              </div>

              {/* Atalho Bônus: Lançar no Instagram + Voltar */}
              <div className="card" style={{ padding: '1rem 1.35rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                <button type="button" className="btn-outline" onClick={() => goToStep(4)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <ChevronLeft size={16} /> Voltar: Preços
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => window.open('/marketing-ia', '_blank', 'noopener,noreferrer')}
                  style={{ background: 'linear-gradient(135deg, #ec4899, #7c3aed)', border: 'none', padding: '0.8rem 1.4rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                >
                  <Megaphone size={17} /> 📸 Criar Post / Reels no Marketing &amp; Insta IA (Nova Aba) ↗
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Lightbox Zoom */}
      {lightbox && (
        <div
          onClick={() => setLightbox(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15,23,42,0.88)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px' }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ position: 'relative', maxWidth: '90vw', maxHeight: '90vh' }}>
            <button
              type="button"
              onClick={() => setLightbox(null)}
              style={{ position: 'absolute', top: '-14px', right: '-14px', width: '38px', height: '38px', borderRadius: '50%', border: 'none', background: '#fff', color: '#0f172a', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={20} />
            </button>
            <img src={lightbox.url} alt="" style={{ maxWidth: '85vw', maxHeight: '82vh', borderRadius: '14px', background: '#fff' }} />
            {lightbox.label && <div style={{ color: '#fff', textAlign: 'center', marginTop: '8px', fontWeight: 700 }}>{lightbox.label}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
