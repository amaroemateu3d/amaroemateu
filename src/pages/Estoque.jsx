import { useState, useEffect, useMemo } from 'react';
import {
  Package, Search, Save, Loader, AlertCircle, Warehouse, Home as HomeIcon,
  Trash2, Plus, X, RefreshCw, Link2, ExternalLink, PauseCircle, PlayCircle,
  Settings, ChevronDown, ChevronRight, CheckCircle2, Unplug
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../supabaseClient';
import {
  getMlAuthUrl,
  getMlAppCredentials,
  saveMlAppCredentialsLocal,
  fetchStoredMlToken,
  exchangeMlCodeForToken,
  disconnectMlAccount,
  fetchStoredMlListings,
  syncListingsFromML,
  updateMlListingStock,
  updateMlListingStatus,
  collectUnmappedTargetsFromListings,
  buildFtCatalogOptions,
  parseFtTargetKey,
  saveFtMappingsAndPropagateSku,
  upsertMlListingsToDb
} from '../services/mercadolivre';
import MlFtMappingModal from '../components/vendas/MlFtMappingModal';
import {
  getShopeeAuthUrl,
  getShopeeAppCredentials,
  saveShopeeAppCredentialsLocal,
  fetchStoredShopeeToken,
  exchangeShopeeCodeForToken,
  disconnectShopeeAccount,
  fetchStoredShopeeListings,
  syncListingsFromShopee,
  updateShopeeStock,
  updateShopeeListingStatus,
  collectUnmappedTargetsFromShopeeListings,
  saveShopeeFtMappingsAndPropagateSku,
  extractShopeeCodeAndShopId
} from '../services/shopee';
import ShopeeEstoquePanel from '../components/estoque/ShopeeEstoquePanel';
import ProducaoPanel from '../components/estoque/ProducaoPanel';
import GeladeiraModal, { formatGeladeiraReturnDate, isGeladeiraReturnDue } from '../components/estoque/GeladeiraModal';
import { ShopeePasteUrlModal, ShopeeAppConfigModal } from '../components/estoque/ShopeeConfigModals';
import './Estoque.css';

const CHANNELS = [
  { id: 'ml', label: 'Mercado Livre', short: 'ML', icon: '📦', color: '#EAB308' },
  { id: 'amazon', label: 'Amazon', short: 'AMZ', icon: '🅰️', color: '#EA580C' },
  { id: 'shopee', label: 'Shopee', short: 'SHP', icon: '🛍️', color: '#EF4444' },
  { id: 'tiktok', label: 'TikTok', short: 'TTK', icon: '🎵', color: '#0F172A' },
  { id: 'site', label: 'Site Próprio', short: 'SITE', icon: '🌐', color: '#3B82F6' }
];

export default function Estoque() {
  const { profile, session } = useAuth();
  const empresaId = profile?.empresa_id || 'a0d8e8fc-66de-4e31-8c4d-eb4044c3c3a9';

  const [activeViewTab, setActiveViewTab] = useState(() => {
    if (typeof window !== 'undefined') {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (['fisico', 'producao', 'ml', 'shopee'].includes(t)) return t;
    }
    return 'fisico';
  }); // 'fisico' | 'producao' | 'ml' | 'shopee'
  const [initialProdFilter] = useState(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('filter') || '';
    }
    return '';
  });
  const [hideGeladeira, setHideGeladeira] = useState(false);
  const [geladeiraModal, setGeladeiraModal] = useState({ isOpen: false, mode: 'single', targetFt: null });
  const [savingGeladeira, setSavingGeladeira] = useState(false);
  const [productionQueue, setProductionQueue] = useState([]);
  const [recentOrders30d, setRecentOrders30d] = useState([]);
  const [siteSyncing, setSiteSyncing] = useState(false);
  const [splitSyncing, setSplitSyncing] = useState(false);

  // Regra 50/50 entre Mercado Livre e Shopee (somente produtos simples e variações de cor; ignora KITs e ML Full):
  // - 0 un -> 0 ML / 0 SHP
  // - 1 un -> 1 ML / 1 SHP (ao vender 1, o robô a cada 10 min zera o outro!)
  // - >= 2 un -> Math.ceil(n / 2) ML / Math.floor(n / 2) SHP
  // - 1 canal só -> 100% do físico naquele canal
  const computeSplit5050 = (physicalStock, hasMl, hasShopee) => {
    const phys = Math.max(0, Math.floor(Number(physicalStock || 0)));
    if (hasMl && hasShopee) {
      if (phys === 0) return { mlTarget: 0, shopeeTarget: 0 };
      if (phys === 1) return { mlTarget: 1, shopeeTarget: 1 };
      return { mlTarget: Math.ceil(phys / 2), shopeeTarget: Math.floor(phys / 2) };
    }
    if (hasMl) return { mlTarget: phys, shopeeTarget: null };
    if (hasShopee) return { mlTarget: null, shopeeTarget: phys };
    return { mlTarget: null, shopeeTarget: null };
  };
  const [shopeeToken, setShopeeToken] = useState(null);
  const [shopeeListings, setShopeeListings] = useState([]);
  const [shopeeSyncing, setShopeeSyncing] = useState(false);
  const [shopeePasteModalOpen, setShopeePasteModalOpen] = useState(false);
  const [shopeeAppConfigModalOpen, setShopeeAppConfigModalOpen] = useState(false);
  const [shopeeMappingModal, setShopeeMappingModal] = useState({ isOpen: false, items: [] });
  const [fts, setFts] = useState([]);
  const [overrides, setOverrides] = useState({});
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterAnunciados, setFilterAnunciados] = useState(false);
  const [adjustments, setAdjustments] = useState({});
  const [saving, setSaving] = useState(false);
  const [zeroModalOpen, setZeroModalOpen] = useState(false);

  // Estados da Integração Mercado Livre
  const [mlToken, setMlToken] = useState(null);
  const [mlListings, setMlListings] = useState([]);
  const [mlSyncing, setMlSyncing] = useState(false);
  const [mlSearch, setMlSearch] = useState('');
  const [mlStatusFilter, setMlStatusFilter] = useState('all'); // 'all' | 'active' | 'paused' | 'full' | 'unmapped'
  const [expandedMlItems, setExpandedMlItems] = useState({});
  const [mlStockEdits, setMlStockEdits] = useState({});
  const [mlUpdatingKey, setMlUpdatingKey] = useState(null);

  // Modais de OAuth Manual, Credenciais do App ML e Mapeamento de 1ª vez
  const [pasteUrlModalOpen, setPasteUrlModalOpen] = useState(false);
  const [pastedCodeInput, setPastedCodeInput] = useState('');
  const [appConfigModalOpen, setAppConfigModalOpen] = useState(false);
  const [appCredsForm, setAppCredsForm] = useState(() => getMlAppCredentials());
  const [mappingModal, setMappingModal] = useState({ isOpen: false, items: [] });

  // Modal de Variações
  const [varModal, setVarModal] = useState({
    isOpen: false,
    ftId: null,
    ftNome: '',
    isFirstVariation: false,
    firstName: '',
    firstSku: '',
    newName: '',
    newSku: '',
  });

  // Ordenação clicando nos títulos (ID, Produto, Estoque Galpão, Estoque Casa, Estoque Total)
  const [sortField, setSortField] = useState('id');
  const [sortAsc, setSortAsc] = useState(true);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(field === 'id' || field === 'nome');
    }
  };

  const renderSortIcon = (field) => {
    if (sortField !== field) return <span className="sort-indicator inactive">↕</span>;
    return <span className="sort-indicator active">{sortAsc ? '▲' : '▼'}</span>;
  };

  // Modal de confirmação com escolha de local (Galpão ou Casa)
  const [locationModal, setLocationModal] = useState({
    isOpen: false,
    mode: 'single',
    targetKey: null,
  });

  // Modal de clique direto no badge de Galpão ou Casa
  const [directStockModal, setDirectStockModal] = useState({
    isOpen: false,
    step: 'input',
    rowKey: null,
    location: 'galpao',
    inputValue: '',
    syncMarketplaces: true,
  });

  useEffect(() => {
    fetchEstoque();
    loadMlInitialState();
    loadShopeeInitialState();

    const channel = supabase
      .channel('realtime-estoque')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'fichas_tecnicas' },
        () => {
          fetchEstoque();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Captura automática de ?code= na URL quando retorna da autorização OAuth do Mercado Livre
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const oauthCode = params.get('code');
    const oauthShopId = params.get('shop_id');
    if (oauthCode) {
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, document.title, cleanUrl);
      if (oauthShopId) {
        setActiveViewTab('shopee');
        handleCompleteShopeeOAuth({ code: oauthCode, shopId: oauthShopId });
      } else {
        setActiveViewTab('ml');
        handleCompleteMlOAuth(oauthCode);
      }
    }
  }, []);

  // Carrega fila de produção salva na nuvem + vendas pagas dos últimos 30 dias (ML + Shopee)
  const loadProductionData = async () => {
    try {
      const SUPA_URL = import.meta.env.VITE_SUPABASE_URL;
      const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
      const headers = {
        apikey: SUPA_KEY,
        Authorization: `Bearer ${session?.access_token || SUPA_KEY}`,
      };
      const [queueResp, ordersResp] = await Promise.all([
        fetch(`${SUPA_URL}/rest/v1/ecommerce_channel_defaults?channel_id=eq.estoque_fila_producao&select=settings`, { headers }),
        fetch(`${SUPA_URL}/rest/v1/marketplace_orders_synced?status=eq.paid&order=order_date.desc&limit=600`, { headers }),
      ]);
      if (queueResp.ok) {
        const qRows = await queueResp.json();
        const savedQ = qRows?.[0]?.settings?.queue;
        if (Array.isArray(savedQ)) setProductionQueue(savedQ);
      }
      if (ordersResp.ok) {
        const oRows = await ordersResp.json();
        if (Array.isArray(oRows)) setRecentOrders30d(oRows);
      }
    } catch (e) {
      console.warn('Erro ao carregar dados de produção:', e);
    }
  };

  useEffect(() => {
    loadProductionData();
  }, [session?.access_token]);

  const handleSaveProductionQueue = async (nextQueue) => {
    setProductionQueue(nextQueue);
    try {
      const SUPA_URL = import.meta.env.VITE_SUPABASE_URL;
      const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
      await fetch(`${SUPA_URL}/rest/v1/ecommerce_channel_defaults?on_conflict=channel_id`, {
        method: 'POST',
        headers: {
          apikey: SUPA_KEY,
          Authorization: `Bearer ${session?.access_token || SUPA_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          channel_id: 'estoque_fila_producao',
          nome: 'Fila de Produção 3D (Estoque & Produção)',
          settings: { queue: nextQueue, updatedAt: new Date().toISOString() },
          empresa_id: empresaId,
        }),
      });
    } catch (e) {
      console.warn('Erro ao salvar fila de produção na nuvem:', e);
    }
  };

  const handleCompleteProductionToStock = async (rowKey, qty, location = 'galpao') => {
    const rowItem = allRows.find((r) => r.rowKey === rowKey);
    if (!rowItem || !(Number(qty) > 0)) return;
    const nextPhysicalTotal = Math.max(0, Number(rowItem.estoqueGalpao || 0) + Number(rowItem.estoqueCasa || 0) + Number(qty));
    setSaving(true);
    try {
      await updateRowInSupabase(rowItem, location, `+${Number(qty)}`);
      if (!rowItem.isKit) {
        await handleSplitItemStock5050(rowItem, nextPhysicalTotal, { silent: true });
      }
      await fetchEstoque();
    } catch (e) {
      console.error('Erro ao somar produção no estoque:', e);
      alert('Erro ao somar peças produzidas no estoque.');
    } finally {
      setSaving(false);
    }
  };

  // Espelha o estoque físico real (FT + variações) nas variações do Site (ecommerce_overrides channel_id='site')
  const normVarSiteStr = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const syncFtStockToSiteOverride = async (ftId, ftData, totalEstoque) => {
    const siteOv = overrides?.site?.[ftId];
    if (!siteOv || !Array.isArray(siteOv.variacoesLoja) || siteOv.variacoesLoja.length === 0) {
      return false;
    }
    const ftVars = Array.isArray(ftData?.variacoesEstoque) ? ftData.variacoesEstoque : [];
    const safeTotal = Math.max(0, Number(totalEstoque || 0));
    const nextVarsLoja = siteOv.variacoesLoja.map((vl) => {
      if (ftVars.length > 0) {
        const matched =
          (vl.variacaoEstoqueId && ftVars.find((fv) => String(fv.id) === String(vl.variacaoEstoqueId))) ||
          ftVars.find((fv) => normVarSiteStr(fv.nome) && normVarSiteStr(fv.nome) === normVarSiteStr(vl.nome)) ||
          ftVars.find((fv) => {
            const a = normVarSiteStr(fv.nome);
            const b = normVarSiteStr(vl.nome);
            return a && b && (a.includes(b) || b.includes(a));
          });
        const matchedStock = matched
          ? Math.max(0, Number(matched.estoqueGalpao || 0) + Number(matched.estoqueCasa || 0))
          : 0;
        return { ...vl, estoque: matchedStock };
      }
      return { ...vl, estoque: safeTotal };
    });

    const nextSettings = { ...siteOv, variacoesLoja: nextVarsLoja };
    const SUPA_URL = import.meta.env.VITE_SUPABASE_URL;
    const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
    const resp = await fetch(`${SUPA_URL}/rest/v1/ecommerce_overrides?on_conflict=channel_id,ft_id`, {
      method: 'POST',
      headers: {
        apikey: SUPA_KEY,
        Authorization: `Bearer ${session?.access_token || SUPA_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        channel_id: 'site',
        ft_id: ftId,
        settings: nextSettings,
      }),
    });
    if (resp.ok) {
      setOverrides((prev) => ({
        ...prev,
        site: { ...(prev.site || {}), [ftId]: nextSettings },
      }));
      return true;
    }
    return false;
  };

  const handleSyncAllStockToSite = async () => {
    setSiteSyncing(true);
    let updatedCount = 0;
    try {
      const siteMap = overrides?.site || {};
      const siteFtIds = Object.keys(siteMap);
      for (const ftId of siteFtIds) {
        const ftObj = fts.find((f) => f.id === ftId);
        if (!ftObj) continue;
        const changed = await syncFtStockToSiteOverride(ftId, ftObj.rawData || {}, ftObj.estoque);
        if (changed) updatedCount++;
      }
      alert(
        `✅ Estoque sincronizado com o Site (www.aem3d.com.br)!\n\n• ${updatedCount} produto(s) com variações no site atualizados para o Estoque Físico real.\n• Produtos simples já leem o Estoque Físico em tempo real automaticamente.`
      );
    } catch (err) {
      alert('Erro ao sincronizar estoque para o site: ' + err.message);
    } finally {
      setSiteSyncing(false);
    }
  };

  const handlePrintStockChecklist = () => {
    if (!filteredRows || filteredRows.length === 0) {
      alert('Nenhum item na lista filtrada para imprimir.');
      return;
    }
    const esc = (s) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const filterLabelParts = [];
    if (filterAnunciados) filterLabelParts.push('Apenas Anunciados no Marketplace');
    else filterLabelParts.push('Todos os itens do catálogo');
    if (searchTerm.trim()) filterLabelParts.push(`Busca: "${searchTerm.trim()}"`);

    const nowStr = new Date().toLocaleString('pt-BR');
    const totalSystemUnits = filteredRows.reduce((acc, r) => acc + Number(r.estoque || 0), 0);

    const rowsHtml = filteredRows
      .map((item, idx) => {
        const channelsStr = (item.activeChannels || []).map((c) => c.short).join(' / ') || '—';
        return `
          <tr>
            <td style="text-align:center;color:#64748b;">${idx + 1}</td>
            <td style="font-weight:700;white-space:nowrap;">${esc(item.displayId)}</td>
            <td>
              <div style="font-weight:600;">${esc(item.nome)}</div>
              ${item.sku ? `<div style="font-size:10px;color:#64748b;">SKU: ${esc(item.sku)}</div>` : ''}
            </td>
            <td style="text-align:center;font-size:10px;font-weight:700;color:#475569;">${esc(channelsStr)}</td>
            <td style="text-align:center;font-weight:700;">${Number(item.estoque || 0)} un</td>
            <td style="text-align:center;"><div style="border-bottom:1px solid #334155;height:16px;width:62px;margin:0 auto;"></div></td>
            <td style="text-align:center;"><div style="border:1.5px solid #334155;width:14px;height:14px;border-radius:3px;margin:0 auto;"></div></td>
          </tr>
        `;
      })
      .join('');

    const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Conferência de Estoque — A&M 3D</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; }
    .header h1 { margin: 0; font-size: 18px; }
    .meta { font-size: 11px; color: #475569; margin-top: 3px; }
    .summary { text-align: right; font-size: 11px; color: #334155; }
    table { width: 100%; border-collapse: collapse; }
    thead { display: table-header-group; }
    th { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 6px 7px; font-size: 11px; text-align: left; }
    td { border: 1px solid #e2e8f0; padding: 6px 7px; vertical-align: middle; }
    tr:nth-child(even) td { background: #f8fafc; }
    .no-print { margin-bottom: 12px; display: flex; gap: 8px; }
    .btn { padding: 8px 14px; border-radius: 6px; border: none; background: #7c3aed; color: #fff; font-weight: 700; cursor: pointer; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print">
    <button class="btn" onclick="window.print()">🖨️ Imprimir / Salvar PDF</button>
  </div>
  <div class="header">
    <div>
      <h1>A&amp;M 3D — Conferência de Estoque Físico</h1>
      <div class="meta">Filtro: ${esc(filterLabelParts.join(' • '))}</div>
    </div>
    <div class="summary">
      <div><strong>Emitido em:</strong> ${esc(nowStr)}</div>
      <div><strong>${filteredRows.length} itens</strong> • ${totalSystemUnits} un no sistema</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:28px;text-align:center;">#</th>
        <th style="width:125px;">FT / Variação</th>
        <th>Produto / SKU</th>
        <th style="width:88px;text-align:center;">Canais</th>
        <th style="width:72px;text-align:center;">Sistema</th>
        <th style="width:82px;text-align:center;">Qtd Real</th>
        <th style="width:36px;text-align:center;">OK</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };</script>
</body>
</html>`;

    const win = window.open('', '_blank');
    if (!win) {
      alert('Permita pop-ups no navegador para abrir a lista de impressão.');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  const loadMlInitialState = async () => {
    try {
      const [storedTok, storedList] = await Promise.all([
        fetchStoredMlToken(empresaId),
        fetchStoredMlListings(empresaId)
      ]);
      setMlToken(storedTok);
      setMlListings(storedList || []);
      // Expande automaticamente itens com variações
      const exp = {};
      (storedList || []).forEach((item) => {
        if (Array.isArray(item.variations) && item.variations.length > 0) {
          exp[item.ml_item_id] = true;
        }
      });
      setExpandedMlItems(exp);
      if (typeof storedTok !== 'undefined' && storedTok?.access_token) {
        syncListingsFromML(empresaId).then(({ listings }) => {
          if (Array.isArray(listings) && listings.length > 0) setMlListings(listings);
        }).catch(() => {});
      }
    } catch (e) {
      console.warn('Erro ao inicializar dados ML no estoque:', e);
    }
  };

  const loadShopeeInitialState = async () => {
    try {
      const [storedTok, storedList] = await Promise.all([
        fetchStoredShopeeToken(empresaId),
        fetchStoredShopeeListings(empresaId)
      ]);
      if (storedTok) setShopeeToken(storedTok);
      if (Array.isArray(storedList)) setShopeeListings(storedList);
      if (storedTok?.access_token) {
        syncListingsFromShopee(empresaId).then((res) => {
          if (Array.isArray(res?.listings) && res.listings.length > 0) setShopeeListings(res.listings);
        }).catch(() => {});
      }
    } catch (e) {
      console.warn('Erro ao inicializar dados Shopee no estoque:', e);
    }
  };

  const fetchEstoque = async () => {
    setLoading(true);
    try {
      const SUPA_URL = import.meta.env.VITE_SUPABASE_URL;
      const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
      const headers = { 'apikey': SUPA_KEY, 'Authorization': `Bearer ${SUPA_KEY}` };

      const [resp, overResp] = await Promise.all([
        fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?select=id,data,estoque&order=id.asc`, { headers }),
        fetch(`${SUPA_URL}/rest/v1/ecommerce_overrides?select=*`, { headers })
      ]);

      if (overResp.ok) {
        const overData = await overResp.json();
        const newOverrides = {};
        overData.forEach(o => {
          if (!newOverrides[o.channel_id]) newOverrides[o.channel_id] = {};
          newOverrides[o.channel_id][o.ft_id] = o.settings;
        });
        setOverrides(newOverrides);
      }

      if (resp.ok) {
        const data = await resp.json();
        const cleanFts = data.map(r => {
          const rawData = r.data || {};
          const variacoes = Array.isArray(rawData.variacoesEstoque) && rawData.variacoesEstoque.length > 0
            ? rawData.variacoesEstoque
            : null;

          let estoqueGalpao = 0;
          let estoqueCasa = 0;

          if (variacoes) {
            estoqueGalpao = variacoes.reduce((acc, v) => acc + Number(v.estoqueGalpao || 0), 0);
            estoqueCasa = variacoes.reduce((acc, v) => acc + Number(v.estoqueCasa || 0), 0);
          } else {
            const hasDualStock = rawData.estoqueGalpao !== undefined || rawData.estoqueCasa !== undefined;
            estoqueGalpao = hasDualStock ? Number(rawData.estoqueGalpao || 0) : Number(r.estoque || 0);
            estoqueCasa = hasDualStock ? Number(rawData.estoqueCasa || 0) : 0;
          }

          return {
            id: r.id,
            nome: rawData.nomePeca || 'Produto sem nome',
            sku: rawData.sku || '',
            estoqueGalpao,
            estoqueCasa,
            estoque: estoqueGalpao + estoqueCasa,
            variacoes,
            geladeira: rawData.geladeira || null,
            isGeladeira: Boolean(rawData.geladeira?.ativo),
            rawData
          };
        });
        cleanFts.sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
        setFts(cleanFts);
      }
    } catch (e) {
      console.error('Erro ao buscar estoque:', e);
    } finally {
      setLoading(false);
    }
  };

  // Canais ativos para uma FT
  const getActiveChannelsForFt = (ftId) => {
    return CHANNELS.filter(ch => overrides[ch.id]?.[ftId]?.cadastrado);
  };

  // Normaliza chaves legadas sem hífen (ex: 'FT30' -> 'FT-30') mantendo '__var__' intacto
  const normalizeFtLinkKey = (rawKey) => {
    const s = String(rawKey || '').trim();
    if (!s || s === '__IGNORED__') return s;
    if (s.includes('__var__')) {
      const [base, varId] = s.split('__var__');
      const m = base.match(/^FT[-_\s]?(\d{1,4})([A-Z])?$/i);
      if (m) {
        const num = String(parseInt(m[1], 10)).padStart(2, '0');
        return `FT-${num}${(m[2] || '').toUpperCase()}__var__${varId}`;
      }
      return s;
    }
    const m = s.match(/^FT[-_\s]?(\d{1,4})([A-Z])?$/i);
    if (m) {
      const num = String(parseInt(m[1], 10)).padStart(2, '0');
      return `FT-${num}${(m[2] || '').toUpperCase()}`;
    }
    return s;
  };

  // Match estrito e inequívoco de um anúncio/variação vinculado apenas à FT pai para uma variação específica da FT
  const matchListingRefToFtVarId = (ftVars, ref) => {
    if (!Array.isArray(ftVars) || ftVars.length === 0 || !ref) return null;
    const normTxt = (s) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
    const genderStem = (w) => (w.length >= 4 && (w.endsWith('o') || w.endsWith('a')) ? w.slice(0, -1) : w);
    const sameWord = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && genderStem(a) === genderStem(b));
    const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const hasWholePhrase = (text, phrase) => {
      if (!text || !phrase) return false;
      const re = new RegExp(`(?:^|[^a-z0-9])${escapeRe(phrase)}(?:$|[^a-z0-9])`, 'i');
      if (re.test(text)) return true;
      if (!phrase.includes(' ') && phrase.length >= 4 && (phrase.endsWith('o') || phrase.endsWith('a'))) {
        const alt = phrase.slice(0, -1) + (phrase.endsWith('o') ? 'a' : 'o');
        const reAlt = new RegExp(`(?:^|[^a-z0-9])${escapeRe(alt)}(?:$|[^a-z0-9])`, 'i');
        return reAlt.test(text);
      }
      return false;
    };

    const cSku = normTxt(ref.sku);
    // 1. Match exato pelo SKU cadastrado na variação da FT
    if (cSku) {
      const skuHits = ftVars.filter((v) => v.sku && normTxt(v.sku) === cSku);
      if (skuHits.length === 1) return skuHits[0].id;
    }

    // 2. Match pelo nome da variação no marketplace (ex: "Rosa", "Gato,Preto", "Branco,Unidade Adulto")
    const cVar = normTxt(ref.variationName);
    if (cVar) {
      const exactFull = ftVars.filter((v) => normTxt(v.nome) === cVar);
      if (exactFull.length === 1) return exactFull[0].id;
      const segments = cVar.split(/[,/|]/).map((s) => s.trim()).filter(Boolean);
      // Não atribui combos multi-cor (ex: "Preto + Branco") a uma cor isolada
      if (segments.some((seg) => seg.includes('+'))) return null;
      const segHits = ftVars.filter((v) => {
        const vn = normTxt(v.nome);
        return segments.some((seg) => sameWord(seg, vn));
      });
      if (segHits.length === 1) return segHits[0].id;
      const varPhraseHits = ftVars.filter((v) => hasWholePhrase(cVar, normTxt(v.nome)));
      if (varPhraseHits.length === 1) return varPhraseHits[0].id;
    }

    // 3. Match pelo sufixo do SKU após "FT-XX" (ex: "FT 168 P" -> "p", "FT89B" -> "b", "FT 21 Preto" -> "preto")
    if (cSku) {
      const suffix = cSku.replace(/^ft\s*-?\s*\d+\s*[-_]?\s*/i, '').trim();
      if (suffix && !suffix.includes('+')) {
        const sufExact = ftVars.filter((v) => sameWord(suffix, normTxt(v.nome)));
        if (sufExact.length === 1) return sufExact[0].id;
        if (suffix.length === 1) {
          const initHits = ftVars.filter((v) => normTxt(v.nome).startsWith(suffix));
          if (initHits.length === 1) return initHits[0].id;
        }
      }
    }

    // 4. Match pelo título do anúncio (apenas para anúncios simples sem variação no marketplace)
    const cTitle = normTxt(ref.title);
    if (cTitle && !cVar) {
      const titleHits = ftVars.filter((v) => hasWholePhrase(cTitle, normTxt(v.nome)));
      if (titleHits.length === 1) return titleHits[0].id;
    }

    return null;
  };

  // Mapa rápido de vínculos ML por rowKey (ex: 'FT-16' ou 'FT-01__var__v_1')
  const mlLinksByRowKey = useMemo(() => {
    const map = {};
    mlListings.forEach((listing) => {
      const hasVars = Array.isArray(listing.variations) && listing.variations.length > 0;
      if (hasVars) {
        listing.variations.forEach((v) => {
          const k = normalizeFtLinkKey(v.ft_id);
          if (k && k !== '__IGNORED__') {
            if (!map[k]) map[k] = [];
            map[k].push({
              listing,
              variationId: String(v.id),
              variationName: v.name || v.attributes || '',
              title: listing.title || '',
              ml_item_id: listing.ml_item_id,
              stock_ml: Number(v.stock_ml ?? 0),
              logistic_type: listing.logistic_type,
              status: listing.status,
              sku: v.sku || listing.sku || ''
            });
          }
        });
      } else {
        const k = normalizeFtLinkKey(listing.ft_id);
        if (k && k !== '__IGNORED__') {
          if (!map[k]) map[k] = [];
          map[k].push({
            listing,
            variationId: null,
            variationName: null,
            title: listing.title || '',
            ml_item_id: listing.ml_item_id,
            stock_ml: Number(listing.stock_ml ?? 0),
            logistic_type: listing.logistic_type,
            status: listing.status,
            sku: listing.sku || ''
          });
        }
      }
    });
    return map;
  }, [mlListings]);

  const shopeeLinksByRowKey = useMemo(() => {
    const map = {};
    (shopeeListings || []).forEach((listing) => {
      if (Array.isArray(listing.variations) && listing.variations.length > 0) {
        listing.variations.forEach((v) => {
          const targetKey = normalizeFtLinkKey(v.ft_id || listing.ft_id);
          if (!targetKey || targetKey === '__IGNORED__') return;
          if (!map[targetKey]) map[targetKey] = [];
          map[targetKey].push({
            listing,
            variationId: v.id || v.model_id,
            variationName: v.name || v.label || '',
            title: listing.title || '',
            ml_item_id: listing.ml_item_id,
            stock_shopee: Number(v.stock_ml ?? v.stock ?? 0),
            status: listing.status,
            sku: v.sku || listing.sku || ''
          });
        });
      } else {
        const k = normalizeFtLinkKey(listing.ft_id);
        if (k && k !== '__IGNORED__') {
          if (!map[k]) map[k] = [];
          map[k].push({
            listing,
            variationId: 0,
            variationName: null,
            title: listing.title || '',
            ml_item_id: listing.ml_item_id,
            stock_shopee: Number(listing.stock_ml ?? 0),
            status: listing.status,
            sku: listing.sku || ''
          });
        }
      }
    });
    return map;
  }, [shopeeListings]);

  const shopeeUnmappedCount = useMemo(() => {
    return (shopeeListings || []).filter((l) => {
      const hasVars = Array.isArray(l.variations) && l.variations.length > 0;
      if (hasVars) return l.variations.some((v) => !v.ft_id && !l.ft_id);
      return !l.ft_id;
    }).length;
  }, [shopeeListings]);

  // Expande cada FT em linhas (se tiver variações, gera 1 linha por variação)
  const allRows = fts.flatMap(ft => {
    const activeChannels = getActiveChannelsForFt(ft.id);
    const isAnunciado = activeChannels.length > 0;
    const channelSku = overrides?.ml?.[ft.id]?.sku || '';
    const isKit = Boolean(ft.rawData?.isKit && Array.isArray(ft.rawData?.components) && ft.rawData.components.length > 0);

    if (ft.variacoes && ft.variacoes.length > 0) {
      // Distribui links vinculados apenas à FT pai (sem __var__) para a variação exata correspondente (sem duplicar!)
      const parentMlMatchedByVarId = {};
      (mlLinksByRowKey[ft.id] || []).forEach((ref) => {
        const matchedVarId = matchListingRefToFtVarId(ft.variacoes, ref);
        if (matchedVarId) {
          if (!parentMlMatchedByVarId[matchedVarId]) parentMlMatchedByVarId[matchedVarId] = [];
          parentMlMatchedByVarId[matchedVarId].push(ref);
        }
      });

      const parentShpMatchedByVarId = {};
      (shopeeLinksByRowKey[ft.id] || []).forEach((ref) => {
        const matchedVarId = matchListingRefToFtVarId(ft.variacoes, ref);
        if (matchedVarId) {
          if (!parentShpMatchedByVarId[matchedVarId]) parentShpMatchedByVarId[matchedVarId] = [];
          parentShpMatchedByVarId[matchedVarId].push(ref);
        }
      });

      const dedupeRefs = (list) => {
        const seen = new Set();
        return list.filter((ref) => {
          const k = `${ref.ml_item_id}__${ref.variationId ?? 'root'}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      };

      return ft.variacoes.map((v, idx) => {
        const g = Number(v.estoqueGalpao || 0);
        const c = Number(v.estoqueCasa || 0);
        const rKey = `${ft.id}__var__${v.id}`;
        const mlForVar = dedupeRefs([
          ...(mlLinksByRowKey[rKey] || []),
          ...(parentMlMatchedByVarId[v.id] || [])
        ]);
        const shpForVar = dedupeRefs([
          ...(shopeeLinksByRowKey[rKey] || []),
          ...(parentShpMatchedByVarId[v.id] || [])
        ]);
        return {
          rowKey: rKey,
          ftId: ft.id,
          varId: v.id,
          varIndex: idx,
          varNome: v.nome,
          sku: v.sku || ft.sku || channelSku || '',
          displayId: `${ft.id} - ${v.nome}`,
          nome: ft.nome,
          estoqueGalpao: g,
          estoqueCasa: c,
          estoque: g + c,
          isKit,
          geladeira: ft.geladeira || null,
          isGeladeira: Boolean(ft.isGeladeira),
          hasVariacoes: true,
          totalVariacoes: ft.variacoes.length,
          activeChannels,
          isAnunciado,
          mlLinkedItems: mlForVar,
          shopeeLinkedItems: shpForVar,
          parentFt: ft
        };
      });
    }

    return [{
      rowKey: ft.id,
      ftId: ft.id,
      varId: null,
      varIndex: 0,
      varNome: null,
      sku: ft.sku || channelSku || '',
      displayId: ft.id,
      nome: ft.nome,
      estoqueGalpao: ft.estoqueGalpao,
      estoqueCasa: ft.estoqueCasa,
      estoque: ft.estoque,
      isKit,
      geladeira: ft.geladeira || null,
      isGeladeira: Boolean(ft.isGeladeira),
      hasVariacoes: false,
      totalVariacoes: 0,
      activeChannels,
      isAnunciado,
      mlLinkedItems: mlLinksByRowKey[ft.id] || [],
      shopeeLinkedItems: shopeeLinksByRowKey[ft.id] || [],
      parentFt: ft
    }];
  });

  // ============================================================================
  // FUNÇÕES DA INTEGRAÇÃO COM A API DA SHOPEE
  // ============================================================================

  const handleStartShopeeConnect = async () => {
    try {
      const authUrl = await getShopeeAuthUrl();
      window.location.href = authUrl;
    } catch (e) {
      alert(e.message || 'Erro ao iniciar conexão com a Shopee.');
    }
  };

  const handleCompleteShopeeOAuth = async (rawInputOrObj) => {
    setShopeeSyncing(true);
    try {
      let code, shopId;
      if (typeof rawInputOrObj === 'string') {
        const parsed = extractShopeeCodeAndShopId(rawInputOrObj);
        code = parsed.code;
        shopId = parsed.shopId;
      } else {
        code = rawInputOrObj?.code;
        shopId = rawInputOrObj?.shopId;
      }
      if (!code || !shopId) {
        throw new Error('Código (code) e Shop ID (shop_id) são obrigatórios.');
      }
      const savedTok = await exchangeShopeeCodeForToken({ code, shopId }, empresaId);
      setShopeeToken(savedTok);
      setShopeePasteModalOpen(false);
      await handleSyncShopeeListings();
    } catch (e) {
      alert('Erro ao conectar Shopee: ' + (e?.message || String(e)));
    } finally {
      setShopeeSyncing(false);
    }
  };

  const handleDisconnectShopee = async () => {
    if (!window.confirm('Deseja desconectar sua conta da Shopee?')) return;
    try {
      await disconnectShopeeAccount(empresaId);
      setShopeeToken(null);
      setShopeeListings([]);
    } catch (e) {
      alert('Erro ao desconectar Shopee: ' + (e?.message || String(e)));
    }
  };

  const handleSyncShopeeListings = async () => {
    setShopeeSyncing(true);
    try {
      const res = await syncListingsFromShopee(empresaId);
      const list = Array.isArray(res?.listings) ? res.listings : await fetchStoredShopeeListings(empresaId);
      setShopeeListings(list || []);
    } catch (e) {
      alert('Erro ao sincronizar anúncios da Shopee: ' + (e?.message || String(e)));
    } finally {
      setShopeeSyncing(false);
    }
  };

  const handleUpdateShopeeStock = async ({ itemId, modelId = 0, availableQuantity }, { silent = false } = {}) => {
    const key = `shopee_${itemId}_${modelId}`;
    setMlUpdatingKey(key);
    try {
      await updateShopeeStock({ itemId, modelId, availableQuantity: Number(availableQuantity) }, empresaId);
      setShopeeListings((prev) =>
        prev.map((l) => {
          if (String(l.ml_item_id) !== String(itemId)) return l;
          if (modelId && Number(modelId) !== 0 && Array.isArray(l.variations) && l.variations.length > 0) {
            const nextVars = l.variations.map((v) =>
              String(v.id || v.model_id) === String(modelId)
                ? { ...v, stock: Number(availableQuantity), stock_ml: Number(availableQuantity) }
                : v
            );
            const sumStock = nextVars.reduce((acc, v) => acc + Number(v.stock_ml ?? v.stock ?? 0), 0);
            return { ...l, variations: nextVars, stock_ml: sumStock };
          }
          return { ...l, stock_ml: Number(availableQuantity) };
        })
      );
    } catch (e) {
      if (!silent) {
        alert('Erro ao atualizar estoque na Shopee: ' + (e?.message || String(e)));
      }
      throw e;
    } finally {
      setMlUpdatingKey(null);
    }
  };

  const handleUpdateShopeeStatus = async (listing, nextStatus) => {
    try {
      await updateShopeeListingStatus({ itemId: listing.ml_item_id, status: nextStatus }, empresaId);
      setShopeeListings((prev) =>
        prev.map((l) => (String(l.ml_item_id) === String(listing.ml_item_id) ? { ...l, status: nextStatus } : l))
      );
    } catch (e) {
      alert('Erro ao alterar status na Shopee: ' + (e?.message || String(e)));
    }
  };

  const handleDirectShopeeRowFtSelect = async (listing, variationId, selectedFtKey) => {
    try {
      const mappingKey = variationId ? `${listing.ml_item_id}__mlvar__${variationId}` : String(listing.ml_item_id);
      const itemSku = variationId
        ? listing.variations?.find((v) => String(v.id || v.model_id) === String(variationId))?.sku || listing.sku
        : listing.sku;
      const updated = await saveShopeeFtMappingsAndPropagateSku({
        mappingsByKey: { [mappingKey]: selectedFtKey || '' },
        skuByKey: itemSku ? { [mappingKey]: itemSku } : {},
        propagateSku: true,
        allowClear: true,
        empresaId
      });
      if (Array.isArray(updated)) setShopeeListings(updated);
      await fetchEstoque();
    } catch (e) {
      alert('Erro ao vincular FT na Shopee: ' + (e?.message || String(e)));
    }
  };

  // ============================================================================
  // FUNÇÕES DA INTEGRAÇÃO COM A API DO MERCADO LIVRE
  // ============================================================================

  const handleStartMlConnect = () => {
    try {
      const creds = getMlAppCredentials();
      if (!creds.clientId || !creds.clientSecret) {
        setAppCredsForm(creds);
        setAppConfigModalOpen(true);
        return;
      }
      const authUrl = getMlAuthUrl();
      window.location.href = authUrl;
    } catch (e) {
      alert(e.message);
    }
  };

  const handleCompleteMlOAuth = async (rawCodeOrUrl) => {
    setMlSyncing(true);
    try {
      const savedTok = await exchangeMlCodeForToken(rawCodeOrUrl, empresaId);
      setMlToken(savedTok);
      setPasteUrlModalOpen(false);
      setPastedCodeInput('');
      // Já sincroniza os anúncios automaticamente após conectar!
      await handleSyncMlListings();
    } catch (e) {
      console.error('Erro na autenticação OAuth do Mercado Livre:', e);
      alert('Falha ao autenticar no Mercado Livre: ' + (e.message || String(e)));
    } finally {
      setMlSyncing(false);
    }
  };

  const handleDisconnectMl = async () => {
    if (!window.confirm('Deseja desconectar a conta do Mercado Livre deste sistema?')) return;
    await disconnectMlAccount(empresaId);
    setMlToken(null);
  };

  const handleSyncMlListings = async () => {
    setMlSyncing(true);
    try {
      const { listings, unmappedItems } = await syncListingsFromML(empresaId);
      setMlListings(listings || []);
      const exp = { ...expandedMlItems };
      (listings || []).forEach((item) => {
        if (Array.isArray(item.variations) && item.variations.length > 0 && exp[item.ml_item_id] === undefined) {
          exp[item.ml_item_id] = true;
        }
      });
      setExpandedMlItems(exp);
      if (typeof storedTok !== 'undefined' && storedTok?.access_token) {
        syncListingsFromML(empresaId).then(({ listings }) => {
          if (Array.isArray(listings) && listings.length > 0) setMlListings(listings);
        }).catch(() => {});
      }

      // Se encontrou itens/variações sem vínculo (1ª vez), abre automaticamente o modal de seleção de FT!
      if (Array.isArray(unmappedItems) && unmappedItems.length > 0) {
        setMappingModal({
          isOpen: true,
          items: unmappedItems
        });
      }
    } catch (e) {
      console.error('Erro ao sincronizar anúncios do Mercado Livre:', e);
      alert('Erro ao sincronizar com o Mercado Livre: ' + (e.message || String(e)));
    } finally {
      setMlSyncing(false);
    }
  };

  const handleOpenAllMappingsModal = () => {
    const allTargets = [];
    mlListings.forEach((listing) => {
      const hasVars = Array.isArray(listing.variations) && listing.variations.length > 0;
      if (hasVars) {
        listing.variations.forEach((v) => {
          allTargets.push({
            key: `${listing.ml_item_id}__mlvar__${v.id}`,
            ml_item_id: listing.ml_item_id,
            variation_id: String(v.id),
            title: listing.title,
            variation_name: v.name || v.attributes || '',
            sku: v.sku || listing.sku || '',
            thumbnail_url: v.thumbnail_url || listing.thumbnail_url || '',
            ft_id: v.ft_id || ''
          });
        });
      } else {
        allTargets.push({
          key: listing.ml_item_id,
          ml_item_id: listing.ml_item_id,
          variation_id: null,
          title: listing.title,
          variation_name: null,
          sku: listing.sku || '',
          thumbnail_url: listing.thumbnail_url || '',
          ft_id: listing.ft_id || ''
        });
      }
    });
    setMappingModal({ isOpen: true, items: allTargets });
  };

  const handleUpdateMlStock = async (listing, newQtyVal, variationId = null, { silent = false } = {}) => {
    const editKey = variationId ? `${listing.ml_item_id}__${variationId}` : listing.ml_item_id;
    setMlUpdatingKey(editKey);
    try {
      const updated = await updateMlListingStock({
        empresaId,
        listing,
        newQuantity: newQtyVal,
        variationId
      });
      setMlListings((prev) =>
        prev.map((item) => (item.ml_item_id === updated.ml_item_id ? updated : item))
      );
      setMlStockEdits((prev) => {
        const next = { ...prev };
        delete next[editKey];
        return next;
      });
    } catch (e) {
      if (!silent) {
        alert('Erro ao atualizar estoque no Mercado Livre: ' + (e.message || String(e)));
      }
      throw e;
    } finally {
      setMlUpdatingKey(null);
    }
  };

  const handleToggleMlStatus = async (listing) => {
    const nextStatus = listing.status === 'active' ? 'paused' : 'active';
    const labelAcao = nextStatus === 'paused' ? 'PAUSAR' : 'REATIVAR';
    if (!window.confirm(`Deseja ${labelAcao} o anúncio "${listing.title}" (${listing.ml_item_id}) no Mercado Livre?`)) {
      return;
    }
    setMlUpdatingKey(`status__${listing.ml_item_id}`);
    try {
      const updated = await updateMlListingStatus({
        empresaId,
        listing,
        newStatus: nextStatus
      });
      setMlListings((prev) =>
        prev.map((item) => (item.ml_item_id === updated.ml_item_id ? updated : item))
      );
    } catch (e) {
      alert('Erro ao alterar status do anúncio no Mercado Livre: ' + (e.message || String(e)));
    } finally {
      setMlUpdatingKey(null);
    }
  };

  const handleDirectRowFtSelect = async (listing, variationId, chosenFtKey) => {
    const targetKey = variationId ? `${listing.ml_item_id}__mlvar__${variationId}` : listing.ml_item_id;
    const itemSku = variationId
      ? listing.variations?.find((v) => String(v.id) === String(variationId))?.sku || listing.sku
      : listing.sku;

    try {
      const updatedListings = await saveFtMappingsAndPropagateSku({
        empresaId,
        mappingsByKey: { [targetKey]: chosenFtKey },
        skuByKey: itemSku ? { [targetKey]: itemSku } : {},
        propagateSku: true,
        allowClear: true
      });
      setMlListings(updatedListings);
      await fetchEstoque();
    } catch (e) {
      alert('Erro ao vincular FT: ' + (e.message || String(e)));
    }
  };

  // Resolve o estoque físico (Galpão + Casa) para uma chave de FT/Variação vinculada
  const getPhysicalStockForFtLink = (ftLinkKey, fallbackPhysical = 0) => {
    if (!ftLinkKey || ftLinkKey === '__IGNORED__') return { isLinked: false, total: fallbackPhysical, galpao: 0, casa: 0 };
    const matchedRow = allRows.find((r) => r.rowKey === ftLinkKey) || allRows.find((r) => r.ftId === ftLinkKey);
    if (!matchedRow) return { isLinked: false, total: fallbackPhysical, galpao: 0, casa: 0 };
    return {
      isLinked: true,
      displayId: matchedRow.displayId,
      total: matchedRow.estoque,
      galpao: matchedRow.estoqueGalpao,
      casa: matchedRow.estoqueCasa
    };
  };

  // ============================================================================
  // FUNÇÕES DE VARIAÇÕES E ESTOQUE FÍSICO (GALPÃO & CASA)
  // ============================================================================

  const handleOpenVarModal = (row) => {
    const ft = row.parentFt;
    const isFirst = !ft.variacoes || ft.variacoes.length === 0;
    setVarModal({
      isOpen: true,
      ftId: ft.id,
      ftNome: ft.nome,
      isFirstVariation: isFirst,
      firstName: '',
      firstSku: ft.sku || '',
      newName: '',
      newSku: '',
    });
  };

  const closeVarModal = () => {
    setVarModal({
      isOpen: false,
      ftId: null,
      ftNome: '',
      isFirstVariation: false,
      firstName: '',
      firstSku: '',
      newName: '',
      newSku: '',
    });
  };

  const handleSaveVariation = async () => {
    const { ftId, isFirstVariation, firstName, firstSku, newName, newSku } = varModal;
    if (isFirstVariation && !firstName.trim()) {
      alert('Por favor, informe o nome da 1ª variação (principal) antes de criar outra.');
      return;
    }
    if (!newName.trim()) {
      alert('Por favor, informe o nome da nova variação.');
      return;
    }

    setSaving(true);
    try {
      const SUPA_URL = import.meta.env.VITE_SUPABASE_URL;
      const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
      const headers = { 'apikey': SUPA_KEY, 'Authorization': `Bearer ${SUPA_KEY}` };

      const getResp = await fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?id=eq.${ftId}&select=data,estoque`, { headers });
      if (!getResp.ok) throw new Error('Falha ao buscar FT');
      const rows = await getResp.json();
      const rowData = rows?.[0];
      if (!rowData) throw new Error('FT não encontrada');

      const currentData = rowData.data || {};
      const hasDual = currentData.estoqueGalpao !== undefined || currentData.estoqueCasa !== undefined;
      const baseGalpao = hasDual ? Number(currentData.estoqueGalpao || 0) : Number(rowData.estoque || 0);
      const baseCasa = hasDual ? Number(currentData.estoqueCasa || 0) : 0;

      let nextVariacoes = Array.isArray(currentData.variacoesEstoque) ? [...currentData.variacoesEstoque] : [];

      if (isFirstVariation || nextVariacoes.length === 0) {
        nextVariacoes = [
          {
            id: `v_${Date.now()}_1`,
            nome: firstName.trim(),
            sku: (firstSku || '').trim(),
            estoqueGalpao: baseGalpao,
            estoqueCasa: baseCasa
          },
          {
            id: `v_${Date.now()}_2`,
            nome: newName.trim(),
            sku: (newSku || '').trim(),
            estoqueGalpao: 0,
            estoqueCasa: 0
          }
        ];
      } else {
        nextVariacoes.push({
          id: `v_${Date.now()}`,
          nome: newName.trim(),
          sku: (newSku || '').trim(),
          estoqueGalpao: 0,
          estoqueCasa: 0
        });
      }

      const sumGalpao = nextVariacoes.reduce((acc, v) => acc + Number(v.estoqueGalpao || 0), 0);
      const sumCasa = nextVariacoes.reduce((acc, v) => acc + Number(v.estoqueCasa || 0), 0);
      const totalEstoque = sumGalpao + sumCasa;

      const newData = {
        ...currentData,
        variacoesEstoque: nextVariacoes,
        estoqueGalpao: sumGalpao,
        estoqueCasa: sumCasa
      };

      const patchResp = await fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?id=eq.${ftId}`, {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify({ estoque: totalEstoque, data: newData })
      });

      if (!patchResp.ok) throw new Error('Erro ao salvar variação');

      closeVarModal();
      await fetchEstoque();
    } catch (e) {
      console.error('Erro ao salvar variação:', e);
      alert('Não foi possível salvar a variação.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteVariation = async (ftId, varId, varNome) => {
    if (!window.confirm(`Deseja remover a variação "${varNome}" de ${ftId}?`)) return;
    setSaving(true);
    try {
      const SUPA_URL = import.meta.env.VITE_SUPABASE_URL;
      const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
      const headers = { 'apikey': SUPA_KEY, 'Authorization': `Bearer ${SUPA_KEY}` };

      const getResp = await fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?id=eq.${ftId}&select=data,estoque`, { headers });
      if (!getResp.ok) throw new Error('Falha ao buscar FT');
      const rows = await getResp.json();
      const rowData = rows?.[0];
      if (!rowData) return;

      const currentData = rowData.data || {};
      let nextVariacoes = (currentData.variacoesEstoque || []).filter(v => v.id !== varId);

      const sumGalpao = nextVariacoes.reduce((acc, v) => acc + Number(v.estoqueGalpao || 0), 0);
      const sumCasa = nextVariacoes.reduce((acc, v) => acc + Number(v.estoqueCasa || 0), 0);
      const totalEstoque = sumGalpao + sumCasa;

      const newData = {
        ...currentData,
        variacoesEstoque: nextVariacoes,
        estoqueGalpao: sumGalpao,
        estoqueCasa: sumCasa
      };
      if (nextVariacoes.length === 0) {
        delete newData.variacoesEstoque;
      }

      await fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?id=eq.${ftId}`, {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify({ estoque: totalEstoque, data: newData })
      });

      await fetchEstoque();
    } catch (e) {
      console.error('Erro ao excluir variação:', e);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateVariationField = async (ftId, varId, fieldName, newVal) => {
    setSaving(true);
    try {
      const SUPA_URL = import.meta.env.VITE_SUPABASE_URL;
      const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
      const headers = { 'apikey': SUPA_KEY, 'Authorization': `Bearer ${SUPA_KEY}` };

      const getResp = await fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?id=eq.${ftId}&select=data,estoque`, { headers });
      if (!getResp.ok) return;
      const rows = await getResp.json();
      const rowData = rows?.[0];
      if (!rowData) return;

      const currentData = rowData.data || {};
      const nextVariacoes = (currentData.variacoesEstoque || []).map(v =>
        v.id === varId ? { ...v, [fieldName]: String(newVal || '').trim() } : v
      );

      const newData = {
        ...currentData,
        variacoesEstoque: nextVariacoes
      };

      await fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?id=eq.${ftId}`, {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify({ data: newData })
      });

      await fetchEstoque();
    } catch (e) {
      console.error('Erro ao atualizar variação:', e);
    } finally {
      setSaving(false);
    }
  };

  const calculateNewStock = (currentStock, adjustment) => {
    if (!adjustment) return currentStock;
    const trimmed = String(adjustment).trim();
    if (!trimmed) return currentStock;
    const isAbsolute = trimmed.startsWith('=');
    if (isAbsolute) {
      const val = parseInt(trimmed.substring(1), 10);
      return isNaN(val) ? currentStock : val;
    }
    const val = parseInt(trimmed, 10);
    if (isNaN(val)) return currentStock;
    return currentStock + val;
  };

  const closeLocationModal = () => {
    setLocationModal({ isOpen: false, mode: 'single', targetKey: null });
  };

  // Aplica a divisão 50/50 (ou 100% se 1 canal) para um item simples/variação no ML (não-Full) e Shopee
  const handleSplitItemStock5050 = async (item, overridePhysical = null, { silent = false } = {}) => {
    if (!item || item.isKit) return { updatedMl: 0, updatedShopee: 0, errors: [] };
    const phys = overridePhysical !== null
      ? Math.max(0, Math.floor(Number(overridePhysical || 0)))
      : Math.max(0, Math.floor(Number(item.estoqueGalpao || 0) + Number(item.estoqueCasa || 0)));

    const mlNonFull = (item.mlLinkedItems || []).filter(
      (r) =>
        String(r.logistic_type || '').toLowerCase() !== 'fulfillment' &&
        String(r.status || '').toLowerCase() !== 'closed'
    );
    const shLinked = (item.shopeeLinkedItems || []).filter(
      (r) => String(r.status || '').toLowerCase() !== 'deleted'
    );
    const hasMl = mlNonFull.length > 0;
    const hasSh = shLinked.length > 0;
    if (!hasMl && !hasSh) return { updatedMl: 0, updatedShopee: 0, errors: [] };

    const { mlTarget, shopeeTarget } = computeSplit5050(phys, hasMl, hasSh);
    let updatedMl = 0;
    let updatedShopee = 0;
    const errors = [];

    if (mlTarget !== null) {
      for (const mlRef of mlNonFull) {
        if (Number(mlRef.stock_ml) === mlTarget) continue;
        if (mlRef.status === 'paused' && mlTarget === 0) continue;
        try {
          await handleUpdateMlStock(mlRef.listing, mlTarget, mlRef.variationId, { silent: true });
          updatedMl += 1;
        } catch (err) {
          errors.push(`ML ${mlRef.ml_item_id}: ${err?.message || String(err)}`);
          if (!silent) console.warn('[Split5050 ML]', err);
        }
      }
    }

    if (shopeeTarget !== null) {
      for (const shRef of shLinked) {
        if (Number(shRef.stock_shopee) === shopeeTarget) continue;
        try {
          await handleUpdateShopeeStock({
            itemId: shRef.ml_item_id,
            modelId: shRef.variationId || 0,
            availableQuantity: shopeeTarget
          }, { silent: true });
          updatedShopee += 1;
        } catch (err) {
          errors.push(`Shopee ${shRef.ml_item_id}: ${err?.message || String(err)}`);
          if (!silent) console.warn('[Split5050 Shopee]', err);
        }
      }
    }

    return { updatedMl, updatedShopee, errors };
  };

  // Divide 50/50 em lote todos os produtos simples e variações visíveis que estão desalinhados
  const handleSplitAllMarketplaces5050 = async () => {
    const candidates = filteredRows.filter((item) => {
      if (item.isKit) return false;
      const phys = Math.max(0, Math.floor(Number(item.estoqueGalpao || 0) + Number(item.estoqueCasa || 0)));
      const mlNonFull = (item.mlLinkedItems || []).filter(
        (r) =>
          String(r.logistic_type || '').toLowerCase() !== 'fulfillment' &&
          String(r.status || '').toLowerCase() !== 'closed'
      );
      const shLinked = (item.shopeeLinkedItems || []).filter(
        (r) => String(r.status || '').toLowerCase() !== 'deleted'
      );
      if (mlNonFull.length === 0 && shLinked.length === 0) return false;
      const { mlTarget, shopeeTarget } = computeSplit5050(phys, mlNonFull.length > 0, shLinked.length > 0);
      const mlNeeds = mlTarget !== null && mlNonFull.some((r) => !(r.status === 'paused' && mlTarget === 0) && Number(r.stock_ml) !== mlTarget);
      const shNeeds = shopeeTarget !== null && shLinked.some((r) => Number(r.stock_shopee) !== shopeeTarget);
      return mlNeeds || shNeeds;
    });

    if (candidates.length === 0) {
      alert('✅ Todos os produtos simples e variações filtrados já estão com o estoque 50/50 sincronizado no ML e na Shopee!');
      return;
    }

    const previewLines = candidates.slice(0, 6).map((item) => {
      const phys = Math.max(0, Math.floor(Number(item.estoqueGalpao || 0) + Number(item.estoqueCasa || 0)));
      const mlNonFull = (item.mlLinkedItems || []).filter(
        (r) =>
          String(r.logistic_type || '').toLowerCase() !== 'fulfillment' &&
          String(r.status || '').toLowerCase() !== 'closed'
      );
      const shLinked = (item.shopeeLinkedItems || []).filter(
        (r) => String(r.status || '').toLowerCase() !== 'deleted'
      );
      const { mlTarget, shopeeTarget } = computeSplit5050(phys, mlNonFull.length > 0, shLinked.length > 0);
      const parts = [];
      if (mlTarget !== null) parts.push(`ML: ${mlTarget}`);
      if (shopeeTarget !== null) parts.push(`SHP: ${shopeeTarget}`);
      return `• ${item.displayId} (${phys} un) → ${parts.join(' / ')}`;
    });

    const ok = window.confirm(
      `⚖️ Dividir estoque 50/50 nos Marketplaces (ML + Shopee) para ${candidates.length} item(ns) simples/variações?\n\nRegra: 50/50 entre ML e Shopee (1 un = 1 em cada; KITs e ML Full são ignorados).\n\nExemplos:\n${previewLines.join('\n')}${candidates.length > 6 ? `\n... e mais ${candidates.length - 6} item(ns).` : ''}`
    );
    if (!ok) return;

    setSplitSyncing(true);
    let totalMl = 0;
    let totalShp = 0;
    const allErrors = [];
    try {
      for (const item of candidates) {
        const res = await handleSplitItemStock5050(item, null, { silent: true });
        totalMl += res.updatedMl;
        totalShp += res.updatedShopee;
        if (Array.isArray(res.errors) && res.errors.length > 0) {
          allErrors.push(...res.errors);
        }
      }
      const errSummary = allErrors.length > 0
        ? `\n\n⚠️ ${allErrors.length} aviso(s):\n${allErrors.slice(0, 4).join('\n')}`
        : '';
      alert(`✅ Divisão 50/50 concluída!\n\n• Mercado Livre: ${totalMl} anúncio(s) atualizados\n• Shopee: ${totalShp} anúncio(s)/variações atualizados${errSummary}`);
    } catch (e) {
      alert('Erro na divisão 50/50 em lote: ' + (e?.message || String(e)));
    } finally {
      setSplitSyncing(false);
    }
  };

  const openDirectStockModal = (rowKey, location) => {
    setDirectStockModal({
      isOpen: true,
      step: 'input',
      rowKey,
      location,
      inputValue: '',
      syncMarketplaces: true,
    });
  };

  const closeDirectStockModal = () => {
    setDirectStockModal({
      isOpen: false,
      step: 'input',
      rowKey: null,
      location: 'galpao',
      inputValue: '',
      syncMarketplaces: true,
    });
  };

  const handleDirectStockOk = () => {
    const val = String(directStockModal.inputValue || '').trim();
    if (!val) {
      alert('Digite a quantidade para adicionar (ex: 5), retirar (ex: -2) ou definir saldo exato (ex: =10).');
      return;
    }
    const numCheck = val.startsWith('=') ? parseInt(val.substring(1), 10) : parseInt(val, 10);
    if (isNaN(numCheck)) {
      alert('Valor inválido. Digite um número válido (ex: +5, -2 ou =10).');
      return;
    }
    setDirectStockModal(prev => ({ ...prev, step: 'confirm' }));
  };

  const handleDirectStockConfirm = async () => {
    const { rowKey, location, inputValue, syncMarketplaces } = directStockModal;
    const item = allRows.find(r => r.rowKey === rowKey);
    closeDirectStockModal();
    if (!item || !inputValue) return;

    const currentTotal = Number(item.estoqueGalpao || 0) + Number(item.estoqueCasa || 0);
    const nextPhysicalTotal = Math.max(0, calculateNewStock(currentTotal, inputValue));

    setSaving(true);
    try {
      await updateRowInSupabase(item, location, inputValue);
      if (syncMarketplaces && !item.isKit) {
        const splitRes = await handleSplitItemStock5050(item, nextPhysicalTotal, { silent: true });
        if (splitRes?.errors?.length > 0) {
          alert(
            `⚠️ Estoque físico salvo (${nextPhysicalTotal} un), mas houve aviso ao atualizar no Marketplace:\n\n${splitRes.errors.join('\n')}`
          );
        }
      }
      await fetchEstoque();
    } catch (e) {
      console.error('Erro ao salvar ajuste direto de estoque:', e);
      alert('Erro ao salvar estoque.');
    } finally {
      setSaving(false);
    }
  };

  const updateRowInSupabase = async (rowItem, location, adjustmentStr) => {
    const SUPA_URL = import.meta.env.VITE_SUPABASE_URL;
    const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

    const getResp = await fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?id=eq.${rowItem.ftId}&select=data,estoque`, {
      headers: { 'apikey': SUPA_KEY, 'Authorization': `Bearer ${SUPA_KEY}` }
    });

    let currentData = rowItem.parentFt?.rawData || {};
    let fallbackEstoque = rowItem.parentFt?.estoque || 0;
    if (getResp.ok) {
      const rows = await getResp.json();
      if (rows && rows[0]) {
        currentData = rows[0].data || currentData;
        fallbackEstoque = rows[0].estoque ?? fallbackEstoque;
      }
    }

    const isAbsoluteAdj = String(adjustmentStr || '').trim().startsWith('=');

    if (rowItem.varId && Array.isArray(currentData.variacoesEstoque)) {
      const updatedVars = currentData.variacoesEstoque.map(v => {
        if (v.id !== rowItem.varId) return v;
        let g = Number(v.estoqueGalpao || 0);
        let c = Number(v.estoqueCasa || 0);
        if (location === 'galpao') {
          if (isAbsoluteAdj) {
            g = Math.max(0, calculateNewStock(g + c, adjustmentStr));
            c = 0;
          } else {
            const nextTotal = Math.max(0, calculateNewStock(g + c, adjustmentStr));
            g = Math.max(0, nextTotal - c);
            if (g + c > nextTotal) c = nextTotal;
          }
        } else {
          c = Math.max(0, calculateNewStock(c, adjustmentStr));
        }
        return { ...v, estoqueGalpao: g, estoqueCasa: c };
      });

      const sumGalpao = updatedVars.reduce((acc, v) => acc + Number(v.estoqueGalpao || 0), 0);
      const sumCasa = updatedVars.reduce((acc, v) => acc + Number(v.estoqueCasa || 0), 0);
      const totalEstoque = sumGalpao + sumCasa;

      const newData = {
        ...currentData,
        variacoesEstoque: updatedVars,
        estoqueGalpao: sumGalpao,
        estoqueCasa: sumCasa
      };

      const resp = await fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?id=eq.${rowItem.ftId}`, {
        method: 'PATCH',
        headers: {
          'apikey': SUPA_KEY,
          'Authorization': `Bearer ${SUPA_KEY}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify({
          estoque: totalEstoque,
          data: newData
        })
      });

      if (!resp.ok) throw new Error('Falha ao atualizar estoque da variação');
      await syncFtStockToSiteOverride(rowItem.ftId, newData, totalEstoque).catch(() => {});
      return;
    }

    const hasDual = currentData.estoqueGalpao !== undefined || currentData.estoqueCasa !== undefined;
    let galpao = hasDual ? Number(currentData.estoqueGalpao || 0) : Number(fallbackEstoque || 0);
    let casa = hasDual ? Number(currentData.estoqueCasa || 0) : 0;

    if (location === 'galpao') {
      if (isAbsoluteAdj) {
        galpao = Math.max(0, calculateNewStock(galpao + casa, adjustmentStr));
        casa = 0;
      } else {
        const nextTotal = Math.max(0, calculateNewStock(galpao + casa, adjustmentStr));
        galpao = Math.max(0, nextTotal - casa);
        if (galpao + casa > nextTotal) casa = nextTotal;
      }
    } else {
      casa = Math.max(0, calculateNewStock(casa, adjustmentStr));
    }

    const totalEstoque = galpao + casa;
    const newData = {
      ...currentData,
      estoqueGalpao: galpao,
      estoqueCasa: casa
    };

    const resp = await fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?id=eq.${rowItem.ftId}`, {
      method: 'PATCH',
      headers: {
        'apikey': SUPA_KEY,
        'Authorization': `Bearer ${SUPA_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify({
        estoque: totalEstoque,
        data: newData
      })
    });

    if (!resp.ok) throw new Error('Falha ao atualizar estoque');
    await syncFtStockToSiteOverride(rowItem.ftId, newData, totalEstoque).catch(() => {});
  };

  const confirmAndSaveLocation = async (location) => {
    const { mode, targetKey } = locationModal;
    closeLocationModal();

    if (mode === 'single' && targetKey) {
      const item = allRows.find(r => r.rowKey === targetKey);
      const adjustment = adjustments[targetKey];
      if (!item || !adjustment) return;

      setSaving(true);
      try {
        const currentTotal = Number(item.estoqueGalpao || 0) + Number(item.estoqueCasa || 0);
        const nextTotal = Math.max(0, calculateNewStock(currentTotal, adjustment));
        await updateRowInSupabase(item, location, adjustment);
        if (!item.isKit) {
          await handleSplitItemStock5050(item, nextTotal, { silent: true });
        }
        await fetchEstoque();

        setAdjustments(prev => {
          const next = { ...prev };
          delete next[targetKey];
          return next;
        });
      } catch (e) {
        console.error('Erro ao salvar ajuste de estoque', e);
        alert('Erro ao salvar estoque.');
      } finally {
        setSaving(false);
      }
    } else if (mode === 'batch') {
      const keys = Object.keys(adjustments).filter(k => adjustments[k] && String(adjustments[k]).trim() !== '');
      if (keys.length === 0) return;

      setSaving(true);
      let errorCount = 0;

      for (const key of keys) {
        const adjustment = adjustments[key];
        const item = allRows.find(r => r.rowKey === key);
        if (item) {
          try {
            const currentTotal = Number(item.estoqueGalpao || 0) + Number(item.estoqueCasa || 0);
            const nextTotal = Math.max(0, calculateNewStock(currentTotal, adjustment));
            await updateRowInSupabase(item, location, adjustment);
            if (!item.isKit) {
              await handleSplitItemStock5050(item, nextTotal, { silent: true });
            }
          } catch {
            errorCount++;
          }
        }
      }

      if (errorCount > 0) alert(`Houve erro ao salvar ${errorCount} itens.`);
      await fetchEstoque();
      setAdjustments({});
      setSaving(false);
    }
  };

  const handleZeroStock = async (targetLocation) => {
    setZeroModalOpen(false);
    setSaving(true);
    try {
      const SUPA_URL = import.meta.env.VITE_SUPABASE_URL;
      const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
      const headers = { 'apikey': SUPA_KEY, 'Authorization': `Bearer ${SUPA_KEY}` };

      const getResp = await fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?select=id,data,estoque`, { headers });
      if (!getResp.ok) throw new Error('Falha ao buscar itens para zerar');
      const rows = await getResp.json();

      let errorCount = 0;
      for (const r of rows) {
        const currentData = r.data || {};
        const hasDual = currentData.estoqueGalpao !== undefined || currentData.estoqueCasa !== undefined;
        let galpao = hasDual ? Number(currentData.estoqueGalpao || 0) : Number(r.estoque || 0);
        let casa = hasDual ? Number(currentData.estoqueCasa || 0) : 0;

        if (targetLocation === 'ambos') {
          galpao = 0;
          casa = 0;
        } else if (targetLocation === 'galpao') {
          galpao = 0;
        } else if (targetLocation === 'casa') {
          casa = 0;
        }

        let updatedVars = currentData.variacoesEstoque;
        if (Array.isArray(updatedVars) && updatedVars.length > 0) {
          updatedVars = updatedVars.map(v => ({
            ...v,
            estoqueGalpao: (targetLocation === 'ambos' || targetLocation === 'galpao') ? 0 : Number(v.estoqueGalpao || 0),
            estoqueCasa: (targetLocation === 'ambos' || targetLocation === 'casa') ? 0 : Number(v.estoqueCasa || 0)
          }));
          galpao = updatedVars.reduce((acc, v) => acc + Number(v.estoqueGalpao || 0), 0);
          casa = updatedVars.reduce((acc, v) => acc + Number(v.estoqueCasa || 0), 0);
        }

        const totalEstoque = galpao + casa;
        const newData = {
          ...currentData,
          ...(updatedVars ? { variacoesEstoque: updatedVars } : {}),
          estoqueGalpao: galpao,
          estoqueCasa: casa
        };

        const patchResp = await fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?id=eq.${r.id}`, {
          method: 'PATCH',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal'
          },
          body: JSON.stringify({ estoque: totalEstoque, data: newData })
        });
        if (!patchResp.ok) errorCount++;
      }

      if (errorCount > 0) {
        alert(`Houve erro ao zerar ${errorCount} itens.`);
      }
      await fetchEstoque();
      setAdjustments({});
    } catch (e) {
      console.error('Erro ao zerar estoque:', e);
      alert('Erro ao zerar o estoque.');
    } finally {
      setSaving(false);
    }
  };

  // ============================================================================
  // MODO GELADEIRA (PRODUTOS SAZONAIS — SAI DE PRODUÇÃO, HOME, SITE E AUTO-BOOST)
  // ============================================================================
  const geladeiraFts = useMemo(() => fts.filter((f) => f.isGeladeira), [fts]);
  const dueReturnGeladeiraFts = useMemo(
    () => geladeiraFts.filter((f) => isGeladeiraReturnDue(f.geladeira, 15)),
    [geladeiraFts]
  );

  const handleSaveGeladeira = async (ftIds = [], geladeiraObj = null) => {
    const cleanIds = Array.from(new Set((ftIds || []).filter(Boolean)));
    if (cleanIds.length === 0) return;
    setSavingGeladeira(true);
    try {
      const SUPA_URL = import.meta.env.VITE_SUPABASE_URL;
      const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
      const headers = { apikey: SUPA_KEY, Authorization: `Bearer ${SUPA_KEY}` };

      for (const ftId of cleanIds) {
        const getResp = await fetch(
          `${SUPA_URL}/rest/v1/fichas_tecnicas?id=eq.${encodeURIComponent(ftId)}&select=data`,
          { headers }
        );
        if (!getResp.ok) continue;
        const rows = await getResp.json();
        const curData = rows?.[0]?.data || {};
        const nextData = { ...curData };
        if (geladeiraObj?.ativo) {
          nextData.geladeira = geladeiraObj;
        } else {
          delete nextData.geladeira;
        }
        await fetch(`${SUPA_URL}/rest/v1/fichas_tecnicas?id=eq.${encodeURIComponent(ftId)}`, {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({ data: nextData }),
        });
      }

      setGeladeiraModal({ isOpen: false, mode: 'single', targetFt: null });
      await fetchEstoque();
    } catch (e) {
      console.error('Erro ao atualizar Geladeira:', e);
      alert('Erro ao salvar status da Geladeira: ' + (e?.message || String(e)));
    } finally {
      setSavingGeladeira(false);
    }
  };

  const handleConfirmThawGeladeira = async (ftListOrIds = []) => {
    const ids = (Array.isArray(ftListOrIds) ? ftListOrIds : [ftListOrIds])
      .map((x) => (typeof x === 'string' ? x : x?.id || x?.ftId))
      .filter(Boolean);
    if (ids.length === 0) return;
    const namesPreview = ids
      .slice(0, 5)
      .map((id) => {
        const f = fts.find((x) => x.id === id);
        return f ? `• ${f.id} — ${f.nome}` : `• ${id}`;
      })
      .join('\n');
    const ok = window.confirm(
      `☀️ Confirmar saída da Geladeira para ${ids.length} ${ids.length === 1 ? 'produto' : 'produtos'}?\n\n${namesPreview}${ids.length > 5 ? `\n... e mais ${ids.length - 5}` : ''}\n\nAo confirmar, ${ids.length === 1 ? 'ele volta' : 'eles voltam'} para os alertas de Produção, Home, Shopee Auto-Impulsionar e voltam a aparecer automaticamente no Site (aem3d.com.br).`
    );
    if (!ok) return;
    await handleSaveGeladeira(ids, { ativo: false });
  };

  // Filtra pelo campo de busca + filtro anunciados + ocultar geladeira + aplica ordenação
  const filteredRows = allRows
    .filter(r => {
      if (filterAnunciados && !r.isAnunciado) return false;
      if (hideGeladeira && r.isGeladeira) return false;
      const term = searchTerm.toLowerCase().trim();
      if (!term) return true;
      return (
        r.nome.toLowerCase().includes(term) ||
        r.displayId.toLowerCase().includes(term) ||
        String(r.sku || '').toLowerCase().includes(term) ||
        String(r.estoque).includes(term) ||
        r.activeChannels.some(c => c.label.toLowerCase().includes(term) || c.short.toLowerCase().includes(term)) ||
        r.mlLinkedItems.some(m => m.ml_item_id.toLowerCase().includes(term))
      );
    })
    .sort((a, b) => {
      let cmp = 0;
      if (sortField === 'id') {
        cmp = String(a.ftId).localeCompare(String(b.ftId), undefined, { numeric: true });
        if (cmp === 0) cmp = (a.varIndex || 0) - (b.varIndex || 0);
      } else if (sortField === 'nome') {
        cmp = String(a.nome).localeCompare(String(b.nome), 'pt-BR', { sensitivity: 'base' });
      } else if (sortField === 'galpao') {
        cmp = (a.estoqueGalpao || 0) - (b.estoqueGalpao || 0);
      } else if (sortField === 'casa') {
        cmp = (a.estoqueCasa || 0) - (b.estoqueCasa || 0);
      } else if (sortField === 'total') {
        cmp = (a.estoque || 0) - (b.estoque || 0);
      } else if (sortField === 'anunciados') {
        cmp = (a.activeChannels.length || 0) - (b.activeChannels.length || 0);
      }
      if (cmp === 0) {
        cmp = String(a.displayId).localeCompare(String(b.displayId), undefined, { numeric: true });
      }
      return sortAsc ? cmp : -cmp;
    });

  const totalAnunciadosCount = fts.filter(ft => getActiveChannelsForFt(ft.id).length > 0).length;
  const unmappedCount = useMemo(() => collectUnmappedTargetsFromListings(mlListings).length, [mlListings]);
  const ftCatalogOptions = useMemo(() => buildFtCatalogOptions(fts), [fts]);

  const filteredMlListings = useMemo(() => {
    return mlListings.filter((item) => {
      if (mlStatusFilter === 'active' && item.status !== 'active') return false;
      if (mlStatusFilter === 'paused' && item.status !== 'paused') return false;
      if (mlStatusFilter === 'full' && item.logistic_type !== 'fulfillment') return false;
      if (mlStatusFilter === 'unmapped') {
        const hasVars = Array.isArray(item.variations) && item.variations.length > 0;
        const isUnmapped = hasVars
          ? item.variations.some((v) => !v.ft_id)
          : !item.ft_id;
        if (!isUnmapped) return false;
      }

      if (!mlSearch.trim()) return true;
      const q = mlSearch.toLowerCase().trim();
      const matchParent =
        String(item.title || '').toLowerCase().includes(q) ||
        String(item.ml_item_id || '').toLowerCase().includes(q) ||
        String(item.sku || '').toLowerCase().includes(q) ||
        String(item.ft_id || '').toLowerCase().includes(q);
      if (matchParent) return true;

      if (Array.isArray(item.variations)) {
        return item.variations.some(
          (v) =>
            String(v.name || '').toLowerCase().includes(q) ||
            String(v.sku || '').toLowerCase().includes(q) ||
            String(v.ft_id || '').toLowerCase().includes(q)
        );
      }
      return false;
    });
  }, [mlListings, mlStatusFilter, mlSearch]);

  const renderLogisticBadge = (logisticType) => {
    if (logisticType === 'fulfillment') {
      return <span className="ml-logistic-badge full" title="Estoque no Centro de Distribuição Full do Mercado Livre">⚡ FULL</span>;
    }
    if (logisticType === 'cross_docking' || logisticType === 'xd_drop_off' || logisticType === 'self_service') {
      return <span className="ml-logistic-badge fast" title={`Tipo logístico: ${logisticType}`}>🚚 Envio Rápido</span>;
    }
    return <span className="ml-logistic-badge normal" title={`Tipo logístico: ${logisticType || 'padrão'}`}>📦 Normal</span>;
  };

  // Dados para exibir no modal de escolha de estoque
  const activeModalItem = locationModal.mode === 'single' && locationModal.targetKey
    ? allRows.find(r => r.rowKey === locationModal.targetKey)
    : null;
  const activeModalAdj = locationModal.mode === 'single' && locationModal.targetKey
    ? adjustments[locationModal.targetKey]
    : '';
  const batchKeys = Object.keys(adjustments).filter(k => adjustments[k] && String(adjustments[k]).trim() !== '');

  const currentVarFt = varModal.ftId ? fts.find(f => f.id === varModal.ftId) : null;

  return (
    <div className="page-wrapper estoque-page">
      <div className="estoque-header">
        <div>
          <h1 className="page-title"><Package size={28} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '10px' }} />Estoque &amp; Produção</h1>
          <p className="page-description">Gerencie seu <strong>estoque físico</strong>, planeje sua <strong>fila de produção 3D (7/15/30d)</strong> e sincronize com <strong>Mercado Livre</strong> e <strong>Shopee</strong>.</p>
        </div>

        {/* Seletor de Abas: Estoque Físico vs. Produção vs. Mercado Livre vs. Shopee */}
        <div className="estoque-tabs-bar" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className={`estoque-tab-btn ${activeViewTab === 'fisico' ? 'active' : ''}`}
            onClick={() => setActiveViewTab('fisico')}
          >
            📦 Estoque Físico ({allRows.length})
          </button>
          <button
            type="button"
            className={`estoque-tab-btn ${activeViewTab === 'producao' ? 'active' : ''}`}
            style={activeViewTab === 'producao' ? { background: '#7C3AED', color: '#FFFFFF', borderColor: '#7C3AED' } : {}}
            onClick={() => setActiveViewTab('producao')}
          >
            🖨️ Produção
            {productionQueue.length > 0 && (
              <span
                style={{
                  background: activeViewTab === 'producao' ? '#FFFFFF' : '#7C3AED',
                  color: activeViewTab === 'producao' ? '#7C3AED' : '#FFFFFF',
                  borderRadius: '10px',
                  padding: '1px 7px',
                  fontSize: '0.72rem',
                  fontWeight: 800
                }}
              >
                {productionQueue.reduce((acc, q) => acc + Number(q.qty || 0), 0)} un
              </span>
            )}
          </button>
          <button
            type="button"
            className={`estoque-tab-btn ${activeViewTab === 'ml' ? 'active-ml' : ''}`}
            onClick={() => setActiveViewTab('ml')}
          >
            🛒 Anúncios Mercado Livre ({mlListings.length})
            {unmappedCount > 0 && (
              <span
                style={{
                  background: '#DC2626',
                  color: '#FFFFFF',
                  borderRadius: '10px',
                  padding: '1px 7px',
                  fontSize: '0.72rem',
                  fontWeight: 800
                }}
              >
                {unmappedCount} sem FT
              </span>
            )}
          </button>
          <button
            type="button"
            className={`estoque-tab-btn ${activeViewTab === 'shopee' ? 'active' : ''}`}
            style={activeViewTab === 'shopee' ? { background: '#EE4D2D', color: '#FFFFFF', borderColor: '#EE4D2D' } : {}}
            onClick={() => setActiveViewTab('shopee')}
          >
            🛍️ Anúncios Shopee ({shopeeListings.length})
            {shopeeUnmappedCount > 0 && (
              <span
                style={{
                  background: '#DC2626',
                  color: '#FFFFFF',
                  borderRadius: '10px',
                  padding: '1px 7px',
                  fontSize: '0.72rem',
                  fontWeight: 800
                }}
              >
                {shopeeUnmappedCount} sem FT
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Aviso de Confirmação quando itens na Geladeira chegam na data de retorno */}
      {dueReturnGeladeiraFts.length > 0 && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.85rem 1.1rem',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, #E0F2FE, #FEF3C7)',
            border: '1.5px solid #0284C7',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: '0.85rem', color: '#0C4A6E', fontWeight: 700 }}>
            🔔 <strong>Retorno Sazonal (Confirmação):</strong> {dueReturnGeladeiraFts.length}{' '}
            {dueReturnGeladeiraFts.length === 1 ? 'produto na Geladeira chegou' : 'produtos na Geladeira chegaram'} na data de retorno ({dueReturnGeladeiraFts.slice(0, 3).map((f) => f.id).join(', ')}{dueReturnGeladeiraFts.length > 3 ? '...' : ''}). Deseja tirar da Geladeira e reativar no site e produção?
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setActiveViewTab('producao')}
              style={{ padding: '6px 11px', borderRadius: '8px', border: '1px solid #0284C7', background: '#fff', color: '#0369A1', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
            >
              ❄️ Ver na Geladeira
            </button>
            <button
              type="button"
              disabled={savingGeladeira}
              onClick={() => handleConfirmThawGeladeira(dueReturnGeladeiraFts)}
              style={{ padding: '6px 12px', borderRadius: '8px', border: 'none', background: '#059669', color: '#fff', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
            >
              ☀️ Confirmar e Tirar ({dueReturnGeladeiraFts.length})
            </button>
          </div>
        </div>
      )}

      {activeViewTab === 'fisico' ? (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => setFilterAnunciados(p => !p)}
                style={{
                  background: filterAnunciados ? 'var(--success)' : 'var(--bg-surface)',
                  color: filterAnunciados ? 'white' : 'var(--text-primary)',
                  border: `1px solid ${filterAnunciados ? 'var(--success)' : 'var(--border-color)'}`,
                  borderRadius: '10px',
                  padding: '0.55rem 1rem',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.2s'
                }}
                title="Filtrar apenas produtos marcados como No Ar nos Marketplaces"
              >
                {filterAnunciados ? '✅' : '☐'} Anunciados no Marketplace ({totalAnunciadosCount})
              </button>

              {geladeiraFts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHideGeladeira((p) => !p)}
                  style={{
                    background: hideGeladeira ? '#0284C7' : '#F0F9FF',
                    color: hideGeladeira ? '#fff' : '#0369A1',
                    border: '1px solid #7DD3FC',
                    borderRadius: '10px',
                    padding: '0.55rem 0.9rem',
                    fontWeight: 700,
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                  title="Ocultar produtos sazonais que estão na Geladeira"
                >
                  {hideGeladeira ? '✅' : '❄️'} Ocultar Geladeira ({geladeiraFts.length})
                </button>
              )}

              <button
                type="button"
                onClick={() => setGeladeiraModal({ isOpen: true, mode: 'batch', targetFt: null })}
                style={{
                  background: '#E0F2FE',
                  color: '#0369A1',
                  border: '1px solid #7DD3FC',
                  borderRadius: '10px',
                  padding: '0.55rem 0.9rem',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
                title="Colocar produtos sazonais (ex: Natal, Páscoa) na Geladeira em lote — sai de Produção, Home e Site"
              >
                ❄️ Geladeira Sazonais
              </button>

              <button
                type="button"
                onClick={handleSplitAllMarketplaces5050}
                disabled={splitSyncing || mlUpdatingKey !== null}
                style={{
                  background: '#F5F3FF',
                  color: '#6D28D9',
                  border: '1px solid #C4B5FD',
                  borderRadius: '10px',
                  padding: '0.55rem 0.95rem',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: splitSyncing ? 'wait' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
                title="Dividir estoque físico 50/50 entre Mercado Livre e Shopee para todos os itens simples e variações filtrados (1 un = 1 em cada; auto-rebalanceia a cada 10 min)"
              >
                <RefreshCw size={14} className={splitSyncing ? 'spin' : ''} />
                {splitSyncing ? 'Dividindo 50/50...' : '⚖️ Dividir 50/50 (ML + SHP)'}
              </button>

              <button
                type="button"
                onClick={handleSyncAllStockToSite}
                disabled={siteSyncing}
                style={{
                  background: '#EFF6FF',
                  color: '#1D4ED8',
                  border: '1px solid #93C5FD',
                  borderRadius: '10px',
                  padding: '0.55rem 0.95rem',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: siteSyncing ? 'wait' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
                title="Espelhar agora todo o Estoque Físico real para os produtos e variações do Site (aem3d.com.br)"
              >
                <RefreshCw size={14} className={siteSyncing ? 'spin' : ''} />
                {siteSyncing ? 'Sincronizando Site...' : '🌐 Sincronizar p/ Site'}
              </button>

              <button
                type="button"
                onClick={handlePrintStockChecklist}
                style={{
                  background: '#F8FAFC',
                  color: '#0F172A',
                  border: '1px solid #CBD5E1',
                  borderRadius: '10px',
                  padding: '0.55rem 0.95rem',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
                title="Gerar folha A4 para conferência física exatamente com os itens filtrados na tela"
              >
                🖨️ Imprimir Conferência ({filteredRows.length})
              </button>

              {mlToken && (
                <button
                  type="button"
                  onClick={handleSyncMlListings}
                  disabled={mlSyncing}
                  style={{
                    background: '#FEF9C3',
                    color: '#854D0E',
                    border: '1px solid #FDE047',
                    borderRadius: '10px',
                    padding: '0.55rem 1rem',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <RefreshCw size={15} className={mlSyncing ? 'spin' : ''} />
                  {mlSyncing ? 'Sincronizando ML...' : 'Atualizar Saldos ML'}
                </button>
              )}

              {shopeeToken && (
                <button
                  type="button"
                  onClick={handleSyncShopeeListings}
                  disabled={shopeeSyncing}
                  style={{
                    background: '#FFF7ED',
                    color: '#C2410C',
                    border: '1px solid #FDBA74',
                    borderRadius: '10px',
                    padding: '0.55rem 1rem',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <RefreshCw size={15} className={shopeeSyncing ? 'spin' : ''} />
                  {shopeeSyncing ? 'Sincronizando Shopee...' : 'Atualizar Saldos Shopee'}
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div className="search-bar" style={{ width: '290px' }}>
                <span className="search-icon"><Search size={18} /></span>
                <input
                  type="text"
                  placeholder="Buscar ID, variação, SKU, nome ou MLB..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={() => setZeroModalOpen(true)}
                disabled={saving || fts.length === 0}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '0.6rem 1rem',
                  borderRadius: '10px',
                  background: '#FEE2E2',
                  color: '#DC2626',
                  border: '1px solid #FECACA',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: saving ? 'not-allowed' : 'pointer'
                }}
                title="Zerar todo o estoque físico para iniciar contagem do zero"
              >
                <Trash2 size={16} />
                Zerar Estoque
              </button>
            </div>
          </div>

          <div className="card">
            <div className="alert alert-info" style={{ marginBottom: '1.5rem', display: 'flex', gap: '10px', alignItems: 'center', backgroundColor: '#EFF6FF', color: '#1E40AF', padding: '12px 16px', borderRadius: '8px', border: '1px solid #BFDBFE' }}>
              <AlertCircle size={20} />
              <div>
                <strong>Dica:</strong> Clique diretamente sobre <strong>📦 Estoque</strong> em qualquer linha para adicionar, retirar ou definir a quantidade exata (ex: <code>+5</code>, <code>-2</code> ou <code>=10</code>). Use o botão <strong><code>+</code></strong> ao lado do ID para cadastrar variações e SKUs.
              </div>
            </div>

            {loading ? (
              <div style={{ textAlign: 'center', padding: '4rem' }}>
                <Loader size={40} className="spinner" color="var(--primary)" style={{ marginBottom: '1rem' }} />
                <p>Carregando estoque...</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="estoque-table">
                  <thead>
                    <tr>
                      <th
                        className={`sortable-th ${sortField === 'id' ? 'active-sort' : ''}`}
                        style={{ minWidth: '150px' }}
                        onClick={() => handleSort('id')}
                        title="Clique para ordenar por ID"
                      >
                        ID / Variação {renderSortIcon('id')}
                      </th>
                      <th style={{ width: '44px', textAlign: 'center', padding: '12px 4px' }} title="Adicionar Variação de Estoque">
                        + Var
                      </th>
                      <th
                        className={`sortable-th ${sortField === 'nome' ? 'active-sort' : ''}`}
                        onClick={() => handleSort('nome')}
                        title="Clique para ordenar por Nome do Produto"
                      >
                        Produto / SKU {renderSortIcon('nome')}
                      </th>
                      <th
                        className={`sortable-th ${sortField === 'anunciados' ? 'active-sort' : ''}`}
                        style={{ width: '210px', textAlign: 'center' }}
                        onClick={() => handleSort('anunciados')}
                        title="Canais onde o produto está marcado como No Ar e saldo no Mercado Livre"
                      >
                        Anunciado / Saldos Mkt {renderSortIcon('anunciados')}
                      </th>
                      <th style={{ width: '190px', textAlign: 'center' }}>
                        <div className="th-stock-filters" style={{ justifyContent: 'center' }}>
                          <button
                            type="button"
                            className={`th-sort-pill ${sortField === 'total' ? 'active' : ''}`}
                            onClick={() => handleSort('total')}
                            title="Ordenar por Estoque"
                          >
                            📦 Estoque {renderSortIcon('total')}
                          </button>
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.length > 0 ? filteredRows.map(item => {
                      const totalItem = (item.estoqueGalpao || 0) + (item.estoqueCasa || 0);

                      return (
                        <tr
                          key={item.rowKey}
                          style={item.isAnunciado ? { backgroundColor: 'rgba(16, 185, 129, 0.03)' } : {}}
                        >
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <span className="badge" style={item.hasVariacoes ? { background: 'rgba(124, 58, 237, 0.12)', color: 'var(--accent-primary)', border: '1px solid rgba(124, 58, 237, 0.3)' } : {}}>
                              {item.displayId}
                            </span>
                          </td>
                          <td style={{ textAlign: 'center', padding: '8px 4px' }}>
                            <div style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}>
                              <button
                                type="button"
                                className="btn-add-var"
                                onClick={() => handleOpenVarModal(item)}
                                title={`Adicionar ou gerenciar variações de ${item.ftId}`}
                              >
                                <Plus size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  item.isGeladeira
                                    ? handleConfirmThawGeladeira([item.ftId])
                                    : setGeladeiraModal({ isOpen: true, mode: 'single', targetFt: item.parentFt })
                                }
                                title={
                                  item.isGeladeira
                                    ? `Na Geladeira (${item.geladeira?.label || 'Sazonal'}) — clique para confirmar e tirar da Geladeira`
                                    : `Colocar ${item.ftId} na Geladeira (sai de Produção, Home e Site)`
                                }
                                style={{
                                  width: '28px',
                                  height: '28px',
                                  borderRadius: '7px',
                                  border: item.isGeladeira ? '1.5px solid #0284C7' : '1px dashed var(--border-color)',
                                  background: item.isGeladeira ? '#E0F2FE' : 'transparent',
                                  color: item.isGeladeira ? '#0369A1' : 'var(--text-secondary)',
                                  cursor: 'pointer',
                                  fontSize: '0.78rem',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  padding: 0,
                                }}
                              >
                                ❄️
                              </button>
                            </div>
                          </td>
                          <td style={{ fontWeight: '500' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span>{item.nome}</span>
                              {item.isGeladeira && (
                                <span
                                  style={{
                                    fontSize: '0.68rem',
                                    fontWeight: 800,
                                    padding: '1px 7px',
                                    borderRadius: '999px',
                                    background: '#E0F2FE',
                                    color: '#0369A1',
                                    border: '1px solid #7DD3FC',
                                  }}
                                  title="Fora de Produção, Home, Auto-Boost Shopee e oculto no Site (aem3d.com.br)"
                                >
                                  ❄️ Geladeira • {item.geladeira?.label || 'Sazonal'}
                                  {item.geladeira?.dataRetorno ? ` (volta ${formatGeladeiraReturnDate(item.geladeira.dataRetorno)})` : ''}
                                </span>
                              )}
                            </div>
                            {item.sku && (
                              <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', fontFamily: 'monospace', background: 'var(--bg-secondary)', padding: '1px 6px', borderRadius: '4px' }}>
                                SKU: {item.sku}
                              </span>
                            )}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                              {item.activeChannels.length > 0 ? (
                                <div style={{ display: 'inline-flex', gap: '4px', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center' }}>
                                  {item.activeChannels.map(ch => (
                                    <span
                                      key={ch.id}
                                      className="mkt-channel-pill"
                                      title={`Anunciado / No Ar em: ${ch.label}`}
                                    >
                                      {ch.icon} {ch.short}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span style={{ color: 'var(--text-secondary)', opacity: 0.45, fontSize: '0.8rem' }}>—</span>
                              )}

                              {(() => {
                                const mlNonFull = (item.mlLinkedItems || []).filter(
                                  (r) => String(r.logistic_type || '').toLowerCase() !== 'fulfillment'
                                );
                                const shLinked = item.shopeeLinkedItems || [];
                                const isDualSimple = !item.isKit && mlNonFull.length > 0 && shLinked.length > 0;
                                const { mlTarget: splitMlTarget, shopeeTarget: splitShTarget } = computeSplit5050(
                                  totalItem,
                                  mlNonFull.length > 0,
                                  shLinked.length > 0
                                );
                                const needsSplitBoth = isDualSimple && (
                                  mlNonFull.some((r) => !(r.status === 'paused' && splitMlTarget === 0) && Number(r.stock_ml) !== splitMlTarget) ||
                                  shLinked.some((r) => Number(r.stock_shopee) !== splitShTarget)
                                );
                                return (
                                  <>
                                    {item.mlLinkedItems.length > 0 && (
                                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', justifyContent: 'center' }}>
                                        {item.mlLinkedItems.map((mlRef) => {
                                          const isFull = mlRef.logistic_type === 'fulfillment';
                                          const targetQtyMl = isDualSimple ? splitMlTarget : totalItem;
                                          const diffFromTarget = Number(mlRef.stock_ml) !== targetQtyMl;
                                          return (
                                            <div
                                              key={`${mlRef.ml_item_id}_${mlRef.variationId || 'root'}`}
                                              style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '4px',
                                                background: '#FEF9C3',
                                                border: '1px solid #FDE047',
                                                color: '#854D0E',
                                                borderRadius: '6px',
                                                padding: '2px 6px',
                                                fontSize: '0.71rem',
                                                fontWeight: 700
                                              }}
                                              title={`${mlRef.ml_item_id}${mlRef.variationName ? ` (${mlRef.variationName})` : ''} — Estoque no Mercado Livre: ${mlRef.stock_ml} un`}
                                            >
                                              <span>📦 ML: {mlRef.stock_ml} un</span>
                                              {isFull && <span style={{ color: '#15803D' }}>(Full)</span>}
                                              {!isFull && diffFromTarget && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleUpdateMlStock(mlRef.listing, targetQtyMl, mlRef.variationId)}
                                                  disabled={mlUpdatingKey !== null}
                                                  style={{
                                                    background: '#EAB308',
                                                    color: '#0F172A',
                                                    border: 'none',
                                                    borderRadius: '4px',
                                                    padding: '1px 5px',
                                                    fontSize: '0.67rem',
                                                    fontWeight: 800,
                                                    cursor: 'pointer'
                                                  }}
                                                  title={isDualSimple
                                                    ? `Enviar metade 50/50 (${targetQtyMl} un de ${totalItem}) para ${mlRef.ml_item_id} no ML`
                                                    : `Enviar saldo físico (${targetQtyMl} un) para o anúncio ${mlRef.ml_item_id} no Mercado Livre`}
                                                >
                                                  {isDualSimple ? `50% (${targetQtyMl})` : `Igualar (${targetQtyMl})`}
                                                </button>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {shLinked.length > 0 && (
                                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', justifyContent: 'center' }}>
                                        {shLinked.map((shRef) => {
                                          const targetQtySh = isDualSimple ? splitShTarget : totalItem;
                                          const diffFromTarget = Number(shRef.stock_shopee) !== targetQtySh;
                                          return (
                                            <div
                                              key={`sh_${shRef.ml_item_id}_${shRef.variationId || '0'}`}
                                              style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '4px',
                                                background: '#FFF7ED',
                                                border: '1px solid #FDBA74',
                                                color: '#9A3412',
                                                borderRadius: '6px',
                                                padding: '2px 6px',
                                                fontSize: '0.71rem',
                                                fontWeight: 700
                                              }}
                                              title={`Shopee ${shRef.ml_item_id}${shRef.variationName ? ` (${shRef.variationName})` : ''} — Estoque na Shopee: ${shRef.stock_shopee} un`}
                                            >
                                              <span>🛍️ SHP: {shRef.stock_shopee} un</span>
                                              {diffFromTarget && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleUpdateShopeeStock({
                                                    itemId: shRef.ml_item_id,
                                                    modelId: shRef.variationId || 0,
                                                    availableQuantity: targetQtySh
                                                  })}
                                                  disabled={mlUpdatingKey !== null}
                                                  style={{
                                                    background: '#EE4D2D',
                                                    color: '#FFFFFF',
                                                    border: 'none',
                                                    borderRadius: '4px',
                                                    padding: '1px 5px',
                                                    fontSize: '0.67rem',
                                                    fontWeight: 800,
                                                    cursor: 'pointer'
                                                  }}
                                                  title={isDualSimple
                                                    ? `Enviar metade 50/50 (${targetQtySh} un de ${totalItem}) para ${shRef.ml_item_id} na Shopee`
                                                    : `Enviar saldo físico (${targetQtySh} un) para o anúncio ${shRef.ml_item_id} na Shopee`}
                                                >
                                                  {isDualSimple ? `50% (${targetQtySh})` : `Igualar (${targetQtySh})`}
                                                </button>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {needsSplitBoth && (
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          const res = await handleSplitItemStock5050(item);
                                          if (res?.errors?.length > 0) {
                                            alert(`⚠️ Houve erro ao dividir estoque de ${item.displayId}:\n\n${res.errors.join('\n')}`);
                                          }
                                        }}
                                        disabled={mlUpdatingKey !== null}
                                        style={{
                                          background: '#7C3AED',
                                          color: '#FFFFFF',
                                          border: 'none',
                                          borderRadius: '6px',
                                          padding: '2px 8px',
                                          fontSize: '0.69rem',
                                          fontWeight: 800,
                                          cursor: 'pointer'
                                        }}
                                        title={`Dividir ${totalItem} un automaticamente: ${splitMlTarget} no ML e ${splitShTarget} na Shopee`}
                                      >
                                        ⚖️ Dividir 50/50 ({splitMlTarget} ML / {splitShTarget} SHP)
                                      </button>
                                    )}
                                  </>
                                );
                              })()}
                            </div>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <div className="dual-stock-wrap" style={{ justifyContent: 'center' }}>
                              <button
                                type="button"
                                className={`stock-badge stock-loc-badge stock-clickable ${totalItem <= 0 ? 'stock-zero' : 'stock-total'}`}
                                onClick={() => openDirectStockModal(item.rowKey, 'galpao')}
                                title="Clique para adicionar, retirar ou definir a quantidade em estoque"
                                style={{ minWidth: '136px', justifyContent: 'center' }}
                              >
                                📦 Estoque: {totalItem} un
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }) : (
                      <tr>
                        <td colSpan="5" style={{ textAlign: 'center', padding: '2rem' }}>Nenhum produto encontrado.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : activeViewTab === 'producao' ? (
        <ProducaoPanel
          allRows={allRows}
          ftsList={fts}
          recentOrders30d={recentOrders30d}
          queue={productionQueue}
          onSaveQueue={handleSaveProductionQueue}
          onCompleteItemToStock={handleCompleteProductionToStock}
          savingStock={saving}
          initialFilter={initialProdFilter}
          onOpenFreezeSingle={(ftObj) => setGeladeiraModal({ isOpen: true, mode: 'single', targetFt: ftObj })}
          onOpenFreezeBatch={() => setGeladeiraModal({ isOpen: true, mode: 'batch', targetFt: null })}
          onConfirmThaw={handleConfirmThawGeladeira}
        />
      ) : activeViewTab === 'shopee' ? (
        <ShopeeEstoquePanel
          token={shopeeToken}
          listings={shopeeListings}
          syncing={shopeeSyncing}
          ftsList={fts}
          onStartConnect={handleStartShopeeConnect}
          onOpenPasteModal={() => setShopeePasteModalOpen(true)}
          onOpenConfigModal={() => setShopeeAppConfigModalOpen(true)}
          onDisconnect={handleDisconnectShopee}
          onSyncListings={handleSyncShopeeListings}
          onOpenMappingModal={() => {
            const unmapped = collectUnmappedTargetsFromShopeeListings(shopeeListings);
            setShopeeMappingModal({ isOpen: true, items: unmapped });
          }}
          onUpdateStock={handleUpdateShopeeStock}
          onUpdateStatus={handleUpdateShopeeStatus}
          onDirectRowFtSelect={handleDirectShopeeRowFtSelect}
        />
      ) : (
        /* ======================================================================
           ABA 2: PAINEL DE INTEGRAÇÃO MERCADO LIVRE (API OFICIAL)
           ====================================================================== */
        <div>
          {/* Banner de Status da Conexão OAuth com a Conta do Mercado Livre */}
          <div className="ml-connection-banner">
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '10px',
                  background: '#FACC15',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.4rem',
                  boxShadow: '0 2px 6px rgba(234,179,8,0.25)'
                }}
              >
                🤝
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '1rem', color: '#0F172A' }}>
                    Integração Oficial Mercado Livre
                  </strong>
                  {mlToken?.access_token ? (
                    <span
                      style={{
                        background: '#16A34A',
                        color: 'white',
                        padding: '2px 8px',
                        borderRadius: '20px',
                        fontSize: '0.73rem',
                        fontWeight: 800
                      }}
                    >
                      ● CONECTADO {mlToken.ml_nickname ? `(${mlToken.ml_nickname})` : `ID ${mlToken.ml_user_id}`}
                    </span>
                  ) : (
                    <span
                      style={{
                        background: '#DC2626',
                        color: 'white',
                        padding: '2px 8px',
                        borderRadius: '20px',
                        fontSize: '0.73rem',
                        fontWeight: 800
                      }}
                    >
                      ○ DESCONECTADO
                    </span>
                  )}
                </div>
                <p style={{ margin: '3px 0 0 0', fontSize: '0.82rem', color: '#713F12' }}>
                  {mlToken?.access_token
                    ? `Sincronize seus anúncios, variações, SKUs e atualize o estoque diretamente no Mercado Livre.`
                    : `Conecte sua conta do Mercado Livre para importar anúncios, variações, SKUs e controlar o estoque via API.`}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  setAppCredsForm(getMlAppCredentials());
                  setAppConfigModalOpen(true);
                }}
                style={{
                  padding: '0.5rem 0.85rem',
                  borderRadius: '8px',
                  border: '1px solid #CA8A04',
                  background: 'rgba(255,255,255,0.75)',
                  color: '#713F12',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  cursor: 'pointer'
                }}
                title="Configurar Client ID, Client Secret e Redirect URI do App Mercado Livre"
              >
                <Settings size={15} /> Config. App ML
              </button>

              <button
                type="button"
                onClick={() => setPasteUrlModalOpen(true)}
                style={{
                  padding: '0.5rem 0.85rem',
                  borderRadius: '8px',
                  border: '1px solid #CA8A04',
                  background: 'rgba(255,255,255,0.75)',
                  color: '#713F12',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
                title="Caso o redirecionamento abra em outra aba/URL, cole aqui a URL de retorno (?code=TG-...)"
              >
                📋 Colar URL (?code=)
              </button>

              {!mlToken?.access_token ? (
                <button
                  type="button"
                  onClick={handleStartMlConnect}
                  style={{
                    padding: '0.55rem 1.1rem',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#0F172A',
                    color: '#FFFFFF',
                    fontSize: '0.85rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  🔗 Conectar Conta ML
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleSyncMlListings}
                    disabled={mlSyncing}
                    style={{
                      padding: '0.55rem 1.1rem',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#16A34A',
                      color: '#FFFFFF',
                      fontSize: '0.85rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    <RefreshCw size={15} className={mlSyncing ? 'spin' : ''} />
                    {mlSyncing ? 'Sincronizando...' : 'Sincronizar Estoque ML'}
                  </button>

                  {mlListings.length > 0 && (
                    <button
                      type="button"
                      onClick={handleOpenAllMappingsModal}
                      style={{
                        padding: '0.55rem 0.95rem',
                        borderRadius: '8px',
                        border: '1px solid #7C3AED',
                        background: 'var(--accent-subtle)',
                        color: '#6D28D9',
                        fontSize: '0.82rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                    >
                      <Link2 size={15} />
                      Vínculos FT {unmappedCount > 0 ? `(${unmappedCount} novos)` : ''}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleDisconnectMl}
                    style={{
                      padding: '0.5rem 0.75rem',
                      borderRadius: '8px',
                      border: '1px solid #FECACA',
                      background: '#FEE2E2',
                      color: '#DC2626',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                    title="Desconectar conta do Mercado Livre"
                  >
                    <Unplug size={14} /> Sair ML
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Barra de Filtros dos Anúncios ML */}
          <div className="card" style={{ padding: '1.1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.85rem', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { id: 'all', label: `Todos (${mlListings.length})` },
                  { id: 'active', label: `Ativos (${mlListings.filter(l => l.status === 'active').length})` },
                  { id: 'paused', label: `Pausados (${mlListings.filter(l => l.status === 'paused').length})` },
                  { id: 'full', label: `⚡ Full (${mlListings.filter(l => l.logistic_type === 'fulfillment').length})` },
                  { id: 'unmapped', label: `🔗 Sem Vínculo FT (${unmappedCount})` }
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMlStatusFilter(f.id)}
                    style={{
                      padding: '0.42rem 0.85rem',
                      borderRadius: '8px',
                      border: `1px solid ${mlStatusFilter === f.id ? 'var(--accent-primary)' : 'var(--border-color)'}`,
                      background: mlStatusFilter === f.id ? 'var(--accent-subtle)' : 'var(--bg-primary)',
                      color: mlStatusFilter === f.id ? 'var(--accent-hover)' : 'var(--text-secondary)',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor: 'pointer'
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="search-bar" style={{ width: '310px' }}>
                <span className="search-icon"><Search size={17} /></span>
                <input
                  type="text"
                  placeholder="Buscar por título, MLB, SKU ou FT..."
                  value={mlSearch}
                  onChange={(e) => setMlSearch(e.target.value)}
                />
              </div>
            </div>

            {filteredMlListings.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
                <p style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '6px' }}>
                  {mlListings.length === 0
                    ? 'Nenhum anúncio importado do Mercado Livre ainda.'
                    : 'Nenhum anúncio encontrado para este filtro.'}
                </p>
                {mlListings.length === 0 && (
                  <p style={{ fontSize: '0.85rem' }}>
                    Conecte sua conta do Mercado Livre acima e clique em <strong>&ldquo;Sincronizar Estoque ML&rdquo;</strong> para buscar seus anúncios e variações.
                  </p>
                )}
              </div>
            ) : (
              <div className="table-responsive">
                <table className="estoque-table">
                  <thead>
                    <tr>
                      <th style={{ minWidth: '280px' }}>Anúncio / Variações (ML)</th>
                      <th>SKU (ML)</th>
                      <th>Logística</th>
                      <th style={{ minWidth: '220px' }}>Vínculo Interno (FT / Variação)</th>
                      <th style={{ textAlign: 'right' }}>Preço ML</th>
                      <th style={{ textAlign: 'center' }}>Estoque Físico</th>
                      <th style={{ textAlign: 'center', minWidth: '200px' }}>Estoque no ML</th>
                      <th style={{ textAlign: 'center' }}>Status / Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMlListings.flatMap((listing) => {
                      const hasVars = Array.isArray(listing.variations) && listing.variations.length > 0;
                      const isExpanded = !!expandedMlItems[listing.ml_item_id];
                      const isFull = listing.logistic_type === 'fulfillment';
                      const parentEditKey = listing.ml_item_id;
                      const parentEditVal =
                        mlStockEdits[parentEditKey] !== undefined
                          ? mlStockEdits[parentEditKey]
                          : String(listing.stock_ml ?? 0);
                      const parentPhys = getPhysicalStockForFtLink(listing.ft_id, listing.stock_physical);

                      const rows = [
                        <tr key={listing.ml_item_id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              {hasVars && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedMlItems((prev) => ({
                                      ...prev,
                                      [listing.ml_item_id]: !prev[listing.ml_item_id]
                                    }))
                                  }
                                  style={{
                                    background: 'var(--bg-secondary)',
                                    border: '1px solid var(--border-color)',
                                    borderRadius: '6px',
                                    width: '26px',
                                    height: '26px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                    flexShrink: 0
                                  }}
                                  title={isExpanded ? 'Recolher variações' : 'Expandir variações'}
                                >
                                  {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                                </button>
                              )}
                              {listing.thumbnail_url ? (
                                <img
                                  src={listing.thumbnail_url}
                                  alt={listing.title}
                                  style={{
                                    width: '42px',
                                    height: '42px',
                                    borderRadius: '8px',
                                    objectFit: 'cover',
                                    border: '1px solid var(--border-color)',
                                    flexShrink: 0
                                  }}
                                />
                              ) : (
                                <div style={{ width: '42px', height: '42px', borderRadius: '8px', background: 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>📦</div>
                              )}
                              <div style={{ minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  <a
                                    href={listing.permalink}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{
                                      fontSize: '0.72rem',
                                      fontWeight: 800,
                                      color: '#854D0E',
                                      background: '#FEF9C3',
                                      border: '1px solid #FDE047',
                                      padding: '1px 6px',
                                      borderRadius: '4px',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px'
                                    }}
                                  >
                                    {listing.ml_item_id} <ExternalLink size={11} />
                                  </a>
                                  {hasVars && (
                                    <span style={{ fontSize: '0.71rem', fontWeight: 700, color: 'var(--accent-primary)', background: 'var(--accent-subtle)', padding: '1px 6px', borderRadius: '4px' }}>
                                      {listing.variations.length} variações
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)', marginTop: '2px' }}>
                                  {listing.title}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td>
                            {listing.sku ? (
                              <code style={{ background: 'var(--bg-secondary)', padding: '2px 6px', borderRadius: '4px', fontSize: '0.78rem', fontWeight: 700 }}>
                                {listing.sku}
                              </code>
                            ) : (
                              <span style={{ color: 'var(--text-secondary)', opacity: 0.45, fontSize: '0.78rem' }}>—</span>
                            )}
                          </td>

                          <td>{renderLogisticBadge(listing.logistic_type)}</td>

                          <td>
                            {hasVars ? (
                              <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                                ↳ Vinculado por variação abaixo
                              </span>
                            ) : (
                              <select
                                value={listing.ft_id || ''}
                                onChange={(e) => handleDirectRowFtSelect(listing, null, e.target.value)}
                                style={{
                                  width: '100%',
                                  padding: '0.4rem 0.55rem',
                                  borderRadius: '7px',
                                  border: `1px solid ${listing.ft_id ? '#10B981' : 'var(--border-color)'}`,
                                  background: listing.ft_id ? 'rgba(16,185,129,0.06)' : 'var(--bg-surface)',
                                  fontSize: '0.8rem',
                                  fontWeight: 600,
                                  color: 'var(--text-primary)'
                                }}
                              >
                                <option value="">-- Vincular FT / Variação --</option>
                                {ftCatalogOptions.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                                <option value="__IGNORED__">🚫 Ignorar</option>
                              </select>
                            )}
                          </td>

                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            {listing.price_promo ? (
                              <div>
                                <div style={{ fontSize: '0.72rem', textDecoration: 'line-through', color: 'var(--text-secondary)' }}>
                                  R$ {Number(listing.price || 0).toFixed(2).replace('.', ',')}
                                </div>
                                <strong style={{ color: '#16A34A', fontSize: '0.9rem' }}>
                                  R$ {Number(listing.price_promo).toFixed(2).replace('.', ',')}
                                </strong>
                              </div>
                            ) : (
                              <strong>R$ {Number(listing.price || 0).toFixed(2).replace('.', ',')}</strong>
                            )}
                          </td>

                          <td style={{ textAlign: 'center' }}>
                            {hasVars ? (
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Ver variações</span>
                            ) : parentPhys.isLinked ? (
                              <span className="stock-badge stock-total" title={`Estoque físico: ${parentPhys.total} un`}>
                                📦 {parentPhys.total} un
                              </span>
                            ) : (
                              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Sem FT</span>
                            )}
                          </td>

                          <td style={{ textAlign: 'center' }}>
                            {hasVars ? (
                              <strong style={{ fontSize: '0.88rem' }}>{listing.stock_ml} un (soma)</strong>
                            ) : (
                              <div className="ml-stock-inline-box">
                                <input
                                  type="number"
                                  min="0"
                                  className="ml-stock-inline-input"
                                  disabled={isFull || mlUpdatingKey === parentEditKey}
                                  value={parentEditVal}
                                  onChange={(e) =>
                                    setMlStockEdits((prev) => ({ ...prev, [parentEditKey]: e.target.value }))
                                  }
                                />
                                {!isFull && (
                                  <>
                                    <button
                                      type="button"
                                      className="btn-primary"
                                      disabled={mlUpdatingKey === parentEditKey || Number(parentEditVal) === Number(listing.stock_ml)}
                                      onClick={() => handleUpdateMlStock(listing, parentEditVal, null)}
                                      style={{ padding: '5px 9px', fontSize: '0.75rem', borderRadius: '6px' }}
                                      title="Enviar esta quantidade para o Mercado Livre"
                                    >
                                      {mlUpdatingKey === parentEditKey ? '...' : 'Salvar'}
                                    </button>
                                    {parentPhys.isLinked && parentPhys.total !== Number(listing.stock_ml) && (
                                      <button
                                        type="button"
                                        onClick={() => handleUpdateMlStock(listing, parentPhys.total, null)}
                                        disabled={mlUpdatingKey === parentEditKey}
                                        style={{
                                          padding: '5px 7px',
                                          fontSize: '0.72rem',
                                          borderRadius: '6px',
                                          background: '#FEF9C3',
                                          color: '#854D0E',
                                          border: '1px solid #FDE047',
                                          fontWeight: 800,
                                          cursor: 'pointer'
                                        }}
                                        title={`Igualar estoque ML ao físico (${parentPhys.total} un)`}
                                      >
                                        ={parentPhys.total}
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                          </td>

                          <td style={{ textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleToggleMlStatus(listing)}
                              disabled={mlUpdatingKey === `status__${listing.ml_item_id}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '4px 10px',
                                borderRadius: '20px',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                background: listing.status === 'active' ? '#DCFCE7' : '#FEF3C7',
                                color: listing.status === 'active' ? '#15803D' : '#B45309',
                                border: `1px solid ${listing.status === 'active' ? '#86EFAC' : '#FDE68A'}`
                              }}
                              title={listing.status === 'active' ? 'Clique para pausar o anúncio no ML' : 'Clique para reativar o anúncio no ML'}
                            >
                              {listing.status === 'active' ? <PauseCircle size={14} /> : <PlayCircle size={14} />}
                              {listing.status === 'active' ? 'Ativo' : 'Pausado'}
                            </button>
                          </td>
                        </tr>
                      ];

                      if (hasVars && isExpanded) {
                        listing.variations.forEach((v) => {
                          const varEditKey = `${listing.ml_item_id}__${v.id}`;
                          const varEditVal =
                            mlStockEdits[varEditKey] !== undefined
                              ? mlStockEdits[varEditKey]
                              : String(v.stock_ml ?? 0);
                          const varPhys = getPhysicalStockForFtLink(v.ft_id, v.stock_physical);

                          rows.push(
                            <tr key={varEditKey} className="ml-var-subrow">
                              <td style={{ paddingLeft: '3.2rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  {v.thumbnail_url && (
                                    <img
                                      src={v.thumbnail_url}
                                      alt={v.name}
                                      style={{ width: '30px', height: '30px', borderRadius: '6px', objectFit: 'cover', border: '1px solid var(--border-color)' }}
                                    />
                                  )}
                                  <div>
                                    <span style={{ fontWeight: 700, color: 'var(--accent-hover)' }}>↳ {v.name || v.attributes || `Variação ${v.id}`}</span>
                                    <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                                      ID Var: {v.id}
                                    </span>
                                  </div>
                                </div>
                              </td>

                              <td>
                                {v.sku ? (
                                  <code style={{ background: 'var(--bg-surface)', padding: '2px 6px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 700, border: '1px solid var(--border-color)' }}>
                                    {v.sku}
                                  </code>
                                ) : (
                                  <span style={{ color: 'var(--text-secondary)', opacity: 0.45 }}>—</span>
                                )}
                              </td>

                              <td>{renderLogisticBadge(listing.logistic_type)}</td>

                              <td>
                                <select
                                  value={v.ft_id || ''}
                                  onChange={(e) => handleDirectRowFtSelect(listing, v.id, e.target.value)}
                                  style={{
                                    width: '100%',
                                    padding: '0.38rem 0.5rem',
                                    borderRadius: '7px',
                                    border: `1px solid ${v.ft_id ? '#10B981' : 'var(--border-color)'}`,
                                    background: v.ft_id ? 'rgba(16,185,129,0.08)' : 'var(--bg-surface)',
                                    fontSize: '0.78rem',
                                    fontWeight: 600,
                                    color: 'var(--text-primary)'
                                  }}
                                >
                                  <option value="">-- Vincular Variação / FT --</option>
                                  {ftCatalogOptions.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                  <option value="__IGNORED__">🚫 Ignorar</option>
                                </select>
                              </td>

                              <td style={{ textAlign: 'right' }}>
                                R$ {Number(v.price || listing.price_promo || listing.price || 0).toFixed(2).replace('.', ',')}
                              </td>

                              <td style={{ textAlign: 'center' }}>
                                {varPhys.isLinked ? (
                                  <span className="stock-badge stock-total" title={`Estoque físico: ${varPhys.total} un`}>
                                    📦 {varPhys.total} un
                                  </span>
                                ) : (
                                  <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Sem FT</span>
                                )}
                              </td>

                              <td style={{ textAlign: 'center' }}>
                                <div className="ml-stock-inline-box">
                                  <input
                                    type="number"
                                    min="0"
                                    className="ml-stock-inline-input"
                                    disabled={isFull || mlUpdatingKey === varEditKey}
                                    value={varEditVal}
                                    onChange={(e) =>
                                      setMlStockEdits((prev) => ({ ...prev, [varEditKey]: e.target.value }))
                                    }
                                  />
                                  {!isFull && (
                                    <>
                                      <button
                                        type="button"
                                        className="btn-primary"
                                        disabled={mlUpdatingKey === varEditKey || Number(varEditVal) === Number(v.stock_ml)}
                                        onClick={() => handleUpdateMlStock(listing, varEditVal, v.id)}
                                        style={{ padding: '4px 8px', fontSize: '0.74rem', borderRadius: '6px' }}
                                      >
                                        {mlUpdatingKey === varEditKey ? '...' : 'Salvar'}
                                      </button>
                                      {varPhys.isLinked && varPhys.total !== Number(v.stock_ml) && (
                                        <button
                                          type="button"
                                          onClick={() => handleUpdateMlStock(listing, varPhys.total, v.id)}
                                          disabled={mlUpdatingKey === varEditKey}
                                          style={{
                                            padding: '4px 6px',
                                            fontSize: '0.7rem',
                                            borderRadius: '6px',
                                            background: '#FEF9C3',
                                            color: '#854D0E',
                                            border: '1px solid #FDE047',
                                            fontWeight: 800,
                                            cursor: 'pointer'
                                          }}
                                          title={`Igualar estoque desta variação no ML ao estoque físico (${varPhys.total} un)`}
                                        >
                                          ={varPhys.total}
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>
                              </td>

                              <td style={{ textAlign: 'center', fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                                Variação
                              </td>
                            </tr>
                          );
                        });
                      }

                      return rows;
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal de Cadastro e Gerenciamento de Variações (com suporte a SKU) */}
      {varModal.isOpen && (
        <div className="cm-overlay" onClick={(e) => e.target === e.currentTarget && closeVarModal()}>
          <div className="cm-modal cm-edit" style={{ maxWidth: '540px' }}>
            <div className="cm-header">
              <span className="cm-icon">🏷️</span>
              <div className="cm-title-block">
                <span className="cm-badge cm-edit">VARIAÇÕES E SKUS DA FT</span>
                <h3 className="cm-title">
                  {varModal.ftId} — {varModal.ftNome}
                </h3>
              </div>
              <button className="cm-close" onClick={closeVarModal} aria-label="Fechar">×</button>
            </div>

            <div style={{ padding: '1rem 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {varModal.isFirstVariation ? (
                <>
                  <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1E40AF', padding: '10px 12px', borderRadius: '8px', fontSize: '0.83rem', lineHeight: 1.4 }}>
                    ℹ️ Para cadastrar variações nesta FT, dê um nome para a <strong>1ª variação (que ficará com o saldo atual)</strong> e informe o nome da <strong>2ª variação</strong>. Todas passarão a exibir <code>{varModal.ftId} - Nome</code>.
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '8px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                        Nome da 1ª Variação (Principal) *
                      </label>
                      <input
                        type="text"
                        className="adjustment-input"
                        placeholder="Ex: Padrão, Preto..."
                        value={varModal.firstName}
                        onChange={e => setVarModal(prev => ({ ...prev, firstName: e.target.value }))}
                        autoFocus
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                        SKU da 1ª Variação (Opcional)
                      </label>
                      <input
                        type="text"
                        className="adjustment-input"
                        placeholder="Ex: SKU-PRETO"
                        value={varModal.firstSku}
                        onChange={e => setVarModal(prev => ({ ...prev, firstSku: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '8px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                        Nome da 2ª Variação (Nova) *
                      </label>
                      <input
                        type="text"
                        className="adjustment-input"
                        placeholder="Ex: Azul, Grande..."
                        value={varModal.newName}
                        onChange={e => setVarModal(prev => ({ ...prev, newName: e.target.value }))}
                        onKeyDown={e => { if (e.key === 'Enter') handleSaveVariation(); }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                        SKU da 2ª Variação (Opcional)
                      </label>
                      <input
                        type="text"
                        className="adjustment-input"
                        placeholder="Ex: SKU-AZUL"
                        value={varModal.newSku}
                        onChange={e => setVarModal(prev => ({ ...prev, newSku: e.target.value }))}
                        onKeyDown={e => { if (e.key === 'Enter') handleSaveVariation(); }}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {currentVarFt?.variacoes && currentVarFt.variacoes.length > 0 && (
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px', textTransform: 'uppercase' }}>
                        Variações já cadastradas ({currentVarFt.variacoes.length}):
                      </label>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '200px', overflowY: 'auto', paddingRight: '4px' }}>
                        {currentVarFt.variacoes.map((v) => (
                          <div key={v.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', background: 'var(--bg-secondary)', padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                            <span style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--accent-primary)', whiteSpace: 'nowrap' }}>
                              {varModal.ftId} -
                            </span>
                            <input
                              type="text"
                              defaultValue={v.nome}
                              onBlur={(e) => {
                                if (e.target.value.trim() && e.target.value.trim() !== v.nome) {
                                  handleUpdateVariationField(varModal.ftId, v.id, 'nome', e.target.value);
                                }
                              }}
                              style={{ flex: 1, border: '1px solid transparent', background: 'transparent', fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-primary)', padding: '2px 5px', borderRadius: '4px' }}
                              title="Editar nome da variação"
                            />
                            <input
                              type="text"
                              defaultValue={v.sku || ''}
                              placeholder="SKU..."
                              onBlur={(e) => {
                                if (e.target.value.trim() !== String(v.sku || '')) {
                                  handleUpdateVariationField(varModal.ftId, v.id, 'sku', e.target.value);
                                }
                              }}
                              style={{ width: '105px', border: '1px solid var(--border-color)', background: 'var(--bg-surface)', fontSize: '0.76rem', color: 'var(--text-primary)', padding: '2px 6px', borderRadius: '4px', fontFamily: 'monospace' }}
                              title="SKU desta variação"
                            />
                            <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                              📦 {(Number(v.estoqueGalpao) || 0) + (Number(v.estoqueCasa) || 0)} un
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteVariation(varModal.ftId, v.id, v.nome)}
                              style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center' }}
                              title="Excluir esta variação"
                            >
                              <X size={15} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '8px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                        Adicionar Nova Variação *
                      </label>
                      <input
                        type="text"
                        className="adjustment-input"
                        placeholder={`Nome (ficará ${varModal.ftId} - ...)`}
                        value={varModal.newName}
                        onChange={e => setVarModal(prev => ({ ...prev, newName: e.target.value }))}
                        onKeyDown={e => { if (e.key === 'Enter') handleSaveVariation(); }}
                        autoFocus
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                        SKU da Variação (Opcional)
                      </label>
                      <input
                        type="text"
                        className="adjustment-input"
                        placeholder="Ex: SKU-VAR"
                        value={varModal.newSku}
                        onChange={e => setVarModal(prev => ({ ...prev, newSku: e.target.value }))}
                        onKeyDown={e => { if (e.key === 'Enter') handleSaveVariation(); }}
                      />
                    </div>
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button type="button" className="cm-btn-cancel" onClick={closeVarModal}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleSaveVariation}
                  disabled={saving}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  {saving ? <Loader size={16} className="spin" /> : <Plus size={16} />}
                  Salvar Variação
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Clique Direto em Galpão ou Casa */}
      {directStockModal.isOpen && (() => {
        const directItem = allRows.find(r => r.rowKey === directStockModal.rowKey);
        if (!directItem) return null;
        const locLabel = '📦 Estoque';
        const currentLocStock = (directItem.estoqueGalpao || 0) + (directItem.estoqueCasa || 0);
        const previewLocStock = calculateNewStock(currentLocStock, directStockModal.inputValue);
        const previewTotalStock = previewLocStock;

        return (
          <div className="cm-overlay" onClick={(e) => e.target === e.currentTarget && closeDirectStockModal()}>
            <div className="cm-modal cm-edit" style={{ maxWidth: '460px' }}>
              <div className="cm-header">
                <span className="cm-icon">📦</span>
                <div className="cm-title-block">
                  <span className="cm-badge cm-edit">
                    {directStockModal.step === 'input' ? 'AJUSTAR ESTOQUE' : 'CONFIRMAR ALTERAÇÃO'}
                  </span>
                  <h3 className="cm-title">
                    {directStockModal.step === 'input'
                      ? 'Adicionar, retirar ou definir estoque'
                      : 'Confirmar atualização de estoque?'}
                  </h3>
                </div>
                <button className="cm-close" onClick={closeDirectStockModal} aria-label="Fechar">×</button>
              </div>

              {directStockModal.step === 'input' ? (
                <div style={{ padding: '1rem 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div className="cm-details" style={{ margin: 0 }}>
                    <div className="cm-detail-row cm-edit">
                      <span className="cm-detail-label">Produto</span>
                      <span className="cm-detail-value">{directItem.displayId} — {directItem.nome}</span>
                    </div>
                    <div className="cm-detail-row cm-edit">
                      <span className="cm-detail-label">Estoque Atual</span>
                      <span className="cm-detail-value"><strong>{currentLocStock} un</strong></span>
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                      Unidades para adicionar ou retirar (ex: <code>+5</code>, <code>-2</code> ou <code>=10</code>):
                    </label>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => {
                          const cur = parseInt(directStockModal.inputValue, 10) || 0;
                          setDirectStockModal(prev => ({ ...prev, inputValue: String(cur - 1) }));
                        }}
                        style={{ width: '40px', height: '40px', borderRadius: '8px', border: '1px solid var(--border-color)', background: '#FEE2E2', color: '#DC2626', fontWeight: 900, fontSize: '1.2rem', cursor: 'pointer' }}
                        title="Retirar 1 unidade"
                      >
                        −
                      </button>
                      <input
                        type="text"
                        className="adjustment-input"
                        style={{ textAlign: 'center', fontSize: '1.1rem', fontWeight: 700 }}
                        placeholder="Ex: 5, -2 ou =10"
                        value={directStockModal.inputValue}
                        onChange={e => setDirectStockModal(prev => ({ ...prev, inputValue: e.target.value }))}
                        onKeyDown={e => { if (e.key === 'Enter') handleDirectStockOk(); }}
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const cur = parseInt(directStockModal.inputValue, 10) || 0;
                          const nextVal = cur + 1;
                          setDirectStockModal(prev => ({ ...prev, inputValue: nextVal > 0 ? `+${nextVal}` : String(nextVal) }));
                        }}
                        style={{ width: '40px', height: '40px', borderRadius: '8px', border: '1px solid var(--border-color)', background: '#DCFCE7', color: '#15803D', fontWeight: 900, fontSize: '1.2rem', cursor: 'pointer' }}
                        title="Adicionar 1 unidade"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1D4ED8', padding: '10px 12px', borderRadius: '8px', fontSize: '0.88rem', textAlign: 'center', fontWeight: 600, minHeight: '42px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {String(directStockModal.inputValue || '').trim() !== '' ? (
                      <span>Novo saldo: <strong>{currentLocStock} un → {previewLocStock} un</strong></span>
                    ) : (
                      <span style={{ opacity: 0.7 }}>Estoque atual: <strong>{currentLocStock} un</strong></span>
                    )}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
                    <button type="button" className="cm-btn-cancel" onClick={closeDirectStockModal}>
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={handleDirectStockOk}
                      style={{ minWidth: '110px', justifyContent: 'center' }}
                    >
                      OK
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ padding: '1rem 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div className="cm-details" style={{ margin: 0 }}>
                    <div className="cm-detail-row cm-edit">
                      <span className="cm-detail-label">Produto</span>
                      <span className="cm-detail-value">{directItem.displayId} — {directItem.nome}</span>
                    </div>
                    <div className="cm-detail-row cm-edit">
                      <span className="cm-detail-label">Movimentação</span>
                      <span className="cm-detail-value"><strong>{directStockModal.inputValue}</strong></span>
                    </div>
                    <div className="cm-detail-row cm-edit">
                      <span className="cm-detail-label">Estoque Anterior → Novo</span>
                      <span className="cm-detail-value">
                        {currentLocStock} un → <strong style={{ color: 'var(--accent-primary)', fontSize: '1rem' }}>{previewLocStock} un</strong>
                      </span>
                    </div>
                  </div>

                  {!directItem.isKit && (() => {
                    const mlNF = (directItem.mlLinkedItems || []).filter((r) => String(r.logistic_type || '').toLowerCase() !== 'fulfillment');
                    const shL = directItem.shopeeLinkedItems || [];
                    if (mlNF.length === 0 && shL.length === 0) return null;
                    const { mlTarget, shopeeTarget } = computeSplit5050(previewLocStock, mlNF.length > 0, shL.length > 0);
                    const splitDesc = [
                      mlTarget !== null ? `ML: ${mlTarget} un` : null,
                      shopeeTarget !== null ? `Shopee: ${shopeeTarget} un` : null
                    ].filter(Boolean).join(' • ');
                    return (
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', borderRadius: '8px', background: '#F5F3FF', border: '1px solid #C4B5FD', color: '#5B21B6', fontSize: '0.84rem', fontWeight: 700, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={directStockModal.syncMarketplaces !== false}
                          onChange={(e) => setDirectStockModal(prev => ({ ...prev, syncMarketplaces: e.target.checked }))}
                          style={{ width: '17px', height: '17px', accentColor: '#7C3AED' }}
                        />
                        <span>⚖️ Já atualizar e dividir 50/50 nos Marketplaces ({splitDesc})</span>
                      </label>
                    );
                  })()}

                  <div className="cm-warning" style={{ background: '#FEF3C7', color: '#92400E', borderColor: '#FDE68A' }}>
                    ⚠️ Confirma a atualização do estoque de <strong>{directItem.displayId}</strong> para <strong>{previewLocStock} unidades</strong>?
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', marginTop: '4px' }}>
                    <button
                      type="button"
                      className="cm-btn-cancel"
                      onClick={() => setDirectStockModal(prev => ({ ...prev, step: 'input' }))}
                    >
                      ← Voltar
                    </button>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button type="button" className="cm-btn-cancel" onClick={closeDirectStockModal}>
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={handleDirectStockConfirm}
                        disabled={saving}
                        style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                      >
                        {saving ? <Loader size={16} className="spin" /> : <Save size={16} />}
                        Confirmar e Salvar
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Modal para escolher entre Estoque Galpão ou Estoque Casa */}
      {locationModal.isOpen && (
        <div className="cm-overlay" onClick={(e) => e.target === e.currentTarget && closeLocationModal()}>
          <div className="cm-modal cm-edit" style={{ maxWidth: '460px' }}>
            <div className="cm-header">
              <span className="cm-icon">📦</span>
              <div className="cm-title-block">
                <span className="cm-badge cm-edit">ESCOLHER ESTOQUE</span>
                <h3 className="cm-title">
                  {locationModal.mode === 'single'
                    ? 'Em qual estoque deseja aplicar?'
                    : `Aplicar ${batchKeys.length} ajuste(s) em qual estoque?`}
                </h3>
              </div>
              <button className="cm-close" onClick={closeLocationModal} aria-label="Fechar">×</button>
            </div>

            <div style={{ padding: '0 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button
                  type="button"
                  className="stock-choice-btn galpao"
                  onClick={() => confirmAndSaveLocation('galpao')}
                >
                  <Warehouse size={20} />
                  <div>
                    <strong>Estoque Galpão</strong>
                    {activeModalItem && (
                      <span>Novo saldo: {calculateNewStock(activeModalItem.estoqueGalpao, activeModalAdj)} un</span>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  className="stock-choice-btn casa"
                  onClick={() => confirmAndSaveLocation('casa')}
                >
                  <HomeIcon size={20} />
                  <div>
                    <strong>Estoque Casa</strong>
                    {activeModalItem && (
                      <span>Novo saldo: {calculateNewStock(activeModalItem.estoqueCasa, activeModalAdj)} un</span>
                    )}
                  </div>
                </button>
              </div>
              <button
                type="button"
                className="cm-btn-cancel"
                style={{ width: '100%', marginTop: '4px' }}
                onClick={closeLocationModal}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmação para Zerar o Estoque */}
      {zeroModalOpen && (
        <div className="cm-overlay" onClick={(e) => e.target === e.currentTarget && setZeroModalOpen(false)}>
          <div className="cm-modal cm-delete" style={{ maxWidth: '480px' }}>
            <div className="cm-header">
              <span className="cm-icon">🧹</span>
              <div className="cm-title-block">
                <span className="cm-badge cm-delete">ZERAR ESTOQUE</span>
                <h3 className="cm-title">Deseja zerar todo o estoque?</h3>
              </div>
              <button className="cm-close" onClick={() => setZeroModalOpen(false)} aria-label="Fechar">×</button>
            </div>

            <div className="cm-warning">
              ⚠️ Esta ação definirá a quantidade de <strong>todos os produtos e variações para 0 (zero)</strong>. Use para iniciar uma nova contagem física.
            </div>

            <div style={{ padding: '0 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button
                type="button"
                className="cm-btn-confirm cm-delete"
                style={{ width: '100%', padding: '12px', justifyContent: 'center' }}
                onClick={() => handleZeroStock('ambos')}
              >
                🗑️ Confirmar — Zerar Todo o Estoque (= 0)
              </button>

              <button
                type="button"
                className="cm-btn-cancel"
                style={{ width: '100%' }}
                onClick={() => setZeroModalOpen(false)}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Fallback Manual: Colar URL de Retorno (?code=TG-...) */}
      {pasteUrlModalOpen && (
        <div className="cm-overlay" onClick={(e) => e.target === e.currentTarget && setPasteUrlModalOpen(false)}>
          <div className="cm-modal cm-edit" style={{ maxWidth: '500px' }}>
            <div className="cm-header">
              <span className="cm-icon">📋</span>
              <div className="cm-title-block">
                <span className="cm-badge cm-edit">AUTORIZAÇÃO MANUAL ML</span>
                <h3 className="cm-title">Colar URL de Retorno ou Código (?code=)</h3>
              </div>
              <button className="cm-close" onClick={() => setPasteUrlModalOpen(false)} aria-label="Fechar">×</button>
            </div>
            <div style={{ padding: '1rem 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                Se após autorizar no Mercado Livre você caiu em uma URL com <code>?code=TG-...</code> na barra de endereço, cole a URL inteira (ou apenas o código <code>TG-...</code>) abaixo:
              </p>
              <input
                type="text"
                className="adjustment-input"
                placeholder="Ex: https://seu-sistema.vercel.app/estoque?code=TG-6789..."
                value={pastedCodeInput}
                onChange={(e) => setPastedCodeInput(e.target.value)}
                autoFocus
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="cm-btn-cancel" onClick={() => setPasteUrlModalOpen(false)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!pastedCodeInput.trim() || mlSyncing}
                  onClick={() => handleCompleteMlOAuth(pastedCodeInput)}
                >
                  {mlSyncing ? 'Autenticando...' : 'Concluir Conexão'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Configuração de Credenciais do App Mercado Livre */}
      {appConfigModalOpen && (
        <div className="cm-overlay" onClick={(e) => e.target === e.currentTarget && setAppConfigModalOpen(false)}>
          <div className="cm-modal cm-edit" style={{ maxWidth: '520px' }}>
            <div className="cm-header">
              <span className="cm-icon">⚙️</span>
              <div className="cm-title-block">
                <span className="cm-badge cm-edit">CREDENCIAIS DEVCENTER ML</span>
                <h3 className="cm-title">Configurar Aplicativo do Mercado Livre</h3>
              </div>
              <button className="cm-close" onClick={() => setAppConfigModalOpen(false)} aria-label="Fechar">×</button>
            </div>
            <div style={{ padding: '1rem 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                Informe o <strong>App ID (Client ID)</strong>, <strong>Secret Key</strong> e <strong>Redirect URI</strong> cadastrados em <code>developers.mercadolivre.com.br</code> (ou configure via <code>.env.local</code> / Vercel):
              </p>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px' }}>App ID (VITE_ML_CLIENT_ID)</label>
                <input
                  type="text"
                  className="adjustment-input"
                  value={appCredsForm.clientId}
                  onChange={(e) => setAppCredsForm((p) => ({ ...p, clientId: e.target.value }))}
                  placeholder="Ex: 1234567890123456"
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px' }}>Secret Key (VITE_ML_CLIENT_SECRET)</label>
                <input
                  type="password"
                  className="adjustment-input"
                  value={appCredsForm.clientSecret}
                  onChange={(e) => setAppCredsForm((p) => ({ ...p, clientSecret: e.target.value }))}
                  placeholder="Chave secreta do aplicativo no DevCenter"
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px' }}>Redirect URI (VITE_ML_REDIRECT_URI)</label>
                <input
                  type="text"
                  className="adjustment-input"
                  value={appCredsForm.redirectUri}
                  onChange={(e) => setAppCredsForm((p) => ({ ...p, redirectUri: e.target.value }))}
                  placeholder="Ex: https://seu-dominio.vercel.app/estoque"
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button type="button" className="cm-btn-cancel" onClick={() => setAppConfigModalOpen(false)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    saveMlAppCredentialsLocal(appCredsForm);
                    setAppConfigModalOpen(false);
                  }}
                >
                  Salvar Credenciais
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Vínculo de 1ª Vez (Anúncios e Variações ML ↔ FTs e Variações FT + SKU) */}
      <MlFtMappingModal
        isOpen={mappingModal.isOpen}
        itemsToMap={mappingModal.items}
        ftsList={fts}
        empresaId={empresaId}
        onClose={() => setMappingModal({ isOpen: false, items: [] })}
        onSaved={async (updatedListings) => {
          setMappingModal({ isOpen: false, items: [] });
          setMlListings(updatedListings || []);
          await fetchEstoque();
        }}
      />

      <ShopeePasteUrlModal
        isOpen={shopeePasteModalOpen}
        onClose={() => setShopeePasteModalOpen(false)}
        onConfirm={(val) => handleCompleteShopeeOAuth(val)}
        loading={shopeeSyncing}
      />

      <ShopeeAppConfigModal
        isOpen={shopeeAppConfigModalOpen}
        onClose={() => setShopeeAppConfigModalOpen(false)}
      />

      <MlFtMappingModal
        isOpen={shopeeMappingModal.isOpen}
        itemsToMap={shopeeMappingModal.items}
        ftsList={fts}
        empresaId={empresaId}
        onClose={() => setShopeeMappingModal({ isOpen: false, items: [] })}
        onSaveCustom={async (mappingsMap) => {
          const updated = await saveShopeeFtMappingsAndPropagateSku({
            mappingsMap,
            listings: shopeeListings,
            ftsList: fts,
            empresaId
          });
          setShopeeMappingModal({ isOpen: false, items: [] });
          if (Array.isArray(updated)) setShopeeListings(updated);
          await fetchEstoque();
        }}
      />
      <GeladeiraModal
        isOpen={geladeiraModal.isOpen}
        mode={geladeiraModal.mode}
        targetFt={geladeiraModal.targetFt}
        ftsList={fts}
        saving={savingGeladeira}
        onClose={() => setGeladeiraModal({ isOpen: false, mode: 'single', targetFt: null })}
        onSave={handleSaveGeladeira}
      />
    </div>
  );
}
