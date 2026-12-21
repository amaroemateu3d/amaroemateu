import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Radar, Target, FlaskConical, FileSpreadsheet, Sparkles, Search,
  TrendingUp, ShieldCheck, ShieldAlert, AlertTriangle, Rocket, CheckCircle2,
  Cpu, Calendar, Save, Trash2, Upload, Download, ExternalLink, RefreshCw,
  CheckSquare, Square, SlidersHorizontal, ArrowUpRight, Gem, Layers
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { useAuth } from '../contexts/AuthContext';
import { getValidMlToken } from '../services/mercadolivre';
import {
  getCustoFisicoUnitario,
  getUnitProductionTime,
  parseNumber,
  parseTime,
  formatTime,
} from '../utils/financeCalculators';
import {
  LICENSE_OPTIONS,
  LICENSE_MAP,
  DEFAULT_12M_PLAN,
  WEEKLY_CHECKLIST_ITEMS,
  detectTrademarkRisk,
  inferDefaultLicense,
  getIsoWeekKey,
  getUpcomingSeasonalEvents,
  parseAvantProCsv,
  calcQuick3dReturn,
  buildBiweeklyPeriods,
  getDefaultBiweeklyKey,
  INITIAL_JAN_Q1_PLAN,
  PARTNER_BLOCKS,
  PARTNER_MAP,
  normalizeOwnerKey,
} from '../utils/radarHelpers';

const DEFAULT_EMPRESA_ID = 'a0d8e8fc-66de-4e31-8c4d-eb4044c3c3a9';

const fmtBRL = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const ML_TREND_CATEGORIES = [
  { id: '', label: '🔥 Geral Brasil' },
  { id: 'MLB1574', label: '🏠 Casa & Decoração' },
  { id: 'MLB1132', label: '🎲 Brinquedos & Hobbies' },
  { id: 'MLB1246', label: '💄 Beleza & Organização' },
  { id: 'MLB1276', label: '🎾 Esportes & Fitness' },
  { id: 'MLB1648', label: '💻 Escritório & Informática' },
];

const DEFAULT_CONFIG = {
  planoMesAtual: 1, // 1..12
  metaMesAtualOverride: 0, // 0 = usa meta do planoMesAtual
  printersCount: 2,
  hoursPerDayPerPrinter: 20.4,
  impostoSimplesPerc: 4.5,
  tiktokManualByMonth: {}, // { '2026-12': 0 }
  weeklyChecklist: {}, // { '2026-W51': { validar_produtos: true, ... } }
  customPlanMetas: {}, // { '1': 5000, ... }
  biweeklyPlans: { '2027-01-Q1': INITIAL_JAN_Q1_PLAN }, // { '2027-01-Q1': { diagnostico, recalibracao, missions } }
  missionStatus: {}, // { '2027-01-Q1_m1': { done: true, note: '' } }
};

function parseFlexibleHours(val) {
  const s = String(val || '').trim();
  if (!s) return 0;
  if (s.includes(':')) return parseTime(s);
  return parseNumber(s);
}

export default function RadarMetas() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const empresaId = profile?.empresa_id || DEFAULT_EMPRESA_ID;

  const [activeTab, setActiveTab] = useState('plano'); // 'plano' | 'ferramentas'
  const [toolTab, setToolTab] = useState('validador'); // 'validador' | 'radar' | 'avantpro' | 'metas'
  const [selectedPeriodKey, setSelectedPeriodKey] = useState(() => getDefaultBiweeklyKey(new Date(), 2027));
  const [partnerFilter, setPartnerFilter] = useState('all'); // 'all' | 'daniel' | 'cintia' | 'bruno'
  const [addingForPartner, setAddingForPartner] = useState(''); // '' | 'daniel' | 'cintia' | 'bruno'
  const [newMissionDraft, setNewMissionDraft] = useState({ title: '', detail: '', estimatedTime: '30 min' });
  const [sprintNoteInput, setSprintNoteInput] = useState('');
  const [generatingSprint, setGeneratingSprint] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [toast, setToast] = useState('');

  // Dados reais carregados do Supabase
  const [ftsList, setFtsList] = useState([]);
  const [listingsList, setListingsList] = useState([]);
  const [ordersSynced, setOrdersSynced] = useState([]);
  const [siteOrders, setSiteOrders] = useState([]);
  const [siteOverrides, setSiteOverrides] = useState({});
  const [savedOpps, setSavedOpps] = useState([]);
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [config, setConfig] = useState(DEFAULT_CONFIG);

  // Filtros da Fila Prioritária (Aba 1)
  const [queueFilter, setQueueFilter] = useState('ready'); // 'ready' | 'ip_alert' | 'champions' | 'slow' | 'physical' | 'all'
  const [queueSearch, setQueueSearch] = useState('');
  const [updatingFtId, setUpdatingFtId] = useState('');

  // Aba 2 — Radar ML & IA Caçadora
  const [trendCat, setTrendCat] = useState('');
  const [loadingTrends, setLoadingTrends] = useState(false);
  const [mlTrends, setMlTrends] = useState([]);
  const [presets3d, setPresets3d] = useState([]);
  const [radarQuery, setRadarQuery] = useState('');
  const [radarLoading, setRadarLoading] = useState(false);
  const [radarResult, setRadarResult] = useState(null);
  const [aiMode, setAiMode] = useState('hibrido_acrilico');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiIdeas, setAiIdeas] = useState([]);

  // Aba 3 — Validador Pré-Impressão
  const [valForm, setValForm] = useState({
    nome: '',
    queryMl: '',
    licenseStatus: 'licenciado_stlflix',
    pesoGramas: '65',
    tempoStr: '02:30',
    qtdMesa: '1',
    custoAcessorios: '0',
    precoManual: '',
    notas: '',
  });
  const [valLoading, setValLoading] = useState(false);
  const [valResult, setValResult] = useState(null);
  const [creatingFtFromOpp, setCreatingFtFromOpp] = useState(false);

  // Aba 4 — Importador AvantPro (CSV)
  const [csvRaw, setCsvRaw] = useState('');
  const [csvRows, setCsvRows] = useState([]);
  const [csvDefaultPeso, setCsvDefaultPeso] = useState('60');
  const [csvDefaultTempo, setCsvDefaultTempo] = useState('2.0');
  const [csvDefaultAcessorio, setCsvDefaultAcessorio] = useState('0');
  const [csvOnlySafe, setCsvOnlySafe] = useState(true);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const currentWeekKey = getIsoWeekKey(now);
  const seasonalEvents = useMemo(() => getUpcomingSeasonalEvents(now), []);

  // Carregamento inicial completo do Supabase
  const loadData = async () => {
    setLoading(true);
    try {
      const since90 = new Date(Date.now() - 90 * 86400000).toISOString();
      const [ftsRes, listRes, ordRes, siteOrdRes, ovRes, defRes, oppRes] = await Promise.all([
        supabase
          .from('fichas_tecnicas')
          .select('id, name, cost, estoque, data')
          .eq('empresa_id', empresaId)
          .order('id', { ascending: true }),
        supabase
          .from('marketplace_listings')
          .select('platform, ml_item_id, ft_id, status, price, price_promo, logistic_type, variations')
          .eq('empresa_id', empresaId),
        supabase
          .from('marketplace_orders_synced')
          .select('platform, order_id, month, ft_id, quantity, unit_price, status, order_date')
          .eq('empresa_id', empresaId)
          .gte('order_date', since90),
        supabase
          .from('loja_pedidos')
          .select('id, status, mp_status, total, subtotal, itens, created_at')
          .eq('empresa_id', empresaId)
          .gte('created_at', since90),
        supabase
          .from('ecommerce_overrides')
          .select('ft_id, settings')
          .eq('channel_id', 'site'),
        supabase
          .from('ecommerce_channel_defaults')
          .select('channel_id, settings'),
        supabase
          .from('radar_oportunidades')
          .select('*')
          .eq('empresa_id', empresaId)
          .order('created_at', { ascending: false })
          .limit(80),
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
          cost: parseNumber(row.cost),
          estoque: est,
          data: d,
        };
      });
      setFtsList(fts.sort((a, b) => (a.id || '').localeCompare(b.id || '', undefined, { numeric: true })));
      setListingsList(listRes.data || []);
      setOrdersSynced(ordRes.data || []);
      setSiteOrders(siteOrdRes.data || []);
      setSavedOpps(oppRes.data || []);

      const sOv = {};
      (ovRes.data || []).forEach((o) => {
        sOv[o.ft_id] = o.settings || {};
      });
      setSiteOverrides(sOv);

      (defRes.data || []).forEach((d) => {
        if (d.channel_id === 'marketing_config') {
          setGeminiApiKey(String(d.settings?.geminiApiKey || '').trim());
        }
        if (d.channel_id === 'radar_metas_config' && d.settings) {
          const savedPlans = { ...(d.settings.biweeklyPlans || {}) };
          // Atualiza automaticamente o plano inicial v1 (5 missões) para o novo v2 (3 blocos por sócio)
          const janPlan = savedPlans['2027-01-Q1'];
          if (!janPlan || (janPlan.source === 'inicial' && (!janPlan.version || janPlan.version < 2))) {
            savedPlans['2027-01-Q1'] = INITIAL_JAN_Q1_PLAN;
          }
          setConfig((prev) => ({
            ...prev,
            ...d.settings,
            tiktokManualByMonth: d.settings.tiktokManualByMonth || {},
            weeklyChecklist: d.settings.weeklyChecklist || {},
            customPlanMetas: d.settings.customPlanMetas || {},
            biweeklyPlans: savedPlans,
            missionStatus: d.settings.missionStatus || {},
          }));
        }
      });
    } catch (err) {
      console.error('[RadarMetas] Erro ao carregar:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [empresaId]);

  // Salva configuração do painel de metas no Supabase
  const persistConfig = async (nextConfig, silent = false) => {
    setConfig(nextConfig);
    setSavingConfig(true);
    try {
      const { error } = await supabase
        .from('ecommerce_channel_defaults')
        .upsert(
          {
            channel_id: 'radar_metas_config',
            empresa_id: empresaId,
            nome: 'Radar & Metas E-commerce',
            settings: nextConfig,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'channel_id' }
        );
      if (error) throw error;
      if (!silent) showToast('✅ Configurações salvas no sistema!');
    } catch (err) {
      console.error('[RadarMetas] Erro ao salvar config:', err);
      if (!silent) alert('Erro ao salvar configurações: ' + (err?.message || err));
    } finally {
      setSavingConfig(false);
    }
  };

  // Salva Selo de Licença diretamente em fichas_tecnicas.data.licencaStatus
  const handleUpdateFtLicense = async (ftObj, newLicense) => {
    setUpdatingFtId(ftObj.id);
    try {
      const nextData = {
        ...(ftObj.data || {}),
        licencaStatus: newLicense,
      };
      const { error } = await supabase
        .from('fichas_tecnicas')
        .update({ data: nextData, updated_at: new Date().toISOString() })
        .eq('id', ftObj.id)
        .eq('empresa_id', empresaId);
      if (error) throw error;

      setFtsList((prev) =>
        prev.map((f) => (f.id === ftObj.id ? { ...f, data: nextData } : f))
      );
      showToast(`🏷️ ${ftObj.id} classificada como ${LICENSE_MAP[newLicense]?.shortLabel || newLicense}`);
    } catch (err) {
      alert('Erro ao atualizar licença: ' + (err?.message || err));
    } finally {
      setUpdatingFtId('');
    }
  };

  // Presença nos canais online por FT
  const channelByFt = useMemo(() => {
    const map = {};
    const ensure = (id) => {
      if (!map[id]) map[id] = { ml: false, shopee: false, site: false, full: false, livePrice: 0 };
      return map[id];
    };
    Object.entries(siteOverrides).forEach(([ftId, st]) => {
      if (st?.cadastrado) ensure(ftId).site = true;
    });
    listingsList.forEach((l) => {
      if (l.status !== 'active' && l.status !== 'NORMAL') return;
      const plat = l.platform === 'shopee' ? 'shopee' : 'ml';
      const pVal = Number(l.price_promo || l.price || 0);
      const base = String(l.ft_id || '').split('__var__')[0].trim();
      if (base) {
        const entry = ensure(base);
        entry[plat] = true;
        if (l.logistic_type === 'fulfillment') entry.full = true;
        if (pVal > 0 && !entry.livePrice) entry.livePrice = pVal;
      }
      if (Array.isArray(l.variations)) {
        l.variations.forEach((v) => {
          const vf = String(v?.ft_id || '').split('__var__')[0].trim();
          if (vf) {
            const entry = ensure(vf);
            entry[plat] = true;
            if (l.logistic_type === 'fulfillment') entry.full = true;
            if (pVal > 0 && !entry.livePrice) entry.livePrice = pVal;
          }
        });
      }
    });
    return map;
  }, [listingsList, siteOverrides]);

  // Métricas de E-commerce do Mês Atual + 30 dias (SOMENTE E-commerce: ML + Shopee + Site + TikTok)
  const ecommerceMetrics = useMemo(() => {
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const last30Start = new Date(Date.now() - 30 * 86400000);

    let mlMonth = 0;
    let shopeeMonth = 0;
    let tiktokSyncedMonth = 0;
    let siteMonth = 0;
    let ordersCountMonth = 0;

    const sales90ByFt = {}; // { 'FT-16': { qty: 39, rev: 1200 } }
    const sales30ByFt = {};

    const seenOrderIds = new Set();

    ordersSynced.forEach((o) => {
      if (o.status === 'cancelled' || o.status === 'canceled') return;
      const qty = Math.max(1, parseNumber(o.quantity));
      const rev = qty * parseNumber(o.unit_price);
      const dt = o.order_date ? new Date(o.order_date) : null;
      const ftBase = String(o.ft_id || '').split('__var__')[0].trim();

      if (ftBase) {
        if (!sales90ByFt[ftBase]) sales90ByFt[ftBase] = { qty: 0, rev: 0 };
        sales90ByFt[ftBase].qty += qty;
        sales90ByFt[ftBase].rev += rev;
      }

      if (dt && dt >= last30Start && ftBase) {
        sales30ByFt[ftBase] = (sales30ByFt[ftBase] || 0) + qty;
      }

      if (o.month === currentMonthKey || (dt && dt >= startOfMonth)) {
        if (o.platform === 'shopee') shopeeMonth += rev;
        else if (o.platform === 'tiktok') tiktokSyncedMonth += rev;
        else mlMonth += rev;
        const oid = `${o.platform}_${o.order_id}`;
        if (!seenOrderIds.has(oid)) {
          seenOrderIds.add(oid);
          ordersCountMonth++;
        }
      }
    });

    siteOrders.forEach((p) => {
      const paid = ['pago', 'enviado', 'entregue', 'concluido'].includes(String(p.status || '').toLowerCase()) ||
        String(p.mp_status || '').toLowerCase() === 'approved';
      if (!paid) return;
      const dt = p.created_at ? new Date(p.created_at) : null;
      const val = parseNumber(p.subtotal || p.total);
      if (dt && dt >= startOfMonth) {
        siteMonth += val;
        ordersCountMonth++;
      }
      if (Array.isArray(p.itens)) {
        p.itens.forEach((it) => {
          const ftBase = String(it.ft_id || it.id || '').split('__var__')[0].trim();
          const q = Math.max(1, parseNumber(it.quantidade || it.qty || 1));
          if (ftBase) {
            if (!sales90ByFt[ftBase]) sales90ByFt[ftBase] = { qty: 0, rev: 0 };
            sales90ByFt[ftBase].qty += q;
            sales90ByFt[ftBase].rev += q * parseNumber(it.preco || it.unit_price || 0);
            if (dt && dt >= last30Start) {
              sales30ByFt[ftBase] = (sales30ByFt[ftBase] || 0) + q;
            }
          }
        });
      }
    });

    const tiktokManual = parseNumber(config.tiktokManualByMonth?.[currentMonthKey] || 0);
    const tiktokMonth = tiktokSyncedMonth + tiktokManual;
    const totalMonth = mlMonth + shopeeMonth + siteMonth + tiktokMonth;

    const planRow = DEFAULT_12M_PLAN.find((r) => r.mes === Number(config.planoMesAtual || 1)) || DEFAULT_12M_PLAN[0];
    const customMeta = parseNumber(config.customPlanMetas?.[String(planRow.mes)]);
    const targetMonth = parseNumber(config.metaMesAtualOverride) > 0
      ? parseNumber(config.metaMesAtualOverride)
      : (customMeta > 0 ? customMeta : planRow.meta);

    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const dayOfMonth = Math.max(1, now.getDate());
    const daysRemaining = Math.max(1, daysInMonth - dayOfMonth + 1);
    const projectedMonth = (totalMonth / dayOfMonth) * daysInMonth;
    const remainingToGoal = Math.max(0, targetMonth - totalMonth);
    const dailyNeeded = remainingToGoal / daysRemaining;
    const pctGoal = targetMonth > 0 ? Math.min(100, (totalMonth / targetMonth) * 100) : 0;

    // Horas de impressora consumidas nos últimos 30 dias (somente vendas online)
    const ftMap = Object.fromEntries(ftsList.map((f) => [f.id, f]));
    let usedPrintHours30d = 0;
    Object.entries(sales30ByFt).forEach(([ftId, qty]) => {
      const f = ftMap[ftId];
      if (!f) return;
      const unitH = getUnitProductionTime(f.data || {});
      usedPrintHours30d += (unitH > 0 ? unitH : 1.5) * qty;
    });

    const printersCount = Math.max(1, parseInt(config.printersCount, 10) || 2);
    const usefulHoursPerPrinter = Math.max(4, parseNumber(config.hoursPerDayPerPrinter) || 20.4) * 28;
    const totalCapacityHours = printersCount * usefulHoursPerPrinter;
    const capacityPct = totalCapacityHours > 0 ? (usedPrintHours30d / totalCapacityHours) * 100 : 0;

    return {
      mlMonth,
      shopeeMonth,
      siteMonth,
      tiktokMonth,
      totalMonth,
      ordersCountMonth,
      planRow,
      targetMonth,
      projectedMonth,
      remainingToGoal,
      dailyNeeded,
      pctGoal,
      daysRemaining,
      usedPrintHours30d,
      totalCapacityHours,
      capacityPct,
      sales90ByFt,
    };
  }, [ordersSynced, siteOrders, ftsList, config, currentMonthKey]);

  // Enriquecimento das FTs p/ Fila Prioritária Enxuta
  const enrichedFts = useMemo(() => {
    const imposto = parseNumber(config.impostoSimplesPerc) || 4.5;
    const taxaMl = 16.5;

    return ftsList.map((ft) => {
      const d = ft.data || {};
      const ch = channelByFt[ft.id] || { ml: false, shopee: false, site: false, full: false, livePrice: 0 };
      const isOnlineMkt = ch.ml || ch.shopee;
      const unitHours = getUnitProductionTime(d);
      const custoFisico = getCustoFisicoUnitario(d) || ft.cost || 0;
      const sales90 = ecommerceMetrics.sales90ByFt[ft.id] || { qty: 0, rev: 0 };

      // Preço saudável (30% margem com Simples + ML 16.5% + R$ 6.50 fixa + R$ 2 embalagem)
      const denom = 1 - (imposto + taxaMl + 30) / 100;
      let precoSaudavel = denom > 0.1 ? (custoFisico + 2 + 6.5) / denom : custoFisico * 2.5;
      if (precoSaudavel >= 79) {
        precoSaudavel = (custoFisico + 2 + 18.5) / denom;
      }
      const precoRef = ch.livePrice > 0 ? ch.livePrice : precoSaudavel;
      const taxaFixa = precoRef >= 79 ? 18.5 : 6.5;
      const lucroEst = precoRef - (custoFisico + 2 + taxaFixa + precoRef * ((imposto + taxaMl) / 100));
      const margemEst = precoRef > 0 ? (lucroEst / precoRef) * 100 : 0;
      const lucroHora = unitHours > 0 ? lucroEst / unitHours : 0;

      const ipRisk = detectTrademarkRisk(ft.name);
      const licencaStatus = inferDefaultLicense(ft.name, d.licencaStatus);
      const licMeta = LICENSE_MAP[licencaStatus] || LICENSE_MAP.makerworld_validar;

      return {
        ...ft,
        ch,
        isOnlineMkt,
        unitHours,
        custoFisico,
        precoSaudavel: Number(precoSaudavel.toFixed(2)),
        precoRef: Number(precoRef.toFixed(2)),
        lucroEst: Number(lucroEst.toFixed(2)),
        margemEst: Number(margemEst.toFixed(1)),
        lucroHora: Number(lucroHora.toFixed(2)),
        sales90Qty: sales90.qty,
        sales90Rev: sales90.rev,
        ipRisk,
        licencaStatus,
        licMeta,
      };
    });
  }, [ftsList, channelByFt, ecommerceMetrics.sales90ByFt, config.impostoSimplesPerc]);

  const queueCounts = useMemo(() => {
    let activeMkt = 0;
    let ready = 0;
    let ipAlert = 0;
    let champions = 0;
    let slow = 0;
    let physical = 0;

    enrichedFts.forEach((f) => {
      if (f.isOnlineMkt) activeMkt++;
      if (!f.isOnlineMkt && f.licencaStatus !== 'marca_bloqueada' && f.licencaStatus !== 'somente_loja_fisica' && f.lucroHora >= 3.0) {
        ready++;
      }
      if (f.licencaStatus === 'marca_bloqueada' || f.ipRisk.level !== 'none' || (f.isOnlineMkt && f.licencaStatus === 'makerworld_validar')) {
        ipAlert++;
      }
      if (f.isOnlineMkt && (f.sales90Qty > 0 || f.lucroHora >= 3.5)) champions++;
      if (f.unitHours > 0 && f.lucroHora < 2.5 && f.licencaStatus !== 'marca_bloqueada') slow++;
      if (f.licencaStatus === 'somente_loja_fisica') physical++;
    });

    return { activeMkt, ready, ipAlert, champions, slow, physical, total: enrichedFts.length };
  }, [enrichedFts]);

  const filteredQueue = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    let list = enrichedFts.filter((f) => {
      if (q && !f.id.toLowerCase().includes(q) && !f.name.toLowerCase().includes(q)) return false;
      if (queueFilter === 'ready') {
        return !f.isOnlineMkt && f.licencaStatus !== 'marca_bloqueada' && f.licencaStatus !== 'somente_loja_fisica' && f.lucroHora >= 3.0;
      }
      if (queueFilter === 'ip_alert') {
        return f.licencaStatus === 'marca_bloqueada' || f.ipRisk.level !== 'none' || (f.isOnlineMkt && f.licencaStatus === 'makerworld_validar');
      }
      if (queueFilter === 'champions') {
        return f.isOnlineMkt;
      }
      if (queueFilter === 'slow') {
        return f.unitHours > 0 && f.lucroHora < 2.5 && f.licencaStatus !== 'marca_bloqueada';
      }
      if (queueFilter === 'physical') {
        return f.licencaStatus === 'somente_loja_fisica';
      }
      return true;
    });

    // Ordenação inteligente por aba
    if (queueFilter === 'ready') {
      list = [...list].sort((a, b) => {
        const aSafe = a.licMeta.safe ? 1 : 0;
        const bSafe = b.licMeta.safe ? 1 : 0;
        if (bSafe !== aSafe) return bSafe - aSafe;
        if ((b.estoque > 0 ? 1 : 0) !== (a.estoque > 0 ? 1 : 0)) return (b.estoque > 0 ? 1 : 0) - (a.estoque > 0 ? 1 : 0);
        return b.lucroHora - a.lucroHora;
      });
    } else if (queueFilter === 'champions') {
      list = [...list].sort((a, b) => (b.sales90Qty - a.sales90Qty) || (b.lucroHora - a.lucroHora));
    } else if (queueFilter === 'slow') {
      list = [...list].sort((a, b) => a.lucroHora - b.lucroHora);
    } else {
      list = [...list].sort((a, b) => b.lucroHora - a.lucroHora);
    }
    return list;
  }, [enrichedFts, queueFilter, queueSearch]);

  // ===========================================================================
  // AÇÕES ABA 2 — RADAR ML + IA CAÇADORA
  // ===========================================================================
  const handleLoadTrends = async (catId = trendCat) => {
    setLoadingTrends(true);
    try {
      let accessToken = '';
      try {
        const tk = await getValidMlToken();
        accessToken = tk?.access_token || '';
      } catch {
        accessToken = '';
      }
      const r = await fetch('/api/product-radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ml_trends', accessToken, categoryId: catId }),
      });
      const data = await r.json();
      if (data.ok) {
        setMlTrends(data.trends || []);
        setPresets3d(data.presets3d || []);
      }
    } catch (err) {
      console.error('[Radar] Erro trends:', err);
    } finally {
      setLoadingTrends(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'ferramentas' && toolTab === 'radar' && presets3d.length === 0 && !loadingTrends) {
      handleLoadTrends('');
    }
  }, [activeTab, toolTab]);

  const handleAnalyzeRadarQuery = async (customTerm = null, extraParams = {}) => {
    const term = String(customTerm ?? radarQuery).trim();
    if (!term) return alert('Digite um produto ou clique em uma tendência para analisar.');
    setRadarQuery(term);
    setRadarLoading(true);
    try {
      let accessToken = '';
      try {
        const tk = await getValidMlToken();
        accessToken = tk?.access_token || '';
      } catch {
        accessToken = '';
      }
      const r = await fetch('/api/product-radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ml_search_analyze',
          query: term,
          accessToken,
          pesoGramas: extraParams.pesoGramas || 65,
          tempoHoras: extraParams.tempoHoras || 2.2,
          custoAcessorios: extraParams.custoAcessorios || 0,
          impostoPerc: parseNumber(config.impostoSimplesPerc) || 4.5,
          licenseStatus: extraParams.licenseStatus || inferDefaultLicense(term),
          geminiApiKey,
        }),
      });
      const data = await r.json();
      if (!data.ok) throw new Error(data.error || 'Erro ao analisar mercado.');
      setRadarResult(data);
    } catch (err) {
      alert(err?.message || String(err));
    } finally {
      setRadarLoading(false);
    }
  };

  const handleGenerateAiWinners = async (modeArg = aiMode) => {
    setAiMode(modeArg);
    setAiLoading(true);
    try {
      const topChamps = enrichedFts
        .filter((f) => f.sales90Qty > 0)
        .sort((a, b) => b.sales90Qty - a.sales90Qty)
        .slice(0, 8)
        .map((f) => f.name);

      const nextSeason = seasonalEvents[0] ? `${seasonalEvents[0].name} (${seasonalEvents[0].dateLabel})` : '';
      const r = await fetch('/api/product-radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ai_suggest_winners',
          mode: modeArg,
          mesAlvo: nextSeason,
          topChampions: topChamps,
          geminiApiKey,
        }),
      });
      const data = await r.json();
      if (!data.ok) throw new Error(data.error || 'Erro na IA.');
      setAiIdeas(data.ideas || []);
    } catch (err) {
      alert(err?.message || String(err));
    } finally {
      setAiLoading(false);
    }
  };

  // ===========================================================================
  // AÇÕES ABA 3 — VALIDADOR PRÉ-IMPRESSÃO + SALVAR + CRIAR FT
  // ===========================================================================
  const handleRunValidator = async (e) => {
    if (e) e.preventDefault();
    if (!valForm.nome.trim()) return alert('Informe o nome do produto para validar.');
    setValLoading(true);
    try {
      let accessToken = '';
      try {
        const tk = await getValidMlToken();
        accessToken = tk?.access_token || '';
      } catch {
        accessToken = '';
      }
      const tempoH = parseFlexibleHours(valForm.tempoStr) || 2;
      const r = await fetch('/api/product-radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ml_search_analyze',
          query: valForm.queryMl.trim() || valForm.nome.trim(),
          accessToken,
          pesoGramas: parseNumber(valForm.pesoGramas) || 60,
          tempoHoras: tempoH,
          qtdMesa: Math.max(1, parseInt(valForm.qtdMesa, 10) || 1),
          custoAcessorios: parseNumber(valForm.custoAcessorios) || 0,
          impostoPerc: parseNumber(config.impostoSimplesPerc) || 4.5,
          licenseStatus: valForm.licenseStatus,
          precoManualMercado: parseNumber(valForm.precoManual) || 0,
          geminiApiKey,
        }),
      });
      const data = await r.json();
      if (!data.ok) throw new Error(data.error || 'Erro ao validar produto.');
      setValResult(data);
    } catch (err) {
      alert(err?.message || String(err));
    } finally {
      setValLoading(false);
    }
  };

  const handleSaveOpportunity = async (payload) => {
    try {
      const row = {
        empresa_id: empresaId,
        origem: payload.origem || 'validador',
        nome: String(payload.nome || '').trim(),
        categoria: String(payload.categoria || ''),
        licenca_status: payload.licenca_status || inferDefaultLicense(payload.nome),
        peso_gramas: Number(payload.peso_gramas || 0),
        tempo_horas: Number(payload.tempo_horas || 0),
        custo_acessorios: Number(payload.custo_acessorios || 0),
        preco_mercado_medio: Number(payload.preco_mercado_medio || 0),
        preco_sugerido: Number(payload.preco_sugerido || 0),
        margem_estimada_pct: Number(payload.margem_estimada_pct || 0),
        lucro_hora: Number(payload.lucro_hora || 0),
        vendas_mes_est: Math.round(Number(payload.vendas_mes_est || 0)),
        concorrentes_count: Math.round(Number(payload.concorrentes_count || 0)),
        full_pct: Number(payload.full_pct || 0),
        score: Math.round(Number(payload.score || 0)),
        veredito: payload.veredito || 'avaliar',
        ft_id: payload.ft_id || null,
        link_referencia: String(payload.link_referencia || ''),
        thumbnail_url: String(payload.thumbnail_url || ''),
        notas: String(payload.notas || ''),
      };
      const { data, error } = await supabase
        .from('radar_oportunidades')
        .insert(row)
        .select('*')
        .single();
      if (error) throw error;
      setSavedOpps((prev) => [data, ...prev]);
      showToast(`⭐ "${row.nome}" salva no Banco de Oportunidades!`);
      return data;
    } catch (err) {
      alert('Erro ao salvar oportunidade: ' + (err?.message || err));
      return null;
    }
  };

  const handleDeleteOpportunity = async (id) => {
    if (!window.confirm('Remover esta oportunidade salva?')) return;
    try {
      const { error } = await supabase
        .from('radar_oportunidades')
        .delete()
        .eq('id', id)
        .eq('empresa_id', empresaId);
      if (error) throw error;
      setSavedOpps((prev) => prev.filter((o) => o.id !== id));
    } catch (err) {
      alert('Erro ao excluir: ' + (err?.message || err));
    }
  };

  // Cria FT real no Supabase e abre o Gerador de Anúncios já selecionado nela!
  const handleCreateFtAndOpenGenerator = async ({
    nome,
    pesoGramas = 60,
    tempoHoras = 2,
    qtdMesa = 1,
    custoAcessorios = 0,
    licencaStatus = 'licenciado_stlflix',
    oppId = null,
  }) => {
    if (!nome) return;
    const risk = detectTrademarkRisk(nome);
    if (risk.level === 'blocked' || licencaStatus === 'marca_bloqueada') {
      const ok = window.confirm(
        `⚠️ ALERTA DE MARCA REGISTRADA:\n${risk.tip || 'Este item está marcado como Marca Registrada (risco de denúncia BPP).'}\n\nTem certeza que deseja criar a FT mesmo assim?`
      );
      if (!ok) return;
    }

    setCreatingFtFromOpp(true);
    try {
      let maxNum = 0;
      ftsList.forEach((f) => {
        const m = String(f.id || '').match(/^FT-(\d+)$/i);
        if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
      });
      const nextFtId = `FT-${maxNum + 1}`;
      const formattedTime = formatTime(Math.max(0.1, Number(tempoHoras) || 2));

      const ftData = {
        indiceFt: nextFtId,
        nomePeca: String(nome).trim(),
        quantidade: String(Math.max(1, parseInt(qtdMesa, 10) || 1)),
        pesoGramas: String(Math.round(Number(pesoGramas) || 60)),
        tempoImpressao: formattedTime,
        precoKgMaterial: '95',
        custoKwh: '0.95',
        custoDepreciacao: '0.50',
        extraNome1: Number(custoAcessorios) > 0 ? 'Acessório / Acrílico' : '',
        extraValor1: Number(custoAcessorios) > 0 ? String(Number(custoAcessorios).toFixed(2)) : '',
        material: licencaStatus === 'autoral_3d_acrilico' ? 'PLA Premium + Acrílico' : 'PLA Premium',
        licencaStatus,
        estoqueGalpao: 0,
        estoqueCasa: 0,
        variacoesEstoque: [],
      };

      const { error } = await supabase
        .from('fichas_tecnicas')
        .upsert(
          {
            id: nextFtId,
            empresa_id: empresaId,
            name: ftData.nomePeca,
            estoque: 0,
            data: ftData,
          },
          { onConflict: 'id,empresa_id' }
        );
      if (error) throw error;

      if (oppId) {
        await supabase
          .from('radar_oportunidades')
          .update({ ft_id: nextFtId, veredito: 'criado_ft', updated_at: new Date().toISOString() })
          .eq('id', oppId)
          .eq('empresa_id', empresaId);
      }

      navigate(`/gerador-anuncios?ft=${encodeURIComponent(nextFtId)}`);
    } catch (err) {
      alert('Erro ao criar FT: ' + (err?.message || err));
    } finally {
      setCreatingFtFromOpp(false);
    }
  };

  // ===========================================================================
  // AÇÕES ABA 4 — IMPORTADOR AVANTPRO CSV
  // ===========================================================================
  const handleCsvFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const txt = String(ev.target?.result || '');
      setCsvRaw(txt);
      const parsed = parseAvantProCsv(txt).map((r) => ({
        ...r,
        pesoGramas: parseNumber(csvDefaultPeso) || 60,
        tempoHoras: parseNumber(csvDefaultTempo) || 2.0,
        custoAcessorios: parseNumber(csvDefaultAcessorio) || 0,
      }));
      setCsvRows(parsed);
      showToast(`📊 ${parsed.length} produtos importados da planilha!`);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleParsePastedCsv = () => {
    const parsed = parseAvantProCsv(csvRaw).map((r) => ({
      ...r,
      pesoGramas: parseNumber(csvDefaultPeso) || 60,
      tempoHoras: parseNumber(csvDefaultTempo) || 2.0,
      custoAcessorios: parseNumber(csvDefaultAcessorio) || 0,
    }));
    if (!parsed.length) return alert('Não foi possível identificar colunas no texto colado. Confira se há cabeçalho (ex: Titulo;Preco;Vendas 30d;Full).');
    setCsvRows(parsed);
    showToast(`📊 ${parsed.length} produtos analisados!`);
  };

  const handleDownloadSampleCsv = () => {
    const sample = [
      'Titulo;Preco;Vendas 30d;Full;Concorrentes;Link',
      'Organizador Maquiagem Giratorio Acrilico;74,90;185;Nao;42;https://mercadolivre.com.br',
      'Porta Pincel Maquiagem Minimalista Moderno;46,90;140;Nao;65;https://mercadolivre.com.br',
      'Suporte Headset Controle Mesa Gamer;54,90;220;Sim;190;https://mercadolivre.com.br',
      'Luminaria LED Acrilico Mesa Presente;98,00;110;Nao;38;https://mercadolivre.com.br',
      'Porta Celular Mesa Escritorio Minimalista;34,90;310;Nao;120;https://mercadolivre.com.br',
      'Chaveiro Copo Stanley Mini;24,90;260;Nao;85;https://mercadolivre.com.br',
    ].join('\n');
    const blob = new Blob(['\uFEFF' + sample], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'modelo_avantpro_am3d.csv';
    a.click();
  };

  const rankedCsvRows = useMemo(() => {
    const imp = parseNumber(config.impostoSimplesPerc) || 4.5;
    return csvRows
      .map((row) => {
        const ip = detectTrademarkRisk(row.nome);
        const ret = calcQuick3dReturn({
          precoVenda: row.preco,
          pesoGramas: row.pesoGramas,
          tempoHoras: row.tempoHoras,
          custoAcessorios: row.custoAcessorios,
          impostoPerc: imp,
        });
        let score = 0;
        if (ip.level === 'blocked') {
          score = 5;
        } else {
          if (ret.lucroHora >= 5) score += 38;
          else if (ret.lucroHora >= 3.5) score += 30;
          else if (ret.lucroHora >= 2) score += 18;
          else if (ret.lucroHora > 0) score += 8;

          if (ret.margem >= 30) score += 22;
          else if (ret.margem >= 20) score += 15;
          else if (ret.margem >= 12) score += 8;

          if (row.vendasMes >= 150) score += 25;
          else if (row.vendasMes >= 60) score += 18;
          else if (row.vendasMes >= 20) score += 12;
          else score += 5;

          if (!row.isFull) score += 10;
          if (row.concorrentes > 0 && row.concorrentes <= 80) score += 5;
        }
        return {
          ...row,
          ip,
          ret,
          score: Math.min(100, Math.round(score)),
        };
      })
      .filter((r) => (!csvOnlySafe ? true : r.ip.level !== 'blocked'))
      .sort((a, b) => b.score - a.score);
  }, [csvRows, config.impostoSimplesPerc, csvOnlySafe]);

  // Estilos compartilhados
  const cardStyle = {
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border-color)',
    borderRadius: '14px',
    padding: '1.15rem',
  };

  const inputStyle = {
    width: '100%',
    padding: '0.58rem 0.8rem',
    borderRadius: '10px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-primary)',
    color: 'var(--text-primary)',
    fontSize: '0.88rem',
    boxSizing: 'border-box',
  };

  const weekChecks = config.weeklyChecklist?.[currentWeekKey] || {};
  const weekDoneCount = WEEKLY_CHECKLIST_ITEMS.filter((it) => weekChecks[it.id]).length;

  const toggleWeekCheck = (itemId) => {
    const nextWeek = { ...weekChecks, [itemId]: !weekChecks[itemId] };
    const nextConfig = {
      ...config,
      weeklyChecklist: {
        ...(config.weeklyChecklist || {}),
        [currentWeekKey]: nextWeek,
      },
    };
    persistConfig(nextConfig, true);
  };

  const openTool = (t) => {
    setToolTab(t);
    setActiveTab('ferramentas');
  };

  const sendIdeaToValidator = (idea) => {
    setValForm({
      nome: idea.nome || '',
      queryMl: idea.termo_busca_ml || idea.nome || '',
      licenseStatus: idea.origem_sugerida || inferDefaultLicense(idea.nome),
      pesoGramas: String(idea.peso_est_g || 65),
      tempoStr: formatTime(Number(idea.tempo_est_h || 2)),
      qtdMesa: '1',
      custoAcessorios: String(idea.custo_acessorio_est || 0),
      precoManual: String(idea.preco_venda_est || ''),
      notas: `${idea.porque_vende || ''} ${idea.diferencial_aem3d ? `| Diferencial: ${idea.diferencial_aem3d}` : ''}`.trim(),
    });
    setValResult(null);
    openTool('validador');
  };

  // ===========================================================================
  // PLANO QUINZENAL AUTO-AJUSTÁVEL (IA PLANEJA, VOCÊS EXECUTAM)
  // ===========================================================================
  const allPeriods = useMemo(() => buildBiweeklyPeriods(2027), []);
  const activePeriodObj = useMemo(
    () => allPeriods.find((p) => p.key === selectedPeriodKey) || allPeriods[0],
    [allPeriods, selectedPeriodKey]
  );
  const currentSprintPlan = config.biweeklyPlans?.[selectedPeriodKey] || null;
  const currentSprintMissions = currentSprintPlan?.missions || [];
  const sprintDoneCount = currentSprintMissions.filter((m) => Boolean(config.missionStatus?.[m.id]?.done)).length;

  const missionsByPartner = useMemo(() => {
    const grouped = { daniel: [], cintia: [], bruno: [] };
    currentSprintMissions.forEach((m) => {
      const k = PARTNER_MAP[m.ownerKey] ? m.ownerKey : normalizeOwnerKey(m.owner, m.category);
      grouped[k].push({ ...m, ownerKey: k });
    });
    return grouped;
  }, [currentSprintMissions]);

  const handleAddCustomMission = async (partnerKey) => {
    const title = String(newMissionDraft.title || '').trim();
    if (!title) return alert('Informe o título da etapa antes de adicionar.');
    const partner = PARTNER_MAP[partnerKey] || PARTNER_BLOCKS[0];
    const basePlan = currentSprintPlan || {
      periodKey: selectedPeriodKey,
      version: 2,
      generatedAt: new Date().toISOString(),
      source: 'manual',
      diagnostico: `Plano quinzenal personalizado de ${activePeriodObj?.shortLabel || selectedPeriodKey}.`,
      recalibracao: { sugerirAjusteMeta: false, novaMetaSugerida: ecommerceMetrics.targetMonth, motivoAjuste: '' },
      missions: [],
    };
    const newMission = {
      id: `${selectedPeriodKey}_custom_${Date.now()}`,
      ownerKey: partner.key,
      owner: partner.name,
      category: 'custom',
      estimatedTime: String(newMissionDraft.estimatedTime || '30 min').trim(),
      title,
      detail: String(newMissionDraft.detail || '').trim(),
      actionRoute: '',
      actionLabel: '',
    };
    const nextConfig = {
      ...config,
      biweeklyPlans: {
        ...(config.biweeklyPlans || {}),
        [selectedPeriodKey]: {
          ...basePlan,
          version: 2,
          missions: [...(basePlan.missions || []), newMission],
        },
      },
    };
    await persistConfig(nextConfig, true);
    setNewMissionDraft({ title: '', detail: '', estimatedTime: '30 min' });
    setAddingForPartner('');
    showToast(`➕ Etapa adicionada no bloco de ${partner.name}!`);
  };

  const handleReassignMissionOwner = async (missionId, newOwnerKey) => {
    if (!currentSprintPlan) return;
    const partner = PARTNER_MAP[newOwnerKey];
    if (!partner) return;
    const nextMissions = currentSprintMissions.map((m) =>
      m.id === missionId ? { ...m, ownerKey: partner.key, owner: partner.name } : m
    );
    const nextConfig = {
      ...config,
      biweeklyPlans: {
        ...(config.biweeklyPlans || {}),
        [selectedPeriodKey]: {
          ...currentSprintPlan,
          version: 2,
          missions: nextMissions,
        },
      },
    };
    await persistConfig(nextConfig, true);
    showToast(`🔄 Etapa movida para o bloco de ${partner.name}`);
  };

  const handleDeleteMission = async (missionId) => {
    if (!currentSprintPlan) return;
    if (!window.confirm('Remover esta etapa desta quinzena?')) return;
    const nextMissions = currentSprintMissions.filter((m) => m.id !== missionId);
    const nextConfig = {
      ...config,
      biweeklyPlans: {
        ...(config.biweeklyPlans || {}),
        [selectedPeriodKey]: {
          ...currentSprintPlan,
          version: 2,
          missions: nextMissions,
        },
      },
    };
    await persistConfig(nextConfig, true);
    showToast('🗑️ Etapa removida desta quinzena.');
  };

  const toggleMissionDone = (missionId) => {
    const prevSt = config.missionStatus?.[missionId] || {};
    const nextConfig = {
      ...config,
      missionStatus: {
        ...(config.missionStatus || {}),
        [missionId]: { ...prevSt, done: !prevSt.done },
      },
    };
    persistConfig(nextConfig, true);
  };

  const updateMissionNote = (missionId, noteVal, saveNow = false) => {
    const prevSt = config.missionStatus?.[missionId] || {};
    const nextConfig = {
      ...config,
      missionStatus: {
        ...(config.missionStatus || {}),
        [missionId]: { ...prevSt, note: noteVal },
      },
    };
    if (saveNow) persistConfig(nextConfig, true);
    else setConfig(nextConfig);
  };

  const handleMissionAction = (route) => {
    if (!route) return;
    if (route === 'tool:validador') return openTool('validador');
    if (route === 'tool:radar') return openTool('radar');
    if (route === 'tool:avantpro') return openTool('avantpro');
    if (route === 'tool:fila' || route === 'tool:metas') return openTool('metas');
    if (route.startsWith('/')) navigate(route);
  };

  const handleGenerateBiweeklyPlan = async () => {
    setGeneratingSprint(true);
    try {
      const planMonthNum = activePeriodObj?.month || 1;
      const planRow = DEFAULT_12M_PLAN.find((r) => r.mes === planMonthNum) || DEFAULT_12M_PLAN[0];
      const customMeta = parseNumber(config.customPlanMetas?.[String(planMonthNum)]);
      const monthGoal = customMeta > 0 ? customMeta : planRow.meta;

      // Coleta FTs seguras prontas para anunciar e campeões com estoque baixo
      const readyFtsToLaunch = enrichedFts
        .filter((f) => !f.isOnlineMkt && f.licencaStatus !== 'marca_bloqueada' && f.licencaStatus !== 'somente_loja_fisica' && f.lucroHora >= 3.0)
        .sort((a, b) => ((b.licMeta.safe ? 1 : 0) - (a.licMeta.safe ? 1 : 0)) || ((b.estoque > 0 ? 1 : 0) - (a.estoque > 0 ? 1 : 0)) || (b.lucroHora - a.lucroHora))
        .slice(0, 6)
        .map((f) => ({ id: f.id, name: f.name, estoque: f.estoque, lucroHora: f.lucroHora, licencaStatus: f.licencaStatus }));

      const lowStockChampions = enrichedFts
        .filter((f) => f.isOnlineMkt && f.sales90Qty > 0 && f.estoque <= 5)
        .sort((a, b) => b.sales90Qty - a.sales90Qty)
        .slice(0, 5)
        .map((f) => ({ id: f.id, name: f.name, estoque: f.estoque, sales90Qty: f.sales90Qty }));

      // Resume a quinzena anterior (se existir) para a IA ajustar a rota automaticamente
      const curIdx = allPeriods.findIndex((p) => p.key === selectedPeriodKey);
      let previousSprintSummary = '';
      if (curIdx > 0) {
        const prevKey = allPeriods[curIdx - 1].key;
        const prevPlan = config.biweeklyPlans?.[prevKey];
        if (prevPlan?.missions?.length) {
          const doneList = prevPlan.missions.filter((m) => config.missionStatus?.[m.id]?.done).map((m) => m.title);
          const pendList = prevPlan.missions.filter((m) => !config.missionStatus?.[m.id]?.done).map((m) => {
            const nt = config.missionStatus?.[m.id]?.note;
            return nt ? `${m.title} (obs: ${nt})` : m.title;
          });
          previousSprintSummary = `Concluídas (${doneList.length}): ${doneList.join('; ') || 'nenhuma'} | Pendentes (${pendList.length}): ${pendList.join('; ') || 'nenhuma'}`;
        }
      }

      const nextSeason = seasonalEvents[0] ? `${seasonalEvents[0].name} em ${seasonalEvents[0].daysLeft} dias (${seasonalEvents[0].dateLabel})` : '';

      const resp = await fetch('/api/product-radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_biweekly_plan',
          periodKey: selectedPeriodKey,
          periodLabel: activePeriodObj.label,
          planMonthNum,
          monthGoal,
          monthActual: Number(ecommerceMetrics.totalMonth.toFixed(2)),
          projectedMonth: Number(ecommerceMetrics.projectedMonth.toFixed(2)),
          printersCount: Number(config.printersCount || 2),
          capacityPct: Number(ecommerceMetrics.capacityPct.toFixed(0)),
          readyFtsToLaunch,
          lowStockChampions,
          previousSprintSummary,
          userContextNote: sprintNoteInput.trim(),
          nextSeasonalEvent: nextSeason,
          geminiApiKey,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok || !data.plan) {
        throw new Error(data.error || 'Erro ao gerar plano da quinzena.');
      }

      const nextConfig = {
        ...config,
        planoMesAtual: planMonthNum,
        biweeklyPlans: {
          ...(config.biweeklyPlans || {}),
          [selectedPeriodKey]: {
            ...data.plan,
            periodKey: selectedPeriodKey,
            generatedAt: new Date().toISOString(),
            source: data.source || 'ai',
          },
        },
      };
      await persistConfig(nextConfig, true);
      showToast(`✨ Plano de ${activePeriodObj.shortLabel} gerado e salvo com sucesso!`);
    } catch (err) {
      alert('Erro ao gerar plano da quinzena: ' + (err?.message || err));
    } finally {
      setGeneratingSprint(false);
    }
  };

  const handleAcceptSuggestedMeta = async (newMeta) => {
    const planMonthNum = activePeriodObj?.month || 1;
    const nextConfig = {
      ...config,
      customPlanMetas: {
        ...(config.customPlanMetas || {}),
        [String(planMonthNum)]: Number(newMeta),
      },
      biweeklyPlans: {
        ...(config.biweeklyPlans || {}),
        [selectedPeriodKey]: {
          ...currentSprintPlan,
          recalibracao: {
            ...(currentSprintPlan?.recalibracao || {}),
            sugerirAjusteMeta: false,
          },
        },
      },
    };
    await persistConfig(nextConfig, true);
    showToast(`🎯 Meta do Mês ${planMonthNum} recalibrada para ${fmtBRL(newMeta)}!`);
  };

  const vereditoBadgeStyle = (ver) => {
    if (ver === 'aprovado' || ver === 'criado_ft') {
      return { bg: '#ecfdf5', color: '#059669', border: '#a7f3d0' };
    }
    if (ver === 'kit') {
      return { bg: '#fffbeb', color: '#b45309', border: '#fde68a' };
    }
    return { bg: '#fef2f2', color: '#dc2626', border: '#fecaca' };
  };

  return (
    <div style={{ width: '100%', maxWidth: '1480px', margin: '0 auto', paddingBottom: '3rem' }}>
      {/* Toast flutuante */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: '1.5rem',
            right: '1.5rem',
            zIndex: 9999,
            background: '#0f172a',
            color: '#fff',
            padding: '0.75rem 1.15rem',
            borderRadius: '12px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.28)',
            fontSize: '0.88rem',
            fontWeight: 600,
          }}
        >
          {toast}
        </div>
      )}

      {/* Cabeçalho Principal */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
          marginBottom: '1.15rem',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '1.55rem', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Radar size={26} style={{ color: '#0ea5e9' }} />
            Radar de Produtos &amp; Metas E-commerce (12M)
          </h1>
          <p style={{ margin: '0.25rem 0 0', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
            Plano enxuto <strong>100% Online</strong> (ML + Shopee + Site + TikTok) • Meta 12M: <strong>R$ 20k–25k/mês</strong> • Blindagem de Licenças &amp; Lucro/Hora na A1
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.42rem 0.75rem',
              borderRadius: '10px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              fontSize: '0.82rem',
            }}
            title="Alíquota do Simples Nacional usada nas simulações de Lucro/Hora"
          >
            <span>Simples NF:</span>
            <input
              type="number"
              step="0.5"
              min="0"
              max="20"
              value={config.impostoSimplesPerc}
              onChange={(e) => setConfig((p) => ({ ...p, impostoSimplesPerc: e.target.value }))}
              onBlur={() => persistConfig(config, true)}
              style={{
                width: '54px',
                padding: '0.18rem 0.35rem',
                borderRadius: '6px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-primary)',
                color: 'var(--text-primary)',
                fontWeight: 700,
                textAlign: 'center',
              }}
            />
            <span>%</span>
          </div>

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.5rem 0.85rem',
              borderRadius: '10px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
              cursor: 'pointer',
              fontSize: '0.85rem',
              fontWeight: 600,
            }}
          >
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            Atualizar Dados
          </button>
        </div>
      </div>

      {/* Navegação Limpa em 2 Níveis: Plano da Quinzena (Principal) vs Ferramentas de Apoio */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '0.75rem',
          marginBottom: '1.15rem',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('plano')}
          style={{
            textAlign: 'left',
            padding: '0.9rem 1.1rem',
            borderRadius: '14px',
            border: activeTab === 'plano' ? '2px solid #059669' : '1px solid var(--border-color)',
            background: activeTab === 'plano' ? 'rgba(5,150,105,0.1)' : 'var(--bg-secondary)',
            color: 'var(--text-primary)',
            cursor: 'pointer',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800, fontSize: '0.98rem' }}>
              <Calendar size={18} style={{ color: '#059669' }} />
              📅 Plano da Quinzena (Blocos por Sócio)
            </span>
            <span style={{ fontSize: '0.76rem', fontWeight: 800, padding: '2px 8px', borderRadius: '99px', background: '#059669', color: '#fff' }}>
              {sprintDoneCount}/{currentSprintMissions.length || 10}
            </span>
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.22rem' }}>
            Etapas divididas entre Daniel, Cintia e Bruno — editáveis e recalibradas pela IA a cada 15 dias!
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ferramentas')}
          style={{
            textAlign: 'left',
            padding: '0.9rem 1.1rem',
            borderRadius: '14px',
            border: activeTab === 'ferramentas' ? '2px solid #0ea5e9' : '1px solid var(--border-color)',
            background: activeTab === 'ferramentas' ? 'rgba(14,165,233,0.1)' : 'var(--bg-secondary)',
            color: 'var(--text-primary)',
            cursor: 'pointer',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800, fontSize: '0.98rem' }}>
            <SlidersHorizontal size={18} style={{ color: '#0ea5e9' }} />
            🧰 Ferramentas de Apoio (Radar, Validador, AvantPro &amp; FTs)
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.22rem' }}>
            Abra quando precisar validar 1 peça nova, consultar tendências ML ou subir CSV do AvantPro
          </div>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* ABA PRINCIPAL LIMPA: PLANO DA QUINZENA (5 MISSÕES AUTO-AJUSTÁVEIS)    */}
      {/* ===================================================================== */}
      {activeTab === 'plano' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.05rem' }}>
          {/* Resumo Ultra Limpo do Mês + Seletor de Quinzena */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.9rem' }}>
              <div style={{ flex: '1 1 300px' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#059669', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Meta E-commerce do Mês ({currentMonthKey}) • ML + Shopee + Site + TikTok
                </div>
                <div style={{ fontSize: '1.75rem', fontWeight: 900, marginTop: '0.12rem' }}>
                  {fmtBRL(ecommerceMetrics.totalMonth)}
                  <span style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-secondary)', marginLeft: '0.45rem' }}>
                    / {fmtBRL(ecommerceMetrics.targetMonth)} ({ecommerceMetrics.pctGoal.toFixed(0)}%)
                  </span>
                </div>
                <div style={{ height: '10px', background: 'var(--bg-primary)', borderRadius: '99px', overflow: 'hidden', border: '1px solid var(--border-color)', marginTop: '0.5rem', maxWidth: '460px' }}>
                  <div
                    style={{
                      width: `${Math.min(100, Math.max(2, ecommerceMetrics.pctGoal))}%`,
                      height: '100%',
                      background: ecommerceMetrics.pctGoal >= 100 ? '#10b981' : 'linear-gradient(90deg, #059669, #0ea5e9)',
                    }}
                  />
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.42rem', display: 'flex', gap: '0.9rem', flexWrap: 'wrap' }}>
                  <span>Projeção: <strong>{fmtBRL(ecommerceMetrics.projectedMonth)}</strong></span>
                  <span>Ritmo alvo: <strong style={{ color: '#0284c7' }}>{fmtBRL(ecommerceMetrics.dailyNeeded)}/dia</strong></span>
                  <span>Máquinas ({config.printersCount}× A1): <strong style={{ color: ecommerceMetrics.capacityPct >= 75 ? '#dc2626' : '#059669' }}>{ecommerceMetrics.capacityPct.toFixed(0)}% uso</strong></span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', minWidth: '270px' }}>
                <label style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--text-secondary)' }}>
                  📆 Quinzena em Execução:
                </label>
                <select
                  value={selectedPeriodKey}
                  onChange={(e) => {
                    const k = e.target.value;
                    setSelectedPeriodKey(k);
                    const found = allPeriods.find((p) => p.key === k);
                    if (found) {
                      persistConfig({ ...config, planoMesAtual: found.month, metaMesAtualOverride: 0 }, true);
                    }
                  }}
                  style={{ ...inputStyle, fontWeight: 800, fontSize: '0.88rem' }}
                >
                  {allPeriods.map((p) => {
                    const hasSaved = Boolean(config.biweeklyPlans?.[p.key]);
                    return (
                      <option key={p.key} value={p.key}>
                        {p.label} {hasSaved ? '✓' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
          </div>

          {/* Card Principal das 5 Missões da Quinzena */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.7rem', marginBottom: '0.85rem' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  🎯 {activePeriodObj?.label}
                </h2>
                {currentSprintPlan?.diagnostico && (
                  <p style={{ margin: '0.3rem 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.45, maxWidth: '880px' }}>
                    {currentSprintPlan.diagnostico}
                  </p>
                )}
              </div>
              {currentSprintMissions.length > 0 && (
                <span
                  style={{
                    padding: '0.32rem 0.78rem',
                    borderRadius: '99px',
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    background: sprintDoneCount === currentSprintMissions.length ? '#ecfdf5' : '#f1f5f9',
                    color: sprintDoneCount === currentSprintMissions.length ? '#059669' : '#334155',
                  }}
                >
                  {sprintDoneCount === currentSprintMissions.length
                    ? '🎉 Quinzena 100% Concluída!'
                    : `${sprintDoneCount} de ${currentSprintMissions.length} concluídas`}
                </span>
              )}
            </div>

            {/* Banner de Recalibração Sugerida pela IA */}
            {currentSprintPlan?.recalibracao?.sugerirAjusteMeta && (
              <div
                style={{
                  marginBottom: '0.9rem',
                  padding: '0.78rem 1rem',
                  borderRadius: '11px',
                  background: '#fffbeb',
                  border: '1.5px solid #f59e0b',
                  color: '#92400e',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.6rem',
                  fontSize: '0.84rem',
                }}
              >
                <div>
                  <strong>🔄 Recalibração sugerida pela IA:</strong> {currentSprintPlan.recalibracao.motivoAjuste}{' '}
                  (Meta sugerida: <strong>{fmtBRL(currentSprintPlan.recalibracao.novaMetaSugerida)}</strong>)
                </div>
                <button
                  type="button"
                  onClick={() => handleAcceptSuggestedMeta(currentSprintPlan.recalibracao.novaMetaSugerida)}
                  style={{ padding: '0.4rem 0.85rem', borderRadius: '8px', border: 'none', background: '#d97706', color: '#fff', fontWeight: 800, cursor: 'pointer', fontSize: '0.8rem' }}
                >
                  ✅ Aceitar Nova Meta
                </button>
              </div>
            )}

            {currentSprintMissions.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '2.2rem 1rem', color: 'var(--text-secondary)' }}>
                <Sparkles size={34} style={{ color: '#7c3aed', marginBottom: '0.5rem' }} />
                <div style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '1rem' }}>
                  Ainda não geramos o plano de {activePeriodObj?.shortLabel}
                </div>
                <p style={{ fontSize: '0.84rem', maxWidth: '520px', margin: '0.35rem auto 1rem' }}>
                  Clique no botão abaixo que a IA lê suas vendas reais, estoque atual e a quinzena anterior para montar os <strong>3 blocos (Daniel • Cintia • Bruno)</strong>!
                </p>
                <button
                  type="button"
                  disabled={generatingSprint}
                  onClick={handleGenerateBiweeklyPlan}
                  style={{
                    padding: '0.68rem 1.3rem',
                    borderRadius: '11px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #059669, #0ea5e9)',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '0.9rem',
                    cursor: generatingSprint ? 'wait' : 'pointer',
                  }}
                >
                  {generatingSprint ? '⏳ IA montando os 3 blocos...' : `✨ Gerar Plano de ${activePeriodObj?.shortLabel} (3 Blocos) com IA`}
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {/* Filtro Rápido por Sócio + Placar Individual */}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => setPartnerFilter('all')}
                    style={{
                      padding: '0.45rem 0.9rem',
                      borderRadius: '99px',
                      fontSize: '0.8rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      border: partnerFilter === 'all' ? '2px solid #0f172a' : '1px solid var(--border-color)',
                      background: partnerFilter === 'all' ? '#0f172a' : 'var(--bg-primary)',
                      color: partnerFilter === 'all' ? '#fff' : 'var(--text-primary)',
                    }}
                  >
                    👥 Todos os Blocos ({sprintDoneCount}/{currentSprintMissions.length})
                  </button>
                  {PARTNER_BLOCKS.map((p) => {
                    const list = missionsByPartner[p.key] || [];
                    const doneCnt = list.filter((m) => Boolean(config.missionStatus?.[m.id]?.done)).length;
                    const active = partnerFilter === p.key;
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => setPartnerFilter(p.key)}
                        style={{
                          padding: '0.45rem 0.9rem',
                          borderRadius: '99px',
                          fontSize: '0.8rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          border: active ? `2px solid ${p.accent}` : `1px solid ${p.border}`,
                          background: active ? p.accent : p.bg,
                          color: active ? '#fff' : p.accent,
                        }}
                      >
                        {p.emoji} {p.name} ({doneCnt}/{list.length})
                      </button>
                    );
                  })}
                </div>

                {/* 3 Blocos por Sócio (Daniel • Cintia • Bruno) */}
                {PARTNER_BLOCKS.filter((p) => partnerFilter === 'all' || partnerFilter === p.key).map((partner) => {
                  const list = missionsByPartner[partner.key] || [];
                  const doneCnt = list.filter((m) => Boolean(config.missionStatus?.[m.id]?.done)).length;
                  const pct = list.length > 0 ? Math.round((doneCnt / list.length) * 100) : 0;
                  const isAddingHere = addingForPartner === partner.key;

                  return (
                    <div
                      key={partner.key}
                      style={{
                        padding: '1rem',
                        borderRadius: '14px',
                        background: partner.bg,
                        border: `1.5px solid ${partner.border}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.7rem',
                      }}
                    >
                      {/* Cabeçalho do Bloco do Sócio */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '1.08rem', fontWeight: 900, color: partner.accent }}>
                              {partner.emoji} Bloco {partner.name}
                            </span>
                            <span style={{ fontSize: '0.74rem', fontWeight: 800, padding: '2px 9px', borderRadius: '99px', background: partner.accent, color: '#fff' }}>
                              {doneCnt}/{list.length} concluídas ({pct}%)
                            </span>
                          </div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {partner.role}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setAddingForPartner(isAddingHere ? '' : partner.key);
                            setNewMissionDraft({ title: '', detail: '', estimatedTime: '30 min' });
                          }}
                          style={{
                            padding: '0.38rem 0.78rem',
                            borderRadius: '8px',
                            border: `1px solid ${partner.border}`,
                            background: 'var(--bg-primary)',
                            color: partner.accent,
                            fontWeight: 800,
                            fontSize: '0.76rem',
                            cursor: 'pointer',
                          }}
                        >
                          {isAddingHere ? '✕ Cancelar' : `+ Nova etapa p/ ${partner.name}`}
                        </button>
                      </div>

                      {/* Mini barra de progresso do Sócio */}
                      <div style={{ height: '6px', background: 'rgba(255,255,255,0.65)', borderRadius: '99px', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: partner.accent, transition: 'width 0.25s' }} />
                      </div>

                      {/* Formulário rápido para adicionar etapa personalizada neste bloco */}
                      {isAddingHere && (
                        <div
                          style={{
                            padding: '0.8rem',
                            borderRadius: '10px',
                            background: 'var(--bg-primary)',
                            border: `1.5px dashed ${partner.accent}`,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.5rem',
                          }}
                        >
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: '0.5rem' }}>
                            <input
                              type="text"
                              placeholder={`Título da nova etapa para ${partner.name}...`}
                              value={newMissionDraft.title}
                              onChange={(e) => setNewMissionDraft((p) => ({ ...p, title: e.target.value }))}
                              style={inputStyle}
                            />
                            <input
                              type="text"
                              placeholder="Tempo (ex: 30m)"
                              value={newMissionDraft.estimatedTime}
                              onChange={(e) => setNewMissionDraft((p) => ({ ...p, estimatedTime: e.target.value }))}
                              style={inputStyle}
                            />
                          </div>
                          <input
                            type="text"
                            placeholder="Detalhes (opcional — o que precisa ser entregue)"
                            value={newMissionDraft.detail}
                            onChange={(e) => setNewMissionDraft((p) => ({ ...p, detail: e.target.value }))}
                            style={inputStyle}
                          />
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                            <button
                              type="button"
                              onClick={() => handleAddCustomMission(partner.key)}
                              style={{ padding: '0.45rem 0.95rem', borderRadius: '8px', border: 'none', background: partner.accent, color: '#fff', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}
                            >
                              ✅ Salvar Etapa no Bloco {partner.name}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Lista de Etapas do Bloco */}
                      {list.length === 0 ? (
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontStyle: 'italic', padding: '0.35rem 0.2rem' }}>
                          Nenhuma etapa atribuída neste bloco ainda — clique em "+ Nova etapa" ou mova uma etapa de outro bloco.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                          {list.map((m, idx) => {
                            const st = config.missionStatus?.[m.id] || {};
                            const done = Boolean(st.done);
                            return (
                              <div
                                key={m.id}
                                style={{
                                  padding: '0.8rem 0.95rem',
                                  borderRadius: '11px',
                                  background: done ? 'rgba(16,185,129,0.1)' : 'var(--bg-primary)',
                                  border: done ? '1.5px solid #10b981' : '1px solid var(--border-color)',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.45rem',
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
                                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', flex: '1 1 360px' }}>
                                    <button
                                      type="button"
                                      onClick={() => toggleMissionDone(m.id)}
                                      style={{ background: 'transparent', border: 'none', padding: '2px', cursor: 'pointer', color: done ? '#059669' : 'var(--text-secondary)', marginTop: '1px' }}
                                      title="Marcar como concluída"
                                    >
                                      {done ? <CheckSquare size={21} /> : <Square size={21} />}
                                    </button>
                                    <div>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                        <span style={{ fontSize: '0.71rem', fontWeight: 900, padding: '1px 7px', borderRadius: '6px', background: partner.accent, color: '#fff' }}>
                                          {partner.name[0]}{idx + 1}
                                        </span>
                                        <strong style={{ fontSize: '0.93rem', textDecoration: done ? 'line-through' : 'none', opacity: done ? 0.72 : 1 }}>
                                          {m.title}
                                        </strong>
                                        {m.estimatedTime && (
                                          <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                                            ⏱️ {m.estimatedTime}
                                          </span>
                                        )}
                                      </div>
                                      {m.detail && (
                                        <p style={{ margin: '0.28rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                                          {m.detail}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                    {m.actionRoute && (
                                      <button
                                        type="button"
                                        onClick={() => handleMissionAction(m.actionRoute)}
                                        style={{
                                          padding: '0.42rem 0.8rem',
                                          borderRadius: '8px',
                                          border: 'none',
                                          background: done ? '#64748b' : partner.accent,
                                          color: '#fff',
                                          fontWeight: 700,
                                          fontSize: '0.78rem',
                                          cursor: 'pointer',
                                          whiteSpace: 'nowrap',
                                        }}
                                      >
                                        {m.actionLabel || 'Executar →'}
                                      </button>
                                    )}
                                    <select
                                      title="Mover etapa para outro sócio"
                                      value={partner.key}
                                      onChange={(e) => handleReassignMissionOwner(m.id, e.target.value)}
                                      style={{
                                        padding: '0.32rem 0.45rem',
                                        borderRadius: '7px',
                                        border: '1px solid var(--border-color)',
                                        background: 'var(--bg-secondary)',
                                        color: 'var(--text-secondary)',
                                        fontSize: '0.72rem',
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      {PARTNER_BLOCKS.map((opt) => (
                                        <option key={opt.key} value={opt.key}>
                                          {opt.emoji} {opt.name}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      title="Remover etapa"
                                      onClick={() => handleDeleteMission(m.id)}
                                      style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '3px' }}
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </div>

                                <div style={{ paddingLeft: '1.9rem' }}>
                                  <input
                                    type="text"
                                    placeholder="💬 Anotação rápida (opcional — a IA lê isso ao planejar a próxima quinzena)"
                                    value={st.note || ''}
                                    onChange={(e) => updateMissionNote(m.id, e.target.value, false)}
                                    onBlur={(e) => updateMissionNote(m.id, e.target.value, true)}
                                    style={{
                                      width: '100%',
                                      padding: '0.32rem 0.6rem',
                                      borderRadius: '7px',
                                      border: '1px dashed var(--border-color)',
                                      background: 'transparent',
                                      color: 'var(--text-primary)',
                                      fontSize: '0.76rem',
                                      boxSizing: 'border-box',
                                    }}
                                  />
                                </div>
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

            {/* Barra de Recalibração com IA */}
            <div style={{ marginTop: '1rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border-color)', display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                placeholder="💬 Como está o momento de vocês? (opcional — ex.: 'semana corrida nos acrílicos', 'CNPJ saiu!', 'queremos focar na Shopee')"
                value={sprintNoteInput}
                onChange={(e) => setSprintNoteInput(e.target.value)}
                style={{ ...inputStyle, flex: '1 1 340px' }}
              />
              <button
                type="button"
                disabled={generatingSprint}
                onClick={handleGenerateBiweeklyPlan}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.6rem 1.1rem',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #059669, #0ea5e9)',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: '0.84rem',
                  cursor: generatingSprint ? 'wait' : 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <Sparkles size={15} />
                {generatingSprint ? 'Recalibrando com IA...' : '✨ Recalibrar / Gerar esta Quinzena com IA'}
              </button>
            </div>
          </div>

          {/* Curva do Ano + Datas Sazonais recolhidos p/ manter a tela limpa */}
          <details style={cardStyle}>
            <summary style={{ cursor: 'pointer', fontWeight: 800, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
              🗺️ Ver Curva de Metas do Ano (Jan → Dez: R$ 5k → R$ 25k) e Próximas Datas Sazonais
            </summary>
            <div style={{ marginTop: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: '0.5rem' }}>
                {DEFAULT_12M_PLAN.map((m) => {
                  const customM = parseNumber(config.customPlanMetas?.[String(m.mes)]);
                  const val = customM > 0 ? customM : m.meta;
                  const isCurrent = activePeriodObj?.month === m.mes;
                  return (
                    <button
                      key={m.mes}
                      type="button"
                      onClick={() => {
                        const mm = String(m.mes).padStart(2, '0');
                        setSelectedPeriodKey(`2027-${mm}-Q1`);
                        persistConfig({ ...config, planoMesAtual: m.mes, metaMesAtualOverride: 0 }, true);
                      }}
                      style={{
                        textAlign: 'left',
                        padding: '0.58rem 0.7rem',
                        borderRadius: '10px',
                        border: isCurrent ? '2px solid #059669' : '1px solid var(--border-color)',
                        background: isCurrent ? 'rgba(5,150,105,0.1)' : 'var(--bg-primary)',
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontSize: '0.72rem', fontWeight: 800, color: isCurrent ? '#059669' : 'var(--text-secondary)' }}>
                        MÊS {m.mes} • {m.maquinas}× A1
                      </div>
                      <div style={{ fontWeight: 900, fontSize: '0.98rem', margin: '2px 0' }}>{fmtBRL(val)}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{m.fase}</div>
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.5rem' }}>
                {seasonalEvents.map((ev) => (
                  <div key={ev.name} style={{ padding: '0.55rem 0.75rem', borderRadius: '9px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', fontSize: '0.78rem' }}>
                    <strong>📅 {ev.name} ({ev.dateLabel})</strong> — em <strong>{ev.daysLeft}d</strong>
                    <div style={{ color: 'var(--text-secondary)', marginTop: '2px' }}>{ev.ideas}</div>
                  </div>
                ))}
              </div>
            </div>
          </details>
        </div>
      )}

      {/* ===================================================================== */}
      {/* BARRA INTERNA DE FERRAMENTAS DE APOIO (SO APARECE NA ABA FERRAMENTAS) */}
      {/* ===================================================================== */}
      {activeTab === 'ferramentas' && (
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem', padding: '0.55rem', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
          {[
            { id: 'validador', label: `🧪 Validador Pré-Impressão (${savedOpps.length})`, color: '#7c3aed' },
            { id: 'radar', label: '🔍 Radar ML & IA Caçadora', color: '#0ea5e9' },
            { id: 'avantpro', label: '📊 Importador AvantPro (CSV)', color: '#f59e0b' },
            { id: 'metas', label: `🛡️ Fila de FTs, Licenças & Máquinas (${queueCounts.ready} prontas)`, color: '#059669' },
          ].map((t) => {
            const active = toolTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setToolTab(t.id)}
                style={{
                  padding: '0.48rem 0.9rem',
                  borderRadius: '9px',
                  border: active ? `2px solid ${t.color}` : '1px solid var(--border-color)',
                  background: active ? `${t.color}18` : 'var(--bg-primary)',
                  color: active ? t.color : 'var(--text-primary)',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* ===================================================================== */}
      {/* FERRAMENTA: FILA DE FTs, LICENÇAS & DETALHES DE METAS                 */}
      {/* ===================================================================== */}
      {activeTab === 'ferramentas' && toolTab === 'metas' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          {/* Linha 1: Termômetro da Meta + Ocupação das Máquinas */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
            {/* Card Termômetro E-commerce */}
            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#059669', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Somente E-commerce ({currentMonthKey}) — Pedidos físicos/Picapau fora
                  </span>
                  <div style={{ fontSize: '1.85rem', fontWeight: 800, marginTop: '0.15rem' }}>
                    {fmtBRL(ecommerceMetrics.totalMonth)}
                    <span style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-secondary)', marginLeft: '0.45rem' }}>
                      / Meta {fmtBRL(ecommerceMetrics.targetMonth)}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Fase:</label>
                  <select
                    value={config.planoMesAtual}
                    onChange={(e) => {
                      const next = { ...config, planoMesAtual: Number(e.target.value), metaMesAtualOverride: 0 };
                      persistConfig(next, true);
                    }}
                    style={{ ...inputStyle, width: 'auto', padding: '0.35rem 0.6rem', fontSize: '0.82rem', fontWeight: 600 }}
                  >
                    {DEFAULT_12M_PLAN.map((p) => (
                      <option key={p.mes} value={p.mes}>
                        Mês {p.mes} — {fmtBRL(p.meta)} ({p.fase})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Barra de Progresso */}
              <div style={{ marginTop: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '0.35rem' }}>
                  <strong>{ecommerceMetrics.pctGoal.toFixed(1)}% da meta atingida</strong>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    Projeção do mês: <strong style={{ color: ecommerceMetrics.projectedMonth >= ecommerceMetrics.targetMonth ? '#059669' : '#f59e0b' }}>{fmtBRL(ecommerceMetrics.projectedMonth)}</strong>
                  </span>
                </div>
                <div style={{ height: '13px', background: 'var(--bg-primary)', borderRadius: '99px', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
                  <div
                    style={{
                      width: `${Math.min(100, Math.max(2, ecommerceMetrics.pctGoal))}%`,
                      height: '100%',
                      background: ecommerceMetrics.pctGoal >= 100
                        ? 'linear-gradient(90deg, #10b981, #059669)'
                        : 'linear-gradient(90deg, #0ea5e9, #7c3aed)',
                      transition: 'width 0.4s ease',
                    }}
                  />
                </div>
              </div>

              {/* Canais Online */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem', marginTop: '0.9rem' }}>
                <div style={{ padding: '0.55rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>🟡 Mercado Livre</div>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{fmtBRL(ecommerceMetrics.mlMonth)}</div>
                </div>
                <div style={{ padding: '0.55rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>🟠 Shopee</div>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{fmtBRL(ecommerceMetrics.shopeeMonth)}</div>
                </div>
                <div style={{ padding: '0.55rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>🌐 Site aem3d</div>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{fmtBRL(ecommerceMetrics.siteMonth)}</div>
                </div>
                <div style={{ padding: '0.55rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>🎵 TikTok (manual)</div>
                  <input
                    type="number"
                    min="0"
                    step="10"
                    placeholder="R$ 0"
                    value={config.tiktokManualByMonth?.[currentMonthKey] ?? ''}
                    onChange={(e) => {
                      const next = {
                        ...config,
                        tiktokManualByMonth: {
                          ...(config.tiktokManualByMonth || {}),
                          [currentMonthKey]: e.target.value,
                        },
                      };
                      setConfig(next);
                    }}
                    onBlur={() => persistConfig(config, true)}
                    style={{
                      width: '100%',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-primary)',
                      fontWeight: 700,
                      fontSize: '0.92rem',
                      padding: 0,
                      outline: 'none',
                    }}
                  />
                </div>
              </div>

              {/* Meta diária restante */}
              <div
                style={{
                  marginTop: '0.85rem',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '10px',
                  background: '#0ea5e914',
                  border: '1px solid #0ea5e938',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  fontSize: '0.84rem',
                }}
              >
                <span>
                  {ecommerceMetrics.remainingToGoal > 0 ? (
                    <>
                      Faltam <strong>{fmtBRL(ecommerceMetrics.remainingToGoal)}</strong> nos próximos{' '}
                      <strong>{ecommerceMetrics.daysRemaining} dias</strong> → ritmo alvo:{' '}
                      <strong style={{ color: '#0284c7' }}>{fmtBRL(ecommerceMetrics.dailyNeeded)}/dia</strong>
                    </>
                  ) : (
                    <strong style={{ color: '#059669' }}>🎉 Meta do mês batida! Hora de acelerar o próximo degrau!</strong>
                  )}
                </span>
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                  {ecommerceMetrics.ordersCountMonth} pedidos online no mês
                </span>
              </div>
            </div>

            {/* Card Ocupação das Máquinas (2x → 4x A1) */}
            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Capacidade do Galpão (Bambu Lab A1)
                  </span>
                  <h3 style={{ margin: '0.15rem 0 0', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <Cpu size={18} style={{ color: '#7c3aed' }} />
                    {config.printersCount}× Bambu Lab A1 • {ecommerceMetrics.capacityPct.toFixed(0)}% ocupadas (30d online)
                  </h3>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Máquinas:</label>
                  <select
                    value={config.printersCount}
                    onChange={(e) => persistConfig({ ...config, printersCount: Number(e.target.value) }, true)}
                    style={{ ...inputStyle, width: 'auto', padding: '0.35rem 0.55rem', fontSize: '0.82rem', fontWeight: 700 }}
                  >
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>{n}× A1</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ marginTop: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '0.35rem' }}>
                  <span>
                    Consumido (vendas online 30d): <strong>{Math.round(ecommerceMetrics.usedPrintHours30d)}h</strong>
                  </span>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    Teto mensal ({config.printersCount}× A1): <strong>{Math.round(ecommerceMetrics.totalCapacityHours)}h</strong>
                  </span>
                </div>
                <div style={{ height: '13px', background: 'var(--bg-primary)', borderRadius: '99px', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
                  <div
                    style={{
                      width: `${Math.min(100, Math.max(3, ecommerceMetrics.capacityPct))}%`,
                      height: '100%',
                      background:
                        ecommerceMetrics.capacityPct >= 75
                          ? '#ef4444'
                          : ecommerceMetrics.capacityPct >= 60
                          ? '#f59e0b'
                          : '#10b981',
                    }}
                  />
                </div>
              </div>

              <div
                style={{
                  marginTop: '0.85rem',
                  padding: '0.75rem 0.9rem',
                  borderRadius: '10px',
                  background: ecommerceMetrics.capacityPct >= 75 ? '#fef2f2' : '#f5f3ff',
                  border: `1px solid ${ecommerceMetrics.capacityPct >= 75 ? '#fecaca' : '#ddd6fe'}`,
                  color: ecommerceMetrics.capacityPct >= 75 ? '#991b1b' : '#4c1d95',
                  fontSize: '0.83rem',
                  lineHeight: 1.45,
                }}
              >
                {ecommerceMetrics.capacityPct >= 75 ? (
                  <>
                    <strong>🔥 GATILHO ATINGIDO (≥ 75%):</strong> Hora de comprar a próxima{' '}
                    <strong>Bambu Lab A1 sem AMS (~R$ 2.500)</strong> para não perder vendas por falta de estoque! (Payback estimado &lt; 2 meses.)
                  </>
                ) : (
                  <>
                    <strong>🟢 Folga disponível para escalar sem investir em máquina agora!</strong>{' '}
                    Suas {config.printersCount}× A1 ainda têm ~<strong>{Math.max(0, Math.round(ecommerceMetrics.totalCapacityHours - ecommerceMetrics.usedPrintHours30d))}h/mês</strong> livres
                    (além da folga p/ a Loja Picapau). Só compre a próxima A1 quando o online passar de <strong>75%</strong>.
                  </>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', marginTop: '0.85rem', fontSize: '0.8rem' }}>
                <div style={{ padding: '0.5rem 0.65rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>FTs Ativas Online</div>
                  <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                    {queueCounts.activeMkt} <span style={{ fontSize: '0.74rem', fontWeight: 500, color: 'var(--text-secondary)' }}>/ alvo {ecommerceMetrics.planRow.ftsAlvo}</span>
                  </div>
                </div>
                <div style={{ padding: '0.5rem 0.65rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>Prontas p/ Subir</div>
                  <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#059669' }}>{queueCounts.ready} FTs</div>
                </div>
                <div style={{ padding: '0.5rem 0.65rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>Alertas IP/Licença</div>
                  <div style={{ fontWeight: 800, fontSize: '1.05rem', color: queueCounts.ipAlert > 0 ? '#d97706' : '#059669' }}>
                    {queueCounts.ipAlert}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Linha 2: Checklist Semanal Enxuto + Alertas Sazonais 45 dias */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
            {/* Checklist Semanal */}
            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.7rem' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.02rem' }}>✅ Checklist Semanal Enxuto (Tempo Parcial)</h3>
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Semana {currentWeekKey} • Marco do Mês {ecommerceMetrics.planRow.mes}: <strong>{ecommerceMetrics.planRow.marco}</strong>
                  </span>
                </div>
                <span
                  style={{
                    padding: '0.25rem 0.6rem',
                    borderRadius: '99px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    background: weekDoneCount === WEEKLY_CHECKLIST_ITEMS.length ? '#ecfdf5' : '#f1f5f9',
                    color: weekDoneCount === WEEKLY_CHECKLIST_ITEMS.length ? '#059669' : '#334155',
                  }}
                >
                  {weekDoneCount}/{WEEKLY_CHECKLIST_ITEMS.length}
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.48rem' }}>
                {WEEKLY_CHECKLIST_ITEMS.map((item) => {
                  const done = Boolean(weekChecks[item.id]);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleWeekCheck(item.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.6rem',
                        textAlign: 'left',
                        padding: '0.58rem 0.75rem',
                        borderRadius: '10px',
                        border: '1px solid var(--border-color)',
                        background: done ? '#ecfdf518' : 'var(--bg-primary)',
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                        fontSize: '0.84rem',
                        textDecoration: done ? 'line-through' : 'none',
                        opacity: done ? 0.72 : 1,
                      }}
                    >
                      {done ? (
                        <CheckSquare size={18} style={{ color: '#059669', flexShrink: 0 }} />
                      ) : (
                        <Square size={18} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                      )}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Alertas Sazonais de 45 Dias */}
            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.7rem' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.02rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Calendar size={17} style={{ color: '#f59e0b' }} />
                    Radar Sazonal Brasil (Prepare 45 dias antes!)
                  </h3>
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Suba os anúncios sazonais com antecedência para ranquear no pico de busca
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    openTool('radar');
                    handleGenerateAiWinners('sazonal');
                  }}
                  style={{
                    padding: '0.38rem 0.7rem',
                    borderRadius: '9px',
                    border: 'none',
                    background: '#f59e0b',
                    color: '#fff',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  ✨ Pedir Ideias IA
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {seasonalEvents.map((ev) => (
                  <div
                    key={ev.name}
                    style={{
                      padding: '0.62rem 0.8rem',
                      borderRadius: '10px',
                      background: 'var(--bg-primary)',
                      border: `1px solid ${ev.urgency === 'preparar' ? '#f59e0b' : 'var(--border-color)'}`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <strong style={{ fontSize: '0.88rem' }}>
                        {ev.name} ({ev.dateLabel})
                      </strong>
                      <span
                        style={{
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          padding: '0.16rem 0.5rem',
                          borderRadius: '99px',
                          background: ev.urgency === 'agora' ? '#fef2f2' : ev.urgency === 'preparar' ? '#fffbeb' : '#f1f5f9',
                          color: ev.urgency === 'agora' ? '#dc2626' : ev.urgency === 'preparar' ? '#b45309' : '#475569',
                        }}
                      >
                        em {ev.daysLeft} dias {ev.urgency === 'preparar' ? '• HORA DE SUBIR!' : ''}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      {ev.ideas}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Linha 3: Roteiro Visual 12 Meses (M1 → M12: R$ 5k → R$ 25k/mês) */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem' }}>🗺️ Roteiro de 12 Meses — Escala Enxuta E-commerce (R$ 5k → R$ 25k/mês)</h3>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Clique em qualquer mês para definir como seu mês ativo do plano
                </span>
              </div>
              <span style={{ fontSize: '0.78rem', color: '#059669', fontWeight: 700 }}>
                Lucro líquido alvo no Mês 12: ~R$ 6.000 a R$ 7.500/mês
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: '0.55rem' }}>
              {DEFAULT_12M_PLAN.map((m) => {
                const isCurrent = Number(config.planoMesAtual) === m.mes;
                const isPast = Number(config.planoMesAtual) > m.mes;
                return (
                  <button
                    key={m.mes}
                    type="button"
                    onClick={() => persistConfig({ ...config, planoMesAtual: m.mes, metaMesAtualOverride: 0 }, true)}
                    style={{
                      textAlign: 'left',
                      padding: '0.68rem 0.78rem',
                      borderRadius: '11px',
                      border: isCurrent ? '2px solid #0ea5e9' : '1px solid var(--border-color)',
                      background: isCurrent ? '#0ea5e916' : isPast ? '#10b98110' : 'var(--bg-primary)',
                      color: 'var(--text-primary)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.74rem', fontWeight: 800, color: isCurrent ? '#0284c7' : isPast ? '#059669' : 'var(--text-secondary)' }}>
                        MÊS {m.mes} {isCurrent ? '• ATUAL' : isPast ? '✓' : ''}
                      </span>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                        {m.maquinas}× A1 • {m.ftsAlvo} FTs
                      </span>
                    </div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 800, margin: '0.18rem 0' }}>
                      {fmtBRL(m.meta)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', lineHeight: 1.32 }}>
                      {m.marco}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Linha 4: Fila Prioritária Enxuta & Blindagem de Licenças (IP) */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.8rem', marginBottom: '0.85rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.08rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <ShieldCheck size={19} style={{ color: '#059669' }} />
                  Fila Prioritária Enxuta das FTs + Blindagem de Licenças (IP / MakerWorld)
                </h3>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Classifique a origem de cada FT para separar o que é <strong>100% seguro p/ Marketplaces</strong>, o que é <strong>só Loja Física/Picapau</strong> e o que tem <strong>risco de marca registrada</strong>.
                </p>
              </div>
              <div style={{ minWidth: '240px' }}>
                <input
                  type="text"
                  placeholder="🔎 Buscar FT ou nome da peça..."
                  value={queueSearch}
                  onChange={(e) => setQueueSearch(e.target.value)}
                  style={inputStyle}
                />
              </div>
            </div>

            {/* Pílulas de Filtro */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.85rem' }}>
              {[
                { id: 'ready', label: `🚀 Prontas p/ Subir (${queueCounts.ready})`, color: '#059669' },
                { id: 'ip_alert', label: `⚠️ Atenção IP / Revisar Licença (${queueCounts.ipAlert})`, color: '#d97706' },
                { id: 'champions', label: `🏆 Ativas Online (${queueCounts.activeMkt})`, color: '#0ea5e9' },
                { id: 'slow', label: `🐢 Lentas < R$ 2,50/h (${queueCounts.slow})`, color: '#64748b' },
                { id: 'physical', label: `🏪 Só Loja Física (${queueCounts.physical})`, color: '#475569' },
                { id: 'all', label: `📋 Todas (${queueCounts.total})`, color: '#7c3aed' },
              ].map((f) => {
                const active = queueFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setQueueFilter(f.id)}
                    style={{
                      padding: '0.4rem 0.78rem',
                      borderRadius: '99px',
                      border: active ? `2px solid ${f.color}` : '1px solid var(--border-color)',
                      background: active ? `${f.color}18` : 'var(--bg-primary)',
                      color: active ? f.color : 'var(--text-primary)',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            {/* Tabela da Fila */}
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--border-color)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                    <th style={{ padding: '0.55rem 0.5rem' }}>FT / Produto</th>
                    <th style={{ padding: '0.55rem 0.5rem' }}>Selo de Licença / IP</th>
                    <th style={{ padding: '0.55rem 0.5rem', textAlign: 'right' }}>Tempo/un</th>
                    <th style={{ padding: '0.55rem 0.5rem', textAlign: 'right' }}>Preço Ref.</th>
                    <th style={{ padding: '0.55rem 0.5rem', textAlign: 'right' }}>Lucro/Hora A1</th>
                    <th style={{ padding: '0.55rem 0.5rem', textAlign: 'center' }}>Estoque</th>
                    <th style={{ padding: '0.55rem 0.5rem', textAlign: 'center' }}>Canais</th>
                    <th style={{ padding: '0.55rem 0.5rem', textAlign: 'right' }}>Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredQueue.slice(0, 60).map((ft) => (
                    <tr key={ft.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '0.58rem 0.5rem' }}>
                        <div style={{ fontWeight: 700 }}>
                          <span style={{ color: '#7c3aed', marginRight: '0.35rem' }}>{ft.id}</span>
                          {ft.name}
                        </div>
                        {ft.ipRisk.level !== 'none' && (
                          <div style={{ fontSize: '0.73rem', color: ft.ipRisk.level === 'blocked' ? '#dc2626' : '#b45309', marginTop: '0.15rem', fontWeight: 600 }}>
                            ⚠️ {ft.ipRisk.tip}
                          </div>
                        )}
                        {ft.sales90Qty > 0 && (
                          <div style={{ fontSize: '0.73rem', color: '#059669', marginTop: '0.12rem' }}>
                            🔥 {ft.sales90Qty} un vendidas nos últimos 90d ({fmtBRL(ft.sales90Rev)})
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '0.58rem 0.5rem', minWidth: '195px' }}>
                        <select
                          value={ft.licencaStatus}
                          disabled={updatingFtId === ft.id}
                          onChange={(e) => handleUpdateFtLicense(ft, e.target.value)}
                          style={{
                            width: '100%',
                            padding: '0.34rem 0.5rem',
                            borderRadius: '8px',
                            border: `1px solid ${ft.licMeta.border}`,
                            background: ft.licMeta.bg,
                            color: ft.licMeta.color,
                            fontSize: '0.77rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {LICENSE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value} style={{ color: '#0f172a', background: '#fff' }}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td style={{ padding: '0.58rem 0.5rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {ft.unitHours > 0 ? `${ft.unitHours.toFixed(2)}h` : '—'}
                      </td>
                      <td style={{ padding: '0.58rem 0.5rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div>{fmtBRL(ft.precoRef)}</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                          {ft.margemEst.toFixed(0)}% líq.
                        </div>
                      </td>
                      <td style={{ padding: '0.58rem 0.5rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            fontWeight: 800,
                            padding: '0.2rem 0.5rem',
                            borderRadius: '8px',
                            background: ft.lucroHora >= 4 ? '#ecfdf5' : ft.lucroHora >= 2.5 ? '#fffbeb' : '#fef2f2',
                            color: ft.lucroHora >= 4 ? '#059669' : ft.lucroHora >= 2.5 ? '#b45309' : '#dc2626',
                          }}
                        >
                          {fmtBRL(ft.lucroHora)}/h
                        </span>
                      </td>
                      <td style={{ padding: '0.58rem 0.5rem', textAlign: 'center', fontWeight: 700 }}>
                        {ft.estoque} un
                      </td>
                      <td style={{ padding: '0.58rem 0.5rem', textAlign: 'center', whiteSpace: 'nowrap', fontSize: '0.74rem' }}>
                        <span style={{ opacity: ft.ch.ml ? 1 : 0.25, marginRight: '4px' }} title="Mercado Livre">ML</span>
                        <span style={{ opacity: ft.ch.shopee ? 1 : 0.25, marginRight: '4px' }} title="Shopee">SHP</span>
                        <span style={{ opacity: ft.ch.site ? 1 : 0.25 }} title="Site Oficial">SITE</span>
                      </td>
                      <td style={{ padding: '0.58rem 0.5rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          disabled={ft.licencaStatus === 'marca_bloqueada'}
                          onClick={() => navigate(`/gerador-anuncios?ft=${encodeURIComponent(ft.id)}`)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            padding: '0.36rem 0.68rem',
                            borderRadius: '8px',
                            border: 'none',
                            background: ft.licencaStatus === 'marca_bloqueada' ? '#cbd5e1' : '#7c3aed',
                            color: '#fff',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            cursor: ft.licencaStatus === 'marca_bloqueada' ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <Rocket size={13} />
                          Anunciar
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredQueue.length === 0 && (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '1.8rem', color: 'var(--text-secondary)' }}>
                        Nenhuma FT encontrada neste filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {filteredQueue.length > 60 && (
                <div style={{ textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.6rem' }}>
                  Mostrando as 60 mais relevantes de {filteredQueue.length} FTs. Use a busca acima para localizar outra FT.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-ABA 2: RADAR MERCADO LIVRE + IA CAÇADORA DE VENCEDORES            */}
      {/* ===================================================================== */}
      {activeTab === 'ferramentas' && toolTab === 'radar' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          {/* Bloco 1: IA Caçadora de Produtos Vencedores */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.8rem', marginBottom: '0.8rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.08rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <Sparkles size={19} style={{ color: '#7c3aed' }} />
                  IA Caçadora de Produtos Vencedores (100% Sem Marca Registrada)
                </h3>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Gera 8 ideias de alto Lucro/Hora personalizadas p/ a Bambu Lab A1 e p/ o diferencial exclusivo de vocês: <strong>3D + Acrílico</strong>!
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.9rem' }}>
              {[
                { id: 'hibrido_acrilico', label: '💎 3D c/ Complemento Simples Acrílico', color: '#7c3aed' },
                { id: 'geral_3d', label: '⚡ 3D Rápido Monocor (Alto Lucro/h)', color: '#059669' },
                { id: 'stlflix_tendencia', label: '🎬 Estilo STLFlix / Viral TikTok', color: '#ec4899' },
                { id: 'sazonal', label: `📅 Sazonal (${seasonalEvents[0]?.name || 'Próx. 45d'})`, color: '#f59e0b' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={aiLoading}
                  onClick={() => handleGenerateAiWinners(m.id)}
                  style={{
                    padding: '0.52rem 0.95rem',
                    borderRadius: '10px',
                    border: aiMode === m.id ? `2px solid ${m.color}` : '1px solid var(--border-color)',
                    background: aiMode === m.id ? m.color : 'var(--bg-primary)',
                    color: aiMode === m.id ? '#fff' : 'var(--text-primary)',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    cursor: aiLoading ? 'wait' : 'pointer',
                  }}
                >
                  {aiLoading && aiMode === m.id ? '⏳ Gerando 8 ideias...' : m.label}
                </button>
              ))}
            </div>

            {aiIdeas.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '0.75rem' }}>
                {aiIdeas.map((idea, idx) => {
                  const lic = LICENSE_MAP[idea.origem_sugerida] || LICENSE_MAP.autoral_meshy;
                  const econ = idea.economics || {};
                  return (
                    <div
                      key={idx}
                      style={{
                        padding: '0.85rem',
                        borderRadius: '12px',
                        background: 'var(--bg-primary)',
                        border: '1px solid var(--border-color)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '0.55rem',
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', marginBottom: '0.35rem' }}>
                          <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '0.16rem 0.5rem', borderRadius: '99px', background: lic.bg, color: lic.color, border: `1px solid ${lic.border}` }}>
                            {lic.shortLabel}
                          </span>
                          <span style={{ fontSize: '0.78rem', fontWeight: 800, color: (econ.lucroHora || 0) >= 3.5 ? '#059669' : '#b45309' }}>
                            ~{fmtBRL(econ.lucroHora)}/h
                          </span>
                        </div>
                        <div style={{ fontWeight: 800, fontSize: '0.94rem' }}>{idea.nome}</div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                          {idea.categoria} • ~{idea.peso_est_g}g • ~{idea.tempo_est_h}h • Venda est.: <strong>{fmtBRL(idea.preco_venda_est)}</strong>
                        </div>
                        <p style={{ margin: '0.4rem 0 0', fontSize: '0.79rem', lineHeight: 1.38 }}>
                          {idea.porque_vende}
                        </p>
                        {idea.diferencial_aem3d && (
                          <p style={{ margin: '0.28rem 0 0', fontSize: '0.77rem', color: '#7c3aed', fontWeight: 600 }}>
                            💡 {idea.diferencial_aem3d}
                          </p>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', paddingTop: '0.4rem', borderTop: '1px solid var(--border-color)' }}>
                        <button
                          type="button"
                          onClick={() =>
                            handleAnalyzeRadarQuery(idea.termo_busca_ml || idea.nome, {
                              pesoGramas: idea.peso_est_g,
                              tempoHoras: idea.tempo_est_h,
                              custoAcessorios: idea.custo_acessorio_est,
                              licenseStatus: idea.origem_sugerida,
                            })
                          }
                          style={{
                            flex: 1,
                            padding: '0.38rem 0.55rem',
                            borderRadius: '8px',
                            border: '1px solid #0ea5e9',
                            background: '#0ea5e916',
                            color: '#0284c7',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          🔍 Checar no ML
                        </button>
                        <button
                          type="button"
                          onClick={() => sendIdeaToValidator(idea)}
                          style={{
                            flex: 1,
                            padding: '0.38rem 0.55rem',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#7c3aed',
                            color: '#fff',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          🧪 Validar / Criar FT
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bloco 2: Busca Ao Vivo no Mercado Livre + Tendências Oficiais */}
          <div style={cardStyle}>
            <h3 style={{ margin: '0 0 0.65rem', fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Search size={18} style={{ color: '#0ea5e9' }} />
              Pesquisar Concorrência no Mercado Livre + Tendências Oficiais
            </h3>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAnalyzeRadarQuery();
              }}
              style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}
            >
              <input
                type="text"
                value={radarQuery}
                onChange={(e) => setRadarQuery(e.target.value)}
                placeholder="Ex: organizador maquiagem acrilico, luminaria led personalizada, porta pincel..."
                style={{ ...inputStyle, flex: '1 1 320px' }}
              />
              <button
                type="submit"
                disabled={radarLoading}
                style={{
                  padding: '0.58rem 1.15rem',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#0ea5e9',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: radarLoading ? 'wait' : 'pointer',
                }}
              >
                {radarLoading ? '⏳ Analisando ML...' : '🔍 Analisar Mercado'}
              </button>
            </form>

            {/* Atalhos Curados 3D & 3D+Acrílico */}
            {presets3d.length > 0 && (
              <div style={{ marginBottom: '0.85rem' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                  ⚡ Atalhos de Alto Retorno (3D &amp; 3D + Acrílico) — clique para analisar:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {presets3d.map((p) => (
                    <button
                      key={p.keyword}
                      type="button"
                      onClick={() => handleAnalyzeRadarQuery(p.keyword)}
                      style={{
                        padding: '0.32rem 0.65rem',
                        borderRadius: '99px',
                        border: '1px solid var(--border-color)',
                        background: 'var(--bg-primary)',
                        color: 'var(--text-primary)',
                        fontSize: '0.77rem',
                        cursor: 'pointer',
                      }}
                    >
                      <strong>{p.keyword}</strong>{' '}
                      <span style={{ color: '#7c3aed', fontSize: '0.71rem' }}>({p.tag})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Tendências Oficiais ML */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.45rem' }}>
                <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  📈 Tendências Oficiais Mercado Livre Brasil:
                </span>
                <select
                  value={trendCat}
                  onChange={(e) => {
                    setTrendCat(e.target.value);
                    handleLoadTrends(e.target.value);
                  }}
                  style={{ ...inputStyle, width: 'auto', padding: '0.25rem 0.55rem', fontSize: '0.76rem' }}
                >
                  {ML_TREND_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
                {loadingTrends && <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Carregando...</span>}
              </div>

              {mlTrends.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.38rem' }}>
                  {mlTrends.slice(0, 20).map((t, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleAnalyzeRadarQuery(t.keyword)}
                      style={{
                        padding: '0.28rem 0.62rem',
                        borderRadius: '8px',
                        border: '1px solid #0ea5e944',
                        background: '#0ea5e910',
                        color: 'var(--text-primary)',
                        fontSize: '0.76rem',
                        cursor: 'pointer',
                      }}
                    >
                      #{i + 1} {t.keyword}
                    </button>
                  ))}
                </div>
              ) : (
                !loadingTrends && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    Use os atalhos acima ou pesquise qualquer termo diretamente no campo de busca!
                  </div>
                )
              )}
            </div>
          </div>

          {/* Resultado da Análise de Mercado ML */}
          {radarResult && (
            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.8rem', marginBottom: '0.85rem' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '1.12rem' }}>📊 Raio-X ML: “{radarResult.query}”</h3>
                    <span
                      style={{
                        padding: '0.22rem 0.65rem',
                        borderRadius: '99px',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        background: vereditoBadgeStyle(radarResult.evaluation?.veredito).bg,
                        color: vereditoBadgeStyle(radarResult.evaluation?.veredito).color,
                        border: `1px solid ${vereditoBadgeStyle(radarResult.evaluation?.veredito).border}`,
                      }}
                    >
                      Nota {radarResult.evaluation?.score}/100 • {radarResult.evaluation?.vereditoLabel}
                    </span>
                    {radarResult.market?.source === 'ai_estimate' && (
                      <span style={{ fontSize: '0.72rem', padding: '0.18rem 0.5rem', borderRadius: '8px', background: '#fffbeb', color: '#b45309' }}>
                        Estimativa IA (ML limitou busca direta)
                      </span>
                    )}
                  </div>
                  {radarResult.market?.aiNote && (
                    <p style={{ margin: '0.3rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      {radarResult.market.aiNote}
                    </p>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setValForm((p) => ({
                        ...p,
                        nome: radarResult.query,
                        queryMl: radarResult.query,
                        precoManual: String(radarResult.market?.medianPrice || radarResult.market?.avgPrice || ''),
                      }));
                      setValResult(radarResult);
                      openTool('validador');
                    }}
                    style={{
                      padding: '0.45rem 0.8rem',
                      borderRadius: '9px',
                      border: 'none',
                      background: '#7c3aed',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                    }}
                  >
                    🧪 Ajustar Peso/Tempo no Validador
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveOpportunity({
                        origem: 'radar_ml',
                        nome: radarResult.query,
                        licenca_status: inferDefaultLicense(radarResult.query),
                        peso_gramas: radarResult.economics?.pesoUnitGramas || 65,
                        tempo_horas: radarResult.economics?.tempoUnitHoras || 2.2,
                        preco_mercado_medio: radarResult.market?.medianPrice || radarResult.market?.avgPrice || 0,
                        preco_sugerido: radarResult.economics?.precoSaudavel30 || 0,
                        margem_estimada_pct: radarResult.economics?.margemPerc || 0,
                        lucro_hora: radarResult.economics?.lucroHora || 0,
                        concorrentes_count: radarResult.market?.totalResults || 0,
                        full_pct: radarResult.market?.fullPct || 0,
                        score: radarResult.evaluation?.score || 0,
                        veredito: radarResult.evaluation?.veredito || 'avaliar',
                        thumbnail_url: radarResult.market?.competitors?.[0]?.thumbnail || '',
                        link_referencia: radarResult.market?.competitors?.[0]?.permalink || '',
                      })
                    }
                    style={{
                      padding: '0.45rem 0.8rem',
                      borderRadius: '9px',
                      border: '1px solid var(--border-color)',
                      background: 'var(--bg-primary)',
                      color: 'var(--text-primary)',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                    }}
                  >
                    ⭐ Salvar Oportunidade
                  </button>
                </div>
              </div>

              {/* KPIs do Mercado */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.6rem', marginBottom: '0.9rem' }}>
                <div style={{ padding: '0.65rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>Preço Médio / Mediana</div>
                  <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                    {fmtBRL(radarResult.market?.medianPrice || radarResult.market?.avgPrice)}
                  </div>
                  <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                    Mín {fmtBRL(radarResult.market?.minPrice)} • Máx {fmtBRL(radarResult.market?.maxPrice)}
                  </div>
                </div>
                <div style={{ padding: '0.65rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>Concorrentes / FULL</div>
                  <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                    {(radarResult.market?.totalResults || 0).toLocaleString('pt-BR')} anúncios
                  </div>
                  <div style={{ fontSize: '0.71rem', color: (radarResult.market?.fullPct || 0) <= 30 ? '#059669' : '#d97706', fontWeight: 700 }}>
                    {radarResult.market?.fullPct || 0}% no ML FULL
                  </div>
                </div>
                <div style={{ padding: '0.65rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>Lucro/Hora Est. A1</div>
                  <div style={{ fontWeight: 800, fontSize: '1.05rem', color: (radarResult.economics?.lucroHora || 0) >= 3.5 ? '#059669' : '#d97706' }}>
                    {fmtBRL(radarResult.economics?.lucroHora)}/h
                  </div>
                  <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                    Margem: {radarResult.economics?.margemPerc}% (c/ Simples)
                  </div>
                </div>
                <div style={{ padding: '0.65rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>Seu Preço Saudável (30%)</div>
                  <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#7c3aed' }}>
                    {fmtBRL(radarResult.economics?.precoSaudavel30)}
                  </div>
                  <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                    Piso 15%: {fmtBRL(radarResult.economics?.precoPiso15)}
                  </div>
                </div>
              </div>

              {/* Motivos do Score */}
              {Array.isArray(radarResult.evaluation?.motivos) && (
                <div style={{ padding: '0.7rem 0.9rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', marginBottom: '0.9rem' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: '0.3rem' }}>Diagnóstico Estratégico:</div>
                  <ul style={{ margin: 0, paddingLeft: '1.15rem', fontSize: '0.81rem', lineHeight: 1.5 }}>
                    {radarResult.evaluation.motivos.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Lista de Concorrentes Reais */}
              {Array.isArray(radarResult.market?.competitors) && radarResult.market.competitors.length > 0 && (
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: '0.55rem' }}>
                    Principais Concorrentes no Mercado Livre (Top {radarResult.market.competitors.length}):
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '0.6rem' }}>
                    {radarResult.market.competitors.map((c) => (
                      <a
                        key={c.id}
                        href={c.permalink}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          display: 'flex',
                          gap: '0.6rem',
                          padding: '0.55rem',
                          borderRadius: '10px',
                          background: 'var(--bg-primary)',
                          border: '1px solid var(--border-color)',
                          textDecoration: 'none',
                          color: 'inherit',
                          alignItems: 'center',
                        }}
                      >
                        {c.thumbnail && (
                          <img
                            src={c.thumbnail}
                            alt={c.title}
                            style={{ width: '54px', height: '54px', objectFit: 'contain', borderRadius: '8px', background: '#fff', flexShrink: 0 }}
                          />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.77rem', fontWeight: 600, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                            {c.title}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.25rem' }}>
                            <strong style={{ color: '#059669', fontSize: '0.86rem' }}>{fmtBRL(c.price)}</strong>
                            {c.isFull && (
                              <span style={{ fontSize: '0.67rem', fontWeight: 800, color: '#059669', background: '#ecfdf5', padding: '1px 5px', borderRadius: '5px' }}>
                                ⚡ FULL
                              </span>
                            )}
                          </div>
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-ABA 3: VALIDADOR PRÉ-IMPRESSÃO (STLFLIX / AUTORAL / 3D+ACRÍLICO)  */}
      {/* ===================================================================== */}
      {activeTab === 'ferramentas' && toolTab === 'validador' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(370px, 1fr))', gap: '1rem' }}>
            {/* Formulário */}
            <form onSubmit={handleRunValidator} style={cardStyle}>
              <h3 style={{ margin: '0 0 0.3rem', fontSize: '1.08rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <FlaskConical size={19} style={{ color: '#7c3aed' }} />
                Testar Produto ANTES de Imprimir na A1
              </h3>
              <p style={{ margin: '0 0 0.9rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Informe os dados do fatiador (Bambu Studio) + licença/acessório. O sistema pesquisa o mercado, checa risco de marca e diz se vale a hora de máquina!
              </p>

              <div style={{ display: 'grid', gap: '0.7rem' }}>
                <div>
                  <label style={{ fontSize: '0.79rem', fontWeight: 700, display: 'block', marginBottom: '0.25rem' }}>
                    Nome do Produto *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Luminária LED Base 3D + Acrílico Coração, ou Dragão Articulado STLFlix"
                    value={valForm.nome}
                    onChange={(e) => setValForm((p) => ({ ...p, nome: e.target.value }))}
                    style={inputStyle}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                  <div>
                    <label style={{ fontSize: '0.79rem', fontWeight: 700, display: 'block', marginBottom: '0.25rem' }}>
                      Origem / Licença (Blindagem IP)
                    </label>
                    <select
                      value={valForm.licenseStatus}
                      onChange={(e) => setValForm((p) => ({ ...p, licenseStatus: e.target.value }))}
                      style={inputStyle}
                    >
                      {LICENSE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '0.79rem', fontWeight: 700, display: 'block', marginBottom: '0.25rem' }}>
                      Termo p/ buscar no ML (opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Se vazio, usa o nome acima"
                      value={valForm.queryMl}
                      onChange={(e) => setValForm((p) => ({ ...p, queryMl: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.55rem' }}>
                  <div>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '0.25rem' }}>
                      Peso Mesa (g)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={valForm.pesoGramas}
                      onChange={(e) => setValForm((p) => ({ ...p, pesoGramas: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '0.25rem' }}>
                      Tempo Mesa
                    </label>
                    <input
                      type="text"
                      placeholder="02:30"
                      value={valForm.tempoStr}
                      onChange={(e) => setValForm((p) => ({ ...p, tempoStr: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '0.25rem' }}>
                      Peças/Mesa
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={valForm.qtdMesa}
                      onChange={(e) => setValForm((p) => ({ ...p, qtdMesa: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '0.25rem' }}>
                      Acess./Acrílico (R$)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={valForm.custoAcessorios}
                      onChange={(e) => setValForm((p) => ({ ...p, custoAcessorios: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: '0.6rem' }}>
                  <div>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '0.25rem' }}>
                      Preço Ref. Manual (opcional R$)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      placeholder="Auto pelo ML"
                      value={valForm.precoManual}
                      onChange={(e) => setValForm((p) => ({ ...p, precoManual: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700, display: 'block', marginBottom: '0.25rem' }}>
                      Observação / Diferencial
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Vai com espelho acrílico cortado a laser"
                      value={valForm.notas}
                      onChange={(e) => setValForm((p) => ({ ...p, notas: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={valLoading}
                  style={{
                    padding: '0.7rem 1rem',
                    borderRadius: '11px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #7c3aed, #0ea5e9)',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '0.92rem',
                    cursor: valLoading ? 'wait' : 'pointer',
                  }}
                >
                  {valLoading ? '⏳ Validando no Mercado Livre & Calculando Lucro/Hora...' : '🧪 Validar Produto Agora'}
                </button>
              </div>
            </form>

            {/* Cartão de Veredito */}
            <div style={cardStyle}>
              {!valResult ? (
                <div style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-secondary)' }}>
                  <FlaskConical size={44} style={{ opacity: 0.35, marginBottom: '0.75rem' }} />
                  <strong style={{ color: 'var(--text-primary)', fontSize: '1rem' }}>Pronto para testar sua próxima ideia!</strong>
                  <p style={{ fontSize: '0.84rem', maxWidth: '360px', marginTop: '0.35rem' }}>
                    Preencha peso e tempo do Bambu Studio ao lado para ver o <strong>Lucro/Hora real na A1</strong>, o risco de marca registrada e se vale criar a FT.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                  <div
                    style={{
                      padding: '0.85rem 1rem',
                      borderRadius: '12px',
                      background: vereditoBadgeStyle(valResult.evaluation?.veredito).bg,
                      border: `1.5px solid ${vereditoBadgeStyle(valResult.evaluation?.veredito).border}`,
                      color: vereditoBadgeStyle(valResult.evaluation?.veredito).color,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.6rem',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase' }}>Veredito Pré-Impressão</div>
                      <div style={{ fontSize: '1.08rem', fontWeight: 900 }}>{valResult.evaluation?.vereditoLabel}</div>
                    </div>
                    <div style={{ textAlign: 'center', padding: '0.35rem 0.7rem', borderRadius: '10px', background: '#ffffffb8' }}>
                      <div style={{ fontSize: '0.68rem', fontWeight: 700 }}>NOTA</div>
                      <div style={{ fontSize: '1.35rem', fontWeight: 900, lineHeight: 1 }}>{valResult.evaluation?.score}</div>
                    </div>
                  </div>

                  {/* 4 KPIs */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.55rem' }}>
                    <div style={{ padding: '0.62rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Lucro/Hora na A1</div>
                      <div style={{ fontSize: '1.2rem', fontWeight: 800, color: (valResult.economics?.lucroHora || 0) >= 3.5 ? '#059669' : '#d97706' }}>
                        {fmtBRL(valResult.economics?.lucroHora)}/h
                      </div>
                      <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                        Tempo/un: {valResult.economics?.tempoUnitHoras}h • Custo: {fmtBRL(valResult.economics?.custoFisicoUnit)}
                      </div>
                    </div>

                    <div style={{ padding: '0.62rem', borderRadius: '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>No Preço de Mercado ({fmtBRL(valResult.economics?.evalPrice)})</div>
                      <div style={{ fontSize: '1.2rem', fontWeight: 800, color: (valResult.economics?.margemPerc || 0) >= 20 ? '#059669' : '#dc2626' }}>
                        {fmtBRL(valResult.economics?.lucroUnit)} ({valResult.economics?.margemPerc}%)
                      </div>
                      <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                        Piso 15%: {fmtBRL(valResult.economics?.precoPiso15)} • 30%: {fmtBRL(valResult.economics?.precoSaudavel30)}
                      </div>
                    </div>
                  </div>

                  {/* Motivos */}
                  <ul style={{ margin: 0, paddingLeft: '1.15rem', fontSize: '0.81rem', lineHeight: 1.48 }}>
                    {(valResult.evaluation?.motivos || []).map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>

                  {/* Botões de Ação */}
                  <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveOpportunity({
                          origem: 'validador',
                          nome: valForm.nome,
                          licenca_status: valForm.licenseStatus,
                          peso_gramas: valResult.economics?.pesoUnitGramas,
                          tempo_horas: valResult.economics?.tempoUnitHoras,
                          custo_acessorios: parseNumber(valForm.custoAcessorios),
                          preco_mercado_medio: valResult.economics?.evalPrice,
                          preco_sugerido: valResult.economics?.precoSaudavel30,
                          margem_estimada_pct: valResult.economics?.margemPerc,
                          lucro_hora: valResult.economics?.lucroHora,
                          concorrentes_count: valResult.market?.totalResults || 0,
                          full_pct: valResult.market?.fullPct || 0,
                          score: valResult.evaluation?.score || 0,
                          veredito: valResult.evaluation?.veredito || 'avaliar',
                          notas: valForm.notas,
                          thumbnail_url: valResult.market?.competitors?.[0]?.thumbnail || '',
                        })
                      }
                      style={{
                        flex: '1 1 160px',
                        padding: '0.6rem 0.85rem',
                        borderRadius: '10px',
                        border: '1px solid var(--border-color)',
                        background: 'var(--bg-primary)',
                        color: 'var(--text-primary)',
                        fontWeight: 700,
                        fontSize: '0.83rem',
                        cursor: 'pointer',
                      }}
                    >
                      💾 Salvar p/ Depois
                    </button>

                    <button
                      type="button"
                      disabled={creatingFtFromOpp}
                      onClick={async () => {
                        const saved = await handleSaveOpportunity({
                          origem: 'validador',
                          nome: valForm.nome,
                          licenca_status: valForm.licenseStatus,
                          peso_gramas: valResult.economics?.pesoUnitGramas,
                          tempo_horas: valResult.economics?.tempoUnitHoras,
                          custo_acessorios: parseNumber(valForm.custoAcessorios),
                          preco_mercado_medio: valResult.economics?.evalPrice,
                          preco_sugerido: valResult.economics?.precoSaudavel30,
                          margem_estimada_pct: valResult.economics?.margemPerc,
                          lucro_hora: valResult.economics?.lucroHora,
                          concorrentes_count: valResult.market?.totalResults || 0,
                          full_pct: valResult.market?.fullPct || 0,
                          score: valResult.evaluation?.score || 0,
                          veredito: 'criado_ft',
                          notas: valForm.notas,
                        });
                        await handleCreateFtAndOpenGenerator({
                          nome: valForm.nome,
                          pesoGramas: parseNumber(valForm.pesoGramas),
                          tempoHoras: parseFlexibleHours(valForm.tempoStr) || 2,
                          qtdMesa: parseInt(valForm.qtdMesa, 10) || 1,
                          custoAcessorios: parseNumber(valForm.custoAcessorios),
                          licencaStatus: valForm.licenseStatus,
                          oppId: saved?.id || null,
                        });
                      }}
                      style={{
                        flex: '1.5 1 210px',
                        padding: '0.6rem 0.9rem',
                        borderRadius: '10px',
                        border: 'none',
                        background: '#059669',
                        color: '#fff',
                        fontWeight: 800,
                        fontSize: '0.84rem',
                        cursor: creatingFtFromOpp ? 'wait' : 'pointer',
                      }}
                    >
                      🚀 Aprovar, Criar FT e Abrir Gerador
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Banco de Oportunidades Salvas */}
          <div style={cardStyle}>
            <h3 style={{ margin: '0 0 0.7rem', fontSize: '1.02rem' }}>
              ⭐ Banco de Oportunidades Salvas ({savedOpps.length})
            </h3>
            {savedOpps.length === 0 ? (
              <div style={{ padding: '1.4rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
                Nenhuma oportunidade salva ainda. Valide um produto acima ou salve ideias do Radar ML / AvantPro!
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid var(--border-color)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                      <th style={{ padding: '0.5rem' }}>Produto</th>
                      <th style={{ padding: '0.5rem' }}>Origem / Licença</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right' }}>Mercado</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right' }}>Lucro/Hora</th>
                      <th style={{ padding: '0.5rem', textAlign: 'center' }}>Score</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right' }}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {savedOpps.map((o) => {
                      const lic = LICENSE_MAP[o.licenca_status] || LICENSE_MAP.makerworld_validar;
                      return (
                        <tr key={o.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td style={{ padding: '0.55rem 0.5rem' }}>
                            <div style={{ fontWeight: 700 }}>{o.nome}</div>
                            {o.notas && <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>{o.notas}</div>}
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem' }}>
                            <span style={{ fontSize: '0.73rem', fontWeight: 700, padding: '0.16rem 0.5rem', borderRadius: '99px', background: lic.bg, color: lic.color, border: `1px solid ${lic.border}` }}>
                              {lic.shortLabel}
                            </span>
                            <span style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', marginLeft: '0.4rem' }}>
                              ({o.origem})
                            </span>
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right' }}>
                            {fmtBRL(o.preco_mercado_medio)}
                            <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                              {Number(o.margem_estimada_pct || 0).toFixed(0)}% líq.
                            </div>
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontWeight: 800, color: Number(o.lucro_hora) >= 3.5 ? '#059669' : '#b45309' }}>
                            {fmtBRL(o.lucro_hora)}/h
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', textAlign: 'center' }}>
                            <span style={{ fontWeight: 800, padding: '0.2rem 0.5rem', borderRadius: '8px', background: vereditoBadgeStyle(o.veredito).bg, color: vereditoBadgeStyle(o.veredito).color }}>
                              {o.score}/100
                            </span>
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            {o.ft_id ? (
                              <button
                                type="button"
                                onClick={() => navigate(`/gerador-anuncios?ft=${encodeURIComponent(o.ft_id)}`)}
                                style={{ padding: '0.32rem 0.6rem', borderRadius: '8px', border: 'none', background: '#0ea5e9', color: '#fff', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', marginRight: '0.35rem' }}
                              >
                                Abrir {o.ft_id}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  handleCreateFtAndOpenGenerator({
                                    nome: o.nome,
                                    pesoGramas: o.peso_gramas || 60,
                                    tempoHoras: o.tempo_horas || 2,
                                    custoAcessorios: o.custo_acessorios || 0,
                                    licencaStatus: o.licenca_status,
                                    oppId: o.id,
                                  })
                                }
                                style={{ padding: '0.32rem 0.6rem', borderRadius: '8px', border: 'none', background: '#059669', color: '#fff', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', marginRight: '0.35rem' }}
                              >
                                🚀 Criar FT
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteOpportunity(o.id)}
                              style={{ padding: '0.32rem 0.45rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'transparent', color: '#dc2626', cursor: 'pointer' }}
                              title="Excluir"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-ABA 4: IMPORTADOR AVANTPRO (CSV / EXCEL)                          */}
      {/* ===================================================================== */}
      {activeTab === 'ferramentas' && toolTab === 'avantpro' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.8rem', marginBottom: '0.85rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.08rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <FileSpreadsheet size={19} style={{ color: '#f59e0b' }} />
                  Importador AvantPro (CSV) × Lucro/Hora Bambu Lab A1
                </h3>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Exporte sua pesquisa do <strong>AvantPro</strong> em CSV e suba aqui: o sistema cruza <strong>vendas reais/mês × custo 3D × trava IP</strong> e ranqueia automaticamente os campeões!
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadSampleCsv}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.45rem 0.8rem',
                  borderRadius: '9px',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-primary)',
                  color: 'var(--text-primary)',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Download size={14} />
                Baixar CSV de Teste
              </button>
            </div>

            {/* Padrões iniciais p/ cálculo */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.6rem', marginBottom: '0.85rem' }}>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, display: 'block', marginBottom: '0.2rem' }}>Peso padrão (g)</label>
                <input type="number" value={csvDefaultPeso} onChange={(e) => setCsvDefaultPeso(e.target.value)} style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, display: 'block', marginBottom: '0.2rem' }}>Tempo padrão A1 (h)</label>
                <input type="number" step="0.2" value={csvDefaultTempo} onChange={(e) => setCsvDefaultTempo(e.target.value)} style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, display: 'block', marginBottom: '0.2rem' }}>Acessório/Acrílico (R$)</label>
                <input type="number" step="0.5" value={csvDefaultAcessorio} onChange={(e) => setCsvDefaultAcessorio(e.target.value)} style={inputStyle} />
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem',
                    width: '100%',
                    padding: '0.6rem 0.9rem',
                    borderRadius: '10px',
                    background: '#f59e0b',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                  }}
                >
                  <Upload size={16} />
                  Subir CSV do AvantPro
                  <input type="file" accept=".csv,.txt,.tsv" onChange={handleCsvFileUpload} style={{ display: 'none' }} />
                </label>
              </div>
            </div>

            {/* Opção de colar CSV direto */}
            <details style={{ fontSize: '0.82rem' }}>
              <summary style={{ cursor: 'pointer', color: 'var(--text-secondary)', fontWeight: 600 }}>
                Ou colar tabela / CSV manualmente (Ctrl+V do Excel ou AvantPro)
              </summary>
              <div style={{ marginTop: '0.55rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <textarea
                  rows={4}
                  value={csvRaw}
                  onChange={(e) => setCsvRaw(e.target.value)}
                  placeholder="Titulo;Preco;Vendas 30d;Full;Concorrentes"
                  style={{ ...inputStyle, fontFamily: 'monospace', fontSize: '0.78rem' }}
                />
                <div>
                  <button
                    type="button"
                    onClick={handleParsePastedCsv}
                    style={{ padding: '0.45rem 0.9rem', borderRadius: '9px', border: 'none', background: '#0ea5e9', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Processar Tabela Colada
                  </button>
                </div>
              </div>
            </details>
          </div>

          {/* Ranking dos Produtos Importados */}
          {csvRows.length > 0 && (
            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.8rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.02rem' }}>
                  🏆 Ranking Combinado: Demanda AvantPro × Lucro/Hora A1 ({rankedCsvRows.length} exibidos)
                </h3>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={csvOnlySafe} onChange={(e) => setCsvOnlySafe(e.target.checked)} />
                  Ocultar automaticamente marcas registradas (BPP)
                </label>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid var(--border-color)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                      <th style={{ padding: '0.5rem' }}>Produto (AvantPro)</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right' }}>Preço ML</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right' }}>Vendas/Mês</th>
                      <th style={{ padding: '0.5rem', textAlign: 'center' }}>Peso (g) / Tempo (h)</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right' }}>Lucro/Hora A1</th>
                      <th style={{ padding: '0.5rem', textAlign: 'center' }}>Score</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right' }}>Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankedCsvRows.map((row) => (
                      <tr key={row.rowId} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '0.55rem 0.5rem' }}>
                          <div style={{ fontWeight: 700 }}>{row.nome}</div>
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', display: 'flex', gap: '0.5rem', marginTop: '0.15rem' }}>
                            <span>{row.isFull ? '⚡ FULL' : '📦 Não-Full (brecha!)'}</span>
                            {row.concorrentes > 0 && <span>• {row.concorrentes} concorrentes</span>}
                            {row.ip.level !== 'none' && <span style={{ color: '#dc2626', fontWeight: 700 }}>• ⚠️ {row.ip.tip}</span>}
                          </div>
                        </td>
                        <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontWeight: 700 }}>
                          {fmtBRL(row.preco)}
                        </td>
                        <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right' }}>
                          <strong>{row.vendasMes}</strong> un/mês
                          <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>{fmtBRL(row.faturamento)}</div>
                        </td>
                        <td style={{ padding: '0.55rem 0.5rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <input
                            type="number"
                            value={row.pesoGramas}
                            onChange={(e) =>
                              setCsvRows((prev) =>
                                prev.map((r) => (r.rowId === row.rowId ? { ...r, pesoGramas: parseNumber(e.target.value) } : r))
                              )
                            }
                            style={{ width: '54px', padding: '0.2rem 0.3rem', borderRadius: '6px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)', marginRight: '4px', textAlign: 'center' }}
                            title="Peso em gramas"
                          />
                          g /
                          <input
                            type="number"
                            step="0.2"
                            value={row.tempoHoras}
                            onChange={(e) =>
                              setCsvRows((prev) =>
                                prev.map((r) => (r.rowId === row.rowId ? { ...r, tempoHoras: parseNumber(e.target.value) } : r))
                              )
                            }
                            style={{ width: '50px', padding: '0.2rem 0.3rem', borderRadius: '6px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)', marginLeft: '4px', textAlign: 'center' }}
                            title="Tempo em horas na A1"
                          />
                          h
                        </td>
                        <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <strong style={{ color: row.ret.lucroHora >= 3.5 ? '#059669' : row.ret.lucroHora >= 2 ? '#b45309' : '#dc2626' }}>
                            {fmtBRL(row.ret.lucroHora)}/h
                          </strong>
                          <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>{row.ret.margem}% líq.</div>
                        </td>
                        <td style={{ padding: '0.55rem 0.5rem', textAlign: 'center' }}>
                          <span
                            style={{
                              fontWeight: 800,
                              padding: '0.22rem 0.55rem',
                              borderRadius: '8px',
                              background: row.score >= 70 ? '#ecfdf5' : row.score >= 48 ? '#fffbeb' : '#fef2f2',
                              color: row.score >= 70 ? '#059669' : row.score >= 48 ? '#b45309' : '#dc2626',
                            }}
                          >
                            {row.score}
                          </span>
                        </td>
                        <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            onClick={() =>
                              handleSaveOpportunity({
                                origem: 'avantpro',
                                nome: row.nome,
                                licenca_status: row.licencaStatus,
                                peso_gramas: row.pesoGramas,
                                tempo_horas: row.tempoHoras,
                                custo_acessorios: row.custoAcessorios,
                                preco_mercado_medio: row.preco,
                                preco_sugerido: row.preco,
                                margem_estimada_pct: row.ret.margem,
                                lucro_hora: row.ret.lucroHora,
                                vendas_mes_est: row.vendasMes,
                                concorrentes_count: row.concorrentes,
                                full_pct: row.isFull ? 100 : 0,
                                score: row.score,
                                veredito: row.score >= 70 ? 'aprovado' : row.score >= 48 ? 'kit' : 'rejeitado',
                                link_referencia: row.link,
                              })
                            }
                            style={{ padding: '0.32rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', marginRight: '0.35rem' }}
                          >
                            ⭐ Salvar
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleCreateFtAndOpenGenerator({
                                nome: row.nome,
                                pesoGramas: row.pesoGramas,
                                tempoHoras: row.tempoHoras,
                                custoAcessorios: row.custoAcessorios,
                                licencaStatus: row.licencaStatus,
                              })
                            }
                            style={{ padding: '0.32rem 0.6rem', borderRadius: '8px', border: 'none', background: '#059669', color: '#fff', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                          >
                            🚀 Criar FT
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
