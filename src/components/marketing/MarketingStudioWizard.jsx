import {
  Sparkles, Copy, Download, Send, Trash2, CheckCircle2, AlertCircle,
  ExternalLink, Image as ImageIcon, Plus, Check, Film, Layers, UploadCloud,
  Music, Play, Square, ChevronLeft, ChevronRight, ZoomIn, X, Lock, Hash
} from 'lucide-react';
import { CREATIVE_THEMES, REELS_AUDIO_TRACKS } from '../../services/marketingMediaGenerator';

const MAX_IG_HASHTAGS = 5;

const FORMAT_OPTIONS = [
  {
    key: 'carousel',
    icon: '🎠',
    title: 'Carrossel (2 a 5 slides)',
    desc: 'Várias cenas + Capa + Slide Final com Logo',
  },
  {
    key: 'feed',
    icon: '📸',
    title: 'Foto Única (Feed)',
    desc: '1 imagem de impacto em 4:5 para o Feed',
  },
  {
    key: 'reels',
    icon: '🎬',
    title: 'Reels (Vídeo 9:16)',
    desc: 'Meshy Pro 4K ou Vídeo Animado + Áudio',
  },
  {
    key: 'shopee_video',
    icon: '🛍️',
    title: 'Shopee Vídeo (9:16)',
    desc: 'Vídeo curto p/ Shopee Vídeo + cupom orgânico',
  },
  {
    key: 'story',
    icon: '📱',
    title: 'Story (Vertical 9:16)',
    desc: 'Arte em tela cheia para Stories',
  },
];

const TONE_OPTIONS = [
  { key: 'venda_direta', label: '🔥 Venda Direta' },
  { key: 'presente_emocional', label: '🎁 Presente / Emocional' },
  { key: 'bastidores_3d', label: '🖨️ Bastidores 3D' },
];

const MESHY_CAMERAS = [
  { key: 'orbit_smooth', icon: '🎥', label: 'Órbita Suave', desc: 'Câmera girando em volta da peça' },
  { key: 'macro_zoom', icon: '🔍', label: 'Zoom Macro', desc: 'Aproximação lenta nos detalhes 3D' },
  { key: 'lifestyle_warm', icon: '☀️', label: 'Lifestyle Natural', desc: 'Luz quente de fim de tarde' },
  { key: 'studio_luxury', icon: '✨', label: 'Estúdio Vitrine', desc: 'Iluminação comercial de luxo' },
];

export default function MarketingStudioWizard({
  // Navegação do Wizard
  studioStep,
  setStudioStep,
  reelsMode,
  setReelsMode,
  lightboxImage,
  setLightboxImage,
  previewSlideIdx,
  setPreviewSlideIdx,
  showAdvancedUrls,
  setShowAdvancedUrls,
  showReelsScriptBox,
  setShowReelsScriptBox,

  // Catálogo & Produto
  weeklySuggestions,
  filteredCatalog,
  selectedFtId,
  selectedProduct,
  baseSelectedProduct,
  selectedVariationKey,
  productSearch,
  setProductSearch,
  selectProductInStudio,
  handleSelectVariation,
  getProductPhotosForSelection,
  getVariationPhotos,
  buildVariationCleanTitle,
  getRealProductPhotos,
  fmtBRL,

  // Formato, Tom & Configurações
  postType,
  setPostType,
  tone,
  setTone,
  showPriceInMedia,
  setShowPriceInMedia,
  customInstructions,
  setCustomInstructions,
  editingPostId,
  mktConfig,
  setActiveTab,

  // Imagens IA & Carrossel
  aiImageCount,
  setAiImageCount,
  includeClosingSlide,
  setIncludeClosingSlide,
  aiSlideSpecs,
  setAiSlideSpecs,
  generatingAiArt,
  generatingCarousel,
  carouselSlides,
  regeneratingSlideIdx,
  slideRefineInputs,
  setSlideRefineInputs,
  savingToGallery,
  uploadingMedia,
  selectedProductBatches,
  setGalleryFilterFt,
  handleGenerateAiCarousel,
  handleGenerateCarousel,
  handleRegenerateSingleAiSlide,
  handleMoveCarouselSlide,
  handleRemoveCarouselSlide,
  handleSaveCurrentCarouselToGallery,
  handleDownloadAllCarousel,
  handleUploadCarouselToPost,
  handleLoadGalleryBatchIntoStudio,
  handleDownloadArt,
  handleDownloadRemoteAsset,
  triggerBlobDownload,

  // Ajustes Manuais (Carrossel Grátis / Story)
  showManualTextAdjust,
  setShowManualTextAdjust,
  creativeTheme,
  setCreativeTheme,
  creativeBadge,
  setCreativeBadge,
  scene1Sub,
  setScene1Sub,
  scene2Text,
  setScene2Text,
  scene3Text,
  setScene3Text,

  // Vídeo Reels & Meshy Pro
  reelsAudioTrack,
  setReelsAudioTrack,
  customAudioFile,
  setCustomAudioFile,
  previewingAudio,
  stopAudioPreview,
  handleToggleAudioPreview,
  generatingVideo,
  videoProgress,
  generatedVideo,
  handleGenerateReelsVideo,
  handleUploadVideoToPost,
  meshyUserIdea,
  setMeshyUserIdea,
  meshyCameraStyle,
  setMeshyCameraStyle,
  meshyDuration,
  setMeshyDuration,
  generatingMeshyPrompt,
  meshyPromptResult,
  meshyAddOutro,
  setMeshyAddOutro,
  importingMeshyVideo,
  meshyPhotoIdx,
  setMeshyPhotoIdx,
  exportingMeshyPhoto,
  sceneSuggestionsMap,
  handleCycleSceneSuggestion,
  handleGenerateMeshyPrompt,
  handleDownloadBasePhotoForMeshy,
  handleImportMeshyVideo,

  // Legenda, Hashtags & Publicação
  draft,
  setDraft,
  generatingAi,
  handleGenerateAi,
  suggestedHashtags,
  selectedHashtags,
  customHashtagInput,
  setCustomHashtagInput,
  toggleHashtagSelection,
  handleAddCustomHashtag,
  handleClearSelectedHashtags,
  copiedFlag,
  copyText,
  savingPost,
  publishingNow,
  handleSavePost,
  handlePublishPostNow,
  inputStyle,
}) {
  const realPhotos = getRealProductPhotos();
  const isVideoPost = postType === 'reels' || postType === 'shopee_video';
  const isShopeeVideo = postType === 'shopee_video';
  const hashtagLimitReached = selectedHashtags.length >= MAX_IG_HASHTAGS;

  // Mídias que serão exibidas no Mockup Real (Passo 4)
  const previewMediaList = (() => {
    if (isVideoPost && generatedVideo?.url) {
      return [{ type: 'video', url: generatedVideo.url, label: isShopeeVideo ? 'Shopee Vídeo 9:16' : 'Vídeo Reels' }];
    }
    if (carouselSlides.length > 0) {
      return carouselSlides.map((sl) => ({
        type: 'image',
        url: sl.savedPublicUrl || sl.dataUrl,
        label: sl.label,
      }));
    }
    const urls = String(draft.mediaUrlsText || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      return urls.map((u, idx) => ({
        type: /\.(mp4|webm|mov)(\?|$)/i.test(u) ? 'video' : 'image',
        url: u,
        label: `Mídia ${idx + 1}`,
      }));
    }
    return realPhotos.slice(0, 5).map((u, idx) => ({
      type: 'image',
      url: u,
      label: `Foto ${idx + 1}`,
    }));
  })();

  const safePreviewIdx = previewMediaList.length > 0
    ? Math.min(previewSlideIdx, previewMediaList.length - 1)
    : 0;

  const effectiveMediaUrlsForPublish = (() => {
    const fromDraft = String(draft.mediaUrlsText || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (isVideoPost) {
      const videoFromDraft = fromDraft.filter((u) => /\.(mp4|mov|m4v|webm)(\?|$)/i.test(u));
      if (videoFromDraft.length > 0) return videoFromDraft;
      if (generatedVideo?.publicUrl) return [generatedVideo.publicUrl];
      return [];
    }
    if (fromDraft.length > 0) return fromDraft;
    const fromSlides = carouselSlides.map((s) => s.savedPublicUrl).filter(Boolean);
    if (fromSlides.length > 0) return fromSlides;
    return realPhotos.slice(0, postType === 'feed' || postType === 'story' ? 1 : 5);
  })();

  const handleGoToStep4 = async () => {
    // Se há slides locais ainda não salvos no Storage, sobe silenciosamente antes de ir para a validação final
    if (!isVideoPost && carouselSlides.length > 0 && !carouselSlides.every((s) => s.savedPublicUrl)) {
      await handleUploadCarouselToPost(true);
    }
    // Se é Reels/Shopee Vídeo e há vídeo gerado/importado ainda só na memória, sobe automaticamente antes da validação final
    if (isVideoPost && generatedVideo?.blob && !generatedVideo?.publicUrl) {
      await handleUploadVideoToPost();
    }
    setPreviewSlideIdx(0);
    setStudioStep(4);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goToStep = (stepNum) => {
    if (stepNum > 1 && !selectedProduct) return;
    if (stepNum === 4) {
      handleGoToStep4();
      return;
    }
    setStudioStep(stepNum);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const stepsMeta = [
    { num: 1, icon: '🎯', title: '1. Produto & Formato', sub: 'Escolha a peça, cor e formato' },
    { num: 2, icon: '🖼️', title: '2. Fotos, Cenas & Prompts', sub: isVideoPost ? (isShopeeVideo ? 'Vídeo 9:16 Shopee Vídeo' : 'Meshy Pro ou Vídeo 9:16') : 'Fotos base e cenas da IA' },
    { num: 3, icon: '✨', title: '3. Artes, Texto & Hashtags', sub: 'Veja grande, ajuste e selecione' },
    { num: 4, icon: '📱', title: '4. Prévia Real & Postar', sub: 'Valide como ficará no Insta' },
  ];

  const igConnected = Boolean(mktConfig.igAccountId && mktConfig.igAccessToken);
  const hasSiteLink = /aem3d\.com\.br/i.test(draft.caption || '');
  const captionLen = (draft.caption || '').trim().length;
  const formatLabel = FORMAT_OPTIONS.find((f) => f.key === postType)?.title || postType;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* ================================================================
          BARRA DE PROGRESSO DOS 4 PASSOS (TELA CHEIA)
      ================================================================ */}
      <div
        className="card"
        style={{
          padding: '0.85rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '10px',
        }}
      >
        {stepsMeta.map((st) => {
          const isActive = studioStep === st.num;
          const isDone = studioStep > st.num;
          const isLocked = st.num > 1 && !selectedProduct;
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
                padding: '0.75rem 0.95rem',
                borderRadius: '12px',
                border: isActive
                  ? '1.5px solid #7c3aed'
                  : isDone
                  ? '1.5px solid rgba(16, 185, 129, 0.45)'
                  : '1px solid var(--border-color)',
                background: isActive
                  ? 'linear-gradient(135deg, #7c3aed, #ec4899)'
                  : isDone
                  ? 'rgba(16, 185, 129, 0.08)'
                  : 'var(--bg-secondary)',
                color: isActive ? '#ffffff' : 'var(--text-primary)',
                cursor: isLocked ? 'not-allowed' : 'pointer',
                opacity: isLocked ? 0.5 : 1,
                textAlign: 'left',
                transition: 'all 0.15s ease',
              }}
            >
              <span
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.95rem',
                  fontWeight: 800,
                  flexShrink: 0,
                  background: isActive
                    ? 'rgba(255,255,255,0.22)'
                    : isDone
                    ? '#10b981'
                    : 'var(--bg-primary)',
                  color: isActive || isDone ? '#ffffff' : 'var(--text-primary)',
                }}
              >
                {isDone ? <Check size={16} /> : st.icon}
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.86rem', fontWeight: 800, lineHeight: 1.2 }}>
                  {st.title}
                </div>
                <div
                  style={{
                    fontSize: '0.73rem',
                    marginTop: '2px',
                    color: isActive ? 'rgba(255,255,255,0.88)' : 'var(--text-secondary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {st.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* FAIXA DE CONTEXTO ATIVO (exibida nos Passos 2, 3 e 4) */}
      {studioStep > 1 && selectedProduct && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            padding: '0.75rem 1rem',
            borderRadius: '12px',
            background: 'rgba(124, 58, 237, 0.08)',
            border: '1px solid rgba(124, 58, 237, 0.25)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
            {selectedProduct.fotos[0] && (
              <img
                src={selectedProduct.fotos[0]}
                alt=""
                style={{ width: '48px', height: '48px', borderRadius: '8px', objectFit: 'cover', border: '1px solid var(--border-color)' }}
              />
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                {selectedProduct.ft_id} — {selectedProduct.titulo}
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '3px', fontSize: '0.76rem' }}>
                <span style={{ padding: '2px 8px', borderRadius: '999px', background: 'rgba(124,58,237,0.14)', color: '#7c3aed', fontWeight: 700 }}>
                  {formatLabel}
                </span>
                {selectedProduct.activeVariation && (
                  <span style={{ padding: '2px 8px', borderRadius: '999px', background: 'rgba(37,99,235,0.12)', color: '#2563eb', fontWeight: 700 }}>
                    🎨 Cor: {selectedProduct.activeVariation.nome}
                  </span>
                )}
                <span style={{ padding: '2px 8px', borderRadius: '999px', background: showPriceInMedia ? 'rgba(16,185,129,0.14)' : 'rgba(236,72,153,0.12)', color: showPriceInMedia ? '#059669' : '#db2777', fontWeight: 700 }}>
                  {showPriceInMedia ? `💰 Com preço (${fmtBRL(selectedProduct.preco)})` : '✨ Divulgação limpa (sem preço)'}
                </span>
                {editingPostId && (
                  <span style={{ padding: '2px 8px', borderRadius: '999px', background: 'rgba(245,158,11,0.18)', color: '#b45309', fontWeight: 700 }}>
                    ✏️ Editando Post
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn-outline btn-sm"
            onClick={() => goToStep(1)}
            style={{ fontWeight: 700 }}
          >
            Trocar Produto / Formato
          </button>
        </div>
      )}

      {/* ================================================================
          PASSO 1: ESCOLHER PRODUTO, COR & FORMATO (TELA INTEIRA)
      ================================================================ */}
      {studioStep === 1 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Sugestões da Semana */}
          {weeklySuggestions.length > 0 && (
            <div className="card" style={{ padding: '1.25rem' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>
                🎯 Sugestões Inteligentes para Postar Esta Semana
              </h3>
              <p style={{ margin: '0 0 0.9rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                Ranqueados automaticamente por <strong>maior estoque + melhor margem no site</strong>. Clique em qualquer um:
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(255px, 1fr))', gap: '12px' }}>
                {weeklySuggestions.map((p) => {
                  const isSel = selectedFtId === p.ft_id;
                  const cardThumb = getProductPhotosForSelection(p, 'all')[0] || p.fotos[0];
                  const cardTitle = buildVariationCleanTitle(p, null);
                  const varCount = Array.isArray(p.variacoes) ? p.variacoes.length : 0;
                  return (
                    <button
                      key={p.ft_id}
                      type="button"
                      onClick={() => selectProductInStudio(p)}
                      style={{
                        display: 'flex',
                        gap: '12px',
                        alignItems: 'center',
                        padding: '12px',
                        borderRadius: '12px',
                        border: isSel ? '2px solid #7c3aed' : '1px solid var(--border-color)',
                        background: isSel ? 'rgba(124, 58, 237, 0.09)' : 'var(--bg-secondary)',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <img
                        src={cardThumb}
                        alt={cardTitle}
                        style={{ width: '64px', height: '64px', borderRadius: '10px', objectFit: 'cover', flexShrink: 0 }}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.25 }}>
                          {cardTitle}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#059669', fontWeight: 700, marginTop: '4px' }}>
                          {fmtBRL(p.preco)} • Est: {p.estoque} un
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          {p.ft_id} • Margem ~{p.margemPct}%{varCount > 0 ? ` • 🎨 ${varCount} cores` : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Catálogo Visual com Busca Grande */}
          <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem' }}>📦 Ou Escolha Qualquer Produto do Site ({filteredCatalog.length})</h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Pesquise pelo código FT ou nome e clique no card do produto desejado.
                </p>
              </div>
              <input
                type="text"
                placeholder="🔍 Buscar por FT ou nome do produto..."
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                style={{
                  ...inputStyle,
                  maxWidth: '380px',
                  padding: '0.65rem 0.9rem',
                  fontSize: '0.92rem',
                }}
              />
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))',
                gap: '10px',
                maxHeight: '310px',
                overflowY: 'auto',
                paddingRight: '4px',
              }}
            >
              {filteredCatalog.map((p) => {
                const isSel = selectedFtId === p.ft_id;
                const thumb = getProductPhotosForSelection(p, 'all')[0] || p.fotos[0];
                const titleClean = buildVariationCleanTitle(p, null);
                const varCount = Array.isArray(p.variacoes) ? p.variacoes.length : 0;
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
                      background: isSel ? 'rgba(124, 58, 237, 0.10)' : 'var(--bg-secondary)',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt=""
                        style={{ width: '54px', height: '54px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0 }}
                      />
                    ) : (
                      <div style={{ width: '54px', height: '54px', borderRadius: '8px', background: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        📦
                      </div>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.25 }}>
                        {titleClean}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: '#059669', fontWeight: 700, marginTop: '3px' }}>
                        {p.ft_id} • {fmtBRL(p.preco)}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                        Est: {p.estoque} un{varCount > 0 ? ` • 🎨 ${varCount} cores` : ''}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Painel do Produto Selecionado: Cores + Formato + Tom + Avançar */}
          {selectedProduct && (
            <div className="card" style={{ padding: '1.35rem', border: '1.5px solid rgba(124, 58, 237, 0.35)', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
                {selectedProduct.fotos[0] && (
                  <img
                    src={selectedProduct.fotos[0]}
                    alt=""
                    onClick={() => setLightboxImage({ url: selectedProduct.fotos[0], label: selectedProduct.titulo })}
                    style={{ width: '92px', height: '92px', borderRadius: '12px', objectFit: 'cover', cursor: 'zoom-in', border: '1px solid var(--border-color)' }}
                  />
                )}
                <div style={{ flex: 1, minWidth: '220px' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#7c3aed', textTransform: 'uppercase' }}>
                    Produto Selecionado • {selectedProduct.ft_id}
                  </span>
                  <h3 style={{ margin: '2px 0 6px', fontSize: '1.18rem' }}>{selectedProduct.titulo}</h3>
                  <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '0.86rem' }}>
                    <span style={{ color: '#059669', fontWeight: 800 }}>
                      {fmtBRL(selectedProduct.preco)} (Pix: {fmtBRL(selectedProduct.preco * 0.95)})
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Estoque: <strong>{selectedProduct.estoque} un</strong>
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Margem: <strong>{selectedProduct.margemPct}%</strong>
                    </span>
                    {selectedProduct.medidas && (
                      <span style={{ color: 'var(--text-secondary)' }}>
                        Medidas: <strong>{selectedProduct.medidas}</strong>
                      </span>
                    )}
                    <a
                      href={selectedProduct.url}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: '#7c3aed', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      Ver no site <ExternalLink size={13} />
                    </a>
                  </div>
                </div>
              </div>

              {/* Seletor Visual de Cores / Variações com Fotos Grandes */}
              {Array.isArray(baseSelectedProduct?.variacoes) && baseSelectedProduct.variacoes.length > 0 && (
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                  <div style={{ fontSize: '0.88rem', fontWeight: 800, marginBottom: '10px' }}>
                    🎨 Escolha a Cor / Variação para Trabalhar ({baseSelectedProduct.variacoes.length} disponíveis):
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                    <button
                      type="button"
                      onClick={() => handleSelectVariation('all')}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        width: '112px',
                        padding: '10px 8px',
                        borderRadius: '12px',
                        cursor: 'pointer',
                        border: selectedVariationKey === 'all' ? '2.5px solid #7c3aed' : '1px solid var(--border-color)',
                        background: selectedVariationKey === 'all' ? 'rgba(124,58,237,0.12)' : 'var(--bg-secondary)',
                        color: selectedVariationKey === 'all' ? '#7c3aed' : 'var(--text-primary)',
                      }}
                    >
                      <span style={{ fontSize: '1.8rem' }}>🎨</span>
                      <span style={{ fontSize: '0.8rem', fontWeight: 800, textAlign: 'center' }}>Todas (mix)</span>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{baseSelectedProduct.estoque} un</span>
                    </button>

                    {baseSelectedProduct.variacoes.map((v) => {
                      const vKey = String(v.id || v.nome);
                      const isSelVar = selectedVariationKey === vKey;
                      const vThumb = getVariationPhotos(v)[0] || null;
                      const vEst = Math.max(0, Number(v.estoque || 0));
                      return (
                        <button
                          key={vKey}
                          type="button"
                          onClick={() => handleSelectVariation(vKey)}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '6px',
                            width: '112px',
                            padding: '8px',
                            borderRadius: '12px',
                            cursor: 'pointer',
                            border: isSelVar ? '2.5px solid #7c3aed' : '1px solid var(--border-color)',
                            background: isSelVar ? 'rgba(124,58,237,0.12)' : 'var(--bg-secondary)',
                            color: isSelVar ? '#7c3aed' : 'var(--text-primary)',
                            opacity: vEst <= 0 ? 0.65 : 1,
                          }}
                        >
                          {vThumb ? (
                            <img
                              src={vThumb}
                              alt={v.nome}
                              style={{ width: '78px', height: '78px', borderRadius: '8px', objectFit: 'cover' }}
                            />
                          ) : (
                            <div style={{ width: '78px', height: '78px', borderRadius: '8px', background: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem' }}>
                              🎨
                            </div>
                          )}
                          <span style={{ fontSize: '0.8rem', fontWeight: 800, textAlign: 'center', lineHeight: 1.2 }}>{v.nome}</span>
                          <span style={{ fontSize: '0.72rem', color: vEst > 0 ? '#059669' : '#dc2626', fontWeight: 700 }}>
                            {vEst} un
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Escolha do Formato (4 Cards Grandes) */}
              <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                <div style={{ fontSize: '0.88rem', fontWeight: 800, marginBottom: '10px' }}>
                  📐 Qual formato vamos criar?
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                  {FORMAT_OPTIONS.map((fmt) => {
                    const active = postType === fmt.key;
                    return (
                      <button
                        key={fmt.key}
                        type="button"
                        onClick={() => {
                          setPostType(fmt.key);
                          if (fmt.key === 'feed' || fmt.key === 'story') {
                            setAiImageCount(1);
                          } else if (fmt.key === 'carousel' && aiImageCount < 2) {
                            setAiImageCount(2);
                          }
                        }}
                        style={{
                          padding: '14px',
                          borderRadius: '12px',
                          border: active ? '2px solid #7c3aed' : '1px solid var(--border-color)',
                          background: active ? 'rgba(124, 58, 237, 0.11)' : 'var(--bg-secondary)',
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: '1.35rem', marginBottom: '4px' }}>{fmt.icon}</div>
                        <div style={{ fontSize: '0.9rem', fontWeight: 800, color: active ? '#7c3aed' : 'var(--text-primary)' }}>
                          {fmt.title}
                        </div>
                        <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)', marginTop: '3px', lineHeight: 1.35 }}>
                          {fmt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tom de Voz + Preço/Divulgação */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                <div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 800, marginBottom: '8px' }}>🎙️ Estilo / Tom da Comunicação</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {TONE_OPTIONS.map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setTone(t.key)}
                        style={{
                          padding: '8px 14px',
                          borderRadius: '999px',
                          fontSize: '0.84rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: tone === t.key ? '1.5px solid #7c3aed' : '1px solid var(--border-color)',
                          background: tone === t.key ? '#7c3aed' : 'var(--bg-secondary)',
                          color: tone === t.key ? '#ffffff' : 'var(--text-primary)',
                        }}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 800, marginBottom: '8px' }}>🏷️ Exibição de Preço nas Artes &amp; Legenda</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setShowPriceInMedia(false)}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '999px',
                        fontSize: '0.84rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: !showPriceInMedia ? '1.5px solid #7c3aed' : '1px solid var(--border-color)',
                        background: !showPriceInMedia ? 'rgba(124,58,237,0.14)' : 'var(--bg-secondary)',
                        color: !showPriceInMedia ? '#7c3aed' : 'var(--text-primary)',
                      }}
                    >
                      ✨ Divulgação Limpa (sem preço — leva ao site)
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPriceInMedia(true)}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '999px',
                        fontSize: '0.84rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: showPriceInMedia ? '1.5px solid #059669' : '1px solid var(--border-color)',
                        background: showPriceInMedia ? 'rgba(16,185,129,0.14)' : 'var(--bg-secondary)',
                        color: showPriceInMedia ? '#059669' : 'var(--text-primary)',
                      }}
                    >
                      💰 Exibir Preço + 5% OFF Pix
                    </button>
                  </div>
                </div>
              </div>

              {/* Botão Principal de Avanço */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.5rem' }}>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => goToStep(2)}
                  style={{
                    background: 'linear-gradient(135deg, #7c3aed, #ec4899)',
                    border: 'none',
                    padding: '0.85rem 1.8rem',
                    fontSize: '0.96rem',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  Próximo Passo: Fotos, Cenas &amp; Prompts <ChevronRight size={18} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================
          PASSO 2: FOTOS BASE, CENAS & PROMPTS (TELA INTEIRA)
      ================================================================ */}
      {studioStep === 2 && selectedProduct && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Atalho: Artes já salvas na nuvem para este produto */}
          {selectedProductBatches.length > 0 && (
            <div className="card" style={{ padding: '1rem 1.25rem', border: '1px solid rgba(124, 58, 237, 0.3)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 800 }}>
                  🖼️ Você já tem {selectedProductBatches.length} {selectedProductBatches.length === 1 ? 'arte/carrossel salvo' : 'artes/carrosséis salvos'} na nuvem para {selectedProduct.ft_id} — reutilize sem gastar créditos:
                </span>
                <button
                  type="button"
                  className="btn-outline btn-sm"
                  onClick={() => {
                    setGalleryFilterFt(selectedProduct.ft_id);
                    setActiveTab('gallery');
                  }}
                >
                  Abrir na Galeria →
                </button>
              </div>
              <div style={{ display: 'flex', gap: '12px', overflowX: 'auto', paddingBottom: '4px' }}>
                {selectedProductBatches.map((batch) => {
                  const cover = batch.assets[0];
                  return (
                    <div
                      key={batch.batchId}
                      style={{
                        minWidth: '220px',
                        padding: '9px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-color)',
                        background: 'var(--bg-secondary)',
                        display: 'flex',
                        gap: '10px',
                        alignItems: 'center',
                      }}
                    >
                      {cover?.public_url && (
                        <img
                          src={cover.public_url}
                          alt=""
                          style={{ width: '56px', height: '70px', objectFit: 'cover', borderRadius: '8px', flexShrink: 0 }}
                        />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 800 }}>
                          {batch.source === 'ai_carousel' ? '✨ Arte IA' : '⚡ Rápido'} ({batch.assets.length} imgs)
                        </div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                          {batch.variation_name || 'Padrão'} • {new Date(batch.created_at).toLocaleDateString('pt-BR')}
                        </div>
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          onClick={() => handleLoadGalleryBatchIntoStudio(batch.assets)}
                          style={{ marginTop: '6px', borderColor: '#7c3aed', color: '#7c3aed', fontWeight: 700 }}
                        >
                          Carregar e ir p/ Passo 3 →
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* MODO IMAGENS (Carrossel / Feed / Story) */}
          {!isVideoPost ? (
            <div className="card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <ImageIcon size={20} color="#ec4899" /> Monte suas Imagens com IA (Tela Cheia 4:5)
                  </h3>
                  <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Escolha quantas imagens criar, clique na foto real que servirá de referência e descreva a cena de cada uma (se deixar em branco, a IA cria automaticamente!).
                  </p>
                </div>

                {/* Quantidade 1..4 */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--bg-secondary)', padding: '8px 12px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 800 }}>Quantidade de Imagens IA:</span>
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setAiImageCount(n)}
                      style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '9px',
                        fontSize: '0.92rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        border: aiImageCount === n ? '2px solid #7c3aed' : '1px solid var(--border-color)',
                        background: aiImageCount === n ? '#7c3aed' : 'var(--bg-primary)',
                        color: aiImageCount === n ? '#ffffff' : 'var(--text-primary)',
                      }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              {/* Grade Larga: 1 Card Espaçoso por Imagem IA */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '16px' }}>
                {Array.from({ length: aiImageCount }, (_, idx) => {
                  const spec = aiSlideSpecs[idx] || { prompt: '', photoIdx: idx };
                  const safeIdx = realPhotos.length > 0
                    ? (Number(spec.photoIdx || 0) < realPhotos.length ? Number(spec.photoIdx || 0) : idx % realPhotos.length)
                    : 0;
                  const placeholders = [
                    'Ex.: peça única sobre mesa de madeira clara com luz natural suave da manhã e plantas desfocadas ao fundo (opcional)',
                    'Ex.: close destacando a textura fina da impressão 3D em uma estante moderna e limpa (opcional)',
                    'Ex.: ambiente aconchegante mostrando o produto em uso real como sugestão criativa de presente (opcional)',
                    'Ex.: outro ângulo elegante sobre bancada clara com iluminação de estúdio (opcional)',
                  ];
                  return (
                    <div
                      key={idx}
                      style={{
                        padding: '1.1rem',
                        borderRadius: '14px',
                        background: 'var(--bg-secondary)',
                        border: '1.5px solid rgba(124, 58, 237, 0.22)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.95rem', fontWeight: 800, color: '#7c3aed' }}>
                          {idx === 0 ? '✨ Imagem 1 — Capa Principal' : `✨ Imagem ${idx + 1}`}
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                          Foto base #{safeIdx + 1} selecionada
                        </span>
                      </div>

                      {/* Seletor VISUAL de Fotos Reais (miniaturas grandes clicáveis!) */}
                      <div>
                        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '7px' }}>
                          📷 Clique na foto real do produto que a IA deve usar como referência:
                        </div>
                        {realPhotos.length === 0 ? (
                          <div style={{ fontSize: '0.82rem', color: '#dc2626' }}>
                            ⚠️ Este produto não possui fotos cadastradas no site.
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                            {realPhotos.map((pUrl, pIdx) => {
                              const isChosen = safeIdx === pIdx;
                              return (
                                <div key={pIdx} style={{ position: 'relative' }}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAiSlideSpecs((prev) =>
                                        prev.map((item, i) => (i === idx ? { ...item, photoIdx: pIdx } : item))
                                      )
                                    }
                                    style={{
                                      padding: 0,
                                      border: isChosen ? '3px solid #7c3aed' : '2px solid var(--border-color)',
                                      borderRadius: '10px',
                                      overflow: 'hidden',
                                      cursor: 'pointer',
                                      width: '82px',
                                      height: '82px',
                                      position: 'relative',
                                      background: '#fff',
                                      boxShadow: isChosen ? '0 0 0 3px rgba(124,58,237,0.2)' : 'none',
                                    }}
                                    title={`Usar Foto ${pIdx + 1} como base`}
                                  >
                                    <img
                                      src={pUrl}
                                      alt={`Foto ${pIdx + 1}`}
                                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                                    />
                                    {isChosen && (
                                      <span
                                        style={{
                                          position: 'absolute',
                                          top: '4px',
                                          right: '4px',
                                          width: '20px',
                                          height: '20px',
                                          borderRadius: '50%',
                                          background: '#7c3aed',
                                          color: '#fff',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                        }}
                                      >
                                        <Check size={12} />
                                      </span>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setLightboxImage({ url: pUrl, label: `Foto ${pIdx + 1} — ${selectedProduct.titulo}` })}
                                    style={{
                                      position: 'absolute',
                                      bottom: '4px',
                                      right: '4px',
                                      background: 'rgba(15,23,42,0.72)',
                                      color: '#fff',
                                      border: 'none',
                                      borderRadius: '6px',
                                      padding: '2px 4px',
                                      cursor: 'zoom-in',
                                      display: 'flex',
                                    }}
                                    title="Ampliar foto"
                                  >
                                    <ZoomIn size={12} />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Campo GRANDE para descrever a cena + Botão de Trocar Sugestão IA */}
                      {(() => {
                        const slotKey = `slide_${idx}`;
                        const sugCtxKey = `${selectedProduct.ft_id}__${selectedVariationKey}__image`;
                        const sugState = sceneSuggestionsMap?.[slotKey];
                        const hasLoadedIdeas =
                          sugState?.ctxKey === sugCtxKey &&
                          Array.isArray(sugState?.ideas) &&
                          sugState.ideas.length > 0;
                        const isLoadingIdeas = Boolean(sugState?.loading);
                        const chosenRefUrl = realPhotos[safeIdx] || '';

                        return (
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                              <label style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                                📝 Descrição desta cena <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>(edite ou escreva a sua)</span>
                              </label>
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className="btn-outline btn-sm"
                                  disabled={isLoadingIdeas}
                                  onClick={() =>
                                    handleCycleSceneSuggestion(slotKey, {
                                      mediaMode: 'image',
                                      slideIndex: idx + 1,
                                      imageUrl: chosenRefUrl,
                                      forceNew: false,
                                      applyValue: (text) =>
                                        setAiSlideSpecs((prev) =>
                                          prev.map((item, i) => (i === idx ? { ...item, prompt: text } : item))
                                        ),
                                    })
                                  }
                                  style={{
                                    padding: '4px 10px',
                                    fontSize: '0.76rem',
                                    fontWeight: 800,
                                    borderColor: '#7c3aed',
                                    color: '#7c3aed',
                                    background: 'rgba(124, 58, 237, 0.08)',
                                  }}
                                  title="A IA analisa esta foto + descrição do produto e cria 5 sugestões diferentes para você escolher ou editar"
                                >
                                  {isLoadingIdeas
                                    ? '⏳ Criando 5 sugestões...'
                                    : hasLoadedIdeas
                                    ? `🔄 Trocar sugestão (${(sugState.cursor || 0) + 1}/${sugState.ideas.length})`
                                    : '✨ Sugerir cena com IA'}
                                </button>
                                {hasLoadedIdeas && (
                                  <button
                                    type="button"
                                    className="btn-outline btn-sm"
                                    disabled={isLoadingIdeas}
                                    onClick={() =>
                                      handleCycleSceneSuggestion(slotKey, {
                                        mediaMode: 'image',
                                        slideIndex: idx + 1,
                                        imageUrl: chosenRefUrl,
                                        forceNew: true,
                                        applyValue: (text) =>
                                          setAiSlideSpecs((prev) =>
                                            prev.map((item, i) => (i === idx ? { ...item, prompt: text } : item))
                                          ),
                                      })
                                    }
                                    style={{ padding: '4px 8px', fontSize: '0.73rem', fontWeight: 700 }}
                                    title="Pedir mais 5 ideias inéditas à IA"
                                  >
                                    ✨ +5 novas
                                  </button>
                                )}
                              </div>
                            </div>
                            <textarea
                              rows={3}
                              value={spec.prompt || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAiSlideSpecs((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, prompt: val } : item))
                                );
                              }}
                              placeholder={placeholders[idx]}
                              style={{
                                ...inputStyle,
                                padding: '0.7rem 0.85rem',
                                fontSize: '0.9rem',
                                fontFamily: 'inherit',
                                resize: 'vertical',
                                lineHeight: 1.45,
                              }}
                            />
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>

              {/* Slide Final Logo + Instrução Geral */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '14px', alignItems: 'center' }}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    background: includeClosingSlide ? 'rgba(124, 58, 237, 0.10)' : 'var(--bg-secondary)',
                    border: includeClosingSlide ? '1.5px solid rgba(124,58,237,0.4)' : '1px solid var(--border-color)',
                    cursor: 'pointer',
                    fontSize: '0.88rem',
                    fontWeight: 700,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={includeClosingSlide}
                    onChange={(e) => setIncludeClosingSlide(e.target.checked)}
                    style={{ width: '18px', height: '18px', accentColor: '#7c3aed' }}
                  />
                  <span>
                    🏷️ Incluir último slide oficial com Logo A&amp;M 3D &amp; Site (Grátis • Total:{' '}
                    <strong>{aiImageCount + (includeClosingSlide ? 1 : 0)} {aiImageCount + (includeClosingSlide ? 1 : 0) === 1 ? 'imagem' : 'slides'}</strong>)
                  </span>
                </label>

                <div>
                  <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    💬 Diretriz geral para todas as imagens e legenda (opcional)
                  </label>
                  <input
                    type="text"
                    value={customInstructions}
                    onChange={(e) => setCustomInstructions(e.target.value)}
                    placeholder="Ex.: clima aconchegante de escritório minimalista / foco em presente"
                    style={{ ...inputStyle, padding: '0.62rem 0.85rem', fontSize: '0.9rem' }}
                  />
                </div>
              </div>

              {/* Ajustes Manuais Recolhidos (para Carrossel Rápido Grátis / Arte Story) */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowManualTextAdjust((p) => !p)}
                  style={{
                    background: 'transparent',
                    border: '1px dashed var(--border-color)',
                    borderRadius: '10px',
                    padding: '8px 14px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  {showManualTextAdjust ? '▲ Ocultar ajustes de tema/textos do Carrossel Rápido Grátis' : '✏️ Ajustar tema ou textos do Carrossel Rápido Grátis / Arte Story (opcional)'}
                </button>
                {showManualTextAdjust && (
                  <div style={{ marginTop: '10px', padding: '14px', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
                    <div>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Tema Visual</label>
                      <select value={creativeTheme} onChange={(e) => setCreativeTheme(e.target.value)} style={inputStyle}>
                        {Object.entries(CREATIVE_THEMES).map(([k, t]) => (
                          <option key={k} value={k}>{t.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Selo do Topo</label>
                      <input type="text" value={creativeBadge} onChange={(e) => setCreativeBadge(e.target.value)} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Título Principal (Capa)</label>
                      <input type="text" value={draft.story_headline} onChange={(e) => setDraft((p) => ({ ...p, story_headline: e.target.value }))} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Subtítulo (Capa)</label>
                      <input type="text" value={scene1Sub} onChange={(e) => setScene1Sub(e.target.value)} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Texto de Destaque (Slide 2)</label>
                      <input type="text" value={scene2Text} onChange={(e) => setScene2Text(e.target.value)} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Chamada Final (Slide 3)</label>
                      <input type="text" value={scene3Text} onChange={(e) => setScene3Text(e.target.value)} style={inputStyle} />
                    </div>
                  </div>
                )}
              </div>

              {/* Barra de Ações do Passo 2 (Imagens) */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  paddingTop: '1rem',
                  borderTop: '1px solid var(--border-color)',
                }}
              >
                <button type="button" className="btn-outline" onClick={() => goToStep(1)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <ChevronLeft size={16} /> Voltar
                </button>

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                  {postType === 'story' && (
                    <button type="button" className="btn-outline" onClick={() => handleDownloadArt('story')} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <Download size={15} /> Baixar Arte Story Grátis
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={handleGenerateCarousel}
                    disabled={generatingCarousel || generatingAiArt}
                    style={{ borderColor: '#2563eb', color: '#2563eb', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Layers size={16} />
                    {generatingCarousel ? 'Montando 3 slides...' : '⚡ Carrossel Rápido Grátis (4:5)'}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={handleGenerateAiCarousel}
                    disabled={generatingAiArt || generatingCarousel}
                    style={{
                      background: 'linear-gradient(135deg, #6366f1, #a855f7, #ec4899)',
                      border: 'none',
                      padding: '0.82rem 1.5rem',
                      fontSize: '0.94rem',
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <Sparkles size={17} />
                    {generatingAiArt
                      ? `IA criando ${aiImageCount} ${aiImageCount === 1 ? 'imagem' : 'imagens'} (15–30s)...`
                      : `✨ Gerar ${aiImageCount} ${aiImageCount === 1 ? 'Imagem' : 'Imagens'} com IA${includeClosingSlide ? ' + Logo' : ''}`}
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => goToStep(3)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 700 }}
                  >
                    Pular p/ Textos &amp; Revisão <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* MODO VÍDEO (REELS) — Meshy Pro ou Reels Automático Grátis */
            <div className="card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setReelsMode('meshy')}
                  style={{
                    flex: 1,
                    minWidth: '240px',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    border: reelsMode === 'meshy' ? '2px solid #0284c7' : '1px solid var(--border-color)',
                    background: reelsMode === 'meshy' ? 'rgba(14, 165, 233, 0.12)' : 'var(--bg-secondary)',
                    color: reelsMode === 'meshy' ? '#0284c7' : 'var(--text-primary)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ fontSize: '0.96rem', fontWeight: 800 }}>🎥 Vídeo IA via Meshy Pro (Cinema 4K)</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                    Gera prompt cinematográfico em inglês + cola nosso encerramento com Logo no .mp4 pronto
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setReelsMode('auto')}
                  style={{
                    flex: 1,
                    minWidth: '240px',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    border: reelsMode === 'auto' ? '2px solid #db2777' : '1px solid var(--border-color)',
                    background: reelsMode === 'auto' ? 'rgba(236, 72, 153, 0.11)' : 'var(--bg-secondary)',
                    color: reelsMode === 'auto' ? '#db2777' : 'var(--text-primary)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ fontSize: '0.96rem', fontWeight: 800 }}>⚡ Reels Automático Grátis (12s • 9:16)</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                    Anima suas fotos reais automaticamente no navegador com trilha sonora ou modo Áudio Viral
                  </div>
                </button>
              </div>

              {reelsMode === 'meshy' ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1.25rem' }}>
                  {/* Esquerda: Foto Base 9:16 + Briefing em Português com Sugestões IA + Estilo de Câmera */}
                  {(() => {
                    const aiCover = carouselSlides.find((s) => s.index === 1 && s.isAi);
                    const meshyCandidatePhotos = [
                      ...(aiCover?.dataUrl ? [{ url: aiCover.savedPublicUrl || aiCover.dataUrl, tag: '✨ Capa IA' }] : []),
                      ...realPhotos.map((u, idx) => ({ url: u, tag: `Foto ${idx + 1}` })),
                    ];
                    const safeMeshyIdx = meshyCandidatePhotos.length > 0
                      ? Math.min(meshyPhotoIdx, meshyCandidatePhotos.length - 1)
                      : 0;
                    const chosenMeshyPhotoUrl = meshyCandidatePhotos[safeMeshyIdx]?.url || '';

                    const vidSlotKey = 'meshy_video';
                    const vidCtxKey = `${selectedProduct.ft_id}__${selectedVariationKey}__video`;
                    const vidSug = sceneSuggestionsMap?.[vidSlotKey];
                    const hasVidIdeas =
                      vidSug?.ctxKey === vidCtxKey &&
                      Array.isArray(vidSug?.ideas) &&
                      vidSug.ideas.length > 0;
                    const isLoadingVidIdeas = Boolean(vidSug?.loading);

                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '1.1rem', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid rgba(14, 165, 233, 0.3)' }}>
                        <h4 style={{ margin: 0, fontSize: '0.98rem', color: '#0284c7' }}>1. Escolher Foto Base (9:16) &amp; Criar Prompt p/ Meshy</h4>

                        {/* Seletor visual de foto limpa p/ exportar em 9:16 vertical */}
                        {meshyCandidatePhotos.length > 0 && (
                          <div>
                            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                              📷 Escolha uma foto limpa (sem textos) para baixar já em <strong>9:16 vertical</strong> p/ o Meshy:
                            </div>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                              {meshyCandidatePhotos.map((ph, pIdx) => {
                                const isChosen = safeMeshyIdx === pIdx;
                                return (
                                  <button
                                    key={pIdx}
                                    type="button"
                                    onClick={() => setMeshyPhotoIdx(pIdx)}
                                    style={{
                                      padding: 0,
                                      border: isChosen ? '3px solid #0284c7' : '2px solid var(--border-color)',
                                      borderRadius: '10px',
                                      overflow: 'hidden',
                                      width: '72px',
                                      height: '72px',
                                      position: 'relative',
                                      cursor: 'pointer',
                                      background: '#fff',
                                    }}
                                    title={`Usar ${ph.tag} como base 9:16 no Meshy`}
                                  >
                                    <img src={ph.url} alt={ph.tag} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                                    {isChosen && (
                                      <span style={{ position: 'absolute', top: '3px', right: '3px', width: '18px', height: '18px', borderRadius: '50%', background: '#0284c7', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        <Check size={11} />
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                            <label style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                              💬 Ideia do vídeo em português <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>(edite ou escreva)</span>
                            </label>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="btn-outline btn-sm"
                                disabled={isLoadingVidIdeas}
                                onClick={() =>
                                  handleCycleSceneSuggestion(vidSlotKey, {
                                    mediaMode: 'video',
                                    slideIndex: 1,
                                    imageUrl: chosenMeshyPhotoUrl,
                                    forceNew: false,
                                    applyValue: (text) => setMeshyUserIdea(text),
                                  })
                                }
                                style={{
                                  padding: '4px 10px',
                                  fontSize: '0.76rem',
                                  fontWeight: 800,
                                  borderColor: '#0284c7',
                                  color: '#0284c7',
                                  background: 'rgba(14, 165, 233, 0.10)',
                                }}
                                title="A IA analisa a foto selecionada e a descrição do produto para sugerir 5 roteiros de cena de vídeo"
                              >
                                {isLoadingVidIdeas
                                  ? '⏳ Criando 5 ideias...'
                                  : hasVidIdeas
                                  ? `🔄 Trocar sugestão (${(vidSug.cursor || 0) + 1}/${vidSug.ideas.length})`
                                  : '✨ Sugerir cena com IA'}
                              </button>
                              {hasVidIdeas && (
                                <button
                                  type="button"
                                  className="btn-outline btn-sm"
                                  disabled={isLoadingVidIdeas}
                                  onClick={() =>
                                    handleCycleSceneSuggestion(vidSlotKey, {
                                      mediaMode: 'video',
                                      slideIndex: 1,
                                      imageUrl: chosenMeshyPhotoUrl,
                                      forceNew: true,
                                      applyValue: (text) => setMeshyUserIdea(text),
                                    })
                                  }
                                  style={{ padding: '4px 8px', fontSize: '0.73rem', fontWeight: 700 }}
                                >
                                  ✨ +5 novas
                                </button>
                              )}
                            </div>
                          </div>
                          <textarea
                            rows={4}
                            value={meshyUserIdea}
                            onChange={(e) => setMeshyUserIdea(e.target.value)}
                            placeholder="Clique em '✨ Sugerir cena com IA' acima ou descreva sua própria cena (ex.: câmera girando bem devagar em volta da peça sobre mesa de madeira clara...)"
                            style={{ ...inputStyle, padding: '0.75rem 0.9rem', fontSize: '0.92rem', fontFamily: 'inherit', resize: 'vertical', lineHeight: 1.45 }}
                          />
                        </div>

                        <div>
                          <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '6px' }}>🎬 Estilo de Câmera</label>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                            {MESHY_CAMERAS.map((cam) => (
                              <button
                                key={cam.key}
                                type="button"
                                onClick={() => setMeshyCameraStyle(cam.key)}
                                style={{
                                  padding: '10px',
                                  borderRadius: '10px',
                                  textAlign: 'left',
                                  cursor: 'pointer',
                                  border: meshyCameraStyle === cam.key ? '2px solid #0284c7' : '1px solid var(--border-color)',
                                  background: meshyCameraStyle === cam.key ? 'rgba(14,165,233,0.12)' : 'var(--bg-primary)',
                                }}
                              >
                                <div style={{ fontSize: '0.84rem', fontWeight: 800, color: meshyCameraStyle === cam.key ? '#0284c7' : 'var(--text-primary)' }}>
                                  {cam.icon} {cam.label}
                                </div>
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>{cam.desc}</div>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>⏱️ Duração:</span>
                          {[5, 6, 8, 10].map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => setMeshyDuration(sec)}
                              style={{
                                padding: '6px 12px',
                                borderRadius: '8px',
                                fontWeight: 800,
                                fontSize: '0.82rem',
                                cursor: 'pointer',
                                border: meshyDuration === sec ? '2px solid #0284c7' : '1px solid var(--border-color)',
                                background: meshyDuration === sec ? '#0284c7' : 'var(--bg-primary)',
                                color: meshyDuration === sec ? '#fff' : 'var(--text-primary)',
                              }}
                            >
                              {sec}s
                            </button>
                          ))}
                        </div>

                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={handleGenerateMeshyPrompt}
                            disabled={generatingMeshyPrompt}
                            style={{ flex: 1, background: 'linear-gradient(135deg, #0284c7, #6366f1)', border: 'none', fontWeight: 800, padding: '0.75rem' }}
                          >
                            {generatingMeshyPrompt ? 'Criando prompt...' : '✨ Gerar Prompt Top p/ Meshy (Grátis)'}
                          </button>
                          <button
                            type="button"
                            className="btn-outline"
                            disabled={exportingMeshyPhoto || !chosenMeshyPhotoUrl}
                            onClick={() => handleDownloadBasePhotoForMeshy(chosenMeshyPhotoUrl)}
                            style={{ fontWeight: 800, borderColor: '#0284c7', color: '#0284c7' }}
                            title="Baixa a foto escolhida já enquadrada em 9:16 vertical (1080×1920) para o Meshy gerar o vídeo em pé!"
                          >
                            {exportingMeshyPhoto ? '⏳ Preparando 9:16...' : '⬇️ Baixar Foto Base 9:16'}
                          </button>
                          <a
                            href="https://www.meshy.ai/pt-BR/video"
                            target="_blank"
                            rel="noreferrer"
                            className="btn-outline"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', textDecoration: 'none', fontWeight: 700 }}
                          >
                            Abrir Meshy <ExternalLink size={14} />
                          </a>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Direita: Prompt Gerado + Importar .mp4 com Encerramento Logo */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '1.1rem', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
                    <h4 style={{ margin: 0, fontSize: '0.98rem' }}>2. Copiar Prompt &amp; Importar Vídeo Pronto (.mp4)</h4>
                    {meshyPromptResult ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid rgba(14,165,233,0.35)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <strong style={{ fontSize: '0.84rem', color: '#0284c7' }}>🇺🇸 Prompt em Inglês (cole no Meshy):</strong>
                          <button
                            type="button"
                            className="btn-primary btn-sm"
                            style={{ background: '#0284c7', borderColor: '#0284c7' }}
                            onClick={() => copyText(meshyPromptResult.prompt_en, 'meshy_en')}
                          >
                            {copiedFlag === 'meshy_en' ? '✅ Copiado!' : '📋 Copiar Prompt'}
                          </button>
                        </div>
                        <textarea
                          readOnly
                          rows={5}
                          value={meshyPromptResult.prompt_en || ''}
                          style={{ ...inputStyle, fontSize: '0.84rem', fontFamily: 'monospace', lineHeight: 1.45 }}
                        />
                        {meshyPromptResult.scene_summary_pt && (
                          <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)', lineHeight: 1.4 }}>
                            <strong>🎬 Cena:</strong> {meshyPromptResult.scene_summary_pt}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ padding: '1.25rem', borderRadius: '10px', border: '1px dashed var(--border-color)', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
                        Clique em <strong>✨ Gerar Prompt Top p/ Meshy</strong> ao lado para criar o prompt profissional em inglês.
                      </div>
                    )}

                    <div style={{ borderTop: '1px dashed var(--border-color)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ fontSize: '0.86rem', fontWeight: 800 }}>
                        📂 Baixou o vídeo do Meshy? Suba aqui para finalizar o Reels:
                      </div>
                      <div style={{ fontSize: '0.78rem', padding: '7px 10px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.10)', color: '#059669', fontWeight: 700 }}>
                        ✅ Vídeos horizontais (16:9) são adaptados automaticamente para <strong>Reels 9:16 Cinema Blur</strong> sem cortar a peça (e preservando o áudio original do Meshy)!
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', fontWeight: 700, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={meshyAddOutro}
                          onChange={(e) => setMeshyAddOutro(e.target.checked)}
                          style={{ width: '17px', height: '17px', accentColor: '#0284c7' }}
                        />
                        <span>🏷️ Colar encerramento oficial A&amp;M 3D (+3s com Logo &amp; aem3d.com.br)</span>
                      </label>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px',
                          padding: '16px',
                          borderRadius: '12px',
                          border: '2px dashed #0284c7',
                          background: 'var(--bg-primary)',
                          color: '#0284c7',
                          fontSize: '0.92rem',
                          fontWeight: 800,
                          cursor: importingMeshyVideo ? 'wait' : 'pointer',
                        }}
                      >
                        <UploadCloud size={20} />
                        {importingMeshyVideo ? `Finalizando Reels (${videoProgress}%)...` : 'Selecionar vídeo .mp4 do Meshy'}
                        <input
                          type="file"
                          accept="video/mp4,video/webm,video/*"
                          disabled={importingMeshyVideo}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) handleImportMeshyVideo(f);
                          }}
                          style={{ display: 'none' }}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              ) : (
                /* Reels Automático Grátis (9:16) */
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '1.1rem', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
                  <div>
                    <div style={{ fontSize: '0.86rem', fontWeight: 800, marginBottom: '8px' }}>
                      📷 Fotos que serão animadas no Vídeo (12s • 9:16):
                    </div>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      {realPhotos.slice(0, 6).map((u, idx) => (
                        <img key={idx} src={u} alt="" style={{ width: '84px', height: '84px', borderRadius: '10px', objectFit: 'cover', border: '1px solid var(--border-color)' }} />
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px', alignItems: 'end' }}>
                    <div>
                      <label style={{ fontSize: '0.84rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                        <Music size={15} color="#ec4899" /> Trilha Sonora / Áudio Viral
                      </label>
                      <select
                        value={reelsAudioTrack}
                        onChange={(e) => {
                          stopAudioPreview();
                          setReelsAudioTrack(e.target.value);
                        }}
                        style={{ ...inputStyle, padding: '0.65rem 0.8rem', fontSize: '0.9rem' }}
                      >
                        {Object.entries(REELS_AUDIO_TRACKS).map(([k, info]) => (
                          <option key={k} value={k}>{info.label}</option>
                        ))}
                      </select>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '5px' }}>
                        {REELS_AUDIO_TRACKS[reelsAudioTrack]?.vibe}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                      {reelsAudioTrack !== 'none' && (
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={handleToggleAudioPreview}
                          disabled={reelsAudioTrack === 'custom' && !customAudioFile}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
                        >
                          {previewingAudio ? <><Square size={14} /> Parar Prévia</> : <><Play size={14} /> Ouvir Trilha</>}
                        </button>
                      )}
                      {reelsAudioTrack === 'custom' && (
                        <input
                          type="file"
                          accept="audio/*"
                          onChange={(e) => {
                            stopAudioPreview();
                            setCustomAudioFile(e.target.files?.[0] || null);
                          }}
                          style={{ fontSize: '0.84rem' }}
                        />
                      )}
                    </div>
                  </div>

                  {generatingVideo && (
                    <div style={{ width: '100%', height: '8px', borderRadius: '999px', background: 'var(--bg-primary)', overflow: 'hidden' }}>
                      <div style={{ width: `${videoProgress}%`, height: '100%', background: 'linear-gradient(90deg, #ea580c, #ec4899)', transition: 'width 0.15s' }} />
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={handleGenerateReelsVideo}
                      disabled={generatingVideo}
                      style={{
                        background: 'linear-gradient(135deg, #ea580c, #db2777)',
                        border: 'none',
                        padding: '0.85rem 1.6rem',
                        fontSize: '0.94rem',
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <Film size={18} />
                      {generatingVideo ? `Gravando Vídeo Reels (${videoProgress}%)...` : '🎬 Gerar Vídeo Reels Animado (12s • Grátis)'}
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '0.75rem', borderTop: '1px solid var(--border-color)' }}>
                <button type="button" className="btn-outline" onClick={() => goToStep(1)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <ChevronLeft size={16} /> Voltar
                </button>
                <button type="button" className="btn-outline" onClick={() => goToStep(3)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                  Ir p/ Passo 3: Revisar &amp; Textos <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================
          PASSO 3: VER GRANDE, REFINAR ARTES & SELECIONAR TEXTOS/HASHTAGS
      ================================================================ */}
      {studioStep === 3 && selectedProduct && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Bloco A: Mídias Geradas em Tamanho Grande */}
          {carouselSlides.length > 0 && !isVideoPost && (
            <div className="card" style={{ padding: '1.35rem', border: '1.5px solid rgba(124, 58, 237, 0.32)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '1rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.08rem', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <Layers size={19} color="#7c3aed" /> Suas Artes Geradas ({carouselSlides.length} {carouselSlides.length === 1 ? 'imagem' : 'slides'} • 1080×1350)
                  {carouselSlides.every((s) => s.savedPublicUrl) ? (
                    <span style={{ fontSize: '0.75rem', padding: '3px 10px', borderRadius: '999px', background: 'rgba(16,185,129,0.14)', color: '#059669', fontWeight: 700 }}>
                      ☁️ Salvo na Galeria
                    </span>
                  ) : savingToGallery ? (
                    <span style={{ fontSize: '0.75rem', padding: '3px 10px', borderRadius: '999px', background: 'rgba(124,58,237,0.12)', color: '#7c3aed', fontWeight: 700 }}>
                      ⏳ Salvando na Galeria...
                    </span>
                  ) : null}
                </h3>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {!carouselSlides.every((s) => s.savedPublicUrl) && (
                    <button type="button" className="btn-outline btn-sm" disabled={savingToGallery} onClick={handleSaveCurrentCarouselToGallery}>
                      💾 {savingToGallery ? 'Salvando...' : 'Salvar na Galeria'}
                    </button>
                  )}
                  <button type="button" className="btn-outline btn-sm" onClick={handleDownloadAllCarousel}>
                    <Download size={14} /> Baixar Todos
                  </button>
                  <button type="button" className="btn-outline btn-sm" onClick={() => goToStep(2)}>
                    ← Ajustar Cenas / Criar Novas
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '18px' }}>
                {carouselSlides.map((sl, posIdx) => (
                  <div
                    key={`${sl.index}_${posIdx}`}
                    style={{
                      padding: '12px',
                      borderRadius: '14px',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div
                      style={{ position: 'relative', cursor: 'zoom-in', borderRadius: '10px', overflow: 'hidden' }}
                      onClick={() => setLightboxImage({ url: sl.dataUrl, label: sl.label })}
                    >
                      <img
                        src={sl.dataUrl}
                        alt={sl.label}
                        style={{ width: '100%', aspectRatio: '4 / 5', objectFit: 'cover', display: 'block' }}
                      />
                      <span
                        style={{
                          position: 'absolute',
                          top: '8px',
                          left: '8px',
                          padding: '3px 9px',
                          borderRadius: '999px',
                          background: 'rgba(15, 23, 42, 0.78)',
                          color: '#fff',
                          fontSize: '0.74rem',
                          fontWeight: 800,
                        }}
                      >
                        #{posIdx + 1} • {sl.label}
                      </span>
                      <span
                        style={{
                          position: 'absolute',
                          bottom: '8px',
                          right: '8px',
                          padding: '4px 9px',
                          borderRadius: '8px',
                          background: 'rgba(15, 23, 42, 0.75)',
                          color: '#fff',
                          fontSize: '0.73rem',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <ZoomIn size={13} /> Ampliar
                      </span>
                    </div>

                    {/* Controles de ordem, download e exclusão */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          disabled={posIdx === 0}
                          onClick={() => handleMoveCarouselSlide(posIdx, -1)}
                          title="Mover para a esquerda"
                          style={{ padding: '4px 8px' }}
                        >
                          <ChevronLeft size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          disabled={posIdx === carouselSlides.length - 1}
                          onClick={() => handleMoveCarouselSlide(posIdx, 1)}
                          title="Mover para a direita"
                          style={{ padding: '4px 8px' }}
                        >
                          <ChevronRight size={14} />
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          onClick={() => {
                            if (sl.blob || (sl.dataUrl && sl.dataUrl.startsWith('data:'))) {
                              triggerBlobDownload(sl.blob || sl.dataUrl, sl.filename);
                            } else {
                              handleDownloadRemoteAsset({
                                public_url: sl.savedPublicUrl || sl.dataUrl,
                                ft_id: selectedProduct?.ft_id,
                                slide_index: sl.index,
                              });
                            }
                          }}
                        >
                          <Download size={13} /> Baixar
                        </button>
                        {carouselSlides.length > 1 && (
                          <button
                            type="button"
                            className="btn-outline btn-sm"
                            onClick={() => handleRemoveCarouselSlide(posIdx)}
                            style={{ color: '#dc2626', borderColor: 'rgba(220,38,38,0.35)' }}
                            title="Remover este slide do post"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Ajuste fino inline (para imagens geradas por IA) */}
                    {sl.isAi && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingTop: '6px', borderTop: '1px dashed var(--border-color)' }}>
                        <textarea
                          rows={2}
                          value={slideRefineInputs[sl.index] ?? sl.slidePrompt ?? ''}
                          onChange={(e) => setSlideRefineInputs((prev) => ({ ...prev, [sl.index]: e.target.value }))}
                          placeholder="Quer ajustar só esta imagem? Descreva aqui (ex.: fundo mais claro, peça mais centralizada)..."
                          style={{ ...inputStyle, padding: '0.5rem 0.65rem', fontSize: '0.82rem', fontFamily: 'inherit', resize: 'vertical' }}
                        />
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          style={{ borderColor: '#7c3aed', color: '#7c3aed', fontWeight: 800, padding: '6px' }}
                          disabled={regeneratingSlideIdx !== null || generatingAiArt}
                          onClick={() =>
                            handleRegenerateSingleAiSlide(
                              sl.index,
                              slideRefineInputs[sl.index] ?? sl.slidePrompt ?? ''
                            )
                          }
                        >
                          {regeneratingSlideIdx === sl.index ? '⏳ Refazendo esta imagem...' : '🔄 Refazer só esta imagem com IA'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Bloco A (alternativo): Vídeo Reels Gerado */}
          {generatedVideo && (
            <div className="card" style={{ padding: '1.35rem', border: '1.5px solid rgba(236, 72, 153, 0.35)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '1rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.08rem', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <Film size={19} color="#ec4899" /> Vídeo Reels Pronto ({generatedVideo.durationSec}s • .{generatedVideo.ext})
                  <span style={{ fontSize: '0.76rem', padding: '3px 10px', borderRadius: '999px', background: generatedVideo.hasAudio ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)', color: generatedVideo.hasAudio ? '#059669' : '#d97706', fontWeight: 700 }}>
                    {generatedVideo.hasAudio ? `🎶 ${generatedVideo.audioTrackLabel}` : '🔇 Sem áudio (p/ Áudio Viral)'}
                  </span>
                </h3>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button type="button" className="btn-outline btn-sm" onClick={() => triggerBlobDownload(generatedVideo.blob, generatedVideo.filename)}>
                    <Download size={14} /> Baixar (.{generatedVideo.ext})
                  </button>
                  {generatedVideo.publicUrl ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '5px 11px',
                        borderRadius: '8px',
                        background: 'rgba(16, 185, 129, 0.14)',
                        border: '1px solid rgba(16, 185, 129, 0.35)',
                        color: '#059669',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                      }}
                    >
                      <CheckCircle2 size={14} /> Salvo na nuvem e anexado ao post
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      disabled={uploadingMedia}
                      onClick={handleUploadVideoToPost}
                      style={{ background: '#059669', borderColor: '#059669', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                    >
                      <UploadCloud size={14} /> {uploadingMedia ? 'Enviando p/ nuvem...' : 'Subir Vídeo p/ Nuvem'}
                    </button>
                  )}
                </div>
              </div>
              {!generatedVideo.hasAudio && (
                <div style={{ marginBottom: '1rem', padding: '10px 14px', borderRadius: '10px', background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.3)', fontSize: '0.84rem' }}>
                  🔥 <strong>Dica Áudio Viral:</strong> baixe o vídeo acima → envie p/ seu celular → no app do Instagram toque em <strong>+ → Reel → 🎵 Áudio → Em Alta</strong> e escolha uma música com a setinha <strong>↗</strong>!
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'center', background: '#0f172a', borderRadius: '14px', padding: '14px' }}>
                <video src={generatedVideo.url} controls loop playsInline style={{ maxHeight: '440px', borderRadius: '12px', aspectRatio: '9 / 16' }} />
              </div>
            </div>
          )}

          {/* Caso nenhuma arte/vídeo tenha sido gerado ainda */}
          {carouselSlides.length === 0 && !generatedVideo && (
            <div className="card" style={{ padding: '1.15rem 1.35rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', background: 'rgba(124,58,237,0.05)', border: '1px dashed rgba(124,58,237,0.35)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {realPhotos.slice(0, 3).map((u, i) => (
                    <img key={i} src={u} alt="" style={{ width: '52px', height: '52px', borderRadius: '8px', objectFit: 'cover' }} />
                  ))}
                </div>
                <div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 800 }}>Usando fotos originais do produto ({realPhotos.length} disponíveis)</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Quer transformar essas fotos em artes de estúdio com IA ou vídeo? Volte ao Passo 2!
                  </div>
                </div>
              </div>
              <button type="button" className="btn-outline" onClick={() => goToStep(2)} style={{ borderColor: '#7c3aed', color: '#7c3aed', fontWeight: 700 }}>
                ← Voltar ao Passo 2 p/ Criar Artes IA
              </button>
            </div>
          )}

          {/* Bloco B: Legenda, Seletor de Hashtags (Máx. 5) & Roteiro — TELA CHEIA */}
          <div className="card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.08rem' }}>✍️ Legenda, Hashtags &amp; Roteiro</h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Gere sugestões com IA e selecione exatamente até <strong>{MAX_IG_HASHTAGS} hashtags</strong> (limite oficial do Instagram).
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleGenerateAi}
                  disabled={generatingAi}
                  style={{
                    background: 'linear-gradient(135deg, #7c3aed, #ec4899)',
                    border: 'none',
                    padding: '0.7rem 1.25rem',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                  }}
                >
                  <Sparkles size={16} />
                  {generatingAi ? 'Escrevendo legenda & hashtags...' : draft.caption ? '✨ Reescrever com IA' : '✨ Gerar Legenda & Hashtags com IA'}
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => copyText([draft.caption, draft.hashtags].filter(Boolean).join('\n\n'), 'caption')}
                  disabled={!draft.caption}
                >
                  {copiedFlag === 'caption' ? <><Check size={15} /> Copiado!</> : <><Copy size={15} /> Copiar Tudo</>}
                </button>
              </div>
            </div>

            {/* Legenda Espaçosa */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label style={{ fontSize: '0.88rem', fontWeight: 800 }}>📝 Legenda da Postagem</label>
                <span style={{ fontSize: '0.76rem', color: captionLen > 2200 ? '#dc2626' : 'var(--text-secondary)', fontWeight: 700 }}>
                  {captionLen} / 2.200 caracteres
                </span>
              </div>
              <textarea
                rows={8}
                value={draft.caption}
                onChange={(e) => setDraft((p) => ({ ...p, caption: e.target.value }))}
                placeholder='Clique em "✨ Gerar Legenda & Hashtags com IA" acima ou escreva sua legenda aqui...'
                style={{
                  ...inputStyle,
                  padding: '0.85rem 1rem',
                  fontSize: '0.94rem',
                  fontFamily: 'inherit',
                  resize: 'vertical',
                  lineHeight: 1.58,
                }}
              />
            </div>

            {/* SELETOR INTERATIVO DE HASHTAGS COM TRAVA DE 5 */}
            <div
              style={{
                padding: '1.1rem',
                borderRadius: '14px',
                background: 'var(--bg-secondary)',
                border: hashtagLimitReached
                  ? '1.5px solid rgba(245, 158, 11, 0.55)'
                  : '1.5px solid rgba(124, 58, 237, 0.28)',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.92rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <Hash size={17} color="#7c3aed" /> Seletor de Hashtags da Postagem
                  </span>
                  <span
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      padding: '3px 10px',
                      borderRadius: '999px',
                      background: hashtagLimitReached ? 'rgba(245, 158, 11, 0.18)' : 'rgba(16, 185, 129, 0.15)',
                      color: hashtagLimitReached ? '#b45309' : '#059669',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                  >
                    {hashtagLimitReached && <Lock size={12} />}
                    {selectedHashtags.length} / {MAX_IG_HASHTAGS} selecionadas {hashtagLimitReached ? '(Limite máximo do Instagram)' : '(máx. 5 permitidas)'}
                  </span>
                </div>
                {selectedHashtags.length > 0 && (
                  <button
                    type="button"
                    className="btn-outline btn-sm"
                    onClick={handleClearSelectedHashtags}
                    style={{ fontSize: '0.76rem' }}
                  >
                    Limpar seleção
                  </button>
                )}
              </div>

              {/* Selecionadas (vão sair no Instagram) */}
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  ✅ Selecionadas para esta postagem (clique em uma para remover):
                </div>
                {selectedHashtags.length === 0 ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                    Nenhuma hashtag selecionada ainda — clique nas sugestões abaixo ou adicione a sua.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {selectedHashtags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleHashtagSelection(tag)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '6px 12px',
                          borderRadius: '999px',
                          border: '1.5px solid #7c3aed',
                          background: '#7c3aed',
                          color: '#ffffff',
                          fontSize: '0.84rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                        title="Clique para remover"
                      >
                        <span>{tag}</span>
                        <X size={13} />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Sugestões clicáveis */}
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  💡 Sugestões disponíveis (clique para incluir na postagem):
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
                  {suggestedHashtags
                    .filter((tag) => !selectedHashtags.some((s) => s.toLowerCase() === tag.toLowerCase()))
                    .map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        disabled={hashtagLimitReached}
                        onClick={() => toggleHashtagSelection(tag)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '6px 12px',
                          borderRadius: '999px',
                          border: '1px solid var(--border-color)',
                          background: 'var(--bg-primary)',
                          color: 'var(--text-primary)',
                          fontSize: '0.83rem',
                          fontWeight: 700,
                          cursor: hashtagLimitReached ? 'not-allowed' : 'pointer',
                          opacity: hashtagLimitReached ? 0.45 : 1,
                        }}
                        title={
                          hashtagLimitReached
                            ? `Limite oficial do Instagram atingido (${MAX_IG_HASHTAGS}/${MAX_IG_HASHTAGS}). Desmarque uma hashtag acima para selecionar esta.`
                            : 'Clique para adicionar à postagem'
                        }
                      >
                        <Plus size={13} /> {tag}
                      </button>
                    ))}
                </div>
                {hashtagLimitReached && (
                  <div style={{ marginTop: '8px', fontSize: '0.78rem', color: '#b45309', fontWeight: 700 }}>
                    🔒 Limite de {MAX_IG_HASHTAGS} hashtags atingido (regra oficial do Instagram). Para escolher outra, clique no <strong>×</strong> de uma selecionada acima.
                  </div>
                )}
              </div>

              {/* Adicionar hashtag personalizada */}
              <div style={{ display: 'flex', gap: '8px', maxWidth: '420px' }}>
                <input
                  type="text"
                  value={customHashtagInput}
                  disabled={hashtagLimitReached}
                  onChange={(e) => setCustomHashtagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomHashtag();
                    }
                  }}
                  placeholder={hashtagLimitReached ? 'Desmarque 1 hashtag acima para adicionar' : 'Criar hashtag própria (ex.: presente3d)...'}
                  style={{ ...inputStyle, padding: '0.52rem 0.75rem', fontSize: '0.86rem', opacity: hashtagLimitReached ? 0.6 : 1 }}
                />
                <button
                  type="button"
                  className="btn-outline"
                  disabled={hashtagLimitReached || !customHashtagInput.trim()}
                  onClick={handleAddCustomHashtag}
                  style={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                >
                  + Adicionar
                </button>
              </div>
            </div>

            {/* Roteiro de Reels (aberto em Reels ou recolhível nos outros formatos) */}
            <div>
              {!isVideoPost && (
                <button
                  type="button"
                  onClick={() => setShowReelsScriptBox((p) => !p)}
                  style={{
                    background: 'transparent',
                    border: '1px dashed var(--border-color)',
                    borderRadius: '8px',
                    padding: '6px 12px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  {showReelsScriptBox ? '▲ Ocultar Roteiro de Vídeo' : '🎬 Ver / Editar Roteiro de Vídeo (opcional)'}
                </button>
              )}
              {(isVideoPost || showReelsScriptBox) && (
                <div style={{ marginTop: isVideoPost ? 0 : '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                    <label style={{ fontSize: '0.86rem', fontWeight: 800 }}>
                      {isShopeeVideo ? '🛍️ Roteiro Shopee Vídeo (15–22s)' : '🎬 Roteiro de Reels (20–25s)'}
                    </label>
                    {draft.reels_script && (
                      <button type="button" className="btn-outline btn-sm" onClick={() => copyText(draft.reels_script, 'reels')}>
                        {copiedFlag === 'reels' ? '✅ Copiado!' : '📋 Copiar Roteiro'}
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={5}
                    value={draft.reels_script}
                    onChange={(e) => setDraft((p) => ({ ...p, reels_script: e.target.value }))}
                    placeholder="Roteiro cena por cena gerado automaticamente pela IA..."
                    style={{ ...inputStyle, padding: '0.75rem 0.9rem', fontSize: '0.88rem', fontFamily: 'inherit', resize: 'vertical', lineHeight: 1.5 }}
                  />
                </div>
              )}
            </div>

            {/* Barra de Navegação do Passo 3 */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', paddingTop: '0.85rem', borderTop: '1px solid var(--border-color)' }}>
              <button type="button" className="btn-outline" onClick={() => goToStep(2)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <ChevronLeft size={16} /> Voltar: Fotos &amp; Cenas
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={uploadingMedia}
                onClick={handleGoToStep4}
                style={{
                  background: 'linear-gradient(135deg, #059669, #10b981)',
                  border: 'none',
                  padding: '0.85rem 1.8rem',
                  fontSize: '0.96rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                {uploadingMedia ? 'Preparando mídias...' : <>Avançar p/ Prévia Real &amp; Postar <ChevronRight size={18} /></>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          PASSO 4: VALIDAÇÃO TOTAL (PRÉVIA REAL DO INSTAGRAM) & POSTAGEM
      ================================================================ */}
      {studioStep === 4 && selectedProduct && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(330px, 430px) 1fr', gap: '1.5rem', alignItems: 'start' }}>
          {/* ESQUERDA: Mockup Fiel do Instagram */}
          <div
            className="card"
            style={{
              padding: 0,
              overflow: 'hidden',
              border: '1.5px solid var(--border-color)',
              borderRadius: '18px',
              background: 'var(--bg-surface)',
            }}
          >
            {/* Cabeçalho @aem3d_ */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <img
                  src="/logo.png"
                  alt="A&M 3D"
                  style={{ width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #ec4899', background: '#0f172a' }}
                />
                <div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 800 }}>@{mktConfig.igUsername || 'aem3d_'}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>aem3d.com.br • Prévia Real</div>
                </div>
              </div>
              <span style={{ fontSize: '0.74rem', padding: '3px 9px', borderRadius: '999px', background: 'rgba(124,58,237,0.12)', color: '#7c3aed', fontWeight: 700 }}>
                {postType.toUpperCase()}
              </span>
            </div>

            {/* Área da Mídia (Carrossel Interativo ou Vídeo 9:16) */}
            <div style={{ position: 'relative', background: '#0f172a' }}>
              {previewMediaList.length > 0 ? (
                previewMediaList[safePreviewIdx].type === 'video' ? (
                  <video
                    src={previewMediaList[safePreviewIdx].url}
                    controls
                    loop
                    playsInline
                    style={{ width: '100%', maxHeight: '520px', display: 'block', aspectRatio: '9 / 16', objectFit: 'contain' }}
                  />
                ) : (
                  <img
                    src={previewMediaList[safePreviewIdx].url}
                    alt=""
                    onClick={() => setLightboxImage({ url: previewMediaList[safePreviewIdx].url, label: previewMediaList[safePreviewIdx].label })}
                    style={{
                      width: '100%',
                      aspectRatio: postType === 'story' ? '9 / 16' : '4 / 5',
                      objectFit: 'cover',
                      display: 'block',
                      cursor: 'zoom-in',
                    }}
                  />
                )
              ) : (
                <div style={{ aspectRatio: '4 / 5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
                  Sem mídia selecionada
                </div>
              )}

              {previewMediaList.length > 1 && (
                <>
                  <span
                    style={{
                      position: 'absolute',
                      top: '12px',
                      right: '12px',
                      padding: '4px 10px',
                      borderRadius: '999px',
                      background: 'rgba(15, 23, 42, 0.78)',
                      color: '#fff',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                    }}
                  >
                    {safePreviewIdx + 1} / {previewMediaList.length}
                  </span>
                  {safePreviewIdx > 0 && (
                    <button
                      type="button"
                      onClick={() => setPreviewSlideIdx((i) => Math.max(0, i - 1))}
                      style={{
                        position: 'absolute',
                        left: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        width: '34px',
                        height: '34px',
                        borderRadius: '50%',
                        border: 'none',
                        background: 'rgba(255,255,255,0.9)',
                        color: '#0f172a',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
                      }}
                    >
                      <ChevronLeft size={18} />
                    </button>
                  )}
                  {safePreviewIdx < previewMediaList.length - 1 && (
                    <button
                      type="button"
                      onClick={() => setPreviewSlideIdx((i) => Math.min(previewMediaList.length - 1, i + 1))}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        width: '34px',
                        height: '34px',
                        borderRadius: '50%',
                        border: 'none',
                        background: 'rgba(255,255,255,0.9)',
                        color: '#0f172a',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
                      }}
                    >
                      <ChevronRight size={18} />
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Bolinhas do Carrossel + Ações Instagram */}
            <div style={{ padding: '10px 14px 14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <div style={{ display: 'flex', gap: '14px', fontSize: '1.15rem' }}>
                  <span>🤍</span>
                  <span>💬</span>
                  <span>✈️</span>
                </div>
                {previewMediaList.length > 1 && (
                  <div style={{ display: 'flex', gap: '5px' }}>
                    {previewMediaList.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setPreviewSlideIdx(i)}
                        style={{
                          width: i === safePreviewIdx ? '18px' : '7px',
                          height: '7px',
                          borderRadius: '999px',
                          border: 'none',
                          padding: 0,
                          background: i === safePreviewIdx ? '#7c3aed' : 'var(--border-color)',
                          cursor: 'pointer',
                          transition: 'all 0.15s',
                        }}
                      />
                    ))}
                  </div>
                )}
                <span style={{ fontSize: '1.05rem' }}>🔖</span>
              </div>

              {/* Legenda + Hashtags como aparecerão no Instagram */}
              <div style={{ fontSize: '0.84rem', lineHeight: 1.52, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: '240px', overflowY: 'auto' }}>
                <strong>@{mktConfig.igUsername || 'aem3d_'}</strong>{' '}
                {draft.caption || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>(Sem legenda preenchida)</span>}
                {selectedHashtags.length > 0 && (
                  <div style={{ marginTop: '8px', color: '#2563eb', fontWeight: 700 }}>
                    {selectedHashtags.join(' ')}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* DIREITA: Checklist de Validação + Publicação & Agendamento */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Checklist */}
            <div className="card" style={{ padding: '1.3rem', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <h3 style={{ margin: 0, fontSize: '1.08rem' }}>✅ Checklist de Validação Final</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.88rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: effectiveMediaUrlsForPublish.length > 0 ? '#059669' : '#dc2626', fontWeight: 700 }}>
                  {effectiveMediaUrlsForPublish.length > 0 ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
                  {effectiveMediaUrlsForPublish.length > 0
                    ? isVideoPost
                      ? `${isShopeeVideo ? 'Shopee Vídeo' : 'Vídeo Reels'} salvo na nuvem e pronto (${generatedVideo?.ext ? `.${generatedVideo.ext}` : 'vídeo'})`
                      : `Mídias prontas: ${effectiveMediaUrlsForPublish.length} ${effectiveMediaUrlsForPublish.length === 1 ? 'arquivo' : 'arquivos'}`
                    : isVideoPost
                      ? `Nenhum vídeo ${isShopeeVideo ? 'Shopee Vídeo' : 'Reels'} salvo na nuvem — volte ao Passo 2 para gerar ou importar o .MP4`
                      : 'Nenhuma mídia pronta — volte ao Passo 2 ou 3'}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: captionLen > 0 && captionLen <= 2200 ? '#059669' : '#d97706', fontWeight: 700 }}>
                  {captionLen > 0 && captionLen <= 2200 ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
                  {captionLen > 0 ? `Legenda pronta (${captionLen} / 2.200 caracteres)` : 'Legenda vazia — volte ao Passo 3 para gerar ou digitar'}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: selectedHashtags.length <= MAX_IG_HASHTAGS ? '#059669' : '#dc2626', fontWeight: 700 }}>
                  {selectedHashtags.length <= MAX_IG_HASHTAGS ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
                  Hashtags: {selectedHashtags.length} / {MAX_IG_HASHTAGS} (dentro do limite oficial do Instagram)
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: hasSiteLink ? '#059669' : 'var(--text-secondary)', fontWeight: 700 }}>
                  {hasSiteLink ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
                  {hasSiteLink ? 'Link aem3d.com.br mencionado na legenda' : 'Dica: mencionar aem3d.com.br ajuda a converter visitas'}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: igConnected ? '#059669' : '#d97706', fontWeight: 700 }}>
                  {igConnected ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
                  {igConnected ? `Conta @${mktConfig.igUsername || 'aem3d_'} conectada e pronta` : 'Instagram não conectado (configure na aba Tráfego Pago & Conexão)'}
                </div>
              </div>
            </div>

            {/* Publicar Agora ou Agendar (ou Kit Exportação Shopee Vídeo) */}
            {isShopeeVideo ? (
              <div className="card" style={{ padding: '1.35rem', border: '1.5px solid rgba(234, 88, 12, 0.45)', background: 'rgba(255, 247, 237, 0.4)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.08rem', color: '#c2410c' }}>🛍️ Kit Pronto para Subir no Shopee Vídeo</h3>
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  O Shopee Vídeo libera <strong>tráfego orgânico + cupom patrocinado pela Shopee</strong> quando você vincula o produto da sua loja no vídeo. Baixe o vídeo abaixo e publique direto pelo App da Shopee!
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {generatedVideo?.blob || generatedVideo?.url ? (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => triggerBlobDownload(generatedVideo.blob || generatedVideo.url, generatedVideo.filename || `shopee_video_${selectedFtId || 'am3d'}.${generatedVideo.ext || 'mp4'}`)}
                      style={{ background: 'linear-gradient(135deg, #ea580c, #f97316)', border: 'none', padding: '0.95rem 1.3rem', fontSize: '0.98rem', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                    >
                      <Download size={18} /> Baixar Vídeo 9:16 p/ Shopee Vídeo (.{generatedVideo.ext || 'mp4'})
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => goToStep(2)}
                      style={{ background: 'linear-gradient(135deg, #ea580c, #f97316)', border: 'none', padding: '0.9rem 1.2rem', fontWeight: 800 }}
                    >
                      🎬 Ir ao Passo 2 para Gerar / Importar o Vídeo 9:16
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => copyText([draft.caption, selectedHashtags.join(' ')].filter(Boolean).join('\n\n'), 'sh_vid_caption')}
                    disabled={!draft.caption}
                    style={{ justifyContent: 'space-between', display: 'flex', fontWeight: 800 }}
                  >
                    <span>📋 Copiar Descrição + Hashtags Shopee Vídeo</span>
                    <strong>{copiedFlag === 'sh_vid_caption' ? '✅ Copiado!' : 'Copiar'}</strong>
                  </button>

                  {draft.reels_script && (
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={() => copyText(draft.reels_script, 'sh_vid_script')}
                      style={{ justifyContent: 'space-between', display: 'flex', fontWeight: 700 }}
                    >
                      <span>🎬 Copiar Roteiro de Gravação (15–22s)</span>
                      <strong>{copiedFlag === 'sh_vid_script' ? '✅ Copiado!' : 'Copiar'}</strong>
                    </button>
                  )}
                </div>

                <div style={{ padding: '10px 12px', borderRadius: '9px', background: '#fff', border: '1px solid rgba(234,88,12,0.28)', fontSize: '0.78rem', color: '#7c2d12', lineHeight: 1.55 }}>
                  <strong>Passo a passo no App Shopee (30 seg):</strong><br />
                  1. Abra o App Shopee → aba <strong>Vídeo</strong> → toque em <strong>+</strong> (Criar)<br />
                  2. Escolha o vídeo baixado → cole a descrição + hashtags acima<br />
                  3. Toque em <strong>Adicionar Produto</strong> e selecione <strong>{selectedProduct?.titulo || selectedFtId}</strong> da sua loja (isso ativa o carrinho laranja + cupom!)
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-outline btn-sm"
                    disabled={savingPost}
                    onClick={() => handleSavePost('draft')}
                  >
                    💾 Salvar no Histórico
                  </button>
                  <button
                    type="button"
                    className="btn-outline btn-sm"
                    onClick={() => goToStep(3)}
                  >
                    ← Voltar para Ajustar
                  </button>
                </div>
              </div>
            ) : (
            <div className="card" style={{ padding: '1.35rem', border: '1.5px solid rgba(16, 185, 129, 0.38)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.08rem' }}>🚀 Publicar ou Agendar</h3>

              <button
                type="button"
                className="btn-primary"
                disabled={publishingNow || !draft.caption || effectiveMediaUrlsForPublish.length === 0}
                onClick={() =>
                  handlePublishPostNow({
                    id: editingPostId,
                    title: draft.title || `${postType.toUpperCase()} — ${selectedProduct.titulo}`,
                    post_type: postType,
                    caption: draft.caption,
                    hashtags: selectedHashtags.join(' '),
                    media_urls: effectiveMediaUrlsForPublish,
                  })
                }
                style={{
                  background: 'linear-gradient(135deg, #059669, #10b981)',
                  border: 'none',
                  padding: '1rem 1.4rem',
                  fontSize: '1.02rem',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '9px',
                }}
              >
                <Send size={18} />
                {publishingNow ? 'Publicando no Instagram...' : `Publicar Agora em @${mktConfig.igUsername || 'aem3d_'}`}
              </button>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', paddingTop: '10px', borderTop: '1px solid var(--border-color)' }}>
                <div style={{ flex: 1, minWidth: '200px' }}>
                  <label style={{ fontSize: '0.82rem', fontWeight: 700, display: 'block', marginBottom: '5px' }}>
                    📅 Agendar para Data e Hora:
                  </label>
                  <input
                    type="datetime-local"
                    value={draft.scheduledAt}
                    onChange={(e) => setDraft((p) => ({ ...p, scheduledAt: e.target.value }))}
                    style={{ ...inputStyle, padding: '0.6rem 0.8rem', fontSize: '0.9rem' }}
                  />
                </div>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={savingPost}
                  onClick={() => handleSavePost('scheduled')}
                  style={{ padding: '0.68rem 1.2rem', fontWeight: 800 }}
                >
                  📅 Agendar
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  disabled={savingPost}
                  onClick={() => handleSavePost('draft')}
                  style={{ padding: '0.68rem 1.1rem', fontWeight: 700 }}
                >
                  💾 Salvar Rascunho
                </button>
              </div>

              {/* Ações Rápidas */}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '6px' }}>
                <button
                  type="button"
                  className="btn-outline btn-sm"
                  onClick={() => copyText([draft.caption, selectedHashtags.join(' ')].filter(Boolean).join('\n\n'), 'caption')}
                  disabled={!draft.caption}
                >
                  {copiedFlag === 'caption' ? <><Check size={14} /> Copiado!</> : <><Copy size={14} /> Copiar Legenda + Hashtags</>}
                </button>
                <button
                  type="button"
                  className="btn-outline btn-sm"
                  onClick={() => copyText(selectedProduct.url, 'link')}
                >
                  {copiedFlag === 'link' ? <><Check size={14} /> Link Copiado!</> : '🔗 Copiar Link do Produto'}
                </button>
                <button
                  type="button"
                  className="btn-outline btn-sm"
                  onClick={() => goToStep(3)}
                >
                  ← Voltar para Ajustar
                </button>
              </div>

              {/* URLs manuais recolhíveis (avançado) */}
              <div style={{ paddingTop: '6px', borderTop: '1px dashed var(--border-color)' }}>
                <button
                  type="button"
                  onClick={() => setShowAdvancedUrls((p) => !p)}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                >
                  {showAdvancedUrls ? '▲ Ocultar URLs de mídia (avançado)' : '🔗 Ver / editar URLs de mídia manualmente (avançado)'}
                </button>
                {showAdvancedUrls && (
                  <textarea
                    rows={3}
                    value={draft.mediaUrlsText}
                    onChange={(e) => setDraft((p) => ({ ...p, mediaUrlsText: e.target.value }))}
                    placeholder="https://..."
                    style={{ ...inputStyle, marginTop: '8px', fontFamily: 'monospace', fontSize: '0.78rem' }}
                  />
                )}
              </div>
            </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
          LIGHTBOX (AMPLIAR QUALQUER IMAGEM EM TELA CHEIA)
      ================================================================ */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.88)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            backdropFilter: 'blur(4px)',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ position: 'relative', maxWidth: '92vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              style={{
                position: 'absolute',
                top: '-14px',
                right: '-14px',
                width: '38px',
                height: '38px',
                borderRadius: '50%',
                border: 'none',
                background: '#ffffff',
                color: '#0f172a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
              }}
              title="Fechar visualização"
            >
              <X size={20} />
            </button>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.label || ''}
              style={{ maxWidth: '88vw', maxHeight: '82vh', borderRadius: '14px', objectFit: 'contain', boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }}
            />
            {lightboxImage.label && (
              <div style={{ color: '#f8fafc', fontSize: '0.9rem', fontWeight: 700 }}>
                {lightboxImage.label}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
