import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Sparkles, Calendar, Target, Copy, Download, Send, Trash2,
  RefreshCw, CheckCircle2, AlertCircle, ExternalLink, Image as ImageIcon,
  TrendingUp, Settings, Plus, Check
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { useAuth } from '../contexts/AuthContext';
import { getResultados } from '../utils/financeCalculators';

const DEFAULT_EMPRESA_ID = 'a0d8e8fc-66de-4e31-8c4d-eb4044c3c3a9';
const STORE_URL = 'https://aem3d.com.br';
const FEED_XML_URL = `${STORE_URL}/feed-produtos.xml`;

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
  const [adsSpends, setAdsSpends] = useState([]);
  const [siteOrdersMonth, setSiteOrdersMonth] = useState([]);

  // Estúdio IA
  const [selectedFtId, setSelectedFtId] = useState('');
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
  const canvasRef = useRef(null);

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
      const [catRes, ftsRes, cfgRes, postsRes] = await Promise.all([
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
        return {
          ...item,
          preco,
          estoque,
          fotos,
          custo,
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

  const selectedProduct = useMemo(
    () => catalogProducts.find((p) => p.ft_id === selectedFtId) || null,
    [catalogProducts, selectedFtId]
  );

  // Top sugestões da semana: produtos com foto + estoque >= 2 + boa margem
  const weeklySuggestions = useMemo(() => {
    return [...catalogProducts]
      .filter((p) => p.estoque >= 2 && p.preco > 0 && p.fotos.length > 0)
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
    return catalogProducts.filter(
      (p) =>
        String(p.ft_id || '').toLowerCase().includes(q) ||
        String(p.titulo || '').toLowerCase().includes(q)
    );
  }, [catalogProducts, productSearch]);

  const selectProductInStudio = (prod) => {
    if (!prod) return;
    setSelectedFtId(prod.ft_id);
    setEditingPostId(null);
    const pixVal = (prod.preco * 0.95).toFixed(2).replace('.', ',');
    setDraft((prev) => ({
      ...prev,
      title: `${postType.toUpperCase()} — ${prod.titulo}`,
      story_headline: prod.titulo.slice(0, 44),
      story_cta: `R$ ${pixVal} no Pix (5% OFF) • aem3d.com.br`,
      mediaUrlsText: (prod.fotos || []).slice(0, 5).join('\n'),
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
          geminiApiKey: mktConfig.geminiApiKey || '',
          customInstructions,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Falha ao gerar conteúdo.');
      }
      setDraft((prev) => ({
        ...prev,
        title: data.title || prev.title,
        caption: data.caption || '',
        hashtags: data.hashtags || '',
        reels_script: data.reels_script || '',
        story_headline: data.story_headline || selectedProduct.titulo.slice(0, 44),
        story_cta: data.story_cta || prev.story_cta,
        mediaUrlsText: prev.mediaUrlsText || (selectedProduct.fotos || []).slice(0, 5).join('\n'),
      }));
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

  // Gerador visual de Arte PNG (Story 1080x1920 ou Feed 1080x1080) usando Canvas nativo
  const handleDownloadArt = async (format = 'story') => {
    if (!selectedProduct) return alert('Selecione um produto para gerar a arte.');
    const isStory = format === 'story';
    const W = 1080;
    const H = isStory ? 1920 : 1080;

    const canvas = canvasRef.current || document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Fundo gradiente premium AM3D
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.55, '#1e1b4b');
    grad.addColorStop(1, '#3b0764');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Círculo decorativo suave
    ctx.fillStyle = 'rgba(124, 58, 237, 0.22)';
    ctx.beginPath();
    ctx.arc(W * 0.85, H * 0.14, 280, 0, Math.PI * 2);
    ctx.fill();

    // Topo: marca
    ctx.fillStyle = '#c4b5fd';
    ctx.font = '800 34px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('A&M 3D  •  IMPRESSÃO 3D OFICIAL', W / 2, isStory ? 130 : 85);

    // Área da foto
    const imgSize = isStory ? 820 : 540;
    const imgX = (W - imgSize) / 2;
    const imgY = isStory ? 200 : 125;

    // Card branco com borda arredondada
    const drawRoundRect = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };

    ctx.save();
    drawRoundRect(imgX, imgY, imgSize, imgSize, 42);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.clip();

    const firstUrl =
      draft.mediaUrlsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)[0] || selectedProduct.fotos?.[0];

    if (firstUrl) {
      await new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const scale = Math.max(imgSize / img.width, imgSize / img.height);
          const dw = img.width * scale;
          const dh = img.height * scale;
          ctx.drawImage(img, imgX + (imgSize - dw) / 2, imgY + (imgSize - dh) / 2, dw, dh);
          resolve();
        };
        img.onerror = () => {
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(imgX, imgY, imgSize, imgSize);
          ctx.fillStyle = '#64748b';
          ctx.font = '700 32px Inter, sans-serif';
          ctx.fillText(selectedProduct.titulo, W / 2, imgY + imgSize / 2);
          resolve();
        };
        img.src = firstUrl;
      });
    }
    ctx.restore();

    // Título do produto (quebra em até 2 linhas)
    const headline = (draft.story_headline || selectedProduct.titulo || '').trim();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${isStory ? 54 : 42}px Inter, sans-serif`;
    ctx.textAlign = 'center';

    const words = headline.split(' ');
    const lines = [];
    let current = '';
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width > W - 120 && current) {
        lines.push(current);
        current = w;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);

    let textY = imgY + imgSize + (isStory ? 115 : 78);
    lines.slice(0, 2).forEach((ln) => {
      ctx.fillText(ln, W / 2, textY);
      textY += isStory ? 66 : 52;
    });

    // Preço + Selo Pix
    const preco = Number(selectedProduct.preco || 0);
    if (preco > 0) {
      const pixVal = preco * 0.95;
      const pillW = isStory ? 760 : 680;
      const pillH = isStory ? 130 : 102;
      const pillX = (W - pillW) / 2;
      const pillY = textY + (isStory ? 35 : 14);

      drawRoundRect(pillX, pillY, pillW, pillH, 28);
      ctx.fillStyle = '#10b981';
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${isStory ? 52 : 42}px Inter, sans-serif`;
      ctx.fillText(`${fmtBRL(pixVal)} no Pix (5% OFF)`, W / 2, pillY + (isStory ? 62 : 50));

      ctx.fillStyle = '#ecfdf5';
      ctx.font = `600 ${isStory ? 28 : 24}px Inter, sans-serif`;
      ctx.fillText(`ou ${fmtBRL(preco)} no cartão  •  Pronta entrega`, W / 2, pillY + (isStory ? 105 : 84));
      textY = pillY + pillH;
    }

    // Rodapé com CTA e espaço pro sticker de link no Story
    const footY = isStory ? H - 150 : H - 48;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `700 ${isStory ? 36 : 28}px Inter, sans-serif`;
    ctx.fillText('🛍️ aem3d.com.br   •   📸 @aem3d_', W / 2, footY);
    if (isStory) {
      ctx.fillStyle = '#a78bfa';
      ctx.font = '600 28px Inter, sans-serif';
      ctx.fillText('Envio para todo o Brasil 🇧🇷', W / 2, footY + 52);
    }

    try {
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `AM3D_${selectedProduct.ft_id}_${format}.png`;
      a.click();
    } catch {
      alert('Não foi possível exportar a imagem por bloqueio CORS da URL da foto. Salve a foto no Supabase Storage do site para exportar o PNG.');
    }
  };

  const handleSavePost = async (targetStatus = 'draft') => {
    if (!draft.caption.trim()) return alert('Gere ou escreva uma legenda antes de salvar.');
    const mediaUrls = draft.mediaUrlsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    if (targetStatus === 'scheduled' && !draft.scheduledAt) {
      return alert('Escolha a data e hora para agendar o post.');
    }
    if (targetStatus === 'scheduled' && mediaUrls.length === 0) {
      return alert('Para agendar publicação automática no Instagram, informe pelo menos 1 URL de imagem (ou vídeo para Reels).');
    }

    setSavingPost(true);
    try {
      const payload = {
        empresa_id: empresaId,
        ft_id: selectedProduct?.ft_id || null,
        product_name: selectedProduct?.titulo || draft.title || 'Post AM3D',
        post_type: postType,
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
    if (!window.confirm(`Deseja publicar "${postObj.title || postObj.product_name}" AGORA no Instagram @${mktConfig.igUsername || 'aem3d_'}?`)) {
      return;
    }

    setPublishingNow(true);
    try {
      const resp = await fetch('/api/instagram-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'publish_now',
          postId: postObj.id || null,
          igAccountId: mktConfig.igAccountId,
          igAccessToken: mktConfig.igAccessToken,
          postType: postObj.post_type || postType,
          caption: postObj.caption,
          hashtags: postObj.hashtags,
          mediaUrls: Array.isArray(postObj.media_urls)
            ? postObj.media_urls
            : draft.mediaUrlsText.split('\n').map((s) => s.trim()).filter(Boolean),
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
    setDraft({
      title: post.title || '',
      caption: post.caption || '',
      hashtags: post.hashtags || '',
      reels_script: post.reels_script || '',
      story_headline: post.product_name || post.title || '',
      story_cta: 'aem3d.com.br • 5% OFF no Pix',
      mediaUrlsText: (Array.isArray(post.media_urls) ? post.media_urls : []).join('\n'),
      scheduledAt: toLocalDatetimeInput(post.scheduled_at),
    });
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
      <canvas ref={canvasRef} style={{ display: 'none' }} />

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
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Sugestões Inteligentes da Semana */}
              <div className="card" style={{ padding: '1.15rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1rem' }}>🎯 Sugestões Inteligentes para Postar Esta Semana</h3>
                    <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      Produtos ranqueados automaticamente por <strong>maior estoque físico + melhor margem no site</strong>. Clique em qualquer um para criar o post:
                    </p>
                  </div>
                </div>
                {weeklySuggestions.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    Nenhum produto com foto e estoque ≥ 2 encontrado no catálogo do site.
                  </p>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px' }}>
                    {weeklySuggestions.map((p) => {
                      const isSel = selectedFtId === p.ft_id;
                      return (
                        <button
                          key={p.ft_id}
                          type="button"
                          onClick={() => selectProductInStudio(p)}
                          style={{
                            display: 'flex',
                            gap: '10px',
                            alignItems: 'center',
                            padding: '10px',
                            borderRadius: '10px',
                            border: isSel ? '2px solid #7c3aed' : '1px solid var(--border-color)',
                            background: isSel ? 'rgba(124, 58, 237, 0.08)' : 'var(--bg-secondary)',
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <img
                            src={p.fotos[0]}
                            alt={p.titulo}
                            style={{ width: '50px', height: '50px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0 }}
                          />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {p.titulo}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: '#059669', fontWeight: 700 }}>
                              {fmtBRL(p.preco)} • Est: {p.estoque} un
                            </div>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                              {p.ft_id} • Margem ~{p.margemPct}%
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Grid principal do Estúdio */}
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 380px) 1fr', gap: '1.25rem', alignItems: 'start' }}>
                {/* Coluna Esquerda: Seleção e Configuração */}
                <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <h3 style={{ margin: 0, fontSize: '1rem' }}>1. Escolher Produto &amp; Formato</h3>

                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Buscar Produto do Site</label>
                    <input
                      type="text"
                      placeholder="🔍 Filtrar por FT ou nome..."
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      style={{ ...inputStyle, marginBottom: '6px' }}
                    />
                    <select
                      value={selectedFtId}
                      onChange={(e) => {
                        const found = catalogProducts.find((p) => p.ft_id === e.target.value);
                        if (found) selectProductInStudio(found);
                      }}
                      style={inputStyle}
                    >
                      <option value="">-- Selecione um produto --</option>
                      {filteredCatalog.map((p) => (
                        <option key={p.ft_id} value={p.ft_id}>
                          {p.ft_id} — {p.titulo} ({fmtBRL(p.preco)} | Est: {p.estoque})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedProduct && (
                    <div
                      style={{
                        display: 'flex',
                        gap: '10px',
                        padding: '10px',
                        borderRadius: '10px',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      {selectedProduct.fotos[0] && (
                        <img
                          src={selectedProduct.fotos[0]}
                          alt=""
                          style={{ width: '64px', height: '64px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0 }}
                        />
                      )}
                      <div style={{ fontSize: '0.78rem', minWidth: 0 }}>
                        <div style={{ fontWeight: 800, color: 'var(--text-primary)' }}>{selectedProduct.titulo}</div>
                        <div style={{ color: '#059669', fontWeight: 700, marginTop: '2px' }}>
                          {fmtBRL(selectedProduct.preco)} (Pix: {fmtBRL(selectedProduct.preco * 0.95)})
                        </div>
                        <div style={{ color: 'var(--text-secondary)', marginTop: '2px' }}>
                          Estoque: <strong>{selectedProduct.estoque} un</strong> • Margem: <strong>{selectedProduct.margemPct}%</strong>
                        </div>
                        <a
                          href={selectedProduct.url}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontSize: '0.72rem', color: '#7c3aed', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px', marginTop: '3px' }}
                        >
                          Link direto no site <ExternalLink size={11} />
                        </a>
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <div>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Formato</label>
                      <select value={postType} onChange={(e) => setPostType(e.target.value)} style={inputStyle}>
                        <option value="feed">📸 Feed (Foto)</option>
                        <option value="carousel">🖼️ Carrossel</option>
                        <option value="reels">🎬 Reels (Vídeo)</option>
                        <option value="story">📱 Story (Arte)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Estilo / Tom</label>
                      <select value={tone} onChange={(e) => setTone(e.target.value)} style={inputStyle}>
                        <option value="venda_direta">🔥 Venda Direta</option>
                        <option value="presente_emocional">🎁 Presente / Emocional</option>
                        <option value="bastidores_3d">🖨️ Bastidores 3D</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                      Instrução Extra para a IA (opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: focar em presente de Natal / entrega rápida"
                      value={customInstructions}
                      onChange={(e) => setCustomInstructions(e.target.value)}
                      style={inputStyle}
                    />
                  </div>

                  <button
                    type="button"
                    className="btn-primary"
                    onClick={handleGenerateAi}
                    disabled={generatingAi || !selectedProduct}
                    style={{
                      background: 'linear-gradient(135deg, #7c3aed, #ec4899)',
                      border: 'none',
                      padding: '0.72rem',
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <Sparkles size={17} />
                    {generatingAi ? 'Gerando texto & roteiro...' : 'Gerar Post & Roteiro com IA'}
                  </button>

                  {/* Gerador de Arte PNG Instantânea */}
                  <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px', marginTop: '4px' }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 800, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <ImageIcon size={15} color="#ec4899" /> Gerar Arte Pronta (PNG)
                    </div>
                    <input
                      type="text"
                      placeholder="Título curto na arte..."
                      value={draft.story_headline}
                      onChange={(e) => setDraft((p) => ({ ...p, story_headline: e.target.value }))}
                      style={{ ...inputStyle, marginBottom: '8px', fontSize: '0.82rem' }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <button
                        type="button"
                        className="btn-outline btn-sm"
                        onClick={() => handleDownloadArt('story')}
                        disabled={!selectedProduct}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', fontWeight: 700 }}
                      >
                        <Download size={14} /> Arte Story
                      </button>
                      <button
                        type="button"
                        className="btn-outline btn-sm"
                        onClick={() => handleDownloadArt('feed')}
                        disabled={!selectedProduct}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', fontWeight: 700 }}
                      >
                        <Download size={14} /> Arte Feed
                      </button>
                    </div>
                    <p style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', margin: '6px 0 0' }}>
                      Baixa a imagem já com foto, preço, selo 5% OFF no Pix e <code>aem3d.com.br</code> — ideal para postar no Story e colar o sticker de link!
                    </p>
                  </div>
                </div>

                {/* Coluna Direita: Editor do Post + Agendamento */}
                <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <h3 style={{ margin: 0, fontSize: '1rem' }}>
                      2. Revisar, Copiar ou Agendar {editingPostId ? '(Editando Post)' : ''}
                    </h3>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        className="btn-outline btn-sm"
                        onClick={() => copyText([draft.caption, draft.hashtags].filter(Boolean).join('\n\n'), 'caption')}
                        disabled={!draft.caption}
                      >
                        {copiedFlag === 'caption' ? <><Check size={14} /> Copiado!</> : <><Copy size={14} /> Copiar Legenda</>}
                      </button>
                      {selectedProduct && (
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          onClick={() => copyText(selectedProduct.url, 'link')}
                        >
                          {copiedFlag === 'link' ? <><Check size={14} /> Link Copiado!</> : '🔗 Copiar Link Produto'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Legenda do Post</label>
                    <textarea
                      rows={7}
                      value={draft.caption}
                      onChange={(e) => setDraft((p) => ({ ...p, caption: e.target.value }))}
                      placeholder='Clique em "Gerar Post & Roteiro com IA" ao lado ou escreva sua legenda aqui...'
                      style={{ ...inputStyle, fontFamily: 'inherit', resize: 'vertical', lineHeight: 1.5 }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Hashtags</label>
                    <input
                      type="text"
                      value={draft.hashtags}
                      onChange={(e) => setDraft((p) => ({ ...p, hashtags: e.target.value }))}
                      placeholder="#impressao3d #aem3d ..."
                      style={inputStyle}
                    />
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>🎬 Roteiro de Reels (20–25s)</label>
                      {draft.reels_script && (
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                          onClick={() => copyText(draft.reels_script, 'reels')}
                        >
                          {copiedFlag === 'reels' ? '✅ Copiado!' : '📋 Copiar Roteiro'}
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={5}
                      value={draft.reels_script}
                      onChange={(e) => setDraft((p) => ({ ...p, reels_script: e.target.value }))}
                      placeholder="Roteiro cena por cena gerado automaticamente pela IA..."
                      style={{ ...inputStyle, fontFamily: 'inherit', resize: 'vertical', fontSize: '0.82rem', lineHeight: 1.45 }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                      URLs de Mídia (1 por linha — para Carrossel coloque de 2 a 10 fotos; para Reels coloque URL pública do vídeo .mp4)
                    </label>
                    <textarea
                      rows={3}
                      value={draft.mediaUrlsText}
                      onChange={(e) => setDraft((p) => ({ ...p, mediaUrlsText: e.target.value }))}
                      placeholder="https://..."
                      style={{ ...inputStyle, fontFamily: 'monospace', fontSize: '0.78rem' }}
                    />
                  </div>

                  {/* Barra de Ação / Agendamento */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-end',
                      flexWrap: 'wrap',
                      gap: '10px',
                      paddingTop: '10px',
                      borderTop: '1px solid var(--border-color)',
                    }}
                  >
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                        📅 Data e Hora para Agendamento
                      </label>
                      <input
                        type="datetime-local"
                        value={draft.scheduledAt}
                        onChange={(e) => setDraft((p) => ({ ...p, scheduledAt: e.target.value }))}
                        style={{ ...inputStyle, width: '215px' }}
                      />
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn-outline"
                        disabled={savingPost}
                        onClick={() => handleSavePost('draft')}
                      >
                        💾 Salvar Rascunho
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={savingPost}
                        onClick={() => handleSavePost('scheduled')}
                      >
                        📅 Agendar no Calendário
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={publishingNow || !draft.caption}
                        onClick={() =>
                          handlePublishPostNow({
                            id: editingPostId,
                            title: draft.title,
                            post_type: postType,
                            caption: draft.caption,
                            hashtags: draft.hashtags,
                            media_urls: draft.mediaUrlsText.split('\n').map((s) => s.trim()).filter(Boolean),
                          })
                        }
                        style={{ background: '#059669', borderColor: '#059669', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                      >
                        <Send size={14} /> {publishingNow ? 'Publicando...' : 'Publicar Agora'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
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
                      placeholder="AIza..."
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
        </>
      )}
    </div>
  );
}
