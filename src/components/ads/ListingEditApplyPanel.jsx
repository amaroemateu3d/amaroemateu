import {
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Lock,
  Sparkles,
  Rocket,
  ChevronLeft,
  ZoomIn,
  RefreshCw,
} from 'lucide-react';

export default function ListingEditApplyPanel({
  selectedFtId,
  ftForm,
  finalPhotos,
  copyForm,
  liveMlItems,
  setLiveMlItems,
  liveShopeeItems,
  setLiveShopeeItems,
  liveInitialSnapshot,
  editTargets,
  setEditTargets,
  editFields,
  setEditFields,
  mlShield,
  onApplyAntiBlockFix,
  mlColorVariants,
  setMlColorVariants,
  getVariantPhotoIndices,
  setLightbox,
  applyingEdits,
  editApplyProgress,
  editApplyResults,
  onApplyEdits,
  onBackToStep,
  onReloadLive,
  loadingLiveListings,
}) {
  const hasMl = liveMlItems.length > 0;
  const hasShopee = liveShopeeItems.length > 0;
  const selectedMlItems = liveMlItems.filter((it) => it.selectedForUpdate !== false);
  const selectedShopeeItems = liveShopeeItems.filter((it) => it.selectedForUpdate !== false);
  const anyMlTitleLocked = selectedMlItems.some((it) => !it.canEditTitle);
  const allMlTitleLocked = selectedMlItems.length > 0 && selectedMlItems.every((it) => !it.canEditTitle);

  const initialCount = Number(liveInitialSnapshot?.photoCount || 0);
  const newAiPhotosCount = finalPhotos.filter((p) => !p.isExistingLive).length;
  const keptLivePhotosCount = finalPhotos.filter((p) => p.isExistingLive).length;
  const coverChanged =
    finalPhotos.length > 0 &&
    liveInitialSnapshot?.firstPhotoUrl &&
    (finalPhotos[0]?.publicUrl || finalPhotos[0]?.dataUrl) !== liveInitialSnapshot.firstPhotoUrl;

  const titleChangedMl =
    String(copyForm.mlTitle || '').trim() !== String(liveInitialSnapshot?.mlTitle || '').trim();
  const titleChangedShopee =
    String(copyForm.shopeeTitle || '').trim() !== String(liveInitialSnapshot?.shopeeTitle || '').trim();
  const descChanged =
    String(copyForm.description || '').trim() !== String(liveInitialSnapshot?.description || '').trim();

  const anyFieldSelected =
    editFields.photos || editFields.description || editFields.title || editFields.attributes;
  const anyChannelSelected =
    (editTargets.ml && selectedMlItems.length > 0) ||
    (editTargets.shopee && selectedShopeeItems.length > 0) ||
    editTargets.site;

  const galleryMeta = finalPhotos.map((p, idx) => ({
    idx,
    url: p.publicUrl || p.dataUrl,
    label: p.label || `Foto ${idx + 1}`,
    variantColor: p.variantColor || '',
    mode: p.mode || '',
  }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Resumo Antes -> Depois */}
      <div
        className="card"
        style={{
          padding: '1.2rem 1.35rem',
          border: '1.5px solid rgba(124, 58, 237, 0.32)',
          background: 'rgba(124, 58, 237, 0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <h3 style={{ margin: 0, fontSize: '1.08rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            🔍 Resumo Antes → Depois ({selectedFtId} — {ftForm.nomePeca})
          </h3>
          <button
            type="button"
            className="btn-outline btn-sm"
            disabled={loadingLiveListings}
            onClick={onReloadLive}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            <RefreshCw size={13} /> {loadingLiveListings ? 'Recarregando...' : 'Recarregar do ar'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', fontSize: '0.82rem' }}>
          <span
            style={{
              padding: '5px 11px',
              borderRadius: '999px',
              background: editFields.photos ? 'rgba(16,185,129,0.14)' : 'var(--bg-secondary)',
              color: editFields.photos ? '#047857' : 'var(--text-secondary)',
              fontWeight: 800,
            }}
          >
            🖼️ Fotos: {initialCount} no ar → <strong>{finalPhotos.length}</strong> ({keptLivePhotosCount} mantidas + {newAiPhotosCount} novas
            {coverChanged ? ' • ⭐ Nova Capa!' : ''})
          </span>
          <span
            style={{
              padding: '5px 11px',
              borderRadius: '999px',
              background: descChanged ? 'rgba(16,185,129,0.14)' : 'var(--bg-secondary)',
              color: descChanged ? '#047857' : 'var(--text-secondary)',
              fontWeight: 800,
            }}
          >
            📄 Descrição: {descChanged ? 'Alterada' : 'Sem alteração'}
          </span>
          <span
            style={{
              padding: '5px 11px',
              borderRadius: '999px',
              background: titleChangedMl || titleChangedShopee ? 'rgba(16,185,129,0.14)' : 'var(--bg-secondary)',
              color: titleChangedMl || titleChangedShopee ? '#047857' : 'var(--text-secondary)',
              fontWeight: 800,
            }}
          >
            ✏️ Título: {titleChangedMl || titleChangedShopee ? 'Alterado' : 'Sem alteração'}
          </span>
          <span
            style={{
              padding: '5px 11px',
              borderRadius: '999px',
              background: 'rgba(37,99,235,0.1)',
              color: '#1d4ed8',
              fontWeight: 800,
            }}
          >
            🛡️ Preço, Promoções &amp; Estoque: Preservados intactos!
          </span>
        </div>
      </div>

      {/* 1. O que atualizar (cirúrgico) */}
      <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <h3 style={{ margin: 0, fontSize: '1.04rem' }}>1. O que você quer atualizar nos canais?</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
          {[
            {
              key: 'photos',
              title: `🖼️ Fotos (${finalPhotos.length} prontas)`,
              sub: 'Troca capa, ordem e galeria (ML até 10 • Shopee até 9 • Site todas)',
              disabled: finalPhotos.length === 0,
            },
            {
              key: 'description',
              title: '📄 Descrição Completa',
              sub: copyForm.description?.trim() ? `${copyForm.description.trim().length} caracteres` : 'Descrição vazia',
              disabled: !copyForm.description?.trim(),
            },
            {
              key: 'title',
              title: '✏️ Título do Anúncio',
              sub: allMlTitleLocked && editTargets.ml
                ? 'ML travado (já tem vendas); libera Shopee e Site'
                : 'ML (≤60ch), Shopee (≤120ch) e Site',
              disabled: !copyForm.mlTitle?.trim() && !copyForm.shopeeTitle?.trim() && !copyForm.siteTitle?.trim(),
            },
            {
              key: 'attributes',
              title: '📋 Ficha Técnica (ML)',
              sub: `Marca (${copyForm.brand || 'A&M 3D'}), Modelo e Material (${copyForm.material || 'PLA'})`,
              disabled: !hasMl,
            },
          ].map((opt) => {
            const checked = Boolean(editFields[opt.key]);
            return (
              <label
                key={opt.key}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '12px',
                  borderRadius: '12px',
                  cursor: opt.disabled ? 'not-allowed' : 'pointer',
                  opacity: opt.disabled ? 0.55 : 1,
                  border: checked ? '2px solid #7c3aed' : '1px solid var(--border-color)',
                  background: checked ? 'rgba(124,58,237,0.08)' : 'var(--bg-secondary)',
                }}
              >
                <input
                  type="checkbox"
                  disabled={opt.disabled}
                  checked={checked}
                  onChange={(e) => setEditFields((p) => ({ ...p, [opt.key]: e.target.checked }))}
                  style={{ width: '18px', height: '18px', accentColor: '#7c3aed', marginTop: '2px' }}
                />
                <div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 800 }}>{opt.title}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px', lineHeight: 1.35 }}>
                    {opt.sub}
                  </div>
                </div>
              </label>
            );
          })}
        </div>

        {/* Escudo Anti-Bloqueio ML ativo também na edição! */}
        {hasMl && editTargets.ml && (editFields.title || editFields.description) && mlShield?.hasAnyWarning && (
          <div
            style={{
              padding: '11px 13px',
              borderRadius: '11px',
              background: mlShield.hasHighRisk ? 'rgba(239,68,68,0.10)' : 'rgba(245,158,11,0.12)',
              border: `1.5px solid ${mlShield.hasHighRisk ? 'rgba(239,68,68,0.45)' : 'rgba(245,158,11,0.45)'}`,
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              fontSize: '0.8rem',
            }}
          >
            <strong style={{ color: mlShield.hasHighRisk ? '#b91c1c' : '#92400e' }}>
              🛡️ Escudo Anti-Bloqueio ML detectou gatilhos de moderação no texto editado:
            </strong>
            {mlShield.domainTitleHits.length > 0 && (
              <div style={{ color: '#991b1b' }}>
                🚫 Título com termos de Brinquedo em categoria Decoração: <strong>{mlShield.domainTitleHits.join(', ')}</strong>
              </div>
            )}
            {mlShield.domainDescHits.length > 0 && (
              <div style={{ color: '#92400e' }}>
                ⚠️ Descrição com termos de Brinquedo: <strong>{mlShield.domainDescHits.join(', ')}</strong>
              </div>
            )}
            {mlShield.promoTitleHits.length > 0 && (
              <div style={{ color: '#92400e' }}>
                ⚠️ Palavras promocionais no título: <strong>{mlShield.promoTitleHits.join(', ')}</strong>
              </div>
            )}
            <button
              type="button"
              onClick={onApplyAntiBlockFix}
              style={{
                alignSelf: 'flex-start',
                padding: '6px 12px',
                borderRadius: '8px',
                border: 'none',
                background: 'linear-gradient(135deg, #7c3aed, #2563eb)',
                color: '#fff',
                fontWeight: 800,
                fontSize: '0.78rem',
                cursor: 'pointer',
              }}
            >
              ✨ Limpar Gatilhos Automaticamente
            </button>
          </div>
        )}
      </div>

      {/* 2. Canais que serão atualizados (3 Cards lado a lado) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem' }}>
        {/* CARD ML */}
        <div
          className="card"
          style={{
            padding: '1.25rem',
            border: editTargets.ml && hasMl ? '2px solid rgba(234,179,8,0.7)' : '1px solid var(--border-color)',
            opacity: hasMl ? 1 : 0.65,
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: hasMl ? 'pointer' : 'not-allowed' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                type="checkbox"
                disabled={!hasMl}
                checked={editTargets.ml && hasMl}
                onChange={(e) => setEditTargets((p) => ({ ...p, ml: e.target.checked }))}
                style={{ width: '18px', height: '18px', accentColor: '#ca8a04' }}
              />
              <h3 style={{ margin: 0, fontSize: '1.02rem', color: '#a16207' }}>
                🟡 Mercado Livre ({liveMlItems.length})
              </h3>
            </div>
            {hasMl && (
              <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#059669' }}>
                {selectedMlItems.length} selecionado(s)
              </span>
            )}
          </label>

          {!hasMl ? (
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Nenhum anúncio vinculado no Mercado Livre para {selectedFtId}.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {anyMlTitleLocked && editFields.title && (
                <div style={{ padding: '7px 9px', borderRadius: '8px', background: 'rgba(245,158,11,0.12)', fontSize: '0.75rem', color: '#92400e', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Lock size={14} /> Anúncios com vendas mantêm o título atual automaticamente (fotos e descrição atualizam normal!).
                </div>
              )}

              {liveMlItems.map((it) => {
                const isChecked = it.selectedForUpdate !== false;
                const matchedVarIdx = mlColorVariants.findIndex(
                  (v) =>
                    v.mlItemId === it.id ||
                    (it.color && String(v.color || '').toLowerCase() === String(it.color).toLowerCase())
                );
                const matchedVar = matchedVarIdx >= 0 ? mlColorVariants[matchedVarIdx] : null;
                const selIdxs = matchedVar
                  ? getVariantPhotoIndices(matchedVar, galleryMeta)
                  : galleryMeta.map((g) => g.idx);
                const activeCoverIdx = matchedVar && selIdxs.includes(Number(matchedVar.coverPhotoIdx))
                  ? Number(matchedVar.coverPhotoIdx)
                  : (selIdxs[0] ?? 0);

                return (
                  <div
                    key={it.id}
                    style={{
                      padding: '9px 10px',
                      borderRadius: '10px',
                      background: 'var(--bg-secondary)',
                      border: isChecked ? '1.5px solid rgba(234,179,8,0.55)' : '1px solid var(--border-color)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '7px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: '7px', cursor: 'pointer', flex: 1 }}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            const val = e.target.checked;
                            setLiveMlItems((prev) =>
                              prev.map((x) => (x.id === it.id ? { ...x, selectedForUpdate: val } : x))
                            );
                          }}
                          style={{ marginTop: '3px', accentColor: '#ca8a04' }}
                        />
                        <div style={{ fontSize: '0.79rem' }}>
                          <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span>{it.id}</span>
                            {it.color && (
                              <span style={{ padding: '1px 7px', borderRadius: '99px', background: 'rgba(124,58,237,0.14)', color: '#6d28d9', fontSize: '0.7rem' }}>
                                🎨 {it.color}
                              </span>
                            )}
                            <span style={{ fontSize: '0.7rem', color: it.status === 'active' ? '#059669' : '#d97706' }}>
                              ({it.status})
                            </span>
                          </div>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {it.title}
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {it.pictures?.length || 0} foto(s) atuais • {it.sold_quantity || 0} vendas
                            {!it.canEditTitle && ' • 🔒 Título travado'}
                          </div>
                        </div>
                      </label>
                      <a href={it.permalink} target="_blank" rel="noreferrer" style={{ color: '#2563eb' }} title="Abrir no ML">
                        <ExternalLink size={14} />
                      </a>
                    </div>

                    {/* Se há 2+ MLBs (Família multi-cor) e estamos atualizando fotos, permite escolher quais fotos vão neste MLB! */}
                    {isChecked && editFields.photos && liveMlItems.length >= 2 && matchedVar && galleryMeta.length > 0 && (
                      <div style={{ paddingTop: '6px', borderTop: '1px dashed var(--border-color)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                          Fotos p/ {it.color || it.id} ({selIdxs.length} marcadas • ⭐ Capa #{activeCoverIdx + 1}):
                        </div>
                        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                          {galleryMeta.map((gp) => {
                            const isSel = selIdxs.includes(gp.idx);
                            const isCov = isSel && activeCoverIdx === gp.idx;
                            return (
                              <div key={gp.idx} style={{ position: 'relative', width: '54px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMlColorVariants((prev) =>
                                      prev.map((v, vi) => {
                                        if (vi !== matchedVarIdx) return v;
                                        const cur = getVariantPhotoIndices(v, galleryMeta);
                                        let next;
                                        if (cur.includes(gp.idx)) {
                                          if (cur.length <= 1) return v;
                                          next = cur.filter((x) => x !== gp.idx);
                                        } else {
                                          next = [...cur, gp.idx].sort((a, b) => a - b);
                                        }
                                        const nextCov = next.includes(Number(v.coverPhotoIdx)) ? Number(v.coverPhotoIdx) : next[0];
                                        return { ...v, selectedPhotoIndices: next, coverPhotoIdx: nextCov };
                                      })
                                    );
                                  }}
                                  style={{
                                    width: '54px',
                                    height: '54px',
                                    padding: 0,
                                    borderRadius: '7px',
                                    overflow: 'hidden',
                                    border: isCov ? '2.5px solid #059669' : isSel ? '2px solid #7c3aed' : '1px solid var(--border-color)',
                                    opacity: isSel ? 1 : 0.35,
                                    cursor: 'pointer',
                                    background: '#fff',
                                  }}
                                >
                                  <img src={gp.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setLightbox({ url: gp.url, label: gp.label })}
                                  style={{ position: 'absolute', top: '2px', right: '2px', width: '16px', height: '16px', borderRadius: '4px', border: 'none', background: 'rgba(15,23,42,0.72)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, cursor: 'pointer' }}
                                >
                                  <ZoomIn size={9} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMlColorVariants((prev) =>
                                      prev.map((v, vi) => {
                                        if (vi !== matchedVarIdx) return v;
                                        const cur = getVariantPhotoIndices(v, galleryMeta);
                                        const next = cur.includes(gp.idx) ? cur : [gp.idx, ...cur];
                                        return { ...v, selectedPhotoIndices: next, coverPhotoIdx: gp.idx };
                                      })
                                    );
                                  }}
                                  style={{
                                    padding: '1px 2px',
                                    borderRadius: '4px',
                                    border: isCov ? '1px solid #059669' : '1px solid var(--border-color)',
                                    background: isCov ? '#ecfdf5' : 'var(--bg-primary)',
                                    color: isCov ? '#047857' : 'var(--text-secondary)',
                                    fontSize: '0.58rem',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {isCov ? '⭐ Capa' : 'Capa'}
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
          )}
        </div>

        {/* CARD SHOPEE */}
        <div
          className="card"
          style={{
            padding: '1.25rem',
            border: editTargets.shopee && hasShopee ? '2px solid rgba(234,88,12,0.7)' : '1px solid var(--border-color)',
            opacity: hasShopee ? 1 : 0.65,
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: hasShopee ? 'pointer' : 'not-allowed' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                type="checkbox"
                disabled={!hasShopee}
                checked={editTargets.shopee && hasShopee}
                onChange={(e) => setEditTargets((p) => ({ ...p, shopee: e.target.checked }))}
                style={{ width: '18px', height: '18px', accentColor: '#ea580c' }}
              />
              <h3 style={{ margin: 0, fontSize: '1.02rem', color: '#ea580c' }}>
                🟠 Shopee ({liveShopeeItems.length})
              </h3>
            </div>
            {hasShopee && (
              <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#059669' }}>
                API Direta (até 9 fotos)
              </span>
            )}
          </label>

          {!hasShopee ? (
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Nenhum anúncio vinculado na Shopee para {selectedFtId}.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {liveShopeeItems.map((sh) => {
                const isChecked = sh.selectedForUpdate !== false;
                return (
                  <div
                    key={sh.item_id}
                    style={{
                      padding: '9px 10px',
                      borderRadius: '10px',
                      background: 'var(--bg-secondary)',
                      border: isChecked ? '1.5px solid rgba(234,88,12,0.55)' : '1px solid var(--border-color)',
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '7px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          const val = e.target.checked;
                          setLiveShopeeItems((prev) =>
                            prev.map((x) => (x.item_id === sh.item_id ? { ...x, selectedForUpdate: val } : x))
                          );
                        }}
                        style={{ marginTop: '3px', accentColor: '#ea580c' }}
                      />
                      <div style={{ fontSize: '0.79rem' }}>
                        <div style={{ fontWeight: 800 }}>
                          ID #{sh.item_id} <span style={{ fontSize: '0.7rem', color: '#059669' }}>({sh.item_status || 'NORMAL'})</span>
                        </div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          {sh.item_name}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          {sh.pictures?.length || 0} foto(s) atuais • Título e descrição 100% editáveis
                        </div>
                      </div>
                    </label>
                  </div>
                );
              })}
              {finalPhotos.length > 9 && editFields.photos && (
                <div style={{ fontSize: '0.73rem', color: '#b45309', background: 'rgba(245,158,11,0.1)', padding: '6px 9px', borderRadius: '8px' }}>
                  ℹ️ A Shopee aceita até 9 fotos — serão enviadas automaticamente as <strong>9 primeiras</strong> da sua galeria!
                </div>
              )}
            </div>
          )}
        </div>

        {/* CARD SITE OFICIAL + FT */}
        <div
          className="card"
          style={{
            padding: '1.25rem',
            border: editTargets.site ? '2px solid rgba(16,185,129,0.65)' : '1px solid var(--border-color)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                type="checkbox"
                checked={editTargets.site}
                onChange={(e) => setEditTargets((p) => ({ ...p, site: e.target.checked }))}
                style={{ width: '18px', height: '18px', accentColor: '#059669' }}
              />
              <h3 style={{ margin: 0, fontSize: '1.02rem', color: '#059669' }}>
                🌐 Site Oficial &amp; Ficha Técnica
              </h3>
            </div>
            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#059669' }}>Instantâneo</span>
          </label>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            Salva as novas fotos profissionais (incluindo fotos por variação de cor), título e descrição em <strong>aem3d.com.br</strong> e deixa tudo pronto para o <strong>Marketing &amp; Insta IA</strong>!
          </div>
          <a
            href={`https://aem3d.com.br/?produto=${encodeURIComponent(selectedFtId)}`}
            target="_blank"
            rel="noreferrer"
            style={{ fontSize: '0.8rem', color: '#059669', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            Ver página atual no Site <ExternalLink size={13} />
          </a>
        </div>
      </div>

      {/* Botão Principal de Aplicar Alterações */}
      <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <button type="button" className="btn-outline" onClick={() => onBackToStep(3)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <ChevronLeft size={16} /> Voltar: Textos &amp; SEO
          </button>

          <button
            type="button"
            className="btn-primary"
            disabled={applyingEdits || !anyFieldSelected || !anyChannelSelected}
            onClick={onApplyEdits}
            style={{
              background: !anyFieldSelected || !anyChannelSelected
                ? '#94a3b8'
                : 'linear-gradient(135deg, #059669, #10b981)',
              border: 'none',
              padding: '0.95rem 2rem',
              fontSize: '1rem',
              fontWeight: 900,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '9px',
            }}
          >
            {applyingEdits ? (
              <>
                <Sparkles size={18} /> {editApplyProgress || 'Aplicando alterações nos canais...'}
              </>
            ) : (
              <>
                <Rocket size={18} /> Aplicar Alterações nos Canais Selecionados
              </>
            )}
          </button>
        </div>

        {/* Resultados detalhados após aplicar */}
        {Array.isArray(editApplyResults) && editApplyResults.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--border-color)' }}>
            {editApplyResults.map((res, idx) => (
              <div
                key={`${res.channel}_${res.itemId || idx}`}
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: res.ok ? 'rgba(16,185,129,0.10)' : 'rgba(239,68,68,0.10)',
                  border: `1px solid ${res.ok ? 'rgba(16,185,129,0.38)' : 'rgba(239,68,68,0.38)'}`,
                  fontSize: '0.83rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 800, color: res.ok ? '#047857' : '#b91c1c', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    {res.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                    {res.label}
                  </span>
                  {res.permalink && (
                    <a href={res.permalink} target="_blank" rel="noreferrer" style={{ fontSize: '0.78rem', fontWeight: 800, color: '#2563eb', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      Abrir anúncio <ExternalLink size={12} />
                    </a>
                  )}
                </div>
                {res.summary && <div style={{ color: 'var(--text-primary)' }}>{res.summary}</div>}
                {res.error && <div style={{ color: '#b91c1c', fontWeight: 700 }}>{res.error}</div>}
                {Array.isArray(res.warnings) && res.warnings.length > 0 && (
                  <div style={{ fontSize: '0.76rem', color: '#92400e' }}>
                    ⚠️ {res.warnings.join(' • ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
