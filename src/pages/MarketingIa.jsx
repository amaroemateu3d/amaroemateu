import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Sparkles, Calendar, Target, Copy, Download, Send, Trash2,
  RefreshCw, CheckCircle2, AlertCircle, ExternalLink, Image as ImageIcon,
  TrendingUp, Settings, Plus, Check, Film, Layers, UploadCloud,
  Music, Play, Square, ChevronLeft, ChevronRight, ZoomIn, X, Lock, Hash
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { useAuth } from '../contexts/AuthContext';
import { getResultados } from '../utils/financeCalculators';
import {
  CREATIVE_THEMES,
  REELS_AUDIO_TRACKS,
  generateCarouselSlides,
  generateBrandClosingSlide,
  generateSingleArt,
  generateReelsVideo,
  startAudioPreview,
  convertImageToOptimizedJpegBlob,
  composeMeshyVideoWithOutro,
  exportVerticalMeshyBasePhoto,
} from '../services/marketingMediaGenerator';
import MarketingStudioWizard from '../components/marketing/MarketingStudioWizard';

const DEFAULT_EMPRESA_ID = 'a0d8e8fc-66de-4e31-8c4d-eb4044c3c3a9';
const STORE_URL = 'https://aem3d.com.br';
const FEED_XML_URL = `${STORE_URL}/feed-produtos.xml`;
const MAX_IG_HASHTAGS = 5;

const parseHashtagTokens = (raw) => {
  const matches = String(raw || '').match(/#[A-Za-zÀ-ÖØ-öø-ÿ0-9_]+/g) || [];
  const seen = new Set();
  const out = [];
  for (const tok of matches) {
    const clean = tok.trim();
    const key = clean.toLowerCase();
    if (clean.length > 1 && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
};

const DEFAULT_MKT_CONFIG = {
  metaPixelId: '',
  googleTagId: '',
  googleAdsId: '',
  googleAdsConversionLabel: '',
  igAccountId: '',
  igUsername: 'aem3d_',
  igAccessToken: '',
  igAutoPublish: true,
  feedMinStock: 2,
  geminiApiKey: '',
  storeWhatsapp: '5519999380929',
  storeEmail: 'amaroemateu3d@gmail.com',
  storeCity: 'Interior de SP',
  storeResponsible: 'Amaro & Mateu 3D',
};

const fmtBRL = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const getCurrentMonthStr = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const toLocalDatetimeInput = (isoStr) => {
  if (!isoStr) {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  }
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function MarketingIa() {
  const { profile } = useAuth();
  const empresaId = profile?.empresa_id || DEFAULT_EMPRESA_ID;

  const [activeTab, setActiveTab] = useState('studio'); // 'studio' | 'calendar' | 'traffic'
  const [loading, setLoading] = useState(true);

  // Dados base
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [ftsMap, setFtsMap] = useState({});
  const [mktConfig, setMktConfig] = useState(DEFAULT_MKT_CONFIG);
  const [posts, setPosts] = useState([]);
  const [savedAssets, setSavedAssets] = useState([]);
  const [savingToGallery, setSavingToGallery] = useState(false);
  const [galleryFilterFt, setGalleryFilterFt] = useState('all');
  const [galleryFilterSource, setGalleryFilterSource] = useState('all');
  const [deletingAssetId, setDeletingAssetId] = useState(null);
  const [adsSpends, setAdsSpends] = useState([]);
  const [siteOrdersMonth, setSiteOrdersMonth] = useState([]);

  // Estúdio IA (Wizard em 4 Passos em Tela Cheia)
  const [studioStep, setStudioStep] = useState(1); // 1: Produto | 2: Cenas & Fotos | 3: Gerar & Ajustar | 4: Prévia & Postar
  const [reelsMode, setReelsMode] = useState('meshy'); // 'meshy' | 'auto'
  const [lightboxImage, setLightboxImage] = useState(null); // { url, label } | null
  const [previewSlideIdx, setPreviewSlideIdx] = useState(0);
  const [suggestedHashtags, setSuggestedHashtags] = useState([
    '#impressao3d', '#aem3d', '#decoracao3d', '#presentecriativo', '#arte3d',
    '#impressora3d', '#decoracaomoderna', '#presentepersonalizado', '#lojaonline',
  ]);
  const [selectedHashtags, setSelectedHashtags] = useState([]);
  const [customHashtagInput, setCustomHashtagInput] = useState('');
  const [slideRefineInputs, setSlideRefineInputs] = useState({});
  const [showAdvancedUrls, setShowAdvancedUrls] = useState(false);
  const [showReelsScriptBox, setShowReelsScriptBox] = useState(false);
  const [selectedFtId, setSelectedFtId] = useState('');
  const [selectedVariationKey, setSelectedVariationKey] = useState('all'); // 'all' ou id/nome da variação
  const [productSearch, setProductSearch] = useState('');
  const [postType, setPostType] = useState('feed'); // 'feed' | 'carousel' | 'reels' | 'story'
  const [tone, setTone] = useState('venda_direta'); // 'venda_direta' | 'presente_emocional' | 'bastidores_3d'
  const [customInstructions, setCustomInstructions] = useState('');
  const [editingPostId, setEditingPostId] = useState(null);
  const [draft, setDraft] = useState({
    title: '',
    caption: '',
    hashtags: '',
    reels_script: '',
    story_headline: '',
    story_cta: '',
    mediaUrlsText: '',
    scheduledAt: toLocalDatetimeInput(),
  });
  const [generatingAi, setGeneratingAi] = useState(false);
  const [savingPost, setSavingPost] = useState(false);
  const [publishingNow, setPublishingNow] = useState(false);
  const [copiedFlag, setCopiedFlag] = useState('');

  // Motor Criativo Gratuito (Carrossel 3 Slides + Arte Story/Feed + Vídeo Reels Animado)
  const [creativeTheme, setCreativeTheme] = useState('dark_premium');
  const [creativeBadge, setCreativeBadge] = useState('✨ IMPRESSÃO 3D EXCLUSIVA');
  const [showPriceInMedia, setShowPriceInMedia] = useState(false); // padrão: divulgação limpa levando ao site (sem preço!)
  const [scene1Sub, setScene1Sub] = useState('Design exclusivo em impressão 3D • A&M 3D');
  const [scene2Text, setScene2Text] = useState('Peça produzida camada por camada com acabamento fino para destacar o seu ambiente.');
  const [scene3Text, setScene3Text] = useState('Conheça esse e outros modelos no nosso site!');
  const [showManualTextAdjust, setShowManualTextAdjust] = useState(false);
  const [generatingCarousel, setGeneratingCarousel] = useState(false);
  const [generatingAiArt, setGeneratingAiArt] = useState(false);
  const [aiImageCount, setAiImageCount] = useState(2); // 1, 2, 3 ou 4 imagens de IA
  const [includeClosingSlide, setIncludeClosingSlide] = useState(true); // slide final oficial com Logo & Site (Grátis)
  const [aiSlideSpecs, setAiSlideSpecs] = useState([
    { prompt: '', photoIdx: 0 },
    { prompt: '', photoIdx: 1 },
    { prompt: '', photoIdx: 2 },
    { prompt: '', photoIdx: 3 },
  ]);
  const [regeneratingSlideIdx, setRegeneratingSlideIdx] = useState(null);
  const [carouselSlides, setCarouselSlides] = useState([]); // [{ index, label, filename, dataUrl, blob }]
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [generatedVideo, setGeneratedVideo] = useState(null); // { blob, url, filename, ext, durationSec, hasAudio, audioTrackLabel }
  const [reelsAudioTrack, setReelsAudioTrack] = useState('pop_vitrine');
  const [customAudioFile, setCustomAudioFile] = useState(null);
  const [previewingAudio, setPreviewingAudio] = useState(false);
  const audioPreviewRef = useRef(null);

  // Estúdio Meshy Pro (Prompt Cinematográfico em Inglês + Importar Vídeo .mp4 p/ Reels)
  const [showMeshyStudio, setShowMeshyStudio] = useState(false);
  const [meshyUserIdea, setMeshyUserIdea] = useState('');
  const [meshyCameraStyle, setMeshyCameraStyle] = useState('orbit_smooth');
  const [meshyDuration, setMeshyDuration] = useState(6);
  const [generatingMeshyPrompt, setGeneratingMeshyPrompt] = useState(false);
  const [meshyPromptResult, setMeshyPromptResult] = useState(null);
  const [meshyAddOutro, setMeshyAddOutro] = useState(true);
  const [importingMeshyVideo, setImportingMeshyVideo] = useState(false);
  const [meshyPhotoIdx, setMeshyPhotoIdx] = useState(0);
  const [exportingMeshyPhoto, setExportingMeshyPhoto] = useState(false);
  const [sceneSuggestionsMap, setSceneSuggestionsMap] = useState({}); // { [slotKey]: { ideas, cursor, ctxKey, loading } }

  useEffect(() => {
    return () => {
      if (audioPreviewRef.current) {
        audioPreviewRef.current.stop();
        audioPreviewRef.current = null;
      }
    };
  }, []);

  // Calendário
  const [calendarFilter, setCalendarFilter] = useState('all');
  const [checkingSchedule, setCheckingSchedule] = useState(false);

  // Tráfego, Pixels & ROI
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingIg, setTestingIg] = useState(false);
  const [igTestResult, setIgTestResult] = useState(null);
  const [feedPreview, setFeedPreview] = useState(null);
  const [loadingFeedPreview, setLoadingFeedPreview] = useState(false);
  const [roiMonth, setRoiMonth] = useState(getCurrentMonthStr());
  const [newSpend, setNewSpend] = useState({
    platform: 'meta',
    campaign_name: '',
    spend: '',
    clicks: '',
    conversions: '',
    notes: '',
  });
  const [savingSpend, setSavingSpend] = useState(false);

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [catRes, ftsRes, cfgRes, postsRes, assetsRes] = await Promise.all([
        supabase.rpc('get_loja_catalogo', { p_empresa_id: empresaId }),
        supabase.from('fichas_tecnicas').select('id, estoque, data').eq('empresa_id', empresaId),
        supabase
          .from('ecommerce_channel_defaults')
          .select('settings')
          .eq('channel_id', 'marketing_config')
          .limit(1),
        supabase
          .from('marketing_posts')
          .select('*')
          .eq('empresa_id', empresaId)
          .order('created_at', { ascending: false }),
        supabase
          .from('marketing_assets')
          .select('*')
          .eq('empresa_id', empresaId)
          .order('created_at', { ascending: false })
          .limit(300),
      ]);

      const fMap = {};
      (ftsRes.data || []).forEach((row) => {
        const d = row.data || {};
        const calc = getResultados(d);
        const custo = Number(d._custoFinal) > 0 ? Number(d._custoFinal) : Number(calc?.custoFisicoUnit || 0);
        fMap[row.id] = { ...d, _custoUnit: custo, _estoqueRow: Number(row.estoque || 0) };
      });
      setFtsMap(fMap);

      const catList = (catRes.data || []).map((item) => {
        const ftInfo = fMap[item.ft_id] || {};
        const preco = Number(item.preco || 0);
        const custo = Number(ftInfo._custoUnit || 0);
        // Margem estimada no site (taxa MP ~4.99% + embalagem estimada R$ 2,00)
        const taxaMp = preco * 0.0499;
        const lucroEst = preco - custo - taxaMp - 2;
        const margemPct = preco > 0 ? (lucroEst / preco) * 100 : 0;
        const estoque = Math.max(0, Number(item.estoque || 0));
        const fotos = Array.isArray(item.fotos) ? item.fotos.filter(Boolean) : [];
        const rawMed = String(ftInfo.medidaSemCaixa || '').trim();
        const descMedMatch = !rawMed && item.descricao
          ? String(item.descricao).match(/(?:altura|comprimento|largura|medidas?)[^\n]{0,60}\d+(?:[.,]\d+)?\s*cm/gi)
          : null;
        const medidasReais = rawMed
          ? `${rawMed.replace(/\s*cm\s*$/i, '')} cm`
          : (descMedMatch ? descMedMatch.slice(0, 3).join(' • ') : '');
        return {
          ...item,
          preco,
          estoque,
          fotos,
          custo,
          medidas: medidasReais,
          margemPct: Number(margemPct.toFixed(1)),
          url: `${STORE_URL}/?produto=${encodeURIComponent(item.ft_id)}`,
        };
      });
      setCatalogProducts(catList);

      if (cfgRes.data?.[0]?.settings) {
        setMktConfig((prev) => ({ ...prev, ...cfgRes.data[0].settings }));
      }
      if (!postsRes.error && Array.isArray(postsRes.data)) {
        setPosts(postsRes.data);
      }
      if (!assetsRes.error && Array.isArray(assetsRes.data)) {
        setSavedAssets(assetsRes.data);
      }

      if (!selectedFtId && catList.length > 0) {
        const firstGood = catList.find((p) => p.estoque > 0 && p.fotos.length > 0) || catList[0];
        if (firstGood) selectProductInStudio(firstGood);
      }
    } catch (err) {
      console.error('[MarketingIa] Erro ao carregar dados:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadRoiMonth = async (monthStr) => {
    try {
      const [y, m] = monthStr.split('-').map(Number);
      const startIso = new Date(Date.UTC(y, m - 1, 1, 3, 0, 0)).toISOString();
      const endIso = new Date(Date.UTC(y, m, 1, 3, 0, 0)).toISOString();

      const [spendsRes, ordersRes] = await Promise.all([
        supabase
          .from('marketing_ads_spend')
          .select('*')
          .eq('empresa_id', empresaId)
          .eq('month', monthStr)
          .order('created_at', { ascending: false }),
        supabase
          .from('loja_pedidos')
          .select('id, numero_pedido, total, subtotal, status, created_at')
          .eq('empresa_id', empresaId)
          .gte('created_at', startIso)
          .lt('created_at', endIso),
      ]);

      if (!spendsRes.error) setAdsSpends(spendsRes.data || []);
      if (!ordersRes.error) setSiteOrdersMonth(ordersRes.data || []);
    } catch (err) {
      console.warn('[MarketingIa] Erro ao carregar ROI:', err);
    }
  };

  useEffect(() => {
    loadAllData();
  }, [empresaId]);

  useEffect(() => {
    loadRoiMonth(roiMonth);
  }, [roiMonth, empresaId]);

  const getVariationPhotos = (v) => {
    if (!v) return [];
    const list = [
      ...(Array.isArray(v.fotos) ? v.fotos : []),
      ...(v.foto ? [v.foto] : []),
    ].map((u) => String(u || '').trim()).filter(Boolean);
    return Array.from(new Set(list));
  };

  const getProductPhotosForSelection = (prod, varKey = 'all') => {
    if (!prod) return [];
    const vars = Array.isArray(prod.variacoes) ? prod.variacoes : [];
    if (varKey && varKey !== 'all' && vars.length > 0) {
      const matched = vars.find((v) => String(v.id || v.nome) === String(varKey));
      const vPhotos = getVariationPhotos(matched);
      if (vPhotos.length > 0) return vPhotos;
    }
    if (vars.length > 0) {
      // Em "Todas as cores", monta um mix pegando a 1ª foto de CADA cor com estoque primeiro
      const orderedVars = [...vars].sort((a, b) => Number(b.estoque || 0) - Number(a.estoque || 0));
      const mixFirst = [];
      const rest = [];
      orderedVars.forEach((v) => {
        const vp = getVariationPhotos(v);
        if (vp[0]) mixFirst.push(vp[0]);
        if (vp.length > 1) rest.push(...vp.slice(1));
      });
      const combined = Array.from(new Set([...mixFirst, ...rest, ...(prod.fotos || [])].filter(Boolean)));
      if (combined.length > 0) return combined;
    }
    return Array.isArray(prod.fotos) ? prod.fotos.filter(Boolean) : [];
  };

  const buildVariationCleanTitle = (prod, matchedVar) => {
    let baseTitle = String(prod?.titulo || '').trim();
    const vars = Array.isArray(prod?.variacoes) ? prod.variacoes : [];
    // Se o título pai termina com o nome de uma cor (ex: "... Vermelho"), limpa quando escolhemos outra cor ou "Todas"
    for (const v of vars) {
      const vName = String(v?.nome || '').trim();
      if (!vName) continue;
      const escaped = vName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:\\s*[-–—|/,]?\\s*)${escaped}$`, 'i');
      if (re.test(baseTitle)) {
        baseTitle = baseTitle.replace(re, '').trim();
        break;
      }
    }
    if (matchedVar?.nome) {
      return `${baseTitle} — ${matchedVar.nome}`;
    }
    return baseTitle || String(prod?.titulo || '');
  };

  const baseSelectedProduct = useMemo(
    () => catalogProducts.find((p) => p.ft_id === selectedFtId) || null,
    [catalogProducts, selectedFtId]
  );

  const selectedProduct = useMemo(() => {
    if (!baseSelectedProduct) return null;
    const vars = Array.isArray(baseSelectedProduct.variacoes) ? baseSelectedProduct.variacoes : [];
    const matchedVar =
      selectedVariationKey !== 'all'
        ? vars.find((v) => String(v.id || v.nome) === String(selectedVariationKey)) || null
        : null;
    const activePhotos = getProductPhotosForSelection(baseSelectedProduct, selectedVariationKey);
    const activeTitle = buildVariationCleanTitle(baseSelectedProduct, matchedVar);
    const activeStock = matchedVar
      ? Math.max(0, Number(matchedVar.estoque ?? baseSelectedProduct.estoque ?? 0))
      : baseSelectedProduct.estoque;
    const activeUrl = matchedVar?.nome
      ? `${STORE_URL}/?produto=${encodeURIComponent(baseSelectedProduct.ft_id)}&variacao=${encodeURIComponent(matchedVar.nome)}`
      : baseSelectedProduct.url;

    return {
      ...baseSelectedProduct,
      tituloOriginal: baseSelectedProduct.titulo,
      titulo: activeTitle,
      fotos: activePhotos,
      estoque: activeStock,
      url: activeUrl,
      activeVariation: matchedVar,
    };
  }, [baseSelectedProduct, selectedVariationKey]);

  // Top sugestões da semana: produtos com foto + estoque >= 2 + boa margem
  const weeklySuggestions = useMemo(() => {
    return [...catalogProducts]
      .filter((p) => p.estoque >= 2 && p.preco > 0 && getProductPhotosForSelection(p, 'all').length > 0)
      .sort((a, b) => {
        const scoreA = Math.min(a.estoque, 30) * Math.max(10, a.margemPct);
        const scoreB = Math.min(b.estoque, 30) * Math.max(10, b.margemPct);
        return scoreB - scoreA;
      })
      .slice(0, 6);
  }, [catalogProducts]);

  const filteredCatalog = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return catalogProducts;
    return catalogProducts.filter((p) => {
      const matchId = String(p.ft_id || '').toLowerCase().includes(q);
      const matchTitle = String(p.titulo || '').toLowerCase().includes(q);
      const matchVar = Array.isArray(p.variacoes)
        && p.variacoes.some((v) => String(v?.nome || '').toLowerCase().includes(q));
      return matchId || matchTitle || matchVar;
    });
  }, [catalogProducts, productSearch]);

  const truncateAtWord = (raw, maxLen) => {
    const clean = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length <= maxLen) return clean;
    const cut = clean.slice(0, maxLen);
    const lastSpace = cut.lastIndexOf(' ');
    let out = (lastSpace > 10 ? cut.slice(0, lastSpace) : cut).trim();
    out = out.replace(/[\s,+\-–—•:|/]+$/g, '').trim();
    out = out.replace(/\s+(e|de|da|do|das|dos|para|pra|com|em|no|na|o|a|um|uma)$/i, '').trim();
    return out.replace(/[\s,+\-–—•:|/]+$/g, '').trim();
  };

  const selectProductInStudio = (prod, varKey = 'all') => {
    if (!prod) return;
    setSelectedFtId(prod.ft_id);
    setSelectedVariationKey(varKey);
    setEditingPostId(null);
    setCarouselSlides([]);
    if (generatedVideo?.url) {
      URL.revokeObjectURL(generatedVideo.url);
      setGeneratedVideo(null);
    }
    const vars = Array.isArray(prod.variacoes) ? prod.variacoes : [];
    const matchedVar = varKey !== 'all'
      ? vars.find((v) => String(v.id || v.nome) === String(varKey)) || null
      : null;
    const cleanTitle = buildVariationCleanTitle(prod, matchedVar);
    const activePhotos = getProductPhotosForSelection(prod, varKey);
    const pixVal = (prod.preco * 0.95).toFixed(2).replace('.', ',');
    setDraft((prev) => ({
      ...prev,
      title: `${postType.toUpperCase()} — ${cleanTitle}`,
      story_headline: truncateAtWord(cleanTitle, 52),
      story_cta: `R$ ${pixVal} no Pix (5% OFF) • aem3d.com.br`,
      mediaUrlsText: activePhotos.slice(0, 6).join('\n'),
    }));
  };

  const handleSelectVariation = (varKey) => {
    if (!baseSelectedProduct) return;
    setSelectedVariationKey(varKey);
    setCarouselSlides([]);
    const vars = Array.isArray(baseSelectedProduct.variacoes) ? baseSelectedProduct.variacoes : [];
    const matchedVar = varKey !== 'all'
      ? vars.find((v) => String(v.id || v.nome) === String(varKey)) || null
      : null;
    const cleanTitle = buildVariationCleanTitle(baseSelectedProduct, matchedVar);
    const activePhotos = getProductPhotosForSelection(baseSelectedProduct, varKey);
    setDraft((prev) => ({
      ...prev,
      title: `${postType.toUpperCase()} — ${cleanTitle}`,
      story_headline: truncateAtWord(cleanTitle, 52),
      mediaUrlsText: activePhotos.slice(0, 6).join('\n'),
    }));
  };

  const handleGenerateAi = async () => {
    if (!selectedProduct) return alert('Selecione um produto primeiro.');
    setGeneratingAi(true);
    try {
      const resp = await fetch('/api/instagram-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_ai',
          product: selectedProduct,
          postType,
          tone,
          includePrice: showPriceInMedia,
          geminiApiKey: mktConfig.geminiApiKey || '',
          customInstructions,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Falha ao gerar conteúdo.');
      }
      const parsedTags = parseHashtagTokens(data.hashtags || '');
      const top5Tags = parsedTags.slice(0, MAX_IG_HASHTAGS);
      if (parsedTags.length > 0) {
        setSuggestedHashtags((prev) => {
          const merged = [...parsedTags];
          const seen = new Set(parsedTags.map((t) => t.toLowerCase()));
          prev.forEach((t) => {
            if (!seen.has(t.toLowerCase())) {
              seen.add(t.toLowerCase());
              merged.push(t);
            }
          });
          return merged.slice(0, 18);
        });
        setSelectedHashtags(top5Tags);
      }
      setDraft((prev) => ({
        ...prev,
        title: data.title || prev.title,
        caption: data.caption || '',
        hashtags: top5Tags.length > 0 ? top5Tags.join(' ') : (data.hashtags || ''),
        reels_script: data.reels_script || '',
        story_headline: data.story_headline || truncateAtWord(selectedProduct.titulo, 52),
        story_cta: data.story_cta || prev.story_cta,
        mediaUrlsText: prev.mediaUrlsText || (selectedProduct.fotos || []).slice(0, 5).join('\n'),
      }));
      if (data.scene1_sub) setScene1Sub(data.scene1_sub);
      if (data.scene2_text) setScene2Text(data.scene2_text);
      if (data.scene3_text) setScene3Text(data.scene3_text);
      if (data.aiWarning) {
        console.warn('[MarketingIa]', data.aiWarning);
      }
    } catch (err) {
      alert('Erro ao gerar conteúdo IA: ' + err.message);
    } finally {
      setGeneratingAi(false);
    }
  };

  const copyText = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedFlag(key);
      setTimeout(() => setCopiedFlag(''), 1800);
    });
  };

  const getRealProductPhotos = () => {
    return Array.isArray(selectedProduct?.fotos) ? selectedProduct.fotos.filter(Boolean) : [];
  };

  const getStudioPhotos = () => {
    const realPhotos = getRealProductPhotos();
    if (realPhotos.length > 0) return realPhotos;
    const manual = draft.mediaUrlsText
      .split('\n')
      .map((s) => s.trim())
      .filter((u) => u && !u.endsWith('.mp4') && !u.endsWith('.webm'));
    return manual;
  };

  const toggleHashtagSelection = (tag) => {
    const norm = String(tag || '').trim();
    if (!norm) return;
    setSelectedHashtags((prev) => {
      const exists = prev.some((t) => t.toLowerCase() === norm.toLowerCase());
      let next;
      if (exists) {
        next = prev.filter((t) => t.toLowerCase() !== norm.toLowerCase());
      } else {
        if (prev.length >= MAX_IG_HASHTAGS) return prev;
        next = [...prev, norm];
      }
      setDraft((d) => ({ ...d, hashtags: next.join(' ') }));
      return next;
    });
  };

  const handleAddCustomHashtag = () => {
    const cleanedBody = String(customHashtagInput || '')
      .trim()
      .replace(/^#+/, '')
      .replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9_]/g, '');
    if (!cleanedBody) return;
    const formatted = `#${cleanedBody}`;
    setSuggestedHashtags((prev) =>
      prev.some((t) => t.toLowerCase() === formatted.toLowerCase()) ? prev : [formatted, ...prev]
    );
    setSelectedHashtags((prev) => {
      if (prev.some((t) => t.toLowerCase() === formatted.toLowerCase())) return prev;
      if (prev.length >= MAX_IG_HASHTAGS) return prev;
      const next = [...prev, formatted];
      setDraft((d) => ({ ...d, hashtags: next.join(' ') }));
      return next;
    });
    setCustomHashtagInput('');
  };

  const handleClearSelectedHashtags = () => {
    setSelectedHashtags([]);
    setDraft((d) => ({ ...d, hashtags: '' }));
  };

  const handleMoveCarouselSlide = (posIdx, dir) => {
    setCarouselSlides((prev) => {
      const targetIdx = posIdx + dir;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(posIdx, 1);
      copy.splice(targetIdx, 0, moved);
      const reindexed = copy.map((sl, i) => ({ ...sl, index: i + 1 }));
      const savedUrls = reindexed.map((s) => s.savedPublicUrl).filter(Boolean);
      if (savedUrls.length === reindexed.length) {
        setDraft((d) => ({ ...d, mediaUrlsText: savedUrls.join('\n') }));
      }
      return reindexed;
    });
  };

  const handleRemoveCarouselSlide = (posIdx) => {
    setCarouselSlides((prev) => {
      const next = prev.filter((_, i) => i !== posIdx).map((sl, i) => ({ ...sl, index: i + 1 }));
      const savedUrls = next.map((s) => s.savedPublicUrl).filter(Boolean);
      if (savedUrls.length > 0) {
        setDraft((d) => ({ ...d, mediaUrlsText: savedUrls.join('\n') }));
      }
      return next;
    });
  };

  const triggerBlobDownload = (blobOrDataUrl, filename) => {
    const a = document.createElement('a');
    if (blobOrDataUrl instanceof Blob) {
      const objUrl = URL.createObjectURL(blobOrDataUrl);
      a.href = objUrl;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
    } else {
      a.href = blobOrDataUrl;
      a.download = filename;
      a.click();
    }
  };

  // Gerador visual de Arte PNG única (Story 1080x1920 ou Feed 1080x1080) com logo oficial
  const handleDownloadArt = async (format = 'story') => {
    if (!selectedProduct) return alert('Selecione um produto para gerar a arte.');
    try {
      const art = await generateSingleArt({
        product: selectedProduct,
        headline: draft.story_headline || selectedProduct.titulo,
        scene2Text,
        showPrice: showPriceInMedia,
        format,
        photos: getStudioPhotos(),
        logoUrl: '/logo.png',
        themeKey: creativeTheme,
        igUsername: mktConfig.igUsername || 'aem3d_',
      });
      triggerBlobDownload(art.blob || art.dataUrl, art.filename);
    } catch (err) {
      alert('Erro ao gerar arte PNG: ' + (err?.message || String(err)));
    }
  };

  const dataUrlToBlob = async (dataUrl) => {
    const res = await fetch(dataUrl);
    return await res.blob();
  };

  // Gerador de Carrossel REAL com IA (Nano Banana / Gemini Image) a partir das fotos reais do produto!
  const handleGenerateAiCarousel = async () => {
    if (!selectedProduct) return alert('Selecione um produto primeiro.');
    if (!mktConfig.geminiApiKey) {
      const goCfg = window.confirm(
        'Para criar imagens de estúdio em tela cheia com IA (Nano Banana / Gemini), cole sua Chave Gemini API na aba "🎯 Tráfego Pago, Feed XML & Pixels".\n\nDeseja ir para lá agora? (Você também pode usar o botão "Carrossel Rápido Grátis" sem chave!)'
      );
      if (goCfg) setActiveTab('traffic');
      return;
    }

    const photos = getStudioPhotos();
    if (photos.length === 0) {
      return alert('Este produto não tem foto cadastrada para servir de referência à IA.');
    }

    const qtyAi = Math.max(1, Math.min(4, Number(aiImageCount || 2)));
    setGeneratingAiArt(true);
    try {
      const callAiImage = async (slideRole, imageUrl, headlineText, subText, slidePrompt) => {
        const combinedPrompt = [slidePrompt, customInstructions]
          .map((s) => String(s || '').trim())
          .filter(Boolean)
          .join('. ');
        const resp = await fetch('/api/instagram-publish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'generate_ai_image',
            product: selectedProduct,
            imageUrl,
            aspect: '4:5',
            slideRole,
            headline: headlineText,
            subline: subText,
            showPrice: showPriceInMedia,
            customPrompt: combinedPrompt,
            geminiApiKey: mktConfig.geminiApiKey,
          }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok || !data.dataUrl) {
          throw new Error(data.error || 'A IA não retornou a imagem.');
        }
        return data;
      };

      const defaultSublines = [
        scene1Sub,
        scene2Text,
        'Acabamento fino em impressão 3D • Conheça na nossa loja aem3d.com.br',
        'Presente criativo com envio para todo o Brasil • aem3d.com.br',
      ];

      const aiPromises = Array.from({ length: qtyAi }, (_, i) => {
        const spec = aiSlideSpecs[i] || { prompt: '', photoIdx: i };
        const safePhotoIdx = Number(spec.photoIdx || 0) < photos.length ? Number(spec.photoIdx || 0) : (i % photos.length);
        const refPhoto = photos[safePhotoIdx] || photos[0];
        const slideRole = i === 0 ? 'capa' : 'detalhe';
        const headlineText = i === 0 ? (draft.story_headline || selectedProduct.titulo) : selectedProduct.titulo;
        const subText = defaultSublines[i] || scene2Text;
        return callAiImage(slideRole, refPhoto, headlineText, subText, spec.prompt || '').then(async (aiRes) => ({
          idx: i + 1,
          dataUrl: aiRes.dataUrl,
          blob: await dataUrlToBlob(aiRes.dataUrl),
          refPhoto,
          slidePrompt: spec.prompt || '',
        }));
      });

      const closingPromise = includeClosingSlide
        ? generateBrandClosingSlide({
            product: selectedProduct,
            scene3Text,
            logoUrl: '/logo.png',
            themeKey: creativeTheme,
            igUsername: mktConfig.igUsername || 'aem3d_',
            width: 1080,
            height: 1350,
          })
        : Promise.resolve(null);

      const [aiGeneratedList, closingSlide] = await Promise.all([
        Promise.all(aiPromises),
        closingPromise,
      ]);

      const batchId = `ai_${Date.now()}`;
      const rawSlides = aiGeneratedList.map((item) => ({
        index: item.idx,
        label: item.idx === 1 ? 'Slide 1 — Arte IA (Capa)' : `Slide ${item.idx} — Arte IA`,
        filename: `AM3D_${selectedProduct.ft_id}_IA_${item.idx}.jpg`,
        dataUrl: item.dataUrl,
        blob: item.blob,
        isAi: true,
        refPhoto: item.refPhoto,
        slidePrompt: item.slidePrompt,
        batchId,
      }));

      if (closingSlide) {
        rawSlides.push({
          ...closingSlide,
          index: qtyAi + 1,
          label: `Slide ${qtyAi + 1} — Logo & Site`,
          filename: `AM3D_${selectedProduct.ft_id}_slide${qtyAi + 1}_logo.jpg`,
          batchId,
        });
      }

      setCarouselSlides(rawSlides);
      setPreviewSlideIdx(0);
      setStudioStep(3);

      // Salvamento automático na nuvem (JPEG 88% ~180 KB em 1080x1350 exato 4:5) e preenchimento automático no Post!
      persistSlidesToGallery(rawSlides, {
        product: selectedProduct,
        source: 'ai_carousel',
        batchId,
      })
        .then((enriched) => {
          if (enriched?.length) {
            setCarouselSlides(enriched);
            const savedUrls = enriched.map((s) => s.savedPublicUrl).filter(Boolean);
            if (savedUrls.length > 0) {
              setPostType(savedUrls.length >= 2 ? 'carousel' : 'feed');
              setDraft((prev) => ({
                ...prev,
                mediaUrlsText: savedUrls.join('\n'),
              }));
            }
          }
        })
        .catch((e) => console.warn('[Galeria] Aviso ao salvar automaticamente:', e));
    } catch (err) {
      alert('Erro ao gerar artes com IA: ' + (err?.message || String(err)));
    } finally {
      setGeneratingAiArt(false);
    }
  };

  // Refaz APENAS 1 slide específico com IA (sem perder os outros slides e pagando só 1 imagem!)
  const handleRegenerateSingleAiSlide = async (slideIdx, inlinePrompt = null) => {
    if (!selectedProduct) return;
    if (!mktConfig.geminiApiKey) {
      return alert('Configure sua Chave Gemini API na aba Tráfego Pago & Pixels primeiro.');
    }
    const photos = getStudioPhotos();
    if (photos.length === 0) return;

    const currentSlide = carouselSlides.find((s) => s.index === slideIdx);
    const specForSlide = aiSlideSpecs[slideIdx - 1] || {};
    const initialHint = currentSlide?.slidePrompt || specForSlide.prompt || '';

    let fixHint = inlinePrompt;
    if (fixHint === null || fixHint === undefined) {
      fixHint = window.prompt(
        `Refazer apenas o Slide ${slideIdx} (mantém os outros intactos).\n\nEscreva ou ajuste a descrição para esta imagem (ex.: "peça sozinha sobre mesa de madeira clara com luz suave"):`,
        initialHint
      );
      if (fixHint === null) return; // Cancelou
    }

    setRegeneratingSlideIdx(slideIdx);
    try {
      const isSlide1 = slideIdx === 1;
      const slideRole = isSlide1 ? 'capa' : 'detalhe';
      const specPhotoIdx = Number(specForSlide.photoIdx ?? slideIdx - 1);
      const imageUrl =
        currentSlide?.refPhoto ||
        photos[specPhotoIdx < photos.length ? specPhotoIdx : ((slideIdx - 1) % photos.length)] ||
        photos[0];
      const headlineText = isSlide1 ? (draft.story_headline || selectedProduct.titulo) : selectedProduct.titulo;
      const subText = isSlide1 ? scene1Sub : scene2Text;
      const combinedCustom = [fixHint.trim(), customInstructions].filter(Boolean).join('. ');

      const resp = await fetch('/api/instagram-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_ai_image',
          product: selectedProduct,
          imageUrl,
          aspect: '4:5',
          slideRole,
          headline: headlineText,
          subline: subText,
          showPrice: showPriceInMedia,
          customPrompt: combinedCustom,
          geminiApiKey: mktConfig.geminiApiKey,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok || !data.dataUrl) {
        throw new Error(data.error || 'A IA não retornou a nova imagem.');
      }
      const newBlob = await dataUrlToBlob(data.dataUrl);
      const existingBatchId = carouselSlides.find((s) => s.batchId)?.batchId || `ai_${Date.now()}`;
      const existingSlide = carouselSlides.find((s) => s.index === slideIdx);
      const updatedSlide = {
        ...(existingSlide || {
          index: slideIdx,
          label: `Slide ${slideIdx} — Arte IA`,
          filename: `AM3D_${selectedProduct.ft_id}_IA_${slideIdx}.jpg`,
        }),
        dataUrl: data.dataUrl,
        blob: newBlob,
        isAi: true,
        refPhoto: imageUrl,
        slidePrompt: fixHint.trim(),
        batchId: existingBatchId,
        savedAssetId: null,
        savedPublicUrl: null,
      };
      setCarouselSlides((prev) =>
        prev.map((sl) => (sl.index === slideIdx ? updatedSlide : sl))
      );

      // Salva automaticamente a nova versão na Galeria e atualiza a URL no Post!
      persistSlidesToGallery([updatedSlide], {
        product: selectedProduct,
        source: 'ai_carousel',
        batchId: existingBatchId,
      })
        .then((enriched) => {
          const saved = enriched?.[0];
          if (saved) {
            setCarouselSlides((prev) => {
              const next = prev.map((sl) => (sl.index === slideIdx ? saved : sl));
              const savedUrls = next.map((s) => s.savedPublicUrl).filter(Boolean);
              if (savedUrls.length > 0) {
                setDraft((dPrev) => ({ ...dPrev, mediaUrlsText: savedUrls.join('\n') }));
              }
              return next;
            });
          }
        })
        .catch((e) => console.warn('[Galeria] Aviso ao salvar slide refeito:', e));
    } catch (err) {
      alert(`Erro ao refazer Slide ${slideIdx}: ` + (err?.message || String(err)));
    } finally {
      setRegeneratingSlideIdx(null);
    }
  };

  // Salva slides otimizados (JPEG 88% ~180 KB) no Supabase Storage + tabela marketing_assets
  const persistSlidesToGallery = async (slidesList, { product, source = 'ai_carousel', batchId } = {}) => {
    if (!Array.isArray(slidesList) || slidesList.length === 0) return [];
    const prod = product || selectedProduct;
    const ftId = prod?.ft_id || 'geral';
    const ftSlug = String(ftId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const varName = prod?.activeVariation?.nome || (Array.isArray(prod?.variacoes) && prod.variacoes.length > 0 ? 'Todas (mix)' : '');
    const batch = batchId || `${source}_${Date.now()}`;

    setSavingToGallery(true);
    try {
      const enriched = [];
      const dbRows = [];

      for (const sl of slidesList) {
        if (sl.savedPublicUrl && sl.savedAssetId) {
          enriched.push(sl);
          continue;
        }
        let uploadBlob = sl.blob;
        try {
          uploadBlob = await convertImageToOptimizedJpegBlob(sl.blob || sl.dataUrl, {
            exactSize: { width: 1080, height: 1350 },
            quality: 0.88,
          });
        } catch (convErr) {
          console.warn('[Galeria] Fallback sem conversão JPEG:', convErr);
        }
        if (!uploadBlob && sl.dataUrl) {
          uploadBlob = await dataUrlToBlob(sl.dataUrl);
        }
        const isJpeg = uploadBlob?.type === 'image/jpeg';
        const ext = isJpeg ? 'jpg' : 'png';
        const uniqueStamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const path = `marketing/galeria/${ftSlug}/${batch}_s${sl.index}_${uniqueStamp}.${ext}`;

        const { error: upErr } = await supabase.storage
          .from('produtos')
          .upload(path, uploadBlob, {
            contentType: isJpeg ? 'image/jpeg' : (uploadBlob?.type || 'image/png'),
            upsert: true,
          });
        if (upErr) throw upErr;

        const { data: pubData } = supabase.storage.from('produtos').getPublicUrl(path);
        const publicUrl = pubData?.publicUrl || '';

        dbRows.push({
          empresa_id: empresaId,
          ft_id: ftId,
          product_name: prod?.titulo || ftId,
          variation_name: varName || null,
          batch_id: batch,
          source,
          slide_index: Number(sl.index || 1),
          label: sl.label || `Slide ${sl.index || 1}`,
          storage_path: path,
          public_url: publicUrl,
          file_size_bytes: Number(uploadBlob?.size || 0),
        });

        enriched.push({
          ...sl,
          batchId: batch,
          savedPublicUrl: publicUrl,
          savedStoragePath: path,
          savedSizeBytes: Number(uploadBlob?.size || 0),
        });
      }

      if (dbRows.length > 0) {
        const { data: inserted, error: insErr } = await supabase
          .from('marketing_assets')
          .insert(dbRows)
          .select('*');
        if (insErr) throw insErr;

        if (Array.isArray(inserted) && inserted.length > 0) {
          setSavedAssets((prev) => [...inserted, ...prev]);
          const byUrl = new Map(inserted.map((r) => [r.public_url, r]));
          return enriched.map((sl) => {
            const match = byUrl.get(sl.savedPublicUrl);
            return match ? { ...sl, savedAssetId: match.id } : sl;
          });
        }
      }
      return enriched;
    } finally {
      setSavingToGallery(false);
    }
  };

  const handleSaveCurrentCarouselToGallery = async () => {
    if (carouselSlides.length === 0 || !selectedProduct) return;
    try {
      const hasAi = carouselSlides.some((s) => s.isAi);
      const batchId = carouselSlides.find((s) => s.batchId)?.batchId || `${hasAi ? 'ai' : 'quick'}_${Date.now()}`;
      const enriched = await persistSlidesToGallery(carouselSlides, {
        product: selectedProduct,
        source: hasAi ? 'ai_carousel' : 'quick_carousel',
        batchId,
      });
      if (enriched?.length) setCarouselSlides(enriched);
      alert('☁️ Artes salvas na Galeria da nuvem (otimizadas em JPEG leve)!');
    } catch (err) {
      alert('Erro ao salvar na Galeria: ' + (err?.message || String(err)));
    }
  };

  const handleDeleteGalleryAsset = async (asset) => {
    if (!asset?.id) return;
    if (!window.confirm(`Excluir esta arte (${asset.label || asset.ft_id}) da nuvem?`)) return;
    setDeletingAssetId(asset.id);
    try {
      if (asset.storage_path) {
        await supabase.storage.from('produtos').remove([asset.storage_path]);
      }
      const { error } = await supabase.from('marketing_assets').delete().eq('id', asset.id);
      if (error) throw error;
      setSavedAssets((prev) => prev.filter((a) => a.id !== asset.id));
    } catch (err) {
      alert('Erro ao excluir arte: ' + (err?.message || String(err)));
    } finally {
      setDeletingAssetId(null);
    }
  };

  const handleDeleteGalleryBatch = async (batchAssets) => {
    if (!Array.isArray(batchAssets) || batchAssets.length === 0) return;
    if (!window.confirm(`Excluir todas as ${batchAssets.length} imagens deste carrossel da nuvem?`)) return;
    const ids = batchAssets.map((a) => a.id);
    const paths = batchAssets.map((a) => a.storage_path).filter(Boolean);
    setDeletingAssetId(ids[0]);
    try {
      if (paths.length > 0) {
        await supabase.storage.from('produtos').remove(paths);
      }
      const { error } = await supabase.from('marketing_assets').delete().in('id', ids);
      if (error) throw error;
      const idSet = new Set(ids);
      setSavedAssets((prev) => prev.filter((a) => !idSet.has(a.id)));
    } catch (err) {
      alert('Erro ao excluir carrossel: ' + (err?.message || String(err)));
    } finally {
      setDeletingAssetId(null);
    }
  };

  const handleDownloadRemoteAsset = async (asset) => {
    if (!asset?.public_url) return;
    try {
      const res = await fetch(asset.public_url);
      const blob = await res.blob();
      const ext = blob.type?.includes('png') ? 'png' : 'jpg';
      triggerBlobDownload(blob, `AM3D_${asset.ft_id || 'arte'}_slide${asset.slide_index || 1}.${ext}`);
    } catch {
      window.open(asset.public_url, '_blank');
    }
  };

  const handleLoadGalleryBatchIntoStudio = (batchAssets) => {
    if (!Array.isArray(batchAssets) || batchAssets.length === 0) return;
    // Se algum slide foi refeito no mesmo lote, mantém apenas a versão mais recente de cada slide_index
    const newestBySlide = new Map();
    [...batchAssets]
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
      .forEach((a) => {
        const key = Number(a.slide_index || 0);
        if (!newestBySlide.has(key)) newestBySlide.set(key, a);
      });
    const ordered = Array.from(newestBySlide.values()).sort(
      (a, b) => Number(a.slide_index || 0) - Number(b.slide_index || 0)
    );
    const first = ordered[0];
    const prod = catalogProducts.find((p) => p.ft_id === first.ft_id);
    if (prod) {
      let varKey = 'all';
      if (first.variation_name && first.variation_name !== 'Todas (mix)' && Array.isArray(prod.variacoes)) {
        const mv = prod.variacoes.find((v) => String(v.nome || '').toLowerCase() === String(first.variation_name).toLowerCase());
        if (mv) varKey = String(mv.id || mv.nome);
      }
      selectProductInStudio(prod, varKey);
    }
    const loadedSlides = ordered.map((a, idx) => ({
      index: Number(a.slide_index || idx + 1),
      label: a.label || `Slide ${idx + 1}`,
      filename: `AM3D_${a.ft_id || 'arte'}_slide${a.slide_index || idx + 1}.jpg`,
      dataUrl: a.public_url,
      blob: null,
      isAi: a.source === 'ai_carousel',
      batchId: a.batch_id,
      savedAssetId: a.id,
      savedPublicUrl: a.public_url,
      savedStoragePath: a.storage_path,
      savedSizeBytes: a.file_size_bytes,
    }));
    setCarouselSlides(loadedSlides);
    setPreviewSlideIdx(0);
    setPostType(ordered.length >= 2 ? 'carousel' : 'feed');
    setDraft((prev) => ({
      ...prev,
      mediaUrlsText: ordered.map((a) => a.public_url).filter(Boolean).join('\n'),
    }));
    setStudioStep(3);
    setActiveTab('studio');
  };

  const handleUseGalleryBatchInPost = (batchAssets) => {
    handleLoadGalleryBatchIntoStudio(batchAssets);
    setPostType(batchAssets.length > 1 ? 'carousel' : 'feed');
  };

  // Gerador de Carrossel Rápido Gratuito (3 imagens 1080x1350 Full-Bleed 4:5 sem quadradinho)
  const handleGenerateCarousel = async () => {
    if (!selectedProduct) return alert('Selecione um produto para gerar o carrossel.');
    setGeneratingCarousel(true);
    try {
      const slides = await generateCarouselSlides({
        product: selectedProduct,
        headline: draft.story_headline || selectedProduct.titulo,
        scene1Sub,
        scene2Text,
        scene3Text,
        showPrice: showPriceInMedia,
        badgeTop: creativeBadge,
        photos: getStudioPhotos(),
        logoUrl: '/logo.png',
        themeKey: creativeTheme,
        igUsername: mktConfig.igUsername || 'aem3d_',
      });
      setCarouselSlides(slides);
      setPreviewSlideIdx(0);
      setStudioStep(3);
    } catch (err) {
      alert('Erro ao gerar carrossel: ' + (err?.message || String(err)));
    } finally {
      setGeneratingCarousel(false);
    }
  };

  const handleDownloadAllCarousel = () => {
    carouselSlides.forEach((sl, idx) => {
      setTimeout(() => {
        if (sl.blob || (sl.dataUrl && sl.dataUrl.startsWith('data:'))) {
          triggerBlobDownload(sl.blob || sl.dataUrl, sl.filename);
        } else if (sl.savedPublicUrl || sl.dataUrl) {
          handleDownloadRemoteAsset({
            public_url: sl.savedPublicUrl || sl.dataUrl,
            ft_id: selectedProduct?.ft_id,
            slide_index: sl.index,
          });
        }
      }, idx * 250);
    });
  };

  // Sobe os slides do Carrossel para o Supabase Storage (reutilizando os já salvos na Galeria!) e preenche no Post
  const handleUploadCarouselToPost = async (silent = false) => {
    if (carouselSlides.length === 0) return;
    setUploadingMedia(true);
    try {
      const hasAi = carouselSlides.some((s) => s.isAi);
      const batchId = carouselSlides.find((s) => s.batchId)?.batchId || `${hasAi ? 'ai' : 'quick'}_${Date.now()}`;
      const enriched = await persistSlidesToGallery(carouselSlides, {
        product: selectedProduct,
        source: hasAi ? 'ai_carousel' : 'quick_carousel',
        batchId,
      });
      if (enriched?.length) setCarouselSlides(enriched);
      const uploadedUrls = enriched.map((sl) => sl.savedPublicUrl).filter(Boolean);
      setPostType(uploadedUrls.length >= 2 ? 'carousel' : 'feed');
      setDraft((prev) => ({
        ...prev,
        title: prev.title || `${uploadedUrls.length >= 2 ? 'CARROSSEL' : 'FEED'} — ${selectedProduct?.titulo || ''}`,
        mediaUrlsText: uploadedUrls.join('\n'),
      }));
      if (!silent) {
        alert(`☁️ Os ${uploadedUrls.length} slides estão salvos na Galeria e prontos no post!`);
      }
    } catch (err) {
      alert('Erro ao enviar carrossel para a nuvem: ' + (err?.message || String(err)));
    } finally {
      setUploadingMedia(false);
    }
  };

  const stopAudioPreview = () => {
    if (audioPreviewRef.current) {
      audioPreviewRef.current.stop();
      audioPreviewRef.current = null;
    }
    setPreviewingAudio(false);
  };

  const handleToggleAudioPreview = async () => {
    if (previewingAudio) {
      stopAudioPreview();
      return;
    }
    if (!reelsAudioTrack || reelsAudioTrack === 'none') return;
    if (reelsAudioTrack === 'custom' && !customAudioFile) {
      alert('Escolha primeiro um arquivo de áudio (.mp3 / .wav) para ouvir a prévia.');
      return;
    }
    try {
      setPreviewingAudio(true);
      const ctrl = await startAudioPreview({
        trackKey: reelsAudioTrack,
        customAudioFile,
        volume: 0.78,
        durationSec: 8,
        onEnded: () => {
          audioPreviewRef.current = null;
          setPreviewingAudio(false);
        },
      });
      audioPreviewRef.current = ctrl;
    } catch (err) {
      setPreviewingAudio(false);
      alert('Não foi possível reproduzir o áudio: ' + (err?.message || String(err)));
    }
  };

  const handleGenerateMeshyPrompt = async () => {
    if (!selectedProduct) return alert('Selecione um produto primeiro.');
    setGeneratingMeshyPrompt(true);
    try {
      const resp = await fetch('/api/instagram-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_meshy_prompt',
          product: selectedProduct,
          userIdea: meshyUserIdea,
          cameraStyle: meshyCameraStyle,
          durationSec: meshyDuration,
          geminiApiKey: mktConfig.geminiApiKey || '',
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || 'Falha ao gerar prompt para o Meshy.');
      setMeshyPromptResult(data);
    } catch (err) {
      alert('Erro ao gerar prompt Meshy: ' + (err?.message || String(err)));
    } finally {
      setGeneratingMeshyPrompt(false);
    }
  };

  const handleDownloadBasePhotoForMeshy = async (overrideUrl = null) => {
    if (!selectedProduct) return;
    const realList = getRealProductPhotos();
    const safeIdx = realList.length > 0 ? Math.min(meshyPhotoIdx, realList.length - 1) : 0;
    const url = overrideUrl || realList[safeIdx] || getStudioPhotos()[0];
    if (!url) return alert('Este produto não tem foto cadastrada.');
    setExportingMeshyPhoto(true);
    try {
      const verticalBlob = await exportVerticalMeshyBasePhoto(url);
      triggerBlobDownload(verticalBlob, `AM3D_${selectedProduct.ft_id}_vertical_9x16_meshy.jpg`);
    } catch (err) {
      alert('Erro ao preparar foto 9:16 para o Meshy: ' + (err?.message || String(err)));
    } finally {
      setExportingMeshyPhoto(false);
    }
  };

  const handleCycleSceneSuggestion = async (slotKey, { mediaMode = 'image', slideIndex = 1, imageUrl = '', forceNew = false, applyValue }) => {
    if (!selectedProduct) return alert('Selecione um produto primeiro.');
    const ctxKey = `${selectedProduct.ft_id}__${selectedVariationKey}__${mediaMode}`;
    const existing = sceneSuggestionsMap[slotKey];

    // Se já carregou sugestões para este produto/slot e não pediu novas, apenas avança para a próxima instantaneamente!
    if (!forceNew && existing && existing.ctxKey === ctxKey && Array.isArray(existing.ideas) && existing.ideas.length > 0) {
      const nextCursor = (existing.cursor + 1) % existing.ideas.length;
      setSceneSuggestionsMap((prev) => ({
        ...prev,
        [slotKey]: { ...existing, cursor: nextCursor },
      }));
      if (typeof applyValue === 'function') applyValue(existing.ideas[nextCursor]);
      return;
    }

    setSceneSuggestionsMap((prev) => ({
      ...prev,
      [slotKey]: { ...(prev[slotKey] || {}), ctxKey, loading: true },
    }));
    try {
      const resp = await fetch('/api/instagram-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'suggest_scene_ideas',
          product: selectedProduct,
          imageUrl,
          mediaMode,
          slideIndex,
          tone,
          existingIdeas: existing?.ctxKey === ctxKey ? (existing.ideas || []) : [],
          geminiApiKey: mktConfig.geminiApiKey || '',
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok || !Array.isArray(data.suggestions) || data.suggestions.length === 0) {
        throw new Error(data.error || 'Não foi possível gerar sugestões de cena.');
      }
      setSceneSuggestionsMap((prev) => ({
        ...prev,
        [slotKey]: {
          ideas: data.suggestions,
          cursor: 0,
          ctxKey,
          loading: false,
        },
      }));
      if (typeof applyValue === 'function') applyValue(data.suggestions[0]);
    } catch (err) {
      setSceneSuggestionsMap((prev) => ({
        ...prev,
        [slotKey]: { ...(prev[slotKey] || {}), loading: false },
      }));
      alert('Erro ao gerar sugestões de cena: ' + (err?.message || String(err)));
    }
  };

  // Sobe automaticamente o vídeo Reels gerado/importado para o Supabase Storage (evitando perder o vídeo ao agendar!)
  const uploadGeneratedVideoToCloud = async (videoObj, ftIdArg = '') => {
    if (!videoObj) return null;
    if (videoObj.publicUrl && /^https?:\/\//i.test(videoObj.publicUrl)) {
      return videoObj.publicUrl;
    }
    if (!videoObj.blob) return null;
    const ftSlug = String(ftIdArg || selectedProduct?.ft_id || 'reels').replace(/[^a-zA-Z0-9_-]/g, '_');
    const ext = videoObj.ext || 'mp4';
    const path = `marketing/${ftSlug}_${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from('produtos')
      .upload(path, videoObj.blob, {
        contentType: videoObj.mimeType || (ext === 'mp4' ? 'video/mp4' : 'video/webm'),
        upsert: true,
      });
    if (upErr) throw upErr;
    const { data: pubData } = supabase.storage.from('produtos').getPublicUrl(path);
    return pubData?.publicUrl || null;
  };

  const handleImportMeshyVideo = async (file) => {
    if (!file) return;
    if (!selectedProduct) return alert('Selecione um produto primeiro.');
    stopAudioPreview();
    setImportingMeshyVideo(true);
    setGeneratingVideo(true);
    setVideoProgress(2);
    if (generatedVideo?.url) {
      URL.revokeObjectURL(generatedVideo.url);
      setGeneratedVideo(null);
    }
    try {
      const res = await composeMeshyVideoWithOutro({
        videoFile: file,
        product: selectedProduct,
        scene3Text,
        logoUrl: '/logo.png',
        themeKey: creativeTheme,
        igUsername: mktConfig.igUsername || 'aem3d_',
        addOutro: meshyAddOutro,
        audioTrackKey: reelsAudioTrack,
        customAudioFile,
        onProgress: (pct) => setVideoProgress(pct),
      });
      // Sobe automaticamente na nuvem e já preenche draft.mediaUrlsText com a URL real do vídeo!
      let cloudUrl = null;
      try {
        cloudUrl = await uploadGeneratedVideoToCloud(res, selectedProduct?.ft_id);
      } catch (upErr) {
        console.warn('[Reels] Aviso ao subir vídeo do Meshy automaticamente:', upErr);
      }
      setGeneratedVideo({ ...res, publicUrl: cloudUrl });
      setPostType('reels');
      if (cloudUrl) {
        setDraft((prev) => ({
          ...prev,
          title: prev.title || `REELS — ${selectedProduct?.titulo || ''}`,
          mediaUrlsText: cloudUrl,
        }));
      }
      setStudioStep(3);
    } catch (err) {
      alert('Erro ao importar vídeo do Meshy: ' + (err?.message || String(err)));
    } finally {
      setImportingMeshyVideo(false);
      setGeneratingVideo(false);
    }
  };

  // Gerador de Vídeo Reels Animado gratuito (9:16 • 12 segundos)
  const handleGenerateReelsVideo = async () => {
    if (!selectedProduct) return alert('Selecione um produto para gerar o vídeo Reels.');
    if (reelsAudioTrack === 'custom' && !customAudioFile) {
      return alert('Selecione um arquivo de áudio (.mp3 / .wav) ou mude a opção de áudio do Reels.');
    }
    stopAudioPreview();
    setGeneratingVideo(true);
    setVideoProgress(1);
    if (generatedVideo?.url) {
      URL.revokeObjectURL(generatedVideo.url);
      setGeneratedVideo(null);
    }
    try {
      // Se o usuário acabou de gerar artes com IA, usa elas automaticamente no Vídeo Reels!
      const aiGeneratedUrls = carouselSlides.filter((s) => s.isAi && s.dataUrl).map((s) => s.dataUrl);
      const videoPhotos = aiGeneratedUrls.length > 0 ? aiGeneratedUrls : getStudioPhotos();

      const res = await generateReelsVideo({
        product: selectedProduct,
        headline: draft.story_headline || selectedProduct.titulo,
        scene1Sub,
        scene2Text,
        scene3Text,
        showPrice: showPriceInMedia,
        badgeTop: creativeBadge,
        photos: videoPhotos,
        logoUrl: '/logo.png',
        themeKey: creativeTheme,
        igUsername: mktConfig.igUsername || 'aem3d_',
        audioTrackKey: reelsAudioTrack,
        customAudioFile,
        onProgress: (pct) => setVideoProgress(pct),
      });
      // Sobe automaticamente para a nuvem e substitui as fotos pela URL real do vídeo no post!
      let cloudUrl = null;
      try {
        cloudUrl = await uploadGeneratedVideoToCloud(res, selectedProduct?.ft_id);
      } catch (upErr) {
        console.warn('[Reels] Aviso ao subir vídeo gerado automaticamente:', upErr);
      }
      setGeneratedVideo({ ...res, publicUrl: cloudUrl });
      setPostType('reels');
      if (cloudUrl) {
        setDraft((prev) => ({
          ...prev,
          title: prev.title || `REELS — ${selectedProduct?.titulo || ''}`,
          mediaUrlsText: cloudUrl,
        }));
      }
      setStudioStep(3);
    } catch (err) {
      alert('Erro ao gerar vídeo Reels: ' + (err?.message || String(err)));
    } finally {
      setGeneratingVideo(false);
    }
  };

  const handleUploadVideoToPost = async () => {
    if (!generatedVideo?.blob && !generatedVideo?.publicUrl) return;
    setUploadingMedia(true);
    try {
      const pubUrl = await uploadGeneratedVideoToCloud(generatedVideo, selectedProduct?.ft_id);
      if (pubUrl) {
        setGeneratedVideo((prev) => (prev ? { ...prev, publicUrl: pubUrl } : prev));
        setPostType('reels');
        setDraft((prev) => ({
          ...prev,
          title: prev.title || `REELS — ${selectedProduct?.titulo || ''}`,
          mediaUrlsText: pubUrl,
        }));
        alert('☁️ Vídeo Reels salvo na nuvem e anexado ao post! (Obs.: se o navegador gravou em .webm, recomendamos baixar para postar no app ou usar Chrome atualizado para gerar .mp4 direto para a API.)');
      }
    } catch (err) {
      alert('Erro ao enviar vídeo para a nuvem: ' + (err?.message || String(err)));
    } finally {
      setUploadingMedia(false);
    }
  };

  // Garante que TODA imagem enviada à Graph API do Instagram seja JPEG puro e com proporção válida (nunca .webp!)
  const ensureInstagramReadyMediaUrls = async (rawUrls, targetType = 'feed') => {
    const clean = (Array.isArray(rawUrls) ? rawUrls : []).map((u) => String(u || '').trim()).filter(Boolean);
    if (clean.length === 0 || targetType === 'reels') return clean;

    const isCarousel = targetType === 'carousel' && clean.length >= 2;
    const isStory = targetType === 'story';
    const readyUrls = [];

    for (let i = 0; i < clean.length; i++) {
      const url = clean[i];
      if (/\.(mp4|mov|webm)(\?|$)/i.test(url)) {
        readyUrls.push(url);
        continue;
      }

      const isAlreadyGalleryJpg = url.includes('/marketing/galeria/') && /\.jpe?g(\?|$)/i.test(url);
      const isAlreadyIgReadyJpg = url.includes('/marketing/ig_ready/') && /\.jpe?g(\?|$)/i.test(url);
      const isWebpOrPng = /\.(webp|png|avif)(\?|$)/i.test(url);

      if (isAlreadyIgReadyJpg || (isAlreadyGalleryJpg && !isStory && !isCarousel)) {
        readyUrls.push(url);
        continue;
      }

      try {
        const needsProxy = !url.includes(window.location.host) && !url.startsWith('data:');
        const fetchSrc = needsProxy
          ? `/api/instagram-publish?img_proxy=${encodeURIComponent(url)}`
          : url;

        const resp = await fetch(fetchSrc);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const origBlob = await resp.blob();

        const jpegBlob = await convertImageToOptimizedJpegBlob(origBlob, {
          exactSize: isCarousel
            ? { width: 1080, height: 1350 }
            : isStory
            ? { width: 1080, height: 1920 }
            : null,
          enforceInstagramFeedRatio: !isCarousel && !isStory,
          maxWidth: 1080,
          maxHeight: isStory ? 1920 : 1350,
          quality: 0.89,
        });

        const path = `marketing/ig_ready/${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}.jpg`;
        const { error: upErr } = await supabase.storage
          .from('produtos')
          .upload(path, jpegBlob, { contentType: 'image/jpeg', upsert: true });
        if (upErr) throw upErr;

        const { data: pubData } = supabase.storage.from('produtos').getPublicUrl(path);
        readyUrls.push(pubData?.publicUrl || url);
      } catch (convErr) {
        console.warn('[IG Sanitizer] Falha ao converter imagem, tentando original:', convErr);
        if (isWebpOrPng) {
          throw new Error(
            'Uma das imagens está em formato .webp (que o Instagram não aceita) e não pôde ser convertida automaticamente. Gere o Carrossel ou escolha uma foto .jpg.'
          );
        }
        readyUrls.push(url);
      }
    }

    return readyUrls;
  };

  const handleSavePost = async (targetStatus = 'draft') => {
    if (!draft.caption.trim()) return alert('Gere ou escreva uma legenda antes de salvar.');
    let rawMediaUrls = draft.mediaUrlsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    if (targetStatus === 'scheduled' && !draft.scheduledAt) {
      return alert('Escolha a data e hora para agendar o post.');
    }

    setSavingPost(true);
    try {
      // Rede de segurança: se for REELS e houver vídeo gerado na memória ainda não salvo em mediaUrlsText, sobe automaticamente agora!
      const hasVideoUrl = rawMediaUrls.some((u) => /\.(mp4|mov|m4v|webm)(\?|$)/i.test(u));
      if ((postType === 'reels' || postType === 'shopee_video') && !hasVideoUrl && (generatedVideo?.publicUrl || generatedVideo?.blob)) {
        const autoVidUrl = await uploadGeneratedVideoToCloud(generatedVideo, selectedProduct?.ft_id);
        if (autoVidUrl) {
          rawMediaUrls = [autoVidUrl];
          setGeneratedVideo((prev) => (prev ? { ...prev, publicUrl: autoVidUrl } : prev));
          setDraft((prev) => ({ ...prev, mediaUrlsText: autoVidUrl }));
        }
      }

      if (targetStatus === 'scheduled' && rawMediaUrls.length === 0) {
        throw new Error('Para agendar publicação automática no Instagram, informe pelo menos 1 URL de imagem (ou vídeo para Reels).');
      }
      if (targetStatus === 'scheduled' && postType === 'reels' && !rawMediaUrls.some((u) => /\.(mp4|mov|m4v|webm)(\?|$)/i.test(u))) {
        throw new Error('Este post está como REELS mas ainda não possui arquivo de vídeo (.mp4) anexado! Gere/importe o vídeo no Passo 2 ou mude o formato para Carrossel.');
      }
      if (targetStatus === 'scheduled' && postType === 'reels' && rawMediaUrls.some((u) => /\.webm(\?|$)/i.test(u))) {
        const keepWebm = window.confirm(
          '⚠️ Atenção: seu navegador gravou este vídeo em .webm, e a API do Instagram só aceita .mp4/.mov para publicação automática.\n\nRecomendado usar Chrome/Edge atualizado (grava em .mp4) ou subir um vídeo .mp4 do Meshy.\n\nDeseja agendar mesmo assim?'
        );
        if (!keepWebm) {
          setSavingPost(false);
          return;
        }
      }

      const effectivePostType = postType === 'feed' && rawMediaUrls.length >= 2 ? 'carousel' : postType;
      const mediaUrls =
        targetStatus === 'scheduled'
          ? await ensureInstagramReadyMediaUrls(rawMediaUrls, effectivePostType)
          : rawMediaUrls;

      const payload = {
        empresa_id: empresaId,
        ft_id: selectedProduct?.ft_id || null,
        product_name: selectedProduct?.titulo || draft.title || 'Post AM3D',
        post_type: effectivePostType,
        tone,
        title: draft.title || selectedProduct?.titulo || 'Post AM3D',
        caption: draft.caption,
        hashtags: draft.hashtags,
        reels_script: draft.reels_script,
        media_urls: mediaUrls,
        product_url: selectedProduct?.url || STORE_URL,
        status: targetStatus,
        scheduled_at: targetStatus === 'scheduled' ? new Date(draft.scheduledAt).toISOString() : null,
        error_message: null,
        updated_at: new Date().toISOString(),
      };

      if (editingPostId) {
        const { error } = await supabase
          .from('marketing_posts')
          .update(payload)
          .eq('id', editingPostId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('marketing_posts').insert(payload);
        if (error) throw error;
      }

      await loadAllData();
      alert(
        targetStatus === 'scheduled'
          ? '📅 Post agendado no calendário! Quando chegar o horário (e o Instagram estiver conectado), o robô na nuvem publica automaticamente.'
          : '💾 Rascunho salvo no Calendário com sucesso!'
      );
      setActiveTab('calendar');
    } catch (err) {
      alert('Erro ao salvar post: ' + err.message);
    } finally {
      setSavingPost(false);
    }
  };

  const handlePublishPostNow = async (postObj) => {
    if (!mktConfig.igAccountId || !mktConfig.igAccessToken) {
      alert('Conecte primeiro o Instagram Account ID e o Access Token na aba "🎯 Tráfego, Feed & Pixels".');
      setActiveTab('traffic');
      return;
    }
    const baseType = postObj.post_type || postType;
    let rawUrls = Array.isArray(postObj.media_urls)
      ? postObj.media_urls
      : draft.mediaUrlsText.split('\n').map((s) => s.trim()).filter(Boolean);

    // Se estiver publicando do Estúdio como REELS com vídeo gerado em memória ainda não anexado, sobe automaticamente antes de publicar!
    const hasVideoUrlNow = rawUrls.some((u) => /\.(mp4|mov|m4v|webm)(\?|$)/i.test(u));
    if (baseType === 'reels' && !hasVideoUrlNow && !postObj.id && (generatedVideo?.publicUrl || generatedVideo?.blob)) {
      setPublishingNow(true);
      try {
        const autoVidUrl = await uploadGeneratedVideoToCloud(generatedVideo, selectedProduct?.ft_id);
        if (autoVidUrl) {
          rawUrls = [autoVidUrl];
          setGeneratedVideo((prev) => (prev ? { ...prev, publicUrl: autoVidUrl } : prev));
          setDraft((prev) => ({ ...prev, mediaUrlsText: autoVidUrl }));
        }
      } catch (upErr) {
        setPublishingNow(false);
        return alert('Erro ao subir vídeo Reels para a nuvem: ' + (upErr?.message || String(upErr)));
      }
      setPublishingNow(false);
    }

    if (baseType === 'reels' && !rawUrls.some((u) => /\.(mp4|mov|m4v|webm)(\?|$)/i.test(u))) {
      return alert('⚠️ Este post está marcado como REELS, mas contém apenas fotos (.jpg) e nenhum vídeo (.mp4). Clique em Editar para gerar/importar o vídeo ou mude o formato para Carrossel.');
    }

    const effectivePostType = baseType === 'feed' && rawUrls.length >= 2 ? 'carousel' : baseType;
    const rawHashtagTokens = parseHashtagTokens(postObj.hashtags || '');
    if (rawHashtagTokens.length > MAX_IG_HASHTAGS) {
      alert(`⚠️ O Instagram permite no máximo ${MAX_IG_HASHTAGS} hashtags por postagem (você tem ${rawHashtagTokens.length}). Desmarque o excesso no Passo 3 antes de publicar.`);
      return;
    }
    const formatDesc =
      effectivePostType === 'carousel'
        ? `CARROSSEL (${rawUrls.length} imagens)`
        : effectivePostType === 'reels'
        ? 'REELS (vídeo)'
        : effectivePostType === 'story'
        ? 'STORY'
        : 'FEED (1 foto)';

    if (!window.confirm(`Deseja publicar ${formatDesc} — "${postObj.title || postObj.product_name}" AGORA no Instagram @${mktConfig.igUsername || 'aem3d_'}?`)) {
      return;
    }

    setPublishingNow(true);
    try {
      const readyMediaUrls = await ensureInstagramReadyMediaUrls(rawUrls, effectivePostType);

      const resp = await fetch('/api/instagram-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'publish_now',
          postId: postObj.id || null,
          igAccountId: mktConfig.igAccountId,
          igAccessToken: mktConfig.igAccessToken,
          postType: effectivePostType,
          caption: postObj.caption,
          hashtags: postObj.hashtags,
          mediaUrls: readyMediaUrls,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || 'Falha ao publicar no Instagram.');
      await loadAllData();
      alert(`🚀 Publicado no Instagram com sucesso!${data.igPermalink ? `\n\nLink: ${data.igPermalink}` : ''}`);
    } catch (err) {
      alert('Erro ao publicar no Instagram: ' + err.message);
    } finally {
      setPublishingNow(false);
    }
  };

  const handleDeletePost = async (postId) => {
    if (!window.confirm('Excluir este post do calendário?')) return;
    try {
      await supabase.from('marketing_posts').delete().eq('id', postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    } catch (err) {
      alert('Erro ao excluir: ' + err.message);
    }
  };

  const handleLoadPostToStudio = (post) => {
    setEditingPostId(post.id);
    if (post.ft_id) setSelectedFtId(post.ft_id);
    setPostType(post.post_type || 'feed');
    setTone(post.tone || 'venda_direta');
    const loadedTags = parseHashtagTokens(post.hashtags || '');
    if (loadedTags.length > 0) {
      setSuggestedHashtags((prev) => {
        const seen = new Set(loadedTags.map((t) => t.toLowerCase()));
        return [...loadedTags, ...prev.filter((t) => !seen.has(t.toLowerCase()))].slice(0, 18);
      });
      setSelectedHashtags(loadedTags.slice(0, MAX_IG_HASHTAGS));
    }
    setDraft({
      title: post.title || '',
      caption: post.caption || '',
      hashtags: loadedTags.slice(0, MAX_IG_HASHTAGS).join(' '),
      reels_script: post.reels_script || '',
      story_headline: post.product_name || post.title || '',
      story_cta: 'aem3d.com.br • 5% OFF no Pix',
      mediaUrlsText: (Array.isArray(post.media_urls) ? post.media_urls : []).join('\n'),
      scheduledAt: toLocalDatetimeInput(post.scheduled_at),
    });
    setStudioStep(3);
    setActiveTab('studio');
  };

  const handleCheckScheduledNow = async () => {
    setCheckingSchedule(true);
    try {
      const resp = await fetch('/api/sync-sales?mode=publish_instagram', { method: 'POST' });
      const data = await resp.json();
      await loadAllData();
      alert(
        data.published > 0
          ? `🚀 ${data.published} post(s) agendado(s) publicado(s) no Instagram!`
          : `Verificado! Motivo: ${data.reason || 'nenhum post vencido no momento'}.`
      );
    } catch (err) {
      alert('Erro ao verificar agendamentos: ' + err.message);
    } finally {
      setCheckingSchedule(false);
    }
  };

  const handleSaveMktConfig = async () => {
    setSavingConfig(true);
    try {
      const cleanCfg = {
        ...mktConfig,
        feedMinStock: Math.max(1, parseInt(mktConfig.feedMinStock, 10) || 1),
      };
      const { error } = await supabase
        .from('ecommerce_channel_defaults')
        .upsert(
          {
            channel_id: 'marketing_config',
            empresa_id: empresaId,
            nome: 'Configurações de Marketing, Instagram IA & Pixels',
            settings: cleanCfg,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'channel_id' }
        );
      if (error) throw error;
      setMktConfig(cleanCfg);
      alert('✅ Configurações salvas! O site aem3d.com.br e o Feed XML já usam esses dados automaticamente.');
    } catch (err) {
      alert('Erro ao salvar configurações: ' + err.message);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestIgConnection = async () => {
    if (!mktConfig.igAccountId || !mktConfig.igAccessToken) {
      return alert('Preencha o Instagram Account ID e o Access Token primeiro.');
    }
    setTestingIg(true);
    setIgTestResult(null);
    try {
      const resp = await fetch('/api/instagram-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test_connection',
          igAccountId: mktConfig.igAccountId,
          igAccessToken: mktConfig.igAccessToken,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || 'Falha na conexão.');
      setIgTestResult({ ok: true, account: data.account });
      if (data.account?.username) {
        setMktConfig((prev) => ({ ...prev, igUsername: data.account.username }));
      }
    } catch (err) {
      setIgTestResult({ ok: false, error: err.message });
    } finally {
      setTestingIg(false);
    }
  };

  const handlePreviewFeed = async () => {
    setLoadingFeedPreview(true);
    try {
      const resp = await fetch(
        `${STORE_URL}/api/feed?format=json&min_stock=${encodeURIComponent(mktConfig.feedMinStock || 1)}`
      );
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      setFeedPreview(data);
    } catch (err) {
      setFeedPreview({
        ok: false,
        error: `O feed estará disponível assim que a Vercel publicar a atualização da loja (${err.message}).`,
      });
    } finally {
      setLoadingFeedPreview(false);
    }
  };

  const handleAddSpend = async (e) => {
    e.preventDefault();
    const val = parseFloat(String(newSpend.spend || '0').replace(',', '.'));
    if (!val || val <= 0) return alert('Informe um valor investido maior que zero.');
    setSavingSpend(true);
    try {
      const { error } = await supabase.from('marketing_ads_spend').insert({
        empresa_id: empresaId,
        platform: newSpend.platform,
        month: roiMonth,
        campaign_name: newSpend.campaign_name.trim() || (newSpend.platform === 'meta' ? 'Meta Ads (Instagram)' : 'Google Ads (Shopping/Pesquisa)'),
        spend: val,
        clicks: parseInt(newSpend.clicks, 10) || 0,
        conversions: parseInt(newSpend.conversions, 10) || 0,
        notes: newSpend.notes.trim(),
      });
      if (error) throw error;
      setNewSpend({ platform: newSpend.platform, campaign_name: '', spend: '', clicks: '', conversions: '', notes: '' });
      loadRoiMonth(roiMonth);
    } catch (err) {
      alert('Erro ao lançar investimento: ' + err.message);
    } finally {
      setSavingSpend(false);
    }
  };

  const handleDeleteSpend = async (id) => {
    if (!window.confirm('Remover este lançamento de investimento?')) return;
    await supabase.from('marketing_ads_spend').delete().eq('id', id);
    loadRoiMonth(roiMonth);
  };

  // Métricas de ROI do mês
  const roiStats = useMemo(() => {
    const metaSpend = adsSpends.filter((s) => s.platform === 'meta').reduce((a, b) => a + Number(b.spend || 0), 0);
    const googleSpend = adsSpends.filter((s) => s.platform === 'google').reduce((a, b) => a + Number(b.spend || 0), 0);
    const totalSpend = metaSpend + googleSpend;
    const paidOrders = siteOrdersMonth.filter((o) =>
      ['pago', 'aprovado', 'enviado', 'entregue', 'preparando'].includes(String(o.status || '').toLowerCase())
    );
    const siteRevenue = paidOrders.reduce((a, b) => a + Number(b.total || b.subtotal || 0), 0);
    const roas = totalSpend > 0 ? siteRevenue / totalSpend : 0;
    return { metaSpend, googleSpend, totalSpend, paidOrdersCount: paidOrders.length, siteRevenue, roas };
  }, [adsSpends, siteOrdersMonth]);

  const postStats = useMemo(() => {
    return {
      draft: posts.filter((p) => p.status === 'draft').length,
      scheduled: posts.filter((p) => p.status === 'scheduled').length,
      published: posts.filter((p) => p.status === 'published').length,
      failed: posts.filter((p) => p.status === 'failed').length,
    };
  }, [posts]);

  const visiblePosts = useMemo(() => {
    if (calendarFilter === 'all') return posts;
    return posts.filter((p) => p.status === calendarFilter);
  }, [posts, calendarFilter]);

  const galleryStats = useMemo(() => {
    const totalBytes = savedAssets.reduce((sum, a) => sum + Number(a.file_size_bytes || 0), 0);
    const aiCount = savedAssets.filter((a) => a.source === 'ai_carousel').length;
    return {
      totalCount: savedAssets.length,
      aiCount,
      totalMb: (totalBytes / (1024 * 1024)).toFixed(2),
    };
  }, [savedAssets]);

  const galleryFtOptions = useMemo(() => {
    const map = new Map();
    savedAssets.forEach((a) => {
      if (a.ft_id && !map.has(a.ft_id)) {
        map.set(a.ft_id, a.product_name || a.ft_id);
      }
    });
    return Array.from(map.entries()).map(([ftId, name]) => ({ ftId, name }));
  }, [savedAssets]);

  const filteredGalleryBatches = useMemo(() => {
    const filtered = savedAssets.filter((a) => {
      if (galleryFilterFt !== 'all' && a.ft_id !== galleryFilterFt) return false;
      if (galleryFilterSource !== 'all' && a.source !== galleryFilterSource) return false;
      return true;
    });
    const byBatch = new Map();
    filtered.forEach((a) => {
      const key = a.batch_id || a.id;
      if (!byBatch.has(key)) {
        byBatch.set(key, {
          batchId: key,
          ft_id: a.ft_id,
          product_name: a.product_name || a.ft_id,
          variation_name: a.variation_name || '',
          source: a.source || 'ai_carousel',
          created_at: a.created_at,
          assets: [],
        });
      }
      byBatch.get(key).assets.push(a);
    });
    return Array.from(byBatch.values()).map((b) => ({
      ...b,
      assets: [...b.assets].sort((x, y) => Number(x.slide_index || 0) - Number(y.slide_index || 0)),
      totalKb: Math.round(b.assets.reduce((s, x) => s + Number(x.file_size_bytes || 0), 0) / 1024),
    }));
  }, [savedAssets, galleryFilterFt, galleryFilterSource]);

  const selectedProductBatches = useMemo(() => {
    if (!selectedFtId) return [];
    const prodAssets = savedAssets.filter((a) => a.ft_id === selectedFtId);
    const byBatch = new Map();
    prodAssets.forEach((a) => {
      const key = a.batch_id || a.id;
      if (!byBatch.has(key)) {
        byBatch.set(key, {
          batchId: key,
          variation_name: a.variation_name || '',
          source: a.source || 'ai_carousel',
          created_at: a.created_at,
          assets: [],
        });
      }
      byBatch.get(key).assets.push(a);
    });
    return Array.from(byBatch.values())
      .map((b) => ({
        ...b,
        assets: [...b.assets].sort((x, y) => Number(x.slide_index || 0) - Number(y.slide_index || 0)),
      }))
      .slice(0, 6);
  }, [savedAssets, selectedFtId]);

  const inputStyle = {
    width: '100%',
    padding: '0.58rem 0.8rem',
    borderRadius: '8px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-primary)',
    color: 'var(--text-primary)',
    fontSize: '0.88rem',
  };

  return (
    <div className="page-wrapper" translate="no">

      {/* Cabeçalho */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Sparkles size={26} style={{ color: '#ec4899' }} />
            Marketing, Instagram IA &amp; Tráfego Pago
          </h1>
          <p className="page-description">
            Crie posts, roteiros de Reels e artes com IA a partir do seu estoque real, agende no @{mktConfig.igUsername || 'aem3d_'} e alimente Google Shopping + Meta Ads.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span
            style={{
              padding: '6px 12px',
              borderRadius: '999px',
              fontSize: '0.78rem',
              fontWeight: 700,
              background: mktConfig.igAccountId && mktConfig.igAccessToken ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)',
              color: mktConfig.igAccountId && mktConfig.igAccessToken ? '#059669' : '#d97706',
            }}
          >
            {mktConfig.igAccountId && mktConfig.igAccessToken
              ? `✅ Instagram @${mktConfig.igUsername || 'aem3d_'} Conectado`
              : '⚙️ Instagram aguardando token'}
          </span>
          <span
            style={{
              padding: '6px 12px',
              borderRadius: '999px',
              fontSize: '0.78rem',
              fontWeight: 700,
              background: mktConfig.metaPixelId || mktConfig.googleTagId ? 'rgba(59,130,246,0.14)' : 'rgba(148,163,184,0.18)',
              color: mktConfig.metaPixelId || mktConfig.googleTagId ? '#2563eb' : 'var(--text-secondary)',
            }}
          >
            {mktConfig.metaPixelId || mktConfig.googleTagId ? '📡 Pixels Ativos no Site' : '📡 Pixels não configurados'}
          </span>
        </div>
      </div>

      {/* Abas */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
        {[
          { key: 'studio', label: '✨ Estúdio IA (Posts, Reels & Arte)' },
          { key: 'gallery', label: `🖼️ Galeria de Artes (${savedAssets.length})` },
          { key: 'calendar', label: `📅 Calendário Instagram (${posts.length})` },
          { key: 'traffic', label: '🎯 Tráfego Pago, Feed XML & Pixels' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            style={{
              padding: '0.65rem 1.15rem',
              borderRadius: '10px',
              border: activeTab === tab.key ? '1.5px solid #7c3aed' : '1px solid var(--border-color)',
              background: activeTab === tab.key ? 'linear-gradient(135deg, #7c3aed, #ec4899)' : 'var(--bg-surface)',
              color: activeTab === tab.key ? '#ffffff' : 'var(--text-primary)',
              fontWeight: 700,
              fontSize: '0.88rem',
              cursor: 'pointer',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          Carregando catálogo da loja e dados de marketing...
        </div>
      ) : (
        <>
          {/* ================================================================
              ABA 1: ESTÚDIO IA
          ================================================================ */}
          {activeTab === 'studio' && (
            <MarketingStudioWizard
              studioStep={studioStep}
              setStudioStep={setStudioStep}
              reelsMode={reelsMode}
              setReelsMode={setReelsMode}
              lightboxImage={lightboxImage}
              setLightboxImage={setLightboxImage}
              previewSlideIdx={previewSlideIdx}
              setPreviewSlideIdx={setPreviewSlideIdx}
              showAdvancedUrls={showAdvancedUrls}
              setShowAdvancedUrls={setShowAdvancedUrls}
              showReelsScriptBox={showReelsScriptBox}
              setShowReelsScriptBox={setShowReelsScriptBox}
              weeklySuggestions={weeklySuggestions}
              filteredCatalog={filteredCatalog}
              selectedFtId={selectedFtId}
              selectedProduct={selectedProduct}
              baseSelectedProduct={baseSelectedProduct}
              selectedVariationKey={selectedVariationKey}
              productSearch={productSearch}
              setProductSearch={setProductSearch}
              selectProductInStudio={selectProductInStudio}
              handleSelectVariation={handleSelectVariation}
              getProductPhotosForSelection={getProductPhotosForSelection}
              getVariationPhotos={getVariationPhotos}
              buildVariationCleanTitle={buildVariationCleanTitle}
              getRealProductPhotos={getRealProductPhotos}
              fmtBRL={fmtBRL}
              postType={postType}
              setPostType={setPostType}
              tone={tone}
              setTone={setTone}
              showPriceInMedia={showPriceInMedia}
              setShowPriceInMedia={setShowPriceInMedia}
              customInstructions={customInstructions}
              setCustomInstructions={setCustomInstructions}
              editingPostId={editingPostId}
              mktConfig={mktConfig}
              setActiveTab={setActiveTab}
              aiImageCount={aiImageCount}
              setAiImageCount={setAiImageCount}
              includeClosingSlide={includeClosingSlide}
              setIncludeClosingSlide={setIncludeClosingSlide}
              aiSlideSpecs={aiSlideSpecs}
              setAiSlideSpecs={setAiSlideSpecs}
              generatingAiArt={generatingAiArt}
              generatingCarousel={generatingCarousel}
              carouselSlides={carouselSlides}
              regeneratingSlideIdx={regeneratingSlideIdx}
              slideRefineInputs={slideRefineInputs}
              setSlideRefineInputs={setSlideRefineInputs}
              savingToGallery={savingToGallery}
              uploadingMedia={uploadingMedia}
              selectedProductBatches={selectedProductBatches}
              setGalleryFilterFt={setGalleryFilterFt}
              handleGenerateAiCarousel={handleGenerateAiCarousel}
              handleGenerateCarousel={handleGenerateCarousel}
              handleRegenerateSingleAiSlide={handleRegenerateSingleAiSlide}
              handleMoveCarouselSlide={handleMoveCarouselSlide}
              handleRemoveCarouselSlide={handleRemoveCarouselSlide}
              handleSaveCurrentCarouselToGallery={handleSaveCurrentCarouselToGallery}
              handleDownloadAllCarousel={handleDownloadAllCarousel}
              handleUploadCarouselToPost={handleUploadCarouselToPost}
              handleLoadGalleryBatchIntoStudio={handleLoadGalleryBatchIntoStudio}
              handleDownloadArt={handleDownloadArt}
              handleDownloadRemoteAsset={handleDownloadRemoteAsset}
              triggerBlobDownload={triggerBlobDownload}
              showManualTextAdjust={showManualTextAdjust}
              setShowManualTextAdjust={setShowManualTextAdjust}
              creativeTheme={creativeTheme}
              setCreativeTheme={setCreativeTheme}
              creativeBadge={creativeBadge}
              setCreativeBadge={setCreativeBadge}
              scene1Sub={scene1Sub}
              setScene1Sub={setScene1Sub}
              scene2Text={scene2Text}
              setScene2Text={setScene2Text}
              scene3Text={scene3Text}
              setScene3Text={setScene3Text}
              reelsAudioTrack={reelsAudioTrack}
              setReelsAudioTrack={setReelsAudioTrack}
              customAudioFile={customAudioFile}
              setCustomAudioFile={setCustomAudioFile}
              previewingAudio={previewingAudio}
              stopAudioPreview={stopAudioPreview}
              handleToggleAudioPreview={handleToggleAudioPreview}
              generatingVideo={generatingVideo}
              videoProgress={videoProgress}
              generatedVideo={generatedVideo}
              handleGenerateReelsVideo={handleGenerateReelsVideo}
              handleUploadVideoToPost={handleUploadVideoToPost}
              meshyUserIdea={meshyUserIdea}
              setMeshyUserIdea={setMeshyUserIdea}
              meshyCameraStyle={meshyCameraStyle}
              setMeshyCameraStyle={setMeshyCameraStyle}
              meshyDuration={meshyDuration}
              setMeshyDuration={setMeshyDuration}
              generatingMeshyPrompt={generatingMeshyPrompt}
              meshyPromptResult={meshyPromptResult}
              meshyAddOutro={meshyAddOutro}
              setMeshyAddOutro={setMeshyAddOutro}
              importingMeshyVideo={importingMeshyVideo}
              meshyPhotoIdx={meshyPhotoIdx}
              setMeshyPhotoIdx={setMeshyPhotoIdx}
              exportingMeshyPhoto={exportingMeshyPhoto}
              sceneSuggestionsMap={sceneSuggestionsMap}
              handleCycleSceneSuggestion={handleCycleSceneSuggestion}
              handleGenerateMeshyPrompt={handleGenerateMeshyPrompt}
              handleDownloadBasePhotoForMeshy={handleDownloadBasePhotoForMeshy}
              handleImportMeshyVideo={handleImportMeshyVideo}
              draft={draft}
              setDraft={setDraft}
              generatingAi={generatingAi}
              handleGenerateAi={handleGenerateAi}
              suggestedHashtags={suggestedHashtags}
              selectedHashtags={selectedHashtags}
              customHashtagInput={customHashtagInput}
              setCustomHashtagInput={setCustomHashtagInput}
              toggleHashtagSelection={toggleHashtagSelection}
              handleAddCustomHashtag={handleAddCustomHashtag}
              handleClearSelectedHashtags={handleClearSelectedHashtags}
              copiedFlag={copiedFlag}
              copyText={copyText}
              savingPost={savingPost}
              publishingNow={publishingNow}
              handleSavePost={handleSavePost}
              handlePublishPostNow={handlePublishPostNow}
              inputStyle={inputStyle}
            />
          )}

          {/* ================================================================
              ABA 2: CALENDÁRIO INSTAGRAM
          ================================================================ */}
          {activeTab === 'calendar' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Cards resumo */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
                {[
                  { key: 'all', label: 'Todos os Posts', count: posts.length, color: '#7c3aed' },
                  { key: 'draft', label: 'Rascunhos', count: postStats.draft, color: '#64748b' },
                  { key: 'scheduled', label: 'Agendados (24h)', count: postStats.scheduled, color: '#2563eb' },
                  { key: 'published', label: 'Publicados', count: postStats.published, color: '#059669' },
                  { key: 'failed', label: 'Com Erro', count: postStats.failed, color: '#dc2626' },
                ].map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setCalendarFilter(c.key)}
                    className="card"
                    style={{
                      padding: '1rem',
                      textAlign: 'left',
                      cursor: 'pointer',
                      border: calendarFilter === c.key ? `2px solid ${c.color}` : '1px solid var(--border-color)',
                    }}
                  >
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>{c.label}</div>
                    <div style={{ fontSize: '1.5rem', fontWeight: 900, color: c.color, marginTop: '4px' }}>{c.count}</div>
                  </button>
                ))}
              </div>

              <div className="card" style={{ padding: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '8px' }}>
                  <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Calendar size={18} color="#7c3aed" /> Fila &amp; Histórico de Publicações
                  </h3>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn-outline btn-sm"
                      onClick={handleCheckScheduledNow}
                      disabled={checkingSchedule}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                    >
                      <RefreshCw size={14} /> {checkingSchedule ? 'Verificando...' : 'Disparar Agendados Vencidos'}
                    </button>
                    <button type="button" className="btn-primary btn-sm" onClick={() => setActiveTab('studio')}>
                      <Plus size={14} /> Novo Post IA
                    </button>
                  </div>
                </div>

                {visiblePosts.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem 0' }}>
                    Nenhum post nesta categoria ainda. Use a aba <strong>✨ Estúdio IA</strong> para gerar seu primeiro post!
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {visiblePosts.map((post) => {
                      const thumb = Array.isArray(post.media_urls) && post.media_urls[0] ? post.media_urls[0] : null;
                      const badgeColor =
                        post.status === 'published'
                          ? { bg: 'rgba(16,185,129,0.14)', txt: '#059669', label: '✅ Publicado' }
                          : post.status === 'scheduled'
                            ? { bg: 'rgba(37,99,235,0.14)', txt: '#2563eb', label: '📅 Agendado' }
                            : post.status === 'failed'
                              ? { bg: 'rgba(220,38,38,0.14)', txt: '#dc2626', label: '⚠️ Falhou' }
                              : { bg: 'rgba(100,116,139,0.14)', txt: '#475569', label: '📝 Rascunho' };

                      return (
                        <div
                          key={post.id}
                          style={{
                            display: 'flex',
                            gap: '12px',
                            padding: '12px',
                            borderRadius: '10px',
                            border: '1px solid var(--border-color)',
                            background: 'var(--bg-secondary)',
                            alignItems: 'flex-start',
                            flexWrap: 'wrap',
                          }}
                        >
                          {thumb && (
                            <img
                              src={thumb}
                              alt=""
                              style={{ width: '68px', height: '68px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0 }}
                            />
                          )}
                          <div style={{ flex: 1, minWidth: '220px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 800, background: badgeColor.bg, color: badgeColor.txt }}>
                                {badgeColor.label}
                              </span>
                              <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-secondary)' }}>
                                {post.post_type}
                              </span>
                              {post.ft_id && <span className="badge-sm">{post.ft_id}</span>}
                              <strong style={{ fontSize: '0.9rem' }}>{post.title || post.product_name}</strong>
                            </div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '5px', whiteSpace: 'pre-line', maxHeight: '60px', overflow: 'hidden' }}>
                              {post.caption}
                            </div>
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '6px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                              {post.scheduled_at && (
                                <span>🕒 Agendado: {new Date(post.scheduled_at).toLocaleString('pt-BR')}</span>
                              )}
                              {post.published_at && (
                                <span>🚀 Publicado: {new Date(post.published_at).toLocaleString('pt-BR')}</span>
                              )}
                              {post.ig_permalink && (
                                <a href={post.ig_permalink} target="_blank" rel="noreferrer" style={{ color: '#7c3aed', fontWeight: 700 }}>
                                  Ver no Instagram ↗
                                </a>
                              )}
                            </div>
                            {post.error_message && (
                              <div style={{ marginTop: '6px', fontSize: '0.75rem', color: '#dc2626', fontWeight: 600 }}>
                                Erro: {post.error_message}
                              </div>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            <button type="button" className="btn-outline btn-sm" onClick={() => handleLoadPostToStudio(post)}>
                              ✏️ Editar
                            </button>
                            <button
                              type="button"
                              className="btn-outline btn-sm"
                              onClick={() => copyText([post.caption, post.hashtags].filter(Boolean).join('\n\n'), post.id)}
                            >
                              {copiedFlag === post.id ? '✅' : '📋'}
                            </button>
                            {post.status !== 'published' && (
                              <button
                                type="button"
                                className="btn-primary btn-sm"
                                disabled={publishingNow}
                                onClick={() => handlePublishPostNow(post)}
                                style={{ background: '#059669', borderColor: '#059669' }}
                              >
                                🚀 Publicar
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn-outline btn-sm"
                              onClick={() => handleDeletePost(post.id)}
                              style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================
              ABA 3: TRÁFEGO PAGO, FEED XML, PIXELS & ROI
          ================================================================ */}
          {activeTab === 'traffic' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Feed XML Automático (Google Shopping + Meta Catalog) */}
              <div className="card" style={{ padding: '1.25rem', border: '1.5px solid rgba(124, 58, 237, 0.35)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
                  <div>
                    <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Target size={18} color="#7c3aed" /> Feed Automático de Catálogo (Google Shopping &amp; Meta Ads)
                    </h3>
                    <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      Cole este link uma única vez no <strong>Google Merchant Center</strong> e no <strong>Gerenciador de Comércio da Meta</strong>. O catálogo se atualiza sozinho respeitando seu estoque físico!
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button type="button" className="btn-outline btn-sm" onClick={() => copyText(FEED_XML_URL, 'feed')}>
                      {copiedFlag === 'feed' ? '✅ Link Copiado!' : '📋 Copiar Link XML'}
                    </button>
                    <a href={FEED_XML_URL} target="_blank" rel="noreferrer" className="btn-outline btn-sm" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      Abrir XML <ExternalLink size={13} />
                    </a>
                    <button type="button" className="btn-primary btn-sm" onClick={handlePreviewFeed} disabled={loadingFeedPreview}>
                      {loadingFeedPreview ? 'Consultando...' : '🔍 Testar Prévia ao Vivo'}
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    marginTop: '12px',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    background: 'var(--bg-secondary)',
                    fontFamily: 'monospace',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    color: '#7c3aed',
                    wordBreak: 'break-all',
                  }}
                >
                  {FEED_XML_URL}
                </div>

                {feedPreview && (
                  <div
                    style={{
                      marginTop: '10px',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      background: feedPreview.ok ? 'rgba(16,185,129,0.1)' : 'rgba(245,158,11,0.12)',
                      color: feedPreview.ok ? '#065f46' : '#92400e',
                      fontSize: '0.82rem',
                    }}
                  >
                    {feedPreview.ok ? (
                      <>
                        ✅ <strong>Feed ativo!</strong> <strong>{feedPreview.eligibleCount}</strong> itens/variações elegíveis (de {feedPreview.totalCatalog} produtos do catálogo) com estoque mínimo ≥ <strong>{feedPreview.minStock} un</strong>.
                      </>
                    ) : (
                      <>⚠️ {feedPreview.error}</>
                    )}
                  </div>
                )}
              </div>

              {/* Grid de Configurações: Pixels/Site + Instagram API */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.25rem' }}>
                {/* Card Pixels & Transparência do Site */}
                <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <h3 style={{ margin: 0, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Settings size={17} color="#2563eb" /> Pixels, Tags &amp; Dados do Site (aem3d.com.br)
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    Preencha aqui e clique em salvar — o site <strong>aem3d.com.br</strong> carrega automaticamente sem precisar mexer em código.
                  </p>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Meta Pixel ID (Instagram/FB)</label>
                      <input
                        type="text"
                        placeholder="Ex: 123456789012345"
                        value={mktConfig.metaPixelId}
                        onChange={(e) => setMktConfig((p) => ({ ...p, metaPixelId: e.target.value }))}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Google Analytics (GA4)</label>
                      <input
                        type="text"
                        placeholder="Ex: G-XXXXXXXXXX"
                        value={mktConfig.googleTagId}
                        onChange={(e) => setMktConfig((p) => ({ ...p, googleTagId: e.target.value }))}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Google Ads Tag ID</label>
                      <input
                        type="text"
                        placeholder="Ex: AW-123456789"
                        value={mktConfig.googleAdsId}
                        onChange={(e) => setMktConfig((p) => ({ ...p, googleAdsId: e.target.value }))}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Estoque Mín. p/ Feed Ads</label>
                      <input
                        type="number"
                        min="1"
                        value={mktConfig.feedMinStock}
                        onChange={(e) => setMktConfig((p) => ({ ...p, feedMinStock: e.target.value }))}
                        style={inputStyle}
                      />
                    </div>
                  </div>

                  <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '10px', marginTop: '4px' }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, marginBottom: '8px', color: 'var(--text-secondary)' }}>
                      Dados de Transparência no Rodapé do Site (Exigido p/ CPF no Google Shopping)
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <div>
                        <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>Responsável</label>
                        <input
                          type="text"
                          value={mktConfig.storeResponsible}
                          onChange={(e) => setMktConfig((p) => ({ ...p, storeResponsible: e.target.value }))}
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>Cidade / UF</label>
                        <input
                          type="text"
                          value={mktConfig.storeCity}
                          onChange={(e) => setMktConfig((p) => ({ ...p, storeCity: e.target.value }))}
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>E-mail de Atendimento</label>
                        <input
                          type="text"
                          value={mktConfig.storeEmail}
                          onChange={(e) => setMktConfig((p) => ({ ...p, storeEmail: e.target.value }))}
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>WhatsApp (c/ DDI 55)</label>
                        <input
                          type="text"
                          value={mktConfig.storeWhatsapp}
                          onChange={(e) => setMktConfig((p) => ({ ...p, storeWhatsapp: e.target.value }))}
                          style={inputStyle}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card Instagram API + Gemini IA */}
                <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <h3 style={{ margin: 0, fontSize: '1rem' }}>📸 Conexão Instagram Profissional &amp; IA Gemini</h3>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    Funciona com CPF (conta Profissional ligada a uma Página do Facebook). Veja o passo a passo completo em <code>docs/GUIA_ATIVACAO_MARKETING.md</code>.
                  </p>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Instagram Account ID</label>
                      <input
                        type="text"
                        placeholder="Ex: 17841400..."
                        value={mktConfig.igAccountId}
                        onChange={(e) => setMktConfig((p) => ({ ...p, igAccountId: e.target.value }))}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Usuário (@)</label>
                      <input
                        type="text"
                        placeholder="aem3d_"
                        value={mktConfig.igUsername}
                        onChange={(e) => setMktConfig((p) => ({ ...p, igUsername: e.target.value }))}
                        style={inputStyle}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                      Meta Graph Access Token (Long-Lived)
                    </label>
                    <input
                      type="password"
                      placeholder="EAAG..."
                      value={mktConfig.igAccessToken}
                      onChange={(e) => setMktConfig((p) => ({ ...p, igAccessToken: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                      Chave Gemini API (opcional — melhora a criatividade das legendas e roteiros)
                    </label>
                    <input
                      type="password"
                      placeholder="AQ.Ab... ou AIza..."
                      value={mktConfig.geminiApiKey}
                      onChange={(e) => setMktConfig((p) => ({ ...p, geminiApiKey: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(mktConfig.igAutoPublish)}
                      onChange={(e) => setMktConfig((p) => ({ ...p, igAutoPublish: e.target.checked }))}
                    />
                    Publicar posts agendados automaticamente na nuvem (24h)
                  </label>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                    <button type="button" className="btn-outline" onClick={handleTestIgConnection} disabled={testingIg}>
                      {testingIg ? 'Testando...' : '🔌 Testar Conexão Instagram'}
                    </button>
                    <button type="button" className="btn-primary" onClick={handleSaveMktConfig} disabled={savingConfig}>
                      {savingConfig ? 'Salvando...' : '💾 Salvar Todas as Configurações'}
                    </button>
                  </div>

                  {igTestResult && (
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: '8px',
                        fontSize: '0.8rem',
                        background: igTestResult.ok ? 'rgba(16,185,129,0.12)' : 'rgba(220,38,38,0.12)',
                        color: igTestResult.ok ? '#065f46' : '#b91c1c',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      {igTestResult.ok ? (
                        <>
                          <CheckCircle2 size={16} /> Conectado em <strong>@{igTestResult.account?.username}</strong> ({igTestResult.account?.followers_count ?? 0} seguidores, {igTestResult.account?.media_count ?? 0} posts).
                        </>
                      ) : (
                        <>
                          <AlertCircle size={16} /> {igTestResult.error}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Painel de ROI: Meta Ads + Google Ads vs Vendas Site */}
              <div className="card" style={{ padding: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '1rem' }}>
                  <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <TrendingUp size={18} color="#059669" /> ROI de Tráfego Pago (Instagram + Google vs. Vendas no Site)
                  </h3>
                  <input
                    type="month"
                    value={roiMonth}
                    onChange={(e) => setRoiMonth(e.target.value)}
                    style={{ ...inputStyle, width: '175px' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px', marginBottom: '1.25rem' }}>
                  <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 700 }}>Gasto Meta Ads (Insta)</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#ec4899', marginTop: '2px' }}>{fmtBRL(roiStats.metaSpend)}</div>
                  </div>
                  <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 700 }}>Gasto Google Ads</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#2563eb', marginTop: '2px' }}>{fmtBRL(roiStats.googleSpend)}</div>
                  </div>
                  <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 700 }}>Vendas Pagas no Site ({roiStats.paidOrdersCount})</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#059669', marginTop: '2px' }}>{fmtBRL(roiStats.siteRevenue)}</div>
                  </div>
                  <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 700 }}>ROAS Geral (Site / Ads)</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: roiStats.roas >= 3 ? '#059669' : '#d97706', marginTop: '2px' }}>
                      {roiStats.totalSpend > 0 ? `${roiStats.roas.toFixed(2)}x` : '—'}
                    </div>
                  </div>
                </div>

                {/* Form rápido de lançamento de investimento */}
                <form
                  onSubmit={handleAddSpend}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '150px 1fr 120px 95px 95px auto',
                    gap: '8px',
                    alignItems: 'end',
                    background: 'var(--bg-secondary)',
                    padding: '12px',
                    borderRadius: '10px',
                    marginBottom: '1rem',
                  }}
                >
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>Plataforma</label>
                    <select
                      value={newSpend.platform}
                      onChange={(e) => setNewSpend((p) => ({ ...p, platform: e.target.value }))}
                      style={inputStyle}
                    >
                      <option value="meta">📸 Meta Ads</option>
                      <option value="google">🔍 Google Ads</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>Campanha / Obs</label>
                    <input
                      type="text"
                      placeholder="Ex: Google Shopping Geral ou Reels Natal"
                      value={newSpend.campaign_name}
                      onChange={(e) => setNewSpend((p) => ({ ...p, campaign_name: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>Investido (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="50,00"
                      value={newSpend.spend}
                      onChange={(e) => setNewSpend((p) => ({ ...p, spend: e.target.value }))}
                      required
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>Cliques</label>
                    <input
                      type="number"
                      placeholder="0"
                      value={newSpend.clicks}
                      onChange={(e) => setNewSpend((p) => ({ ...p, clicks: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, display: 'block', marginBottom: '3px' }}>Vendas</label>
                    <input
                      type="number"
                      placeholder="0"
                      value={newSpend.conversions}
                      onChange={(e) => setNewSpend((p) => ({ ...p, conversions: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                  <button type="submit" className="btn-primary" disabled={savingSpend} style={{ height: '38px' }}>
                    + Lançar
                  </button>
                </form>

                {adsSpends.length > 0 && (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                        <th style={{ padding: '0.5rem' }}>Canal</th>
                        <th style={{ padding: '0.5rem' }}>Campanha</th>
                        <th style={{ padding: '0.5rem', textAlign: 'right' }}>Investido</th>
                        <th style={{ padding: '0.5rem', textAlign: 'center' }}>Cliques</th>
                        <th style={{ padding: '0.5rem', textAlign: 'center' }}>Vendas</th>
                        <th style={{ padding: '0.5rem', textAlign: 'right' }}>Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adsSpends.map((s) => (
                        <tr key={s.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td style={{ padding: '0.5rem', fontWeight: 700 }}>
                            {s.platform === 'meta' ? '📸 Meta Ads' : '🔍 Google Ads'}
                          </td>
                          <td style={{ padding: '0.5rem' }}>{s.campaign_name}</td>
                          <td style={{ padding: '0.5rem', textAlign: 'right', fontWeight: 700 }}>{fmtBRL(s.spend)}</td>
                          <td style={{ padding: '0.5rem', textAlign: 'center' }}>{s.clicks || 0}</td>
                          <td style={{ padding: '0.5rem', textAlign: 'center' }}>{s.conversions || 0}</td>
                          <td style={{ padding: '0.5rem', textAlign: 'right' }}>
                            <button
                              type="button"
                              onClick={() => handleDeleteSpend(s.id)}
                              style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer' }}
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* ================================================================
              ABA 4: GALERIA DE ARTES SALVAS NA NUVEM
          ================================================================ */}
          {activeTab === 'gallery' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              <div className="card" style={{ padding: '1.15rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '0.9rem' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <ImageIcon size={18} color="#7c3aed" /> Galeria de Artes Salvas na Nuvem
                    </h3>
                    <p style={{ margin: '3px 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      Toda arte gerada por IA é salva automaticamente aqui em <strong>JPEG 88% leve (~180 KB)</strong> — acessível em qualquer PC ou celular.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        padding: '5px 11px',
                        borderRadius: '999px',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        background: 'rgba(124, 58, 237, 0.12)',
                        color: '#7c3aed',
                      }}
                    >
                      ☁️ {galleryStats.totalCount} imagens ({galleryStats.aiCount} de IA) • {galleryStats.totalMb} MB
                    </span>
                    <button type="button" className="btn-outline btn-sm" onClick={loadAllData}>
                      <RefreshCw size={14} /> Atualizar
                    </button>
                  </div>
                </div>

                {/* Filtros */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    value={galleryFilterFt}
                    onChange={(e) => setGalleryFilterFt(e.target.value)}
                    style={{ ...inputStyle, width: 'auto', minWidth: '220px' }}
                  >
                    <option value="all">Todos os produtos ({savedAssets.length})</option>
                    {galleryFtOptions.map((opt) => (
                      <option key={opt.ftId} value={opt.ftId}>
                        {opt.ftId} — {opt.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={galleryFilterSource}
                    onChange={(e) => setGalleryFilterSource(e.target.value)}
                    style={{ ...inputStyle, width: 'auto', minWidth: '190px' }}
                  >
                    <option value="all">Todos os tipos</option>
                    <option value="ai_carousel">✨ Criadas por IA</option>
                    <option value="quick_carousel">⚡ Carrossel Rápido</option>
                  </select>
                  {(galleryFilterFt !== 'all' || galleryFilterSource !== 'all') && (
                    <button
                      type="button"
                      className="btn-outline btn-sm"
                      onClick={() => {
                        setGalleryFilterFt('all');
                        setGalleryFilterSource('all');
                      }}
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              </div>

              {filteredGalleryBatches.length === 0 ? (
                <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                  <ImageIcon size={34} style={{ opacity: 0.4, marginBottom: '8px' }} />
                  <div style={{ fontWeight: 700, fontSize: '0.96rem', marginBottom: '4px' }}>
                    Nenhuma arte salva ainda {galleryFilterFt !== 'all' ? `para ${galleryFilterFt}` : ''}
                  </div>
                  <div style={{ fontSize: '0.82rem' }}>
                    Ao gerar um Carrossel com IA no <strong>Estúdio IA</strong>, ele é salvo aqui automaticamente (ou clique em <strong>💾 Salvar na Galeria</strong> no Carrossel Rápido).
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {filteredGalleryBatches.map((batch) => (
                    <div key={batch.batchId} className="card" style={{ padding: '1rem 1.15rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '0.75rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              padding: '3px 9px',
                              borderRadius: '999px',
                              fontSize: '0.73rem',
                              fontWeight: 800,
                              background: batch.source === 'ai_carousel' ? 'rgba(124,58,237,0.14)' : 'rgba(37,99,235,0.14)',
                              color: batch.source === 'ai_carousel' ? '#7c3aed' : '#2563eb',
                            }}
                          >
                            {batch.source === 'ai_carousel' ? '✨ Gerado por IA' : '⚡ Carrossel Rápido'}
                          </span>
                          <strong style={{ fontSize: '0.9rem' }}>
                            {batch.ft_id} — {batch.product_name}
                          </strong>
                          {batch.variation_name && (
                            <span style={{ fontSize: '0.73rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', fontWeight: 700 }}>
                              🎨 {batch.variation_name}
                            </span>
                          )}
                          <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                            {new Date(batch.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} • {batch.totalKb} KB
                          </span>
                        </div>

                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn-outline btn-sm"
                            onClick={() => handleLoadGalleryBatchIntoStudio(batch.assets)}
                            style={{ borderColor: '#7c3aed', color: '#7c3aed', fontWeight: 700 }}
                          >
                            🎬 Carregar no Estúdio / Reels
                          </button>
                          <button
                            type="button"
                            className="btn-primary btn-sm"
                            onClick={() => handleUseGalleryBatchInPost(batch.assets)}
                            style={{ background: '#059669', borderColor: '#059669' }}
                          >
                            📅 Usar no Post
                          </button>
                          <button
                            type="button"
                            className="btn-outline btn-sm"
                            disabled={deletingAssetId !== null}
                            onClick={() => handleDeleteGalleryBatch(batch.assets)}
                            style={{ borderColor: 'rgba(239,68,68,0.4)', color: '#dc2626' }}
                            title="Excluir todo este carrossel da nuvem"
                          >
                            <Trash2 size={13} /> Excluir lote
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '10px' }}>
                        {batch.assets.map((asset) => (
                          <div
                            key={asset.id}
                            style={{
                              borderRadius: '10px',
                              border: '1px solid var(--border-color)',
                              background: 'var(--bg-secondary)',
                              padding: '6px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '6px',
                            }}
                          >
                            <a href={asset.public_url} target="_blank" rel="noreferrer" title="Abrir em tamanho original">
                              <img
                                src={asset.public_url}
                                alt={asset.label || asset.ft_id}
                                loading="lazy"
                                style={{ width: '100%', aspectRatio: '4 / 5', objectFit: 'cover', borderRadius: '8px', display: 'block' }}
                              />
                            </a>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: '0.72rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {asset.label || `Slide ${asset.slide_index}`}
                                </div>
                                <div style={{ fontSize: '0.66rem', color: 'var(--text-secondary)' }}>
                                  {Math.round(Number(asset.file_size_bytes || 0) / 1024)} KB
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                                <button
                                  type="button"
                                  className="btn-outline btn-sm"
                                  style={{ padding: '2px 6px', fontSize: '0.7rem' }}
                                  onClick={() => handleDownloadRemoteAsset(asset)}
                                  title="Baixar imagem"
                                >
                                  ⬇️
                                </button>
                                <button
                                  type="button"
                                  className="btn-outline btn-sm"
                                  style={{ padding: '2px 6px', fontSize: '0.7rem', color: '#dc2626', borderColor: 'rgba(239,68,68,0.35)' }}
                                  disabled={deletingAssetId === asset.id}
                                  onClick={() => handleDeleteGalleryAsset(asset)}
                                  title="Excluir imagem da nuvem"
                                >
                                  🗑️
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
