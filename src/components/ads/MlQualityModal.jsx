import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { X, RefreshCw, ExternalLink, Award, Search, CheckCircle2, AlertTriangle, Sparkles } from 'lucide-react';

const fmtBRL = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function MlQualityModal({
  isOpen,
  onClose,
  data,
  loading,
  onRefresh,
}) {
  const [filter, setFilter] = useState('all'); // 'all' | 'free' | 'promo' | 'low' | 'pro'
  const [search, setSearch] = useState('');
  const [hideFlexOnly, setHideFlexOnly] = useState(true);

  const items = Array.isArray(data?.items) ? data.items : [];
  const summary = data?.summary || {
    total: 0,
    avgScore: 0,
    profissionais: 0,
    satisfatorias: 0,
    basicas: 0,
    withFreeFixes: 0,
    missingPromo: 0,
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (q) {
        const match =
          String(it.ml_item_id || '').toLowerCase().includes(q) ||
          String(it.ft_id || '').toLowerCase().includes(q) ||
          String(it.title || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      if (filter === 'free') return it.freeTechPendingCount > 0;
      if (filter === 'promo') return (it.pendingGoals || []).some((g) => g.key === 'UP_PROMOTIONS');
      if (filter === 'low') return typeof it.score === 'number' && it.score < 60;
      if (filter === 'pro') return typeof it.score === 'number' && it.score >= 80;
      return true;
    });
  }, [items, filter, search]);

  if (!isOpen) return null;

  const scoreColors = (score) => {
    if (typeof score !== 'number') return { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' };
    if (score >= 80) return { bg: '#ecfdf5', color: '#059669', border: '#6ee7b7' };
    if (score >= 60) return { bg: '#fffbeb', color: '#d97706', border: '#fcd34d' };
    return { bg: '#fef2f2', color: '#dc2626', border: '#fca5a5' };
  };

  const kindBadge = (kind) => {
    if (kind === 'free_tech') {
      return { label: '🆓 GRÁTIS / TÉCNICO', bg: 'rgba(16,185,129,0.14)', color: '#047857' };
    }
    if (kind === 'commercial') {
      return { label: '💰 COMERCIAL', bg: 'rgba(245,158,11,0.16)', color: '#b45309' };
    }
    return { label: '🚚 OPCIONAL (FLEX)', bg: 'rgba(100,116,139,0.14)', color: '#475569' };
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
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
          maxWidth: '1060px',
          maxHeight: '92vh',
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
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Award size={24} color="#7c3aed" />
            <div>
              <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 900 }}>
                🎯 Mapeador de Qualidade &amp; Ranking — Mercado Livre (0–100)
              </h3>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                Diagnóstico oficial da API do ML: cada pendência que o robô não faz sozinho vem com{' '}
                <strong>explicação clara + link direto</strong> para resolver em 1 clique!
                {data?.mappedAt && (
                  <> • Atualizado em {new Date(data.mappedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '0.48rem 0.9rem',
                borderRadius: '8px',
                border: 'none',
                background: 'linear-gradient(135deg, #7c3aed, #2563eb)',
                color: '#fff',
                fontWeight: 800,
                fontSize: '0.8rem',
                cursor: loading ? 'wait' : 'pointer',
              }}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
              {loading ? 'Consultando ML...' : '🔄 Mapear Agora no ML'}
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Corpo rolável */}
        <div style={{ padding: '1.1rem 1.25rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Resumo KPI */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '9px' }}>
            <div style={{ padding: '0.7rem 0.85rem', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-secondary)' }}>NOTA MÉDIA CONTA</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 900, color: summary.avgScore >= 80 ? '#059669' : summary.avgScore >= 60 ? '#d97706' : '#dc2626' }}>
                {summary.avgScore || '—'} <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>/ 100</span>
              </div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>{summary.total} anúncios mapeados</div>
            </div>

            <div style={{ padding: '0.7rem 0.85rem', borderRadius: '10px', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.3)' }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#047857' }}>🟢 PROFISSIONAIS (80+)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#059669' }}>{summary.profissionais}</div>
              <div style={{ fontSize: '0.68rem', color: '#047857' }}>Máxima entrega no ML</div>
            </div>

            <div style={{ padding: '0.7rem 0.85rem', borderRadius: '10px', background: 'rgba(245,158,11,0.09)', border: '1px solid rgba(245,158,11,0.35)' }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#b45309' }}>🟠 SATISFATÓRIAS (60–79)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#d97706' }}>{summary.satisfatorias}</div>
              <div style={{ fontSize: '0.68rem', color: '#b45309' }}>Perto de virar Profissional</div>
            </div>

            <div style={{ padding: '0.7rem 0.85rem', borderRadius: '10px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)' }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#b91c1c' }}>🔴 BÁSICAS (&lt; 60)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#dc2626' }}>{summary.basicas}</div>
              <div style={{ fontSize: '0.68rem', color: '#b91c1c' }}>Perdendo posição na busca</div>
            </div>

            <div style={{ padding: '0.7rem 0.85rem', borderRadius: '10px', background: 'rgba(124,58,237,0.08)', border: '1px solid rgba(124,58,237,0.3)' }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#6d28d9' }}>🆓 AJUSTES GRÁTIS</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#7c3aed' }}>{summary.withFreeFixes}</div>
              <div style={{ fontSize: '0.68rem', color: '#6d28d9' }}>Vídeo / Fotos / Ficha / Estoque</div>
            </div>

            <div style={{ padding: '0.7rem 0.85rem', borderRadius: '10px', background: 'rgba(37,99,235,0.08)', border: '1px solid rgba(37,99,235,0.3)' }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#1d4ed8' }}>🏷️ SEM PROMOÇÃO</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#2563eb' }}>{summary.missingPromo}</div>
              <div style={{ fontSize: '0.68rem', color: '#1d4ed8' }}>Oportunidade de visitas</div>
            </div>
          </div>

          {/* Filtros e Busca */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[
                { id: 'all', label: `Todos (${items.length})` },
                { id: 'free', label: `🆓 Ajustes Grátis (${summary.withFreeFixes})` },
                { id: 'promo', label: `🏷️ Sem Promoção (${summary.missingPromo})` },
                { id: 'low', label: `🔴 Nota < 60 (${summary.basicas})` },
                { id: 'pro', label: `🟢 Profissionais (${summary.profissionais})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  style={{
                    padding: '0.38rem 0.8rem',
                    borderRadius: '99px',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    border: filter === f.id ? '1.5px solid #7c3aed' : '1px solid var(--border-color)',
                    background: filter === f.id ? '#7c3aed' : 'var(--bg-secondary)',
                    color: filter === f.id ? '#fff' : 'var(--text-primary)',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <input type="checkbox" checked={hideFlexOnly} onChange={(e) => setHideFlexOnly(e.target.checked)} />
                Ocultar tarefa de Envios Flex (motoboy)
              </label>
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
                <input
                  type="text"
                  placeholder="Filtrar FT, MLB ou nome..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{
                    padding: '0.4rem 0.7rem 0.4rem 1.85rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-secondary)',
                    color: 'var(--text-primary)',
                    fontSize: '0.8rem',
                    width: '215px',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Lista de Anúncios Mapeados */}
          {loading && items.length === 0 ? (
            <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <RefreshCw size={28} className="spin" style={{ color: '#7c3aed', marginBottom: '8px' }} />
              <div style={{ fontWeight: 800 }}>Consultando a Qualidade &amp; Ranking oficial de todos os seus anúncios no Mercado Livre...</div>
              <div style={{ fontSize: '0.8rem', marginTop: '4px' }}>Isso leva cerca de 3 a 6 segundos.</div>
            </div>
          ) : filteredItems.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)', background: 'var(--bg-secondary)', borderRadius: '12px' }}>
              {items.length === 0 ? (
                <>
                  <Sparkles size={26} style={{ color: '#7c3aed', marginBottom: '6px' }} />
                  <div style={{ fontWeight: 800, color: 'var(--text-primary)' }}>Nenhum mapeamento feito ainda</div>
                  <div style={{ fontSize: '0.82rem', marginTop: '4px' }}>Clique em <strong>"🔄 Mapear Agora no ML"</strong> acima para puxar o score 0–100 de todos os seus anúncios!</div>
                </>
              ) : (
                'Nenhum anúncio encontrado nesse filtro.'
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {filteredItems.map((it) => {
                const sc = scoreColors(it.score);
                const visibleGoals = (it.pendingGoals || []).filter(
                  (g) => !(hideFlexOnly && g.key === 'UP_ME_FLEX_ITEM_OPTIN')
                );
                const activePrice = it.price_promo > 0 ? it.price_promo : it.price;

                return (
                  <div
                    key={it.ml_item_id}
                    style={{
                      padding: '0.95rem 1rem',
                      borderRadius: '12px',
                      background: 'var(--bg-secondary)',
                      border: `1.5px solid ${it.freeTechPendingCount > 0 ? 'rgba(124,58,237,0.4)' : 'var(--border-color)'}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    {/* Linha superior do anúncio */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 360px', minWidth: 0 }}>
                        {it.thumbnail_url ? (
                          <img
                            src={it.thumbnail_url}
                            alt=""
                            style={{ width: '50px', height: '50px', borderRadius: '9px', objectFit: 'cover', background: '#fff', border: '1px solid var(--border-color)', flexShrink: 0 }}
                          />
                        ) : (
                          <div style={{ width: '50px', height: '50px', borderRadius: '9px', background: 'var(--bg-primary)', flexShrink: 0 }} />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            {it.ft_id && (
                              <span style={{ fontSize: '0.7rem', fontWeight: 900, padding: '2px 7px', borderRadius: '6px', background: '#7c3aed', color: '#fff' }}>
                                {String(it.ft_id).split('__var__')[0]}
                              </span>
                            )}
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                              {it.ml_item_id}
                            </span>
                            <a
                              href={it.permalink}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ fontSize: '0.72rem', fontWeight: 700, color: '#2563eb', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                            >
                              Ver anúncio <ExternalLink size={11} />
                            </a>
                            <Link
                              to={`/gerador-anuncios?mode=edit${it.ft_id ? `&ft=${encodeURIComponent(String(it.ft_id).split('__var__')[0])}` : ''}&ml=${encodeURIComponent(it.ml_item_id || '')}`}
                              onClick={onClose}
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: '999px',
                                background: 'rgba(16,185,129,0.14)',
                                border: '1px solid rgba(16,185,129,0.4)',
                                color: '#047857',
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                              }}
                              title="Editar fotos com IA, foto de medidas e descrição deste anúncio ao vivo"
                            >
                              ✏️ Editar Fotos/Anúncio
                            </Link>
                          </div>
                          <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--text-primary)', marginTop: '2px' }}>
                            {it.title}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                            <span>Preço: <strong>{fmtBRL(activePrice)}</strong></span>
                            <span>Estoque ML: <strong>{it.stock_ml} un</strong></span>
                            {typeof it.productScore === 'number' && (
                              <span>Dados do produto: <strong style={{ color: it.productScore >= 100 ? '#059669' : '#d97706' }}>{it.productScore}/100</strong></span>
                            )}
                            {typeof it.conditionsScore === 'number' && (
                              <span>Condições venda: <strong>{it.conditionsScore}/100</strong></span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Velocímetro / Badge da Nota */}
                      <div
                        style={{
                          padding: '0.45rem 0.85rem',
                          borderRadius: '10px',
                          background: sc.bg,
                          border: `1.5px solid ${sc.border}`,
                          color: sc.color,
                          textAlign: 'center',
                          minWidth: '115px',
                        }}
                      >
                        <div style={{ fontSize: '1.35rem', fontWeight: 900, lineHeight: 1.05 }}>
                          {typeof it.score === 'number' ? it.score : '—'}
                          <span style={{ fontSize: '0.7rem', fontWeight: 700 }}>/100</span>
                        </div>
                        <div style={{ fontSize: '0.72rem', fontWeight: 800 }}>{it.levelWording}</div>
                      </div>
                    </div>

                    {/* Lista de Objetivos Pendentes com Explicação + Link Direto */}
                    {visibleGoals.length === 0 ? (
                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#059669', display: 'flex', alignItems: 'center', gap: '5px', padding: '6px 10px', borderRadius: '8px', background: 'rgba(16,185,129,0.09)' }}>
                        <CheckCircle2 size={15} /> Tudo excelente neste anúncio! (Nenhum ajuste pendente fora Envios Flex.)
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {visibleGoals.map((g, gi) => {
                          const kb = kindBadge(g.kind);
                          return (
                            <div
                              key={`${it.ml_item_id}_${g.key}_${gi}`}
                              style={{
                                padding: '0.65rem 0.8rem',
                                borderRadius: '9px',
                                background: 'var(--bg-primary)',
                                border: '1px solid var(--border-color)',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '10px',
                                flexWrap: 'wrap',
                              }}
                            >
                              <div style={{ flex: '1 1 360px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  <span style={{ fontSize: '0.66rem', fontWeight: 900, padding: '2px 7px', borderRadius: '99px', background: kb.bg, color: kb.color }}>
                                    {kb.label}
                                  </span>
                                  <strong style={{ fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                                    {g.title}
                                  </strong>
                                </div>
                                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '3px', lineHeight: 1.4 }}>
                                  💡 {g.explanation}
                                </div>
                              </div>

                              {g.actionUrl && (
                                <a
                                  href={g.actionUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    padding: '0.42rem 0.85rem',
                                    borderRadius: '8px',
                                    border: 'none',
                                    background: g.kind === 'free_tech' ? '#7c3aed' : '#2563eb',
                                    color: '#fff',
                                    fontWeight: 800,
                                    fontSize: '0.76rem',
                                    textDecoration: 'none',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {g.actionLabel || 'Abrir no ML'} <ExternalLink size={12} />
                                </a>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
