import { useState, useEffect, useMemo } from 'react';
import { Snowflake, X, Check, Search } from 'lucide-react';

export function computeNextSeasonDate(month, day) {
  const now = new Date();
  let year = now.getFullYear();
  const target = new Date(year, month - 1, day);
  // Se a data já passou (ou está a menos de 20 dias), agenda para o próximo ano
  if (target.getTime() < now.getTime() + 20 * 24 * 60 * 60 * 1000) {
    year += 1;
  }
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export const SEASON_PRESETS = [
  {
    key: 'natal',
    icon: '🎄',
    label: 'Natal',
    returnMonth: 10,
    returnDay: 1,
    regex: /natal|papai\s*noel|pres[eé]pio|rena|\b[aá]rvore\b|guirlanda|enfeite.*bola/i,
  },
  {
    key: 'pascoa',
    icon: '🐰',
    label: 'Páscoa',
    returnMonth: 2,
    returnDay: 15,
    regex: /p[aá]scoa|coelh[oa]|ovo\s+de\s+p[aá]scoa/i,
  },
  {
    key: 'maes',
    icon: '❤️',
    label: 'Mães / Namorados',
    returnMonth: 4,
    returnDay: 10,
    regex: /dia\s+das\s+m[aã]es|namorad[oa]s|m[aã]e/i,
  },
  {
    key: 'halloween',
    icon: '🎃',
    label: 'Halloween',
    returnMonth: 9,
    returnDay: 15,
    regex: /halloween|ab[oó]bora|bruxa|fantasma|caveira/i,
  },
  {
    key: 'copa',
    icon: '⚽',
    label: 'Copa / Evento',
    returnMonth: null,
    returnDay: null,
    regex: /copa|fifa|figurinha|futebol/i,
  },
  {
    key: 'indefinido',
    icon: '⏸️',
    label: 'Indefinido (manual)',
    returnMonth: null,
    returnDay: null,
    regex: null,
  },
];

export function formatGeladeiraReturnDate(isoDate) {
  if (!isoDate) return 'Sem data (manual)';
  const parts = String(isoDate).slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function isGeladeiraReturnDue(geladeira, advanceDays = 15) {
  if (!geladeira?.ativo || !geladeira?.dataRetorno) return false;
  const dt = new Date(`${String(geladeira.dataRetorno).slice(0, 10)}T12:00:00`);
  if (isNaN(dt.getTime())) return false;
  const diffDays = Math.ceil((dt.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  return diffDays <= advanceDays;
}

export default function GeladeiraModal({
  isOpen,
  mode = 'single', // 'single' | 'batch'
  targetFt = null, // { id, nome, estoque, geladeira }
  ftsList = [],
  saving = false,
  onClose,
  onSave, // (ftIds[], geladeiraObj) => Promise
}) {
  const [seasonKey, setSeasonKey] = useState('natal');
  const [customLabel, setCustomLabel] = useState('Natal');
  const [returnDate, setReturnDate] = useState(() => computeNextSeasonDate(10, 1));
  const [batchFilter, setBatchFilter] = useState('natal'); // 'natal' | 'pascoa' | 'copa' | 'all'
  const [batchSearch, setBatchSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'single' && targetFt) {
      const cur = targetFt.geladeira;
      if (cur?.ativo) {
        setSeasonKey(cur.temporada || 'natal');
        setCustomLabel(cur.label || 'Sazonal');
        setReturnDate(cur.dataRetorno || '');
      } else {
        // Detecta temporada automaticamente pelo nome da peça
        const nm = String(targetFt.nome || '');
        const matched = SEASON_PRESETS.find((p) => p.regex && p.regex.test(nm)) || SEASON_PRESETS[0];
        setSeasonKey(matched.key);
        setCustomLabel(matched.label);
        setReturnDate(
          matched.returnMonth ? computeNextSeasonDate(matched.returnMonth, matched.returnDay) : ''
        );
      }
      setSelectedIds(new Set([targetFt.id]));
    } else if (mode === 'batch') {
      const defaultPreset = SEASON_PRESETS[0]; // Natal
      setSeasonKey(defaultPreset.key);
      setCustomLabel(defaultPreset.label);
      setReturnDate(computeNextSeasonDate(defaultPreset.returnMonth, defaultPreset.returnDay));
      setBatchFilter('natal');
      setBatchSearch('');
      const preSelected = new Set(
        (ftsList || [])
          .filter((f) => !f.isGeladeira && defaultPreset.regex.test(String(f.nome || '')))
          .map((f) => f.id)
      );
      setSelectedIds(preSelected);
    }
  }, [isOpen, mode, targetFt, ftsList]);

  const handlePickPreset = (preset) => {
    setSeasonKey(preset.key);
    setCustomLabel(preset.label);
    setReturnDate(
      preset.returnMonth ? computeNextSeasonDate(preset.returnMonth, preset.returnDay) : ''
    );
    if (mode === 'batch' && preset.regex) {
      setBatchFilter(preset.key);
      const matched = new Set(
        (ftsList || [])
          .filter((f) => !f.isGeladeira && preset.regex.test(String(f.nome || '')))
          .map((f) => f.id)
      );
      setSelectedIds(matched);
    }
  };

  const visibleBatchFts = useMemo(() => {
    if (mode !== 'batch') return [];
    const q = batchSearch.trim().toLowerCase();
    const presetObj = SEASON_PRESETS.find((p) => p.key === batchFilter);
    return (ftsList || []).filter((f) => {
      if (f.isGeladeira) return false;
      if (batchFilter !== 'all' && presetObj?.regex && !presetObj.regex.test(String(f.nome || ''))) {
        return false;
      }
      if (q) {
        return (
          String(f.id || '').toLowerCase().includes(q) ||
          String(f.nome || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [mode, ftsList, batchFilter, batchSearch]);

  if (!isOpen) return null;

  const toggleFtSelection = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmFreeze = async () => {
    const ids = mode === 'single' && targetFt ? [targetFt.id] : Array.from(selectedIds);
    if (ids.length === 0) return alert('Selecione ao menos 1 produto para colocar na Geladeira.');
    await onSave(ids, {
      ativo: true,
      temporada: seasonKey,
      label: String(customLabel || 'Sazonal').trim(),
      dataRetorno: returnDate || '',
      congeladoEm: new Date().toISOString(),
    });
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10040,
        background: 'rgba(15, 23, 42, 0.68)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: mode === 'batch' ? '640px' : '480px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          padding: 0,
          borderRadius: '14px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #0369A1, #0284C7)',
            color: '#fff',
            padding: '1rem 1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Snowflake size={20} />
            <div>
              <h3 style={{ margin: 0, fontSize: '1.02rem', color: '#fff' }}>
                {mode === 'batch'
                  ? '❄️ Colocar Sazonais na Geladeira (Lote)'
                  : `❄️ Colocar ${targetFt?.id || ''} na Geladeira`}
              </h3>
              {mode === 'single' && targetFt && (
                <div style={{ fontSize: '0.78rem', opacity: 0.9, marginTop: '2px' }}>
                  {targetFt.nome} (Estoque atual: {targetFt.estoque} un)
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'rgba(255,255,255,0.18)', border: 'none', color: '#fff', borderRadius: '8px', padding: '5px', cursor: 'pointer', display: 'flex' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '1.15rem 1.25rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Presets de Temporada */}
          <div>
            <label style={{ fontSize: '0.78rem', fontWeight: 800, display: 'block', marginBottom: '6px', color: 'var(--text-secondary)' }}>
              1. Escolha a temporada (já sugere a data de aviso para voltar):
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {SEASON_PRESETS.map((p) => {
                const active = seasonKey === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => handlePickPreset(p)}
                    style={{
                      padding: '6px 11px',
                      borderRadius: '999px',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      border: active ? '1.5px solid #0284C7' : '1px solid var(--border-color)',
                      background: active ? '#E0F2FE' : 'var(--bg-secondary)',
                      color: active ? '#0369A1' : 'var(--text-primary)',
                    }}
                  >
                    {p.icon} {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Data de Retorno + Etiqueta */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                Etiqueta da Temporada:
              </label>
              <input
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="Ex: Natal"
                style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: '0.84rem', fontWeight: 700, boxSizing: 'border-box' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                Data para avisar retorno (opcional):
              </label>
              <input
                type="date"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: '0.84rem', fontWeight: 700, boxSizing: 'border-box' }}
              />
            </div>
          </div>

          {/* Lista de seleção em lote */}
          {mode === 'batch' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                  {[
                    { key: 'natal', label: '🎄 Natal' },
                    { key: 'pascoa', label: '🐰 Páscoa' },
                    { key: 'copa', label: '⚽ Copa' },
                    { key: 'all', label: '📋 Todas FTs' },
                  ].map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setBatchFilter(f.key)}
                      style={{
                        padding: '4px 9px',
                        borderRadius: '6px',
                        fontSize: '0.74rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        border: batchFilter === f.key ? '1px solid #0284C7' : '1px solid var(--border-color)',
                        background: batchFilter === f.key ? '#0284C7' : 'var(--bg-secondary)',
                        color: batchFilter === f.key ? '#fff' : 'var(--text-primary)',
                      }}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div style={{ position: 'relative', flex: '1 1 160px', maxWidth: '220px' }}>
                  <Search size={13} style={{ position: 'absolute', left: '8px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
                  <input
                    type="text"
                    value={batchSearch}
                    onChange={(e) => setBatchSearch(e.target.value)}
                    placeholder="Filtrar FT ou nome..."
                    style={{ width: '100%', padding: '0.35rem 0.5rem 0.35rem 1.7rem', borderRadius: '7px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: '0.78rem', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div style={{ maxHeight: '220px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: '9px', padding: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {visibleBatchFts.length === 0 ? (
                  <div style={{ padding: '1rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Nenhum produto disponível neste filtro (ou já estão todos na Geladeira).
                  </div>
                ) : (
                  visibleBatchFts.map((f) => {
                    const checked = selectedIds.has(f.id);
                    return (
                      <label
                        key={f.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          padding: '6px 8px',
                          borderRadius: '7px',
                          cursor: 'pointer',
                          background: checked ? 'rgba(2, 132, 199, 0.1)' : 'transparent',
                          border: checked ? '1px solid rgba(2, 132, 199, 0.35)' : '1px solid transparent',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleFtSelection(f.id)}
                            style={{ accentColor: '#0284C7', width: '15px', height: '15px' }}
                          />
                          <span style={{ fontWeight: 800, fontSize: '0.78rem', color: '#0369A1', whiteSpace: 'nowrap' }}>{f.id}</span>
                          <span style={{ fontSize: '0.8rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.nome}</span>
                        </div>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                          {f.estoque} un
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#0369A1' }}>
                {selectedIds.size} produto(s) selecionado(s) para ir para a Geladeira
              </div>
            </div>
          )}

          {/* Resumo dos efeitos automáticos */}
          <div
            style={{
              padding: '10px 12px',
              borderRadius: '10px',
              background: '#F0F9FF',
              border: '1px solid #BAE6FD',
              color: '#0C4A6E',
              fontSize: '0.77rem',
              lineHeight: 1.55,
            }}
          >
            <strong>O que acontece automaticamente na ❄️ Geladeira:</strong>
            <br />• 🖨️ <strong>Produção &amp; Home</strong>: para de pedir produção e alertas de estoque baixo
            <br />• 🌐 <strong>Site (aem3d.com.br)</strong>: sai automaticamente da vitrine para manter o site atualizado
            <br />• 🚀 <strong>Shopee Boost &amp; IA Ads</strong>: pula no auto-impulsionar 4h e não sobe preço por estoque baixo
            <br />• 🔔 <strong>Retorno com confirmação</strong>: quando chegar perto da data escolhida, avisamos para você confirmar antes de tirar!
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '0.85rem 1.25rem',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '8px',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{ padding: '0.5rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', fontWeight: 700, cursor: 'pointer' }}
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving || selectedIds.size === 0}
            onClick={handleConfirmFreeze}
            style={{
              padding: '0.52rem 1.15rem',
              borderRadius: '8px',
              border: 'none',
              background: 'linear-gradient(135deg, #0369A1, #0284C7)',
              color: '#fff',
              fontWeight: 800,
              cursor: saving ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Check size={15} />
            {saving
              ? 'Salvando...'
              : mode === 'batch'
              ? `❄️ Colocar ${selectedIds.size} na Geladeira`
              : '❄️ Confirmar Geladeira'}
          </button>
        </div>
      </div>
    </div>
  );
}
