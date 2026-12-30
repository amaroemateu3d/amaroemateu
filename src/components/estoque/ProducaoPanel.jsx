import { useState, useMemo, useEffect } from 'react';
import { Printer, Plus, CheckCircle2, Trash2, Search, Clock, Layers } from 'lucide-react';
import { parseNumber, parseTime } from '../../utils/financeCalculators';
import { formatGeladeiraReturnDate, isGeladeiraReturnDue } from './GeladeiraModal';

function formatHoursHM(decimalHours) {
  const hTotal = Math.max(0, Number(decimalHours || 0));
  if (hTotal <= 0) return '—';
  const h = Math.floor(hTotal);
  const m = Math.round((hTotal - h) * 60);
  if (h === 0) return `${m}min`;
  return m > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${h}h`;
}

function formatGrams(g) {
  const val = Math.max(0, Number(g || 0));
  if (val <= 0) return '—';
  if (val >= 1000) return `${(val / 1000).toFixed(2)} kg`;
  return `${Math.round(val)}g`;
}

function getUnitPrintMetrics(parentFt) {
  const raw = parentFt?.rawData || parentFt || {};
  const qtdLote = Math.max(1, parseNumber(raw.quantidade));
  const horasLote = parseTime(raw.tempoImpressao);
  const pesoLote = parseNumber(raw.pesoGramas);
  return {
    unitHours: horasLote / qtdLote,
    unitGrams: pesoLote / qtdLote,
  };
}

function normMatchStr(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export default function ProducaoPanel({
  allRows = [],
  ftsList = [],
  recentOrders30d = [],
  queue = [],
  onSaveQueue,
  onCompleteItemToStock,
  savingStock = false,
  initialFilter = '',
  onOpenFreezeSingle,
  onOpenFreezeBatch,
  onConfirmThaw,
}) {
  // 'fila' | 'imprimindo' | 'criticos' | 'atencao' | 'previsao' | 'geladeira'
  const [activeFilter, setActiveFilter] = useState(
    ['fila', 'imprimindo', 'criticos', 'atencao', 'previsao', 'geladeira'].includes(initialFilter)
      ? initialFilter
      : 'criticos'
  );
  useEffect(() => {
    if (['fila', 'imprimindo', 'criticos', 'atencao', 'previsao', 'geladeira'].includes(initialFilter)) {
      setActiveFilter(initialFilter);
    }
  }, [initialFilter]);
  const [horizonDays, setHorizonDays] = useState(15); // 7 | 15 | 30
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newItemRowKey, setNewItemRowKey] = useState('');
  const [newItemQty, setNewItemQty] = useState(5);
  const [newItemNote, setNewItemNote] = useState('');
  const [completePrompt, setCompletePrompt] = useState(null); // { item, location: 'galpao' | 'casa' }

  const rowsByKey = useMemo(() => {
    const map = new Map();
    (allRows || []).forEach((r) => map.set(r.rowKey, r));
    return map;
  }, [allRows]);

  // Agrega vendas reais dos últimos 30 dias (ML + Shopee) EXATAMENTE por variação (usando o.var_id + fallback por nome/SKU/título)
  const sales30dMaps = useMemo(() => {
    const byKey = new Map();
    const byFtSimple = new Map();
    const varsByFt = new Map();
    (allRows || []).forEach((r) => {
      if (r.hasVariacoes && r.varId) {
        if (!varsByFt.has(r.ftId)) varsByFt.set(r.ftId, []);
        varsByFt.get(r.ftId).push(r);
      }
    });

    const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    (recentOrders30d || []).forEach((o) => {
      const dtMs = new Date(o.order_date || o.synced_at || 0).getTime();
      if (dtMs && dtMs < cutoffMs) return;
      const q = Number(o.quantity || 0);
      if (q <= 0) return;
      const rawFt = String(o.ft_id || '').trim();
      if (!rawFt || rawFt === '__IGNORED__') return;
      const baseFt = rawFt.split('__var__')[0];

      // 1. Chave explícita de variação (o.var_id ou ft_id já contendo __var__)
      if (o.var_id) {
        const k = `${baseFt}__var__${o.var_id}`;
        byKey.set(k, (byKey.get(k) || 0) + q);
        return;
      }
      if (rawFt.includes('__var__')) {
        byKey.set(rawFt, (byKey.get(rawFt) || 0) + q);
        return;
      }

      // 2. Se a FT tem variações mas o pedido não trouxe var_id, identifica a cor/variação pelo variation_name / sku / title
      const ftVars = varsByFt.get(baseFt);
      if (ftVars && ftVars.length > 0) {
        const haystack = normMatchStr(`${o.variation_name || ''} ${o.sku || ''} ${o.title || ''}`);
        const matchedVar = ftVars.find((vr) => {
          const vNorm = normMatchStr(vr.varNome || '');
          if (!vNorm) return false;
          if (haystack.includes(vNorm)) return true;
          const vSku = normMatchStr(vr.sku || '');
          return vSku.length >= 3 && haystack.includes(vSku);
        });
        if (matchedVar) {
          byKey.set(matchedVar.rowKey, (byKey.get(matchedVar.rowKey) || 0) + q);
          return;
        }
        // Não duplica vendas sem cor identificada em todas as cores
        return;
      }

      // 3. Produto simples (sem variações)
      byFtSimple.set(baseFt, (byFtSimple.get(baseFt) || 0) + q);
    });
    return { byKey, byFtSimple };
  }, [recentOrders30d, allRows]);

  // Quantidade já na fila por rowKey
  const queuedQtyByKey = useMemo(() => {
    const map = new Map();
    (queue || []).forEach((q) => {
      map.set(q.rowKey, (map.get(q.rowKey) || 0) + Number(q.qty || 0));
    });
    return map;
  }, [queue]);

  // Previsão de demanda para cada item (FT / Variação) — ignora itens na ❄️ Geladeira (sazonais)
  const forecastRows = useMemo(() => {
    return (allRows || [])
      .filter((r) => !r.isGeladeira)
      .map((r) => {
        const vendas30d = r.hasVariacoes
          ? sales30dMaps.byKey.get(r.rowKey) || 0
          : sales30dMaps.byKey.get(r.rowKey) || sales30dMaps.byFtSimple.get(r.ftId) || 0;

        const dailyRate = vendas30d / 30;
        const estoque = Number(r.estoque || 0);
        const demand = dailyRate > 0 ? Math.ceil(dailyRate * horizonDays) : 0;
        const suggestedQty = Math.max(0, demand - estoque);
        const coverageDays =
          dailyRate > 0 ? Math.floor(estoque / dailyRate) : estoque > 0 ? 999 : null;

        let urgency = 'ok'; // 'critico' | 'atencao' | 'ok'
        if (dailyRate > 0) {
          if (estoque === 0 || (coverageDays !== null && coverageDays < 5)) urgency = 'critico';
          else if (coverageDays !== null && coverageDays <= 12) urgency = 'atencao';
        }

        const { unitHours, unitGrams } = getUnitPrintMetrics(r.parentFt);
        const inQueueQty = queuedQtyByKey.get(r.rowKey) || 0;

        return {
          ...r,
          vendas30d,
          dailyRate,
          demand,
          suggestedQty,
          coverageDays,
          urgency,
          unitHours,
          unitGrams,
          suggestedHours: suggestedQty * unitHours,
          suggestedGrams: suggestedQty * unitGrams,
          inQueueQty,
        };
      })
      .filter((r) => r.vendas30d > 0 || r.inQueueQty > 0)
      .sort((a, b) => {
        const rank = { critico: 0, atencao: 1, ok: 2 };
        if (rank[a.urgency] !== rank[b.urgency]) return rank[a.urgency] - rank[b.urgency];
        if (b.suggestedQty !== a.suggestedQty) return b.suggestedQty - a.suggestedQty;
        return b.vendas30d - a.vendas30d;
      });
  }, [allRows, sales30dMaps, horizonDays, queuedQtyByKey]);

  // Totais dos Cards Clicáveis do Topo
  const summary = useMemo(() => {
    const criticos = forecastRows.filter((r) => r.urgency === 'critico');
    const atencao = forecastRows.filter((r) => r.urgency === 'atencao');
    const needProduction = forecastRows.filter((r) => r.suggestedQty > 0);
    const totalSuggestedUnits = needProduction.reduce((acc, r) => acc + r.suggestedQty, 0);
    const totalSuggestedHours = needProduction.reduce((acc, r) => acc + r.suggestedHours, 0);

    let queueUnits = 0;
    let queueHours = 0;
    let queueGrams = 0;
    let printingCount = 0;
    let printingUnits = 0;

    (queue || []).forEach((q) => {
      const qty = Number(q.qty || 0);
      const matched = rowsByKey.get(q.rowKey);
      const { unitHours, unitGrams } = getUnitPrintMetrics(matched?.parentFt);
      queueUnits += qty;
      queueHours += qty * unitHours;
      queueGrams += qty * unitGrams;
      if (q.status === 'imprimindo') {
        printingCount++;
        printingUnits += qty;
      }
    });

    return {
      criticosCount: criticos.length,
      criticosUnits: criticos.reduce((a, r) => a + r.suggestedQty, 0),
      atencaoCount: atencao.length,
      atencaoUnits: atencao.reduce((a, r) => a + r.suggestedQty, 0),
      queueCount: (queue || []).length,
      queueUnits,
      queueHours,
      queueGrams,
      printingCount,
      printingUnits,
      needProductionCount: needProduction.length,
      totalSuggestedUnits,
      totalSuggestedHours,
    };
  }, [forecastRows, queue, rowsByKey]);

  // Ações da Fila de Produção
  const handleSendToQueue = async (row, qtyToAdd, note = '') => {
    const qty = Math.max(1, parseInt(qtyToAdd, 10) || 1);
    const existingIdx = (queue || []).findIndex(
      (q) => q.rowKey === row.rowKey && q.status !== 'concluido'
    );
    let nextQueue;
    if (existingIdx >= 0) {
      nextQueue = queue.map((q, idx) =>
        idx === existingIdx
          ? { ...q, qty: Number(q.qty || 0) + qty, note: note || q.note || '' }
          : q
      );
    } else {
      nextQueue = [
        {
          id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          rowKey: row.rowKey,
          ftId: row.ftId,
          displayId: row.displayId,
          nome: row.nome,
          variacaoNome: row.varNome || row.variacaoNome || '',
          qty,
          note: String(note || '').trim(),
          status: 'aguardando', // 'aguardando' | 'imprimindo'
          createdAt: new Date().toISOString(),
        },
        ...(queue || []),
      ];
    }
    await onSaveQueue(nextQueue);
  };

  const handleManualAdd = async (e) => {
    e.preventDefault();
    const row = rowsByKey.get(newItemRowKey);
    if (!row) return alert('Selecione um produto/modelo para adicionar à fila.');
    await handleSendToQueue(row, newItemQty, newItemNote);
    setNewItemRowKey('');
    setNewItemQty(5);
    setNewItemNote('');
    setShowAddForm(false);
    setActiveFilter('fila');
  };

  const handleUpdateQueueItem = async (id, patch) => {
    const nextQueue = (queue || []).map((q) => (q.id === id ? { ...q, ...patch } : q));
    await onSaveQueue(nextQueue);
  };

  const handleRemoveQueueItem = async (id) => {
    const nextQueue = (queue || []).filter((q) => q.id !== id);
    await onSaveQueue(nextQueue);
  };

  const handleConfirmComplete = async () => {
    if (!completePrompt) return;
    const { item, location, addToStock } = completePrompt;
    if (addToStock) {
      await onCompleteItemToStock(item.rowKey, Number(item.qty || 0), location);
    }
    const nextQueue = (queue || []).filter((q) => q.id !== item.id);
    await onSaveQueue(nextQueue);
    setCompletePrompt(null);
  };

  // Itens na Geladeira (por FT)
  const geladeiraFts = useMemo(() => {
    return (ftsList || [])
      .filter((f) => f.isGeladeira)
      .sort((a, b) => {
        const dueA = isGeladeiraReturnDue(a.geladeira, 15) ? 0 : 1;
        const dueB = isGeladeiraReturnDue(b.geladeira, 15) ? 0 : 1;
        if (dueA !== dueB) return dueA - dueB;
        return String(a.geladeira?.dataRetorno || '9999').localeCompare(String(b.geladeira?.dataRetorno || '9999'));
      });
  }, [ftsList]);

  const geladeiraDueCount = useMemo(
    () => geladeiraFts.filter((f) => isGeladeiraReturnDue(f.geladeira, 15)).length,
    [geladeiraFts]
  );

  // Listas filtradas
  const qNorm = searchTerm.trim().toLowerCase();
  const isQueueView = activeFilter === 'fila' || activeFilter === 'imprimindo';
  const isGeladeiraView = activeFilter === 'geladeira';

  const visibleGeladeira = useMemo(() => {
    if (!qNorm) return geladeiraFts;
    return geladeiraFts.filter((f) =>
      String(f.id || '').toLowerCase().includes(qNorm) ||
      String(f.nome || '').toLowerCase().includes(qNorm) ||
      String(f.geladeira?.label || '').toLowerCase().includes(qNorm)
    );
  }, [geladeiraFts, qNorm]);

  const visibleQueue = useMemo(() => {
    return (queue || []).filter((q) => {
      if (activeFilter === 'imprimindo' && q.status !== 'imprimindo') return false;
      if (!qNorm) return true;
      return (
        String(q.displayId || '').toLowerCase().includes(qNorm) ||
        String(q.nome || '').toLowerCase().includes(qNorm) ||
        String(q.variacaoNome || '').toLowerCase().includes(qNorm) ||
        String(q.note || '').toLowerCase().includes(qNorm)
      );
    });
  }, [queue, activeFilter, qNorm]);

  const visibleForecast = useMemo(() => {
    return forecastRows.filter((r) => {
      if (activeFilter === 'criticos' && r.urgency !== 'critico') return false;
      if (activeFilter === 'atencao' && r.urgency !== 'atencao') return false;
      if (activeFilter === 'previsao' && r.suggestedQty <= 0) return false;
      if (!qNorm) return true;
      return (
        String(r.displayId || '').toLowerCase().includes(qNorm) ||
        String(r.nome || '').toLowerCase().includes(qNorm) ||
        String(r.varNome || r.variacaoNome || '').toLowerCase().includes(qNorm) ||
        String(r.sku || '').toLowerCase().includes(qNorm)
      );
    });
  }, [forecastRows, activeFilter, qNorm]);

  const cardStyle = (isActive, accentColor) => ({
    padding: '0.9rem 1rem',
    borderRadius: '12px',
    background: isActive ? `${accentColor}12` : 'var(--bg-surface)',
    border: isActive ? `2px solid ${accentColor}` : '1px solid var(--border-color)',
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'all 0.15s ease',
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* RESUMO CLICÁVEL DE RÁPIDA VISUALIZAÇÃO */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
          gap: '10px',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveFilter('criticos')}
          style={cardStyle(activeFilter === 'criticos', '#DC2626')}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#DC2626' }}>
            🔴 CRÍTICOS (&lt; 5 DIAS)
          </div>
          <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#DC2626', marginTop: '4px' }}>
            {summary.criticosCount} modelos
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Faltam ~{summary.criticosUnits} un ({horizonDays}d) • Clique p/ ver
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('atencao')}
          style={cardStyle(activeFilter === 'atencao', '#D97706')}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#D97706' }}>
            🟡 ATENÇÃO (5–12 DIAS)
          </div>
          <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#D97706', marginTop: '4px' }}>
            {summary.atencaoCount} modelos
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Faltam ~{summary.atencaoUnits} un ({horizonDays}d) • Clique p/ ver
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('fila')}
          style={cardStyle(activeFilter === 'fila', '#7C3AED')}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#7C3AED' }}>
            🖨️ NA FILA DE PRODUÇÃO
          </div>
          <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#7C3AED', marginTop: '4px' }}>
            {summary.queueUnits} un ({summary.queueCount})
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
            ⏱️ {formatHoursHM(summary.queueHours)} • 🧵 {formatGrams(summary.queueGrams)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('imprimindo')}
          style={cardStyle(activeFilter === 'imprimindo', '#2563EB')}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2563EB' }}>
            ⚙️ IMPRIMINDO AGORA
          </div>
          <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#2563EB', marginTop: '4px' }}>
            {summary.printingUnits} un ({summary.printingCount})
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Em andamento nas máquinas
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('previsao')}
          style={cardStyle(activeFilter === 'previsao', '#059669')}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#059669' }}>
            📦 SUGERIDO P/ {horizonDays} DIAS
          </div>
          <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#059669', marginTop: '4px' }}>
            {summary.totalSuggestedUnits} un
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
            {summary.needProductionCount} modelos • ⏱️ {formatHoursHM(summary.totalSuggestedHours)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('geladeira')}
          style={cardStyle(activeFilter === 'geladeira', '#0284C7')}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0284C7' }}>
            ❄️ NA GELADEIRA (SAZONAIS)
          </div>
          <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#0284C7', marginTop: '4px' }}>
            {geladeiraFts.length} modelos
          </div>
          <div style={{ fontSize: '0.72rem', color: geladeiraDueCount > 0 ? '#B45309' : 'var(--text-secondary)', fontWeight: geladeiraDueCount > 0 ? 800 : 500, marginTop: '2px' }}>
            {geladeiraDueCount > 0
              ? `🔔 ${geladeiraDueCount} pronto(s) p/ confirmar volta!`
              : 'Fora de alertas e do Site'}
          </div>
        </button>
      </div>

      {/* BARRA DE CONTROLES: HORIZONTE 7/15/30d + ADICIONAR MANUAL + BUSCA */}
      <div
        className="card"
        style={{
          padding: '0.85rem 1rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
            Previsão para:
          </span>
          <div
            style={{
              display: 'inline-flex',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              overflow: 'hidden',
            }}
          >
            {[7, 15, 30].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setHorizonDays(d)}
                style={{
                  padding: '0.4rem 0.8rem',
                  border: 'none',
                  background: horizonDays === d ? '#7C3AED' : 'var(--bg-secondary)',
                  color: horizonDays === d ? '#fff' : 'var(--text-primary)',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                {d} dias
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm((p) => !p)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0.42rem 0.9rem',
              borderRadius: '8px',
              border: 'none',
              background: '#059669',
              color: '#fff',
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer',
            }}
          >
            <Plus size={15} /> Adicionar Peça à Fila
          </button>

          {onOpenFreezeBatch && (
            <button
              type="button"
              onClick={onOpenFreezeBatch}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '0.42rem 0.9rem',
                borderRadius: '8px',
                border: '1px solid #7DD3FC',
                background: '#E0F2FE',
                color: '#0369A1',
                fontWeight: 800,
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              ❄️ Congelar Sazonais em Lote
            </button>
          )}
        </div>

        <div style={{ position: 'relative', minWidth: '240px', flex: '0 1 300px' }}>
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: '10px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-secondary)',
            }}
          />
          <input
            type="text"
            placeholder="Buscar FT, peça, variação ou obs..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              width: '100%',
              padding: '0.45rem 0.7rem 0.45rem 2rem',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
              fontSize: '0.82rem',
            }}
          />
        </div>
      </div>

      {/* FORMULÁRIO RÁPIDO PARA ADICIONAR QUALQUER MODELO À FILA */}
      {showAddForm && (
        <form
          onSubmit={handleManualAdd}
          className="card"
          style={{
            padding: '1rem',
            border: '1.5px solid #059669',
            background: 'rgba(16, 185, 129, 0.05)',
            display: 'grid',
            gridTemplateColumns: '2fr 100px 1.5fr auto',
            gap: '10px',
            alignItems: 'end',
          }}
        >
          <div>
            <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
              Modelo / FT / Variação
            </label>
            <select
              value={newItemRowKey}
              onChange={(e) => setNewItemRowKey(e.target.value)}
              required
              style={{
                width: '100%',
                padding: '0.48rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                fontSize: '0.82rem',
              }}
            >
              <option value="">— Selecione uma peça —</option>
              {allRows.map((r) => (
                <option key={r.rowKey} value={r.rowKey}>
                  {r.displayId} — {r.nome}
                  {r.varNome ? ` (${r.varNome})` : ''} [Est: {r.estoque} un]
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
              Qtd (un)
            </label>
            <input
              type="number"
              min={1}
              max={999}
              value={newItemQty}
              onChange={(e) => setNewItemQty(e.target.value)}
              required
              style={{
                width: '100%',
                padding: '0.48rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                fontSize: '0.84rem',
                fontWeight: 700,
              }}
            />
          </div>
          <div>
            <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
              Cor / Filamento / Obs. (opcional)
            </label>
            <input
              type="text"
              placeholder="Ex.: PLA Bege, Urgente ML..."
              value={newItemNote}
              onChange={(e) => setNewItemNote(e.target.value)}
              style={{
                width: '100%',
                padding: '0.48rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                fontSize: '0.82rem',
              }}
            />
          </div>
          <button
            type="submit"
            style={{
              padding: '0.52rem 1rem',
              borderRadius: '8px',
              border: 'none',
              background: '#059669',
              color: '#fff',
              fontWeight: 800,
              fontSize: '0.82rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            + Colocar na Fila
          </button>
        </form>
      )}

      {/* TABELA: FILA DE PRODUÇÃO OU PREVISÃO DE DEMANDA */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          style={{
            padding: '0.85rem 1.1rem',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: 'var(--bg-secondary)',
          }}
        >
          <div style={{ fontWeight: 800, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Printer size={18} color="#7C3AED" />
            {activeFilter === 'fila' && `🖨️ Minha Fila de Produção (${visibleQueue.length})`}
            {activeFilter === 'imprimindo' && `⚙️ Imprimindo Agora (${visibleQueue.length})`}
            {activeFilter === 'criticos' && `🔴 Itens Críticos — Menos de 5 dias de estoque (${visibleForecast.length})`}
            {activeFilter === 'atencao' && `🟡 Itens em Atenção — 5 a 12 dias de estoque (${visibleForecast.length})`}
            {activeFilter === 'previsao' && `📦 Previsão Completa de Produção para ${horizonDays} dias (${visibleForecast.length})`}
          </div>
          <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
            Baseado nas vendas pagas reais dos últimos 30 dias (ML + Shopee)
          </span>
        </div>

        {isQueueView ? (
          visibleQueue.length === 0 ? (
            <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
              Nenhum item {activeFilter === 'imprimindo' ? 'imprimindo no momento' : 'na fila de produção'}. Clique em <strong>🔴 Críticos</strong> ou <strong>+ Adicionar Peça à Fila</strong> para montar sua produção!
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>FT / Modelo</th>
                    <th style={{ textAlign: 'center' }}>Est. Atual</th>
                    <th style={{ textAlign: 'center' }}>Qtd a Produzir</th>
                    <th>Cor / Observação</th>
                    <th style={{ textAlign: 'center' }}>Tempo / Filamento</th>
                    <th style={{ textAlign: 'center' }}>Status</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleQueue.map((item) => {
                    const matched = rowsByKey.get(item.rowKey);
                    const { unitHours, unitGrams } = getUnitPrintMetrics(matched?.parentFt);
                    const qty = Number(item.qty || 1);
                    return (
                      <tr key={item.id}>
                        <td>
                          <div style={{ fontWeight: 800, fontSize: '0.85rem' }}>
                            <span style={{ color: '#7C3AED', marginRight: '6px' }}>{item.displayId}</span>
                            {item.nome}
                          </div>
                          {item.variacaoNome && (
                            <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                              Variação: <strong>{item.variacaoNome}</strong>
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 700 }}>
                          {matched ? `${matched.estoque} un` : '—'}
                        </td>
                        <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <button
                              type="button"
                              onClick={() => handleUpdateQueueItem(item.id, { qty: Math.max(1, qty - 1) })}
                              style={{ padding: '2px 7px', borderRadius: '5px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', cursor: 'pointer', fontWeight: 800 }}
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={1}
                              value={qty}
                              onChange={(e) =>
                                handleUpdateQueueItem(item.id, { qty: Math.max(1, parseInt(e.target.value, 10) || 1) })
                              }
                              style={{ width: '54px', textAlign: 'center', padding: '2px 4px', borderRadius: '5px', border: '1px solid var(--border-color)', fontWeight: 800 }}
                            />
                            <button
                              type="button"
                              onClick={() => handleUpdateQueueItem(item.id, { qty: qty + 1 })}
                              style={{ padding: '2px 7px', borderRadius: '5px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', cursor: 'pointer', fontWeight: 800 }}
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td>
                          <input
                            type="text"
                            placeholder="Cor / obs..."
                            value={item.note || ''}
                            onChange={(e) => handleUpdateQueueItem(item.id, { note: e.target.value })}
                            style={{
                              width: '100%',
                              minWidth: '140px',
                              padding: '4px 7px',
                              borderRadius: '6px',
                              border: '1px solid var(--border-color)',
                              background: 'var(--bg-secondary)',
                              fontSize: '0.78rem',
                            }}
                          />
                        </td>
                        <td style={{ textAlign: 'center', fontSize: '0.76rem', whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 700 }}>
                            <Clock size={12} style={{ verticalAlign: 'middle', marginRight: '3px' }} />
                            {formatHoursHM(qty * unitHours)}
                          </div>
                          <div style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>
                            <Layers size={11} style={{ verticalAlign: 'middle', marginRight: '3px' }} />
                            {formatGrams(qty * unitGrams)}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateQueueItem(item.id, {
                                status: item.status === 'imprimindo' ? 'aguardando' : 'imprimindo',
                              })
                            }
                            style={{
                              padding: '4px 10px',
                              borderRadius: '999px',
                              border: 'none',
                              background: item.status === 'imprimindo' ? '#2563EB' : '#F1F5F9',
                              color: item.status === 'imprimindo' ? '#fff' : '#475569',
                              fontWeight: 800,
                              fontSize: '0.74rem',
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                            }}
                            title="Clique para alternar entre Na Fila e Imprimindo"
                          >
                            {item.status === 'imprimindo' ? '⚙️ Imprimindo' : '⏳ Na Fila'}
                          </button>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: '6px' }}>
                            <button
                              type="button"
                              disabled={savingStock}
                              onClick={() => setCompletePrompt({ item, location: 'galpao', addToStock: true })}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '5px 9px',
                                borderRadius: '7px',
                                border: 'none',
                                background: '#059669',
                                color: '#fff',
                                fontWeight: 700,
                                fontSize: '0.74rem',
                                cursor: 'pointer',
                              }}
                            >
                              <CheckCircle2 size={13} /> Concluir
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveQueueItem(item.id)}
                              style={{
                                padding: '5px 7px',
                                borderRadius: '7px',
                                border: '1px solid #FCA5A5',
                                background: '#FEF2F2',
                                color: '#DC2626',
                                cursor: 'pointer',
                              }}
                              title="Remover da fila"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : isGeladeiraView ? (
          visibleGeladeira.length === 0 ? (
            <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.88rem' }}>
              ❄️ Nenhum produto na Geladeira no momento. Use o botão <strong>"❄️ Congelar Sazonais em Lote"</strong> acima (ou o botão <strong>❄️</strong> em qualquer produto) para hibernar itens fora de época!
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>FT / Produto Sazonal</th>
                    <th style={{ textAlign: 'center' }}>Temporada</th>
                    <th style={{ textAlign: 'center' }}>Data de Aviso / Retorno</th>
                    <th style={{ textAlign: 'center' }}>Est. Físico</th>
                    <th style={{ textAlign: 'center' }}>Site (aem3d.com.br)</th>
                    <th style={{ textAlign: 'right' }}>Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleGeladeira.map((f) => {
                    const isDue = isGeladeiraReturnDue(f.geladeira, 15);
                    return (
                      <tr key={f.id} style={isDue ? { background: 'rgba(254, 243, 199, 0.35)' } : {}}>
                        <td>
                          <div style={{ fontWeight: 800, fontSize: '0.85rem' }}>
                            <span style={{ color: '#0369A1', marginRight: '6px' }}>{f.id}</span>
                            {f.nome}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{ padding: '3px 9px', borderRadius: '999px', fontSize: '0.73rem', fontWeight: 800, background: '#E0F2FE', color: '#0369A1' }}>
                            ❄️ {f.geladeira?.label || 'Sazonal'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 700, fontSize: '0.8rem' }}>
                          <div>{formatGeladeiraReturnDate(f.geladeira?.dataRetorno)}</div>
                          {isDue && (
                            <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#B45309' }}>
                              🔔 Época chegando — confirmar!
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 800 }}>{f.estoque} un</td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{ fontSize: '0.73rem', fontWeight: 700, color: '#64748B' }}>
                            🚫 Oculto do site
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: '6px' }}>
                            {onOpenFreezeSingle && (
                              <button
                                type="button"
                                onClick={() => onOpenFreezeSingle(f)}
                                style={{ padding: '5px 8px', borderRadius: '7px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                                title="Alterar temporada ou data de retorno"
                              >
                                📅 Data
                              </button>
                            )}
                            {onConfirmThaw && (
                              <button
                                type="button"
                                onClick={() => onConfirmThaw([f.id])}
                                style={{ padding: '5px 10px', borderRadius: '7px', border: 'none', background: '#059669', color: '#fff', fontWeight: 800, fontSize: '0.74rem', cursor: 'pointer' }}
                              >
                                ☀️ Tirar da Geladeira
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : visibleForecast.length === 0 ? (
          <div style={{ padding: '2.5rem', textAlign: 'center', color: '#059669', fontWeight: 700, fontSize: '0.88rem' }}>
            ✅ Nenhum item nesta categoria para os próximos {horizonDays} dias!
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>FT / Modelo</th>
                  <th style={{ textAlign: 'center' }}>Vendas 30d</th>
                  <th style={{ textAlign: 'center' }}>Est. Físico</th>
                  <th style={{ textAlign: 'center' }}>Cobertura</th>
                  <th style={{ textAlign: 'center' }}>Produzir ({horizonDays}d)</th>
                  <th style={{ textAlign: 'center' }}>Tempo / Filamento</th>
                  <th style={{ textAlign: 'right' }}>Ação</th>
                </tr>
              </thead>
              <tbody>
                {visibleForecast.map((r) => (
                  <tr key={r.rowKey}>
                    <td>
                      <div style={{ fontWeight: 800, fontSize: '0.85rem' }}>
                        <span style={{ color: '#7C3AED', marginRight: '6px' }}>{r.displayId}</span>
                        {r.nome}
                      </div>
                      {(r.varNome || r.variacaoNome) && (
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                          Variação: <strong>{r.varNome || r.variacaoNome}</strong>
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ fontWeight: 800 }}>{r.vendas30d} un</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                        {r.dailyRate.toFixed(2)}/dia
                      </div>
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 800 }}>
                      <span style={{ color: r.estoque === 0 ? '#DC2626' : 'var(--text-primary)' }}>
                        {r.estoque} un
                      </span>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                        G:{r.estoqueGalpao} • C:{r.estoqueCasa}
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span
                        style={{
                          padding: '3px 8px',
                          borderRadius: '999px',
                          fontSize: '0.73rem',
                          fontWeight: 800,
                          background:
                            r.urgency === 'critico'
                              ? '#FEE2E2'
                              : r.urgency === 'atencao'
                              ? '#FEF3C7'
                              : '#DCFCE7',
                          color:
                            r.urgency === 'critico'
                              ? '#B91C1C'
                              : r.urgency === 'atencao'
                              ? '#B45309'
                              : '#15803D',
                        }}
                      >
                        {r.coverageDays === null
                          ? 'Sem giro'
                          : r.coverageDays >= 999
                          ? '30+ dias'
                          : `${r.coverageDays} dia(s)`}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.92rem', color: r.suggestedQty > 0 ? '#7C3AED' : '#059669' }}>
                        {r.suggestedQty > 0 ? `+${r.suggestedQty} un` : 'OK'}
                      </div>
                      {r.inQueueQty > 0 && (
                        <div style={{ fontSize: '0.69rem', color: '#2563EB', fontWeight: 700 }}>
                          🖨️ {r.inQueueQty} un já na fila
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: 'center', fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 700 }}>{formatHoursHM(r.suggestedHours)}</div>
                      <div style={{ color: 'var(--text-secondary)', fontSize: '0.71rem' }}>
                        {formatGrams(r.suggestedGrams)}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleSendToQueue(r, Math.max(1, r.suggestedQty || 2))}
                          style={{
                            padding: '5px 10px',
                            borderRadius: '7px',
                            border: 'none',
                            background: '#7C3AED',
                            color: '#fff',
                            fontWeight: 700,
                            fontSize: '0.74rem',
                            cursor: 'pointer',
                          }}
                        >
                          + Fila ({Math.max(1, r.suggestedQty || 2)} un)
                        </button>
                        {onOpenFreezeSingle && (
                          <button
                            type="button"
                            onClick={() => onOpenFreezeSingle(r.parentFt)}
                            title={`Colocar ${r.ftId} na Geladeira (sazonal fora de época — sai de Produção, Home e Site)`}
                            style={{
                              padding: '5px 8px',
                              borderRadius: '7px',
                              border: '1px solid #7DD3FC',
                              background: '#E0F2FE',
                              color: '#0369A1',
                              fontWeight: 800,
                              fontSize: '0.74rem',
                              cursor: 'pointer',
                            }}
                          >
                            ❄️
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL DE CONFIRMAÇÃO AO CONCLUIR PRODUÇÃO (+ SOMAR NO ESTOQUE) */}
      {completePrompt && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
          onClick={() => setCompletePrompt(null)}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: '420px', padding: '1.25rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: '1rem', fontWeight: 800 }}>
              ✅ Concluir Produção
            </h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: '12px' }}>
              <strong>{completePrompt.item.displayId}</strong> — {completePrompt.item.nome}
              {completePrompt.item.variacaoNome ? ` (${completePrompt.item.variacaoNome})` : ''}:{' '}
              <strong>+{completePrompt.item.qty} un</strong>
            </p>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', fontWeight: 700, marginBottom: '10px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={completePrompt.addToStock}
                onChange={(e) => setCompletePrompt((p) => ({ ...p, addToStock: e.target.checked }))}
              />
              Somar automaticamente no Estoque Físico
            </label>
            {completePrompt.addToStock && (
              <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
                {[
                  { id: 'galpao', label: '🏭 Galpão' },
                  { id: 'casa', label: '🏠 Casa' },
                ].map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => setCompletePrompt((p) => ({ ...p, location: loc.id }))}
                    style={{
                      flex: 1,
                      padding: '0.5rem',
                      borderRadius: '8px',
                      border: completePrompt.location === loc.id ? '2px solid #059669' : '1px solid var(--border-color)',
                      background: completePrompt.location === loc.id ? 'rgba(16, 185, 129, 0.12)' : 'var(--bg-secondary)',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                    }}
                  >
                    {loc.label}
                  </button>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setCompletePrompt(null)}
                style={{ padding: '0.5rem 0.9rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', fontWeight: 700, cursor: 'pointer' }}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingStock}
                onClick={handleConfirmComplete}
                style={{ padding: '0.5rem 1rem', borderRadius: '8px', border: 'none', background: '#059669', color: '#fff', fontWeight: 800, cursor: 'pointer' }}
              >
                {savingStock ? 'Salvando...' : '✅ Confirmar Conclusão'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
