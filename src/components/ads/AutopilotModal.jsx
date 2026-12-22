import { useState, useMemo } from 'react';
import { X, ExternalLink, CheckCircle2, RefreshCw, Bot, Sliders, Bell, BarChart3 } from 'lucide-react';

export const DEFAULT_AUTOPILOT_CONFIG = {
  mode: 'simulation', // 'off' | 'simulation' | 'auto'
  channels: { ml: true, shopee: true },
  protectFloor: true,
  acceptMlInvites: true,
  optimizePrices: true,
  minMarginPerc: 15,
  targetHealthyMarginPerc: 30,
  daysStagnantThreshold: 15,
  lowStockThreshold: 3,
  stepDownPerc: 3,
  stepUpPerc: 3,
  maxChangePerc: 5,
  cooldownDays: 5,
  maxItemsPerCycle: 10,
  adsAlertMinSpend: 15,
  adsAlertMaxAcos: 20,
  reportFrequency: 'weekly', // 'weekly' | 'monthly'
  excludedItems: [],
};

const formatBRL = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function AutopilotModal({
  isOpen,
  initialTab = 'params',
  onClose,
  store,
  onSaveConfig,
  onRunCycle,
  onToggleTaskDone,
  runningCycle,
  dailySalesOrders = [],
  analyzedRows = [],
  savedFts = [],
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [reportDays, setReportDays] = useState(30);

  const cfg = useMemo(
    () => ({
      ...DEFAULT_AUTOPILOT_CONFIG,
      ...(store?.config || {}),
      channels: {
        ...DEFAULT_AUTOPILOT_CONFIG.channels,
        ...(store?.config?.channels || {}),
      },
    }),
    [store?.config]
  );

  const [draft, setDraft] = useState(cfg);
  const [excludedInput, setExcludedInput] = useState(
    Array.isArray(cfg.excludedItems) ? cfg.excludedItems.join(', ') : ''
  );
  const [saving, setSaving] = useState(false);

  const history = Array.isArray(store?.history) ? store.history : [];
  const manualTasks = Array.isArray(store?.manualTasks) ? store.manualTasks : [];
  const pendingTasks = manualTasks.filter((t) => !t.done);

  // Resumo executivo (7d ou 30d) combinando ML + Shopee
  const reportSummary = useMemo(() => {
    const cutoff = Date.now() - reportDays * 24 * 60 * 60 * 1000;
    const ftNameMap = new Map((savedFts || []).map((f) => [f.indiceFt, f.nomePeca]));
    const rows = (dailySalesOrders || []).filter((o) => {
      const ms = new Date(o.order_date || o.synced_at || 0).getTime();
      return ms >= cutoff;
    });

    let totalRev = 0;
    let mlRev = 0;
    let shopeeRev = 0;
    let totalUnits = 0;
    const byFt = new Map();

    rows.forEach((o) => {
      const q = Number(o.quantity || 0);
      const rev = q * Number(o.unit_price || 0);
      totalRev += rev;
      totalUnits += q;
      if (o.platform === 'ml') mlRev += rev;
      if (o.platform === 'shopee') shopeeRev += rev;
      const baseFt = String(o.ft_id || '').split('__var__')[0];
      if (baseFt) {
        const cur = byFt.get(baseFt) || {
          ftId: baseFt,
          name: ftNameMap.get(baseFt) || o.title || baseFt,
          units: 0,
          rev: 0,
        };
        cur.units += q;
        cur.rev += rev;
        byFt.set(baseFt, cur);
      }
    });

    const topSellers = Array.from(byFt.values())
      .sort((a, b) => b.rev - a.rev)
      .slice(0, 5);

    const below15 = (analyzedRows || []).filter(
      (r) => r.metrics.precoPraticado > 0 && r.metrics.margemPosAdsPerc < 14.85
    );

    return {
      totalRev,
      mlRev,
      shopeeRev,
      totalUnits,
      ordersCount: rows.length,
      topSellers,
      below15Count: below15.length,
    };
  }, [dailySalesOrders, reportDays, savedFts, analyzedRows]);

  if (!isOpen) return null;

  const updateField = (key, val) => setDraft((p) => ({ ...p, [key]: val }));

  const handleSave = async () => {
    setSaving(true);
    try {
      const parsedExcluded = excludedInput
        .split(/[,;\n]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const safeMin = Math.max(15, Number(draft.minMarginPerc || 15));
      const safeHealthy = Math.max(safeMin, Number(draft.targetHealthyMarginPerc || 30));
      const cleanCfg = {
        ...draft,
        minMarginPerc: safeMin,
        targetHealthyMarginPerc: safeHealthy,
        daysStagnantThreshold: Math.max(3, Number(draft.daysStagnantThreshold || 15)),
        lowStockThreshold: Math.max(0, Number(draft.lowStockThreshold || 3)),
        stepDownPerc: Math.max(0.5, Math.min(15, Number(draft.stepDownPerc || 3))),
        stepUpPerc: Math.max(0.5, Math.min(15, Number(draft.stepUpPerc || 3))),
        maxChangePerc: Math.max(1, Math.min(25, Number(draft.maxChangePerc || 5))),
        cooldownDays: Math.max(1, Number(draft.cooldownDays || 5)),
        maxItemsPerCycle: Math.max(0, Math.min(200, Number(draft.maxItemsPerCycle ?? 0))),
        adsAlertMinSpend: Math.max(1, Number(draft.adsAlertMinSpend || 15)),
        adsAlertMaxAcos: Math.max(5, Number(draft.adsAlertMaxAcos || 20)),
        excludedItems: parsedExcluded,
      };
      setDraft(cleanCfg);
      await onSaveConfig(cleanCfg);
      alert('✅ Parâmetros do Piloto Automático salvos na nuvem!');
    } finally {
      setSaving(false);
    }
  };

  const inputStyle = {
    width: '100%',
    padding: '0.45rem 0.6rem',
    borderRadius: '8px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-secondary)',
    color: 'var(--text-primary)',
    fontSize: '0.85rem',
    fontWeight: 600,
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.65)',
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
          maxWidth: '940px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div
          style={{
            padding: '1rem 1.25rem',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Bot size={22} color="#7C3AED" />
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                Piloto Automático IA & Central de Relatórios
              </h3>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Última execução:{' '}
                {store?.lastRunAt
                  ? new Date(store.lastRunAt).toLocaleString('pt-BR')
                  : 'Ainda não executado (clique em "Rodar Simulação Agora")'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-secondary)',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Abas */}
        <div
          style={{
            display: 'flex',
            gap: '6px',
            padding: '0.65rem 1.25rem',
            borderBottom: '1px solid var(--border-color)',
            background: 'var(--bg-secondary)',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('params')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0.45rem 0.9rem',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: activeTab === 'params' ? '#7C3AED' : 'var(--bg-surface)',
              color: activeTab === 'params' ? '#fff' : 'var(--text-primary)',
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer',
            }}
          >
            <Sliders size={14} /> Parâmetros
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0.45rem 0.9rem',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: activeTab === 'manual' ? '#DC2626' : 'var(--bg-surface)',
              color: activeTab === 'manual' ? '#fff' : 'var(--text-primary)',
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer',
            }}
          >
            <Bell size={14} /> Ações Manuais (Ads/Campanhas)
            {pendingTasks.length > 0 && (
              <span
                style={{
                  background: activeTab === 'manual' ? '#fff' : '#DC2626',
                  color: activeTab === 'manual' ? '#DC2626' : '#fff',
                  borderRadius: '999px',
                  padding: '1px 7px',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                }}
              >
                {pendingTasks.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('report')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0.45rem 0.9rem',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: activeTab === 'report' ? '#2563EB' : 'var(--bg-surface)',
              color: activeTab === 'report' ? '#fff' : 'var(--text-primary)',
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer',
            }}
          >
            <BarChart3 size={14} /> Relatório Geral & Histórico ({history.length})
          </button>
        </div>

        {/* Conteúdo */}
        <div style={{ padding: '1.25rem', overflowY: 'auto', flex: 1 }}>
          {/* ABA 1: PARÂMETROS */}
          {activeTab === 'params' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Seletor de Modo */}
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 800, display: 'block', marginBottom: '6px' }}>
                  Modo de Operação (roda diariamente às 04h ou sob demanda)
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {[
                    { id: 'off', label: '⏸ Desligado', desc: 'Não executa ciclos automáticos', color: '#64748B' },
                    { id: 'simulation', label: '🧪 Simulação (Dry-Run)', desc: 'Apenas registra o que faria, sem alterar preços ao vivo', color: '#2563EB' },
                    { id: 'auto', label: '🚀 Automático Ligado', desc: 'Aplica ajustes no ML e Shopee respeitando as travas', color: '#059669' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateField('mode', opt.id)}
                      style={{
                        textAlign: 'left',
                        padding: '0.7rem',
                        borderRadius: '10px',
                        border: draft.mode === opt.id ? `2px solid ${opt.color}` : '1px solid var(--border-color)',
                        background: draft.mode === opt.id ? `${opt.color}14` : 'var(--bg-secondary)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: '0.84rem', color: draft.mode === opt.id ? opt.color : 'var(--text-primary)' }}>
                        {opt.label}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                        {opt.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Canais e Regras Ativas */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div style={{ padding: '0.85rem', borderRadius: '10px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, marginBottom: '8px' }}>Canais Ativos</div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', marginBottom: '6px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.channels?.ml)}
                      onChange={(e) => setDraft((p) => ({ ...p, channels: { ...p.channels, ml: e.target.checked } }))}
                    />
                    Mercado Livre
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.channels?.shopee)}
                      onChange={(e) => setDraft((p) => ({ ...p, channels: { ...p.channels, shopee: e.target.checked } }))}
                    />
                    Shopee
                  </label>
                </div>

                <div style={{ padding: '0.85rem', borderRadius: '10px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, marginBottom: '8px' }}>Módulos do Piloto</div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', marginBottom: '6px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.protectFloor)}
                      onChange={(e) => updateField('protectFloor', e.target.checked)}
                    />
                    🛡️ Proteger Piso (corrigir se cair abaixo da Margem Mínima)
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', marginBottom: '6px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.optimizePrices)}
                      onChange={(e) => updateField('optimizePrices', e.target.checked)}
                    />
                    📈 Otimizar Preços (baixar parados / subir estoque baixo ou giro alto)
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.acceptMlInvites)}
                      onChange={(e) => updateField('acceptMlInvites', e.target.checked)}
                    />
                    🏷️ Aceitar Convites de Campanhas ML ≥ Piso
                  </label>
                </div>
              </div>

              {/* Grid com TODOS os Parâmetros Numéricos */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
                  gap: '10px',
                }}
              >
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: 700, color: '#DC2626', display: 'block', marginBottom: '4px' }}>
                    🛡️ Margem Mínima Absoluta (%)
                  </label>
                  <input type="number" min={15} max={50} step="0.5" value={draft.minMarginPerc} onChange={(e) => updateField('minMarginPerc', e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: 700, color: '#059669', display: 'block', marginBottom: '4px' }}>
                    🟢 Margem Saudável Alvo (%)
                  </label>
                  <input type="number" min={15} max={60} step="0.5" value={draft.targetHealthyMarginPerc} onChange={(e) => updateField('targetHealthyMarginPerc', e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    ⏳ Dias s/ venda p/ reduzir
                  </label>
                  <input type="number" min={3} max={90} value={draft.daysStagnantThreshold} onChange={(e) => updateField('daysStagnantThreshold', e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    📦 Estoque baixo p/ subir (un)
                  </label>
                  <input type="number" min={0} max={50} value={draft.lowStockThreshold} onChange={(e) => updateField('lowStockThreshold', e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    📉 Passo de redução (% / ciclo)
                  </label>
                  <input type="number" min={0.5} max={15} step="0.5" value={draft.stepDownPerc} onChange={(e) => updateField('stepDownPerc', e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    📈 Passo de aumento (% / ciclo)
                  </label>
                  <input type="number" min={0.5} max={15} step="0.5" value={draft.stepUpPerc} onChange={(e) => updateField('stepUpPerc', e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    🧯 Variação máx. por ajuste (%)
                  </label>
                  <input type="number" min={1} max={25} step="0.5" value={draft.maxChangePerc} onChange={(e) => updateField('maxChangePerc', e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    🗓️ Cooldown mesmo item (dias)
                  </label>
                  <input type="number" min={1} max={30} value={draft.cooldownDays} onChange={(e) => updateField('cooldownDays', e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    🔢 Máx. itens/canal (0 = Todos)
                  </label>
                  <input type="number" min={0} max={200} value={draft.maxItemsPerCycle} onChange={(e) => updateField('maxItemsPerCycle', e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    🚨 Alerta Ads s/ venda (R$ 30d)
                  </label>
                  <input type="number" min={1} max={500} value={draft.adsAlertMinSpend} onChange={(e) => updateField('adsAlertMinSpend', e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    🚨 Alerta Ads ACOS máx. (%)
                  </label>
                  <input type="number" min={5} max={80} value={draft.adsAlertMaxAcos} onChange={(e) => updateField('adsAlertMaxAcos', e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                    📅 Destaque do Relatório
                  </label>
                  <select value={draft.reportFrequency} onChange={(e) => updateField('reportFrequency', e.target.value)} style={inputStyle}>
                    <option value="weekly">Semanal (toda segunda)</option>
                    <option value="monthly">Mensal (dia 1º)</option>
                  </select>
                </div>
              </div>

              {/* Lista de Exceções (Modo Manual) */}
              <div>
                <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                  🔒 Itens Travados em Modo Manual (o robô nunca altera — separe por vírgula, ex.: FT-95, FT-154)
                </label>
                <input
                  type="text"
                  placeholder="Ex.: FT-95, FT-154, MLB4896838819"
                  value={excludedInput}
                  onChange={(e) => setExcludedInput(e.target.value)}
                  style={inputStyle}
                />
              </div>

              {/* Botões de Ação */}
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', paddingTop: '8px', borderTop: '1px solid var(--border-color)' }}>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  style={{
                    padding: '0.6rem 1.1rem',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#7C3AED',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                  }}
                >
                  {saving ? 'Salvando...' : '💾 Salvar Parâmetros'}
                </button>

                <button
                  type="button"
                  disabled={runningCycle}
                  onClick={() => onRunCycle('autopilot_simulate')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '0.6rem 1.1rem',
                    borderRadius: '8px',
                    border: '1px solid #2563EB',
                    background: '#EFF6FF',
                    color: '#1D4ED8',
                    fontWeight: 700,
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                  }}
                >
                  <RefreshCw size={14} className={runningCycle ? 'spin' : ''} />
                  {runningCycle ? 'Simulando...' : '🧪 Rodar Simulação Agora'}
                </button>

                {draft.mode === 'auto' && (
                  <button
                    type="button"
                    disabled={runningCycle}
                    onClick={() => {
                      if (window.confirm('Executar 1 ciclo REAL do Piloto Automático agora no ML e Shopee respeitando os parâmetros salvos?')) {
                        onRunCycle('autopilot');
                      }
                    }}
                    style={{
                      padding: '0.6rem 1.1rem',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#059669',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                    }}
                  >
                    🚀 Executar Ciclo Real Agora
                  </button>
                )}
              </div>
            </div>
          )}

          {/* ABA 2: AÇÕES MANUAIS (ADS & CAMPANHAS) */}
          {activeTab === 'manual' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Aqui aparecem somente ações que a API do Mercado Livre/Shopee não libera fazer automaticamente (ex.: pausar Ads sangrando ou anúncios com trava de campanha). Se estiver vazio, não há nada pendente de você!
              </div>
              {manualTasks.length === 0 ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: '#059669', fontWeight: 700, background: '#ECFDF5', borderRadius: '10px' }}>
                  ✅ Nenhuma ação manual pendente! Tudo sob controle.
                </div>
              ) : (
                manualTasks.map((t) => (
                  <div
                    key={t.id}
                    style={{
                      padding: '0.85rem 1rem',
                      borderRadius: '10px',
                      border: `1.5px solid ${t.done ? 'var(--border-color)' : t.severity === 'high' ? '#FCA5A5' : '#FCD34D'}`,
                      background: t.done ? 'var(--bg-secondary)' : t.severity === 'high' ? '#FEF2F2' : '#FFFBEB',
                      opacity: t.done ? 0.65 : 1,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: '240px' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                        {t.channel === 'shopee' ? '🟠 Shopee' : '🟡 ML'} • {t.ftId || t.mlItemId} — {t.title}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                        {t.description}
                      </div>
                      {t.howToFix && (
                        <div style={{ fontSize: '0.76rem', color: '#1e3a8a', background: 'rgba(37,99,235,0.08)', border: '1px solid rgba(37,99,235,0.22)', borderRadius: '7px', padding: '5px 8px', marginTop: '6px', lineHeight: 1.4 }}>
                          💡 <strong>{t.howToFix}</strong>
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      {t.actionUrl && (
                        <a
                          href={t.actionUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '0.4rem 0.75rem',
                            borderRadius: '7px',
                            border: '1px solid #2563EB',
                            background: '#EFF6FF',
                            color: '#1D4ED8',
                            fontWeight: 700,
                            fontSize: '0.76rem',
                            textDecoration: 'none',
                          }}
                        >
                          Abrir Painel <ExternalLink size={12} />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleTaskDone(t.id)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '0.4rem 0.75rem',
                          borderRadius: '7px',
                          border: 'none',
                          background: t.done ? '#64748B' : '#059669',
                          color: '#fff',
                          fontWeight: 700,
                          fontSize: '0.76rem',
                          cursor: 'pointer',
                        }}
                      >
                        <CheckCircle2 size={13} /> {t.done ? 'Reabrir' : 'Feito'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ABA 3: RELATÓRIO GERAL & HISTÓRICO */}
          {activeTab === 'report' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <strong style={{ fontSize: '0.92rem' }}>📊 Resumo Geral (ML + Shopee)</strong>
                <div style={{ display: 'inline-flex', borderRadius: '8px', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
                  {[
                    { d: 7, label: 'Semanal (7d)' },
                    { d: 30, label: 'Mensal (30d)' },
                  ].map((opt) => (
                    <button
                      key={opt.d}
                      type="button"
                      onClick={() => setReportDays(opt.d)}
                      style={{
                        padding: '0.35rem 0.75rem',
                        border: 'none',
                        background: reportDays === opt.d ? '#2563EB' : 'var(--bg-secondary)',
                        color: reportDays === opt.d ? '#fff' : 'var(--text-primary)',
                        fontWeight: 700,
                        fontSize: '0.76rem',
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Cards do Resumo */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '10px' }}>
                <div style={{ padding: '0.75rem', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>FATURAMENTO ({reportDays}d)</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#059669' }}>{formatBRL(reportSummary.totalRev)}</div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                    ML: {formatBRL(reportSummary.mlRev)} • Shp: {formatBRL(reportSummary.shopeeRev)}
                  </div>
                </div>
                <div style={{ padding: '0.75rem', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>VENDAS ({reportDays}d)</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>{reportSummary.totalUnits} un</div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>{reportSummary.ordersCount} pedidos pagos</div>
                </div>
                <div style={{ padding: '0.75rem', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>PENDÊNCIAS MANUAIS</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: pendingTasks.length > 0 ? '#DC2626' : '#059669' }}>
                    {pendingTasks.length}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>Ads/Campanhas bloqueadas</div>
                </div>
                <div style={{ padding: '0.75rem', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>ABAIXO DE 15% HOJE</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: reportSummary.below15Count > 0 ? '#DC2626' : '#059669' }}>
                    {reportSummary.below15Count}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>No canal aberto</div>
                </div>
              </div>

              {/* Top 5 Mais Vendidos */}
              {reportSummary.topSellers.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px' }}>🏆 Top 5 Campeões de Faturamento ({reportDays}d)</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {reportSummary.topSellers.map((s, idx) => (
                      <div
                        key={s.ftId}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          padding: '0.45rem 0.7rem',
                          borderRadius: '7px',
                          background: 'var(--bg-secondary)',
                          fontSize: '0.78rem',
                        }}
                      >
                        <span>
                          <strong>#{idx + 1} {s.ftId}</strong> — {s.name}
                        </span>
                        <span style={{ fontWeight: 700 }}>
                          {s.units} un • {formatBRL(s.rev)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Histórico do Piloto Automático */}
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px' }}>
                  🤖 Histórico do Piloto Automático (Simulações e Execuções)
                </div>
                {history.length === 0 ? (
                  <div style={{ padding: '1.25rem', textAlign: 'center', color: 'var(--text-secondary)', background: 'var(--bg-secondary)', borderRadius: '8px', fontSize: '0.8rem' }}>
                    Nenhuma ação registrada ainda. Vá na aba <strong>Parâmetros</strong> e clique em <strong>🧪 Rodar Simulação Agora</strong>!
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                      <thead>
                        <tr style={{ background: 'var(--bg-secondary)', textAlign: 'left' }}>
                          <th style={{ padding: '8px' }}>Data</th>
                          <th style={{ padding: '8px' }}>Canal / Item</th>
                          <th style={{ padding: '8px' }}>De → Para</th>
                          <th style={{ padding: '8px' }}>Status</th>
                          <th style={{ padding: '8px' }}>Motivo da IA</th>
                        </tr>
                      </thead>
                      <tbody>
                        {history.slice(0, 40).map((h) => (
                          <tr key={h.id} style={{ borderTop: '1px solid var(--border-color)' }}>
                            <td style={{ padding: '7px 8px', whiteSpace: 'nowrap' }}>
                              {new Date(h.date).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                            </td>
                            <td style={{ padding: '7px 8px' }}>
                              <strong>{h.channel === 'shopee' ? '🟠 Shp' : '🟡 ML'} {h.ftId}</strong>
                              <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>{h.title}</div>
                            </td>
                            <td style={{ padding: '7px 8px', whiteSpace: 'nowrap' }}>
                              {formatBRL(h.fromPrice)} → <strong>{formatBRL(h.toPrice)}</strong>
                              <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                                {h.marginBefore}% → {h.marginAfter}%
                              </div>
                            </td>
                            <td style={{ padding: '7px 8px', whiteSpace: 'nowrap' }}>
                              {h.status === 'simulated'
                                ? '🧪 Simulado'
                                : h.status === 'applied'
                                ? '✅ Aplicado'
                                : '⚠️ Bloqueado'}
                            </td>
                            <td style={{ padding: '7px 8px' }}>
                              <div>{h.reason}</div>
                              {h.status === 'blocked_manual' && (h.actionUrl || h.mlItemId) && (
                                <a
                                  href={
                                    h.actionUrl ||
                                    (h.channel === 'shopee'
                                      ? `https://seller.shopee.com.br/portal/product/${encodeURIComponent(h.mlItemId)}`
                                      : `https://www.mercadolivre.com.br/anuncios/lista/promos?search=${encodeURIComponent(h.mlItemId)}`)
                                  }
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    marginTop: '4px',
                                    padding: '2px 8px',
                                    borderRadius: '6px',
                                    background: '#eff6ff',
                                    border: '1px solid #93c5fd',
                                    color: '#1d4ed8',
                                    fontWeight: 800,
                                    fontSize: '0.7rem',
                                    textDecoration: 'none',
                                  }}
                                >
                                  Abrir direto no {h.channel === 'shopee' ? 'Shopee' : 'ML'} p/ resolver <ExternalLink size={10} />
                                </a>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
