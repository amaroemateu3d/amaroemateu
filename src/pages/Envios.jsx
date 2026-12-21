import { useState, useEffect, useMemo } from 'react';
import {
  Truck, Printer, RefreshCw, CalendarClock, CheckCircle2, FileWarning,
  Package, ClipboardList, ExternalLink, AlertCircle, CheckSquare, Square,
  Layers, Clock, MapPin, Sparkles
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { useAuth } from '../contexts/AuthContext';

const DEFAULT_EMPRESA_ID = 'a0d8e8fc-66de-4e31-8c4d-eb4044c3c3a9';

const fmtBRL = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const formatDateBR = (isoDate) => {
  if (!isoDate) return '—';
  const s = String(isoDate).slice(0, 10);
  const parts = s.split('-');
  if (parts.length !== 3) return s;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const formatDateTimeBR = (raw) => {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return formatDateBR(raw);
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const CHANNEL_META = {
  ml: { label: 'Mercado Livre', badge: '🟡 ML', color: '#ca8a04', bg: 'rgba(234,179,8,0.14)', border: 'rgba(234,179,8,0.4)' },
  shopee: { label: 'Shopee', badge: '🟠 Shopee', color: '#ea580c', bg: 'rgba(249,115,22,0.14)', border: 'rgba(249,115,22,0.4)' },
  site: { label: 'Site Oficial', badge: '🌐 Site', color: '#7c3aed', bg: 'rgba(124,58,237,0.12)', border: 'rgba(124,58,237,0.35)' },
};

export default function Envios() {
  const { profile, session } = useAuth();
  const empresaId = profile?.empresa_id || DEFAULT_EMPRESA_ID;

  const [loading, setLoading] = useState(true);
  const [shipments, setShipments] = useState([]);
  const [summary, setSummary] = useState({
    readyTodayCount: 0,
    futureCount: 0,
    printedCount: 0,
    invoicePendingCount: 0,
    nextReleaseDate: '',
    byChannel: { ml: 0, shopee: 0, site: 0 },
  });
  const [warnings, setWarnings] = useState([]);
  const [updatedAt, setUpdatedAt] = useState('');

  // Filtros e preferências de impressão (padrão confirmado: Térmica 10x15!)
  const [activeBucket, setActiveBucket] = useState('ready_today'); // 'ready_today' | 'future' | 'printed' | 'invoice_pending'
  const [channelFilter, setChannelFilter] = useState('all'); // 'all' | 'ml' | 'shopee' | 'site'
  const [printerFormat, setPrinterFormat] = useState(() => localStorage.getItem('am3d_label_format') || 'thermal'); // 'thermal' | 'a4' | 'zpl2'
  const [selectedUids, setSelectedUids] = useState([]);
  const [busyUid, setBusyUid] = useState('');
  const [batchBusy, setBatchBusy] = useState('');
  const [showPickingList, setShowPickingList] = useState(false);
  const [checkedPackages, setCheckedPackages] = useState({});
  const [pdfPreviewModal, setPdfPreviewModal] = useState(null); // { url, title }
  const [toast, setToast] = useState('');

  // Rastreia etiquetas impressas (sincronizado na nuvem via Supabase + cache localStorage p/ funcionar Casa ↔ Escritório!)
  const PRINTED_TTL_MS = 14 * 24 * 60 * 60 * 1000; // mantém por 14 dias
  const prunePrintedMap = (rawMap = {}) => {
    const now = Date.now();
    const clean = {};
    Object.entries(rawMap || {}).forEach(([uid, ts]) => {
      const time = typeof ts === 'number' ? ts : Date.parse(ts);
      if (!Number.isNaN(time) && now - time <= PRINTED_TTL_MS) {
        clean[uid] = time;
      }
    });
    return clean;
  };

  const [printedMap, setPrintedMap] = useState(() => {
    try {
      const savedV2 = localStorage.getItem('am3d_printed_map_v2');
      if (savedV2) return prunePrintedMap(JSON.parse(savedV2));
      // Migração suave do formato antigo am3d_printed_today
      const savedOld = localStorage.getItem('am3d_printed_today');
      if (savedOld) {
        const parsed = JSON.parse(savedOld);
        const migrated = {};
        (parsed.uids || []).forEach((u) => { migrated[u] = Date.now(); });
        return migrated;
      }
      return {};
    } catch {
      return {};
    }
  });

  const locallyPrinted = useMemo(() => Object.keys(printedMap), [printedMap]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3600);
  };

  const persistPrintedMapCloud = async (nextMap) => {
    try {
      localStorage.setItem('am3d_printed_map_v2', JSON.stringify(nextMap));
    } catch {}
    try {
      await supabase.from('ecommerce_channel_defaults').upsert(
        {
          channel_id: 'envios_printed_uids',
          empresa_id: empresaId,
          nome: 'Etiquetas Já Impressas (Central de Envios)',
          settings: { map: nextMap },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'channel_id' }
      );
    } catch (err) {
      console.warn('[Envios] Falha ao sincronizar etiquetas impressas na nuvem:', err?.message || err);
    }
  };

  const loadPrintedMapFromCloud = async () => {
    try {
      const { data } = await supabase
        .from('ecommerce_channel_defaults')
        .select('settings')
        .eq('channel_id', 'envios_printed_uids')
        .limit(1);
      const cloudMap = prunePrintedMap(data?.[0]?.settings?.map || {});
      setPrintedMap((prev) => {
        const merged = prunePrintedMap({ ...prev, ...cloudMap });
        try {
          localStorage.setItem('am3d_printed_map_v2', JSON.stringify(merged));
        } catch {}
        return merged;
      });
    } catch {}
  };

  const markLocallyPrinted = (uids = []) => {
    if (!uids.length) return;
    setPrintedMap((prev) => {
      const now = Date.now();
      const next = prunePrintedMap({ ...prev });
      uids.forEach((u) => { next[u] = now; });
      persistPrintedMapCloud(next);
      return next;
    });
  };

  const unmarkLocallyPrinted = (uid) => {
    if (!uid) return;
    setPrintedMap((prev) => {
      const next = { ...prev };
      delete next[uid];
      persistPrintedMapCloud(next);
      return next;
    });
  };

  const handleChangeFormat = (fmt) => {
    setPrinterFormat(fmt);
    try {
      localStorage.setItem('am3d_label_format', fmt);
    } catch {}
  };

  const loadShipments = async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/shipping-labels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list_pending', empresaId }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Erro ao buscar envios pendentes.');
      }
      setShipments(Array.isArray(data.shipments) ? data.shipments : []);
      if (data.summary) setSummary(data.summary);
      setWarnings(Array.isArray(data.warnings) ? data.warnings : []);
      setUpdatedAt(data.updatedAt || new Date().toISOString());
      setSelectedUids([]);
    } catch (err) {
      setWarnings([err?.message || String(err)]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPrintedMapFromCloud();
    loadShipments();
  }, [empresaId]);

  // Classifica buckets: quando etiqueta já foi impressa (neste PC ou em outro via Supabase), move exclusivamente para 'printed' (sem duplicar!)
  const classifiedShipments = useMemo(() => {
    return shipments.map((s) => {
      if (s.bucket === 'ready_today' && locallyPrinted.includes(s.uid)) {
        return { ...s, bucket: 'printed', printedLocally: true };
      }
      return s;
    });
  }, [shipments, locallyPrinted]);

  // Contadores exatos derivados da lista classificada (garante 0 duplicidade entre abas!)
  const liveCounts = useMemo(() => {
    const ready = classifiedShipments.filter((s) => s.bucket === 'ready_today');
    const future = classifiedShipments.filter((s) => s.bucket === 'future');
    const printed = classifiedShipments.filter((s) => s.bucket === 'printed');
    const invoice = classifiedShipments.filter((s) => s.bucket === 'invoice_pending');
    return {
      readyTodayCount: ready.length,
      futureCount: future.length,
      printedCount: printed.length,
      invoicePendingCount: invoice.length,
      byChannel: {
        ml: ready.filter((s) => s.platform === 'ml').length,
        shopee: ready.filter((s) => s.platform === 'shopee').length,
        site: ready.filter((s) => s.platform === 'site').length,
      },
    };
  }, [classifiedShipments]);

  const filteredList = useMemo(() => {
    return classifiedShipments.filter((s) => {
      if (s.bucket !== activeBucket) return false;
      if (channelFilter !== 'all' && s.platform !== channelFilter) return false;
      return true;
    });
  }, [classifiedShipments, activeBucket, channelFilter]);

  // Lista de Separação (Picking List) consolidada + vínculo com Etiqueta #1, #2, #3...
  const pickingList = useMemo(() => {
    const map = new Map();
    filteredList.forEach((ship, shipIdx) => {
      const seq = shipIdx + 1;
      const shortOrder = String(ship.orderId || '').slice(-6);
      for (const it of ship.items || []) {
        const key = `${it.ft_id || it.sku || it.title}__${it.variation || ''}`;
        if (!map.has(key)) {
          map.set(key, {
            key,
            ft_id: it.ft_id || '',
            sku: it.sku || '',
            title: it.title || '',
            variation: it.variation || '',
            thumbnail: it.thumbnail || '',
            totalQty: 0,
            ordersCount: 0,
            targets: [],
          });
        }
        const entry = map.get(key);
        const qty = Math.max(1, Number(it.quantity || 1));
        entry.totalQty += qty;
        entry.ordersCount += 1;
        entry.targets.push({
          seq,
          buyerName: ship.buyerName || 'Cliente',
          shortOrder,
          platform: ship.platform,
          qty,
        });
        if (!entry.thumbnail && it.thumbnail) entry.thumbnail = it.thumbnail;
      }
    });
    return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
  }, [filteredList]);

  const togglePackageChecked = (uid) => {
    setCheckedPackages((prev) => ({ ...prev, [uid]: !prev[uid] }));
  };

  const toggleSelect = (uid) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const selectAllVisibleChannel = (plat) => {
    const ids = filteredList
      .filter((s) => s.platform === plat && s.canPrintNow)
      .map((s) => s.uid);
    setSelectedUids(ids);
  };

  // Abre aba imediatamente no clique (evita bloqueio de popup do navegador que forçava "Salvar como")
  const openPendingPrintTab = (labelTitle = 'Gerando etiqueta 10×15...') => {
    try {
      const w = window.open('', '_blank');
      if (w && !w.closed) {
        w.document.write(
          `<!doctype html><html><head><title>${labelTitle}</title></head>` +
          `<body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;font-family:system-ui,sans-serif;background:#0f172a;color:#fff;text-align:center;padding:24px;">` +
          `<div><div style="font-size:40px;margin-bottom:12px;">🖨️</div>` +
          `<h2 style="margin:0 0 8px;">${labelTitle}</h2>` +
          `<p style="margin:0;color:#94a3b8;font-size:14px;">Aguarde alguns segundos — o PDF vai abrir aqui pronto para imprimir sem precisar salvar.</p></div></body></html>`
        );
        w.document.close();
        return w;
      }
    } catch {
      // fallback via modal inline abaixo
    }
    return null;
  };

  // Abre blob PDF retornado pelo servidor direto no visualizador do navegador (sem pedir para salvar!)
  const openBinaryLabelResponse = async (resp, fallbackFilename, preOpenedWin = null, modalTitle = 'Etiqueta 10×15') => {
    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || ct.includes('application/json')) {
      if (preOpenedWin && !preOpenedWin.closed) preOpenedWin.close();
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData?.error || `Erro HTTP ${resp.status} ao gerar etiqueta.`);
    }

    const arrayBuf = await resp.arrayBuffer();
    const isPdf = arrayBuf.byteLength >= 4 && new TextDecoder().decode(arrayBuf.slice(0, 4)) === '%PDF';

    if (isPdf) {
      const pdfBlob = new Blob([arrayBuf], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(pdfBlob);
      if (preOpenedWin && !preOpenedWin.closed) {
        try {
          preOpenedWin.document.open();
          preOpenedWin.document.write(
            `<!doctype html><html><head><title>${modalTitle}</title>` +
            `<style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:#1e293b;}</style></head>` +
            `<body><iframe src="${blobUrl}" style="width:100%;height:100%;border:none;" title="${modalTitle}"></iframe></body></html>`
          );
          preOpenedWin.document.close();
          return;
        } catch {
          preOpenedWin.location.replace(blobUrl);
          return;
        }
      }
      // Se o navegador bloqueou popups, exibe direto no modal interno pronto p/ imprimir sem baixar!
      setPdfPreviewModal({ url: blobUrl, title: modalTitle });
      return;
    }

    // Somente arquivos não-PDF (ex.: ZPL2 .zip) fazem download
    if (preOpenedWin && !preOpenedWin.closed) preOpenedWin.close();
    const rawBlob = new Blob([arrayBuf], { type: ct || 'application/octet-stream' });
    const blobUrl = URL.createObjectURL(rawBlob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = fallbackFilename;
    a.click();
  };

  // Imprimir 1 ou várias etiquetas do Mercado Livre
  const handlePrintMl = async (mlShipments = []) => {
    if (!mlShipments.length) return;
    const isBatch = mlShipments.length > 1;
    if (isBatch) setBatchBusy('ml');
    else setBusyUid(mlShipments[0].uid);

    const mlFmt = printerFormat === 'zpl2' ? 'zpl2' : 'pdf';
    const preWin = mlFmt === 'pdf' ? openPendingPrintTab(`Carregando ${mlShipments.length} etiqueta(s) Mercado Livre...`) : null;

    try {
      const ids = mlShipments.map((s) => s.shipmentId).filter(Boolean);
      const resp = await fetch('/api/shipping-labels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ml_label',
          empresaId,
          shipmentIds: ids,
          format: mlFmt,
        }),
      });
      await openBinaryLabelResponse(
        resp,
        mlFmt === 'zpl2' ? `etiquetas_ml_zpl_${Date.now()}.zip` : `etiquetas_ml_10x15_${Date.now()}.pdf`,
        preWin,
        `Etiquetas Mercado Livre (${ids.length})`
      );
      markLocallyPrinted(mlShipments.map((s) => s.uid));
      showToast(`🖨️ ${ids.length} etiqueta(s) do Mercado Livre aberta(s) para impressão!`);
      // Recarrega em background após 2s para sincronizar com o ML
      setTimeout(() => loadShipments(), 2200);
    } catch (err) {
      if (preWin && !preWin.closed) preWin.close();
      alert('Erro ao gerar etiqueta ML: ' + (err?.message || err));
    } finally {
      setBusyUid('');
      setBatchBusy('');
    }
  };

  // Organizar Envio (Ponto de Entrega) + Imprimir 1 ou várias etiquetas da Shopee (10x15 / A4)
  const handlePrintShopee = async (shopeeShipments = []) => {
    if (!shopeeShipments.length) return;
    const isBatch = shopeeShipments.length > 1;
    if (isBatch) setBatchBusy('shopee');
    else setBusyUid(shopeeShipments[0].uid);

    // Abre a aba sincronamente no clique para o PDF abrir direto no navegador sem pedir para salvar!
    const preWin = openPendingPrintTab(`Gerando ${shopeeShipments.length} etiqueta(s) 10×15 Shopee...`);

    try {
      const resp = await fetch('/api/shipping-labels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'shopee_label',
          empresaId,
          format: printerFormat === 'a4' ? 'a4' : 'thermal',
          orders: shopeeShipments.map((s) => ({
            order_sn: s.orderId,
            package_number: s.packageNumber,
            isSplitOrder: Boolean(s.isSplitOrder),
            trackingNumber: s.trackingNumber,
            status: s.status,
            needsArrange: s.needsArrange,
          })),
        }),
      });
      await openBinaryLabelResponse(
        resp,
        `etiquetas_shopee_10x15_${Date.now()}.pdf`,
        preWin,
        `Etiquetas Shopee 10×15 (${shopeeShipments.length})`
      );
      markLocallyPrinted(shopeeShipments.map((s) => s.uid));
      showToast(`🖨️ ${shopeeShipments.length} etiqueta(s) 10×15 da Shopee aberta(s) direto no navegador!`);
      setTimeout(() => loadShipments(), 2500);
    } catch (err) {
      if (preWin && !preWin.closed) preWin.close();
      alert('Erro ao gerar etiqueta Shopee: ' + (err?.message || err));
    } finally {
      setBusyUid('');
      setBatchBusy('');
    }
  };

  // Site Oficial (Melhor Envio)
  const handleSiteLabel = async (ship) => {
    if (ship.labelUrl) {
      window.open(ship.labelUrl, '_blank', 'noopener,noreferrer');
      markLocallyPrinted([ship.uid]);
      return;
    }
    setBusyUid(ship.uid);
    try {
      const accessToken = session?.access_token || '';
      const resp = await fetch('https://aem3d.com.br/api/etiqueta', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ pedidoId: ship.sitePedidoUuid }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.etiqueta_url) {
        throw new Error(data?.error || 'Não foi possível gerar a etiqueta Melhor Envio.');
      }
      window.open(data.etiqueta_url, '_blank', 'noopener,noreferrer');
      markLocallyPrinted([ship.uid]);
      showToast('✅ Etiqueta Melhor Envio gerada e aberta!');
      loadShipments();
    } catch (err) {
      alert('Erro na etiqueta do Site (Melhor Envio): ' + (err?.message || err));
    } finally {
      setBusyUid('');
    }
  };

  const handleMarkSiteShipped = async (ship) => {
    if (!window.confirm(`Marcar o pedido do Site ${ship.orderId} como ENVIADO?`)) return;
    setBusyUid(ship.uid);
    try {
      const { error } = await supabase
        .from('loja_pedidos')
        .update({ status: 'enviado', updated_at: new Date().toISOString() })
        .eq('id', ship.sitePedidoUuid);
      if (error) throw error;
      showToast(`✅ Pedido ${ship.orderId} marcado como enviado!`);
      loadShipments();
    } catch (err) {
      alert('Erro ao atualizar pedido do site: ' + (err?.message || err));
    } finally {
      setBusyUid('');
    }
  };

  // Imprime a Lista de Separação em 2 Passos (Prateleira + Mapa Etiqueta #1, #2, #3...) em Térmica 10x15 ou A4
  const handlePrintPickingList = (mode = 'thermal') => {
    const isThermal = mode === 'thermal';
    const win = window.open('', '_blank', isThermal ? 'width=440,height=660' : 'width=820,height=920');
    if (!win) return;

    const totalPcs = pickingList.reduce((s, p) => s + p.totalQty, 0);
    const esc = (str) =>
      String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const shelfHtml = pickingList
      .map((p) => {
        const dests = (p.targets || [])
          .map((t) => `#${t.seq} ${esc(t.buyerName.split(' ')[0])} (..${esc(t.shortOrder)})`)
          .join(' • ');
        if (isThermal) {
          return `
            <div style="padding:4px 0;border-bottom:1px dashed #000;font-size:11px;line-height:1.25;">
              <div><strong>${p.totalQty}x</strong> ${p.ft_id ? `[${esc(p.ft_id)}] ` : ''}${esc(p.title)}${p.variation ? ` — <strong>${esc(p.variation)}</strong>` : ''}</div>
              <div style="font-size:9.5px;margin-top:1px;">→ ${dests}</div>
            </div>`;
        }
        return `
          <tr>
            <td style="padding:7px;border-bottom:1px solid #cbd5e1;font-weight:900;font-size:15px;text-align:center;">${p.totalQty}x</td>
            <td style="padding:7px;border-bottom:1px solid #cbd5e1;font-weight:800;">${esc(p.ft_id || p.sku || '—')}</td>
            <td style="padding:7px;border-bottom:1px solid #cbd5e1;">
              <strong>${esc(p.title)}</strong>${p.variation ? ` <span style="color:#7c3aed;font-weight:700;">(${esc(p.variation)})</span>` : ''}
              <div style="font-size:11px;color:#475569;margin-top:2px;">Destinos: ${dests}</div>
            </td>
            <td style="padding:7px;border-bottom:1px solid #cbd5e1;text-align:center;">[ &nbsp; ]</td>
          </tr>`;
      })
      .join('');

    const mapHtml = filteredList
      .map((ship, idx) => {
        const seq = idx + 1;
        const chTag = ship.platform === 'ml' ? 'ML' : ship.platform === 'shopee' ? 'SHOPEE' : 'SITE';
        const shortOrder = String(ship.orderId || '').slice(-6);
        const shortTrack = ship.trackingNumber ? String(ship.trackingNumber).slice(-6) : '';
        const itemsLines = (ship.items || [])
          .map(
            (it) =>
              `<div style="margin-top:2px;"><strong>${it.quantity}x</strong> ${it.ft_id ? `[${esc(it.ft_id)}] ` : ''}${esc(it.title)}${it.variation ? ` — <strong>${esc(it.variation)}</strong>` : ''}</div>`
          )
          .join('');

        if (isThermal) {
          return `
            <div style="padding:5px;border:1.5px solid #000;border-radius:4px;margin-bottom:5px;page-break-inside:avoid;font-size:10.5px;line-height:1.25;">
              <div style="display:flex;justify-content:space-between;font-weight:900;font-size:11.5px;border-bottom:1px solid #000;padding-bottom:2px;margin-bottom:3px;">
                <span>ETIQ #${seq} [${chTag}]</span>
                <span>..${esc(shortOrder)}${shortTrack ? ` / ..${esc(shortTrack)}` : ''}</span>
              </div>
              <div style="font-weight:900;font-size:11.5px;text-transform:uppercase;">${esc(ship.buyerName)}${ship.cityUf ? ` (${esc(ship.cityUf)})` : ''}</div>
              ${itemsLines}
            </div>`;
        }

        return `
          <div style="padding:10px 12px;border:1.5px solid #0f172a;border-radius:8px;margin-bottom:8px;page-break-inside:avoid;">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e2e8f0;padding-bottom:5px;margin-bottom:6px;">
              <div style="font-size:14px;font-weight:900;">
                ETIQUETA #${seq} • ${chTag} • <span style="text-transform:uppercase;">${esc(ship.buyerName)}</span>
                ${ship.cityUf ? `<span style="font-weight:500;color:#475569;font-size:12px;"> (${esc(ship.cityUf)})</span>` : ''}
              </div>
              <div style="font-family:monospace;font-size:12px;font-weight:800;">
                Pedido ..${esc(shortOrder)}${shortTrack ? ` | Rastreio ..${esc(shortTrack)}` : ''} &nbsp; [ &nbsp; ] OK
              </div>
            </div>
            <div style="font-size:13px;">${itemsLines}</div>
          </div>`;
      })
      .join('');

    const html = isThermal
      ? `<!doctype html><html><head><title>Separação 10x15 A&M 3D</title>
          <style>
            @page { size: 100mm 150mm; margin: 3.5mm; }
            body { font-family: Arial, sans-serif; margin: 0; color: #000; width: 93mm; }
          </style></head><body>
          <div style="text-align:center;border-bottom:2px solid #000;padding-bottom:4px;margin-bottom:6px;">
            <div style="font-weight:900;font-size:13px;">A&M 3D — SEPARAÇÃO & ETIQUETAS</div>
            <div style="font-size:10px;">${new Date().toLocaleString('pt-BR')} • ${filteredList.length} pct • ${totalPcs} pçs</div>
          </div>
          <div style="font-weight:900;font-size:11px;background:#000;color:#fff;padding:2px 5px;margin-bottom:3px;">1º PASSO: PEGAR NA PRATELEIRA</div>
          ${shelfHtml}
          <div style="font-weight:900;font-size:11px;background:#000;color:#fff;padding:2px 5px;margin:8px 0 4px;">2º PASSO: COLAR ETIQUETA × CAIXA</div>
          ${mapHtml}
          <script>window.onload = () => window.print();</script>
        </body></html>`
      : `<!doctype html><html><head><title>Lista de Separação & Mapa Etiquetas A&M 3D</title>
          <style>@page { size: A4; margin: 12mm; } body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; }</style>
        </head><body>
          <h2 style="margin:0 0 4px;">📦 Lista de Separação &amp; Mapa de Etiquetas — A&amp;M 3D</h2>
          <p style="margin:0 0 14px;color:#475569;font-size:13px;">Gerado em ${new Date().toLocaleString('pt-BR')} • ${filteredList.length} pacote(s) • ${totalPcs} peça(s)</p>
          <h3 style="margin:0 0 6px;font-size:14px;">1º Passo — Pegar na Prateleira (Consolidado)</h3>
          <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
            <thead>
              <tr style="background:#f1f5f9;text-align:left;">
                <th style="padding:7px;text-align:center;">Qtd</th>
                <th style="padding:7px;">FT / SKU</th>
                <th style="padding:7px;">Produto / Cor / Destinos</th>
                <th style="padding:7px;text-align:center;">OK</th>
              </tr>
            </thead>
            <tbody>${shelfHtml}</tbody>
          </table>
          <h3 style="margin:0 0 8px;font-size:14px;">2º Passo — Mapa Etiqueta × Caixa (Ordem exata de impressão #1, #2, #3...)</h3>
          ${mapHtml}
          <script>window.onload = () => window.print();</script>
        </body></html>`;

    win.document.write(html);
    win.document.close();
  };

  const selectedMl = filteredList.filter((s) => selectedUids.includes(s.uid) && s.platform === 'ml' && s.canPrintNow);
  const selectedShopee = filteredList.filter((s) => selectedUids.includes(s.uid) && s.platform === 'shopee' && s.canPrintNow);

  const readyMlAll = filteredList.filter((s) => s.platform === 'ml' && s.canPrintNow);
  const readyShopeeAll = filteredList.filter((s) => s.platform === 'shopee' && s.canPrintNow);

  const cardStyle = {
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border-color)',
    borderRadius: '14px',
    padding: '1.1rem',
  };

  return (
    <div style={{ width: '100%', maxWidth: '1460px', margin: '0 auto', paddingBottom: '3rem' }}>
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: '1.5rem',
            right: '1.5rem',
            zIndex: 9999,
            background: '#0f172a',
            color: '#fff',
            padding: '0.78rem 1.2rem',
            borderRadius: '12px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
            fontSize: '0.88rem',
            fontWeight: 700,
          }}
        >
          {toast}
        </div>
      )}

      {/* Cabeçalho */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.1rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.55rem', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Truck size={26} style={{ color: '#0ea5e9' }} />
            Central de Envios &amp; Etiquetas
          </h1>
          <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
            Mercado Livre + Shopee (Ponto de Entrega) + Site Oficial • Padrão: <strong>Térmica 10×15cm</strong>
            {updatedAt && ` • Atualizado às ${new Date(updatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
          {/* Seletor de Formato de Impressora */}
          <div
            style={{
              display: 'inline-flex',
              padding: '3px',
              borderRadius: '10px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              gap: '3px',
            }}
            title="Formato padrão das etiquetas"
          >
            {[
              { id: 'thermal', label: '🖨️ Térmica 10×15' },
              { id: 'a4', label: '📄 A4' },
              { id: 'zpl2', label: '🏷️ ML ZPL2' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleChangeFormat(opt.id)}
                style={{
                  padding: '0.36rem 0.68rem',
                  borderRadius: '8px',
                  border: 'none',
                  background: printerFormat === opt.id ? '#0ea5e9' : 'transparent',
                  color: printerFormat === opt.id ? '#fff' : 'var(--text-secondary)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowPickingList((v) => !v)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.48rem 0.85rem',
              borderRadius: '10px',
              border: '1px solid #7c3aed',
              background: showPickingList ? '#7c3aed' : 'rgba(124,58,237,0.1)',
              color: showPickingList ? '#fff' : '#7c3aed',
              fontSize: '0.83rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <ClipboardList size={15} />
            Lista de Separação ({pickingList.reduce((s, p) => s + p.totalQty, 0)} pçs)
          </button>

          <button
            type="button"
            onClick={loadShipments}
            disabled={loading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.48rem 0.9rem',
              borderRadius: '10px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            {loading ? 'Buscando...' : 'Atualizar'}
          </button>
        </div>
      </div>

      {/* Avisos de API (se algum canal estiver desconectado) */}
      {warnings.length > 0 && (
        <div style={{ marginBottom: '1rem', padding: '0.7rem 0.95rem', borderRadius: '11px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.82rem' }}>
          <strong>⚠️ Atenção na sincronização:</strong> {warnings.join(' • ')}
        </div>
      )}

      {/* 4 Abas / KPIs de Fila */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.65rem', marginBottom: '1.1rem' }}>
        {[
          {
            id: 'ready_today',
            icon: Printer,
            title: '🔥 Enviar Hoje',
            count: liveCounts.readyTodayCount,
            sub: `ML: ${liveCounts.byChannel.ml} • Shopee: ${liveCounts.byChannel.shopee} • Site: ${liveCounts.byChannel.site}`,
            color: '#059669',
          },
          {
            id: 'future',
            icon: CalendarClock,
            title: '🗓️ Agendados / Futuros',
            count: liveCounts.futureCount,
            sub: summary.nextReleaseDate
              ? `Próx. liberação: ${formatDateBR(summary.nextReleaseDate)}`
              : 'Nenhum agendado p/ dias futuros',
            color: '#0ea5e9',
          },
          {
            id: 'printed',
            icon: CheckCircle2,
            title: '✅ Já Impressos',
            count: liveCounts.printedCount,
            sub: 'Prontos p/ levar ao ponto ou reimprimir',
            color: '#7c3aed',
          },
          {
            id: 'invoice_pending',
            icon: FileWarning,
            title: '📄 Aguardando DC-e / NF-e',
            count: liveCounts.invoicePendingCount,
            sub: 'Clique no pedido p/ emitir DC-e/NF-e no ML',
            color: '#d97706',
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeBucket === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveBucket(tab.id);
                setSelectedUids([]);
              }}
              style={{
                textAlign: 'left',
                padding: '0.85rem 1rem',
                borderRadius: '13px',
                border: active ? `2px solid ${tab.color}` : '1px solid var(--border-color)',
                background: active ? `${tab.color}14` : 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 800, fontSize: '0.9rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Icon size={16} style={{ color: tab.color }} />
                  {tab.title}
                </span>
                <span style={{ fontSize: '1.35rem', fontWeight: 900, color: tab.color }}>{tab.count}</span>
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.22rem' }}>
                {tab.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* Painel Lista de Separação em 2 Passos (Prateleira + Mapa Etiqueta x Caixa) */}
      {showPickingList && (
        <div style={{ ...cardStyle, marginBottom: '1.1rem', border: '1.5px solid rgba(124,58,237,0.45)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#7c3aed' }}>
                📋 Lista de Separação &amp; Mapa de Etiquetas — {filteredList.length} pacote(s)
              </h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                <strong>1º Passo:</strong> pegue tudo na prateleira • <strong>2º Passo:</strong> confira cada caixa pelo <strong>Nome do Cliente + Final do Pedido</strong> na mesma ordem das etiquetas (#1, #2, #3...)
              </span>
            </div>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => handlePrintPickingList('thermal')}
                disabled={!pickingList.length}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.48rem 0.9rem',
                  borderRadius: '9px',
                  border: 'none',
                  background: '#7c3aed',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                <Printer size={15} />
                Imprimir na Térmica 10×15
              </button>
              <button
                type="button"
                onClick={() => handlePrintPickingList('a4')}
                disabled={!pickingList.length}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.48rem 0.8rem',
                  borderRadius: '9px',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-primary)',
                  color: 'var(--text-primary)',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                📄 Folha A4
              </button>
            </div>
          </div>

          {pickingList.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>Nenhum item para separar nesta fila.</div>
          ) : (
            <>
              {/* BLOCO 1: PRATELEIRA CONSOLIDADA */}
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.45rem', letterSpacing: '0.03em' }}>
                  1º Passo — Pegar na Prateleira ({pickingList.reduce((s, p) => s + p.totalQty, 0)} peças no total)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '0.55rem' }}>
                  {pickingList.map((it) => (
                    <div
                      key={it.key}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.65rem',
                        padding: '0.6rem 0.75rem',
                        borderRadius: '10px',
                        background: 'var(--bg-primary)',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <div
                        style={{
                          minWidth: '40px',
                          height: '40px',
                          borderRadius: '10px',
                          background: '#7c3aed',
                          color: '#fff',
                          fontWeight: 900,
                          fontSize: '1rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {it.totalQty}×
                      </div>
                      {it.thumbnail && (
                        <img
                          src={it.thumbnail}
                          alt=""
                          style={{ width: '40px', height: '40px', borderRadius: '8px', objectFit: 'cover', background: '#fff', flexShrink: 0 }}
                        />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 800 }}>
                          {it.ft_id && <span style={{ color: '#7c3aed', marginRight: '5px' }}>{it.ft_id}</span>}
                          {it.title}
                        </div>
                        {it.variation && (
                          <div style={{ fontSize: '0.74rem', color: '#059669', fontWeight: 700 }}>
                            Cor/Var: {it.variation}
                          </div>
                        )}
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '3px', lineHeight: 1.3 }}>
                          {(it.targets || []).map((t, ti) => (
                            <span key={ti} style={{ marginRight: '6px', display: 'inline-block' }}>
                              <strong style={{ color: '#0ea5e9' }}>#{t.seq}</strong> {t.buyerName.split(' ')[0]} (..{t.shortOrder}) • {t.qty}×
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* BLOCO 2: MAPA ETIQUETA x CAIXA (ORDEM EXATA DO LOTE) */}
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, textTransform: 'uppercase', color: '#059669', marginBottom: '0.45rem', letterSpacing: '0.03em' }}>
                  2º Passo — Mapa Etiqueta × Caixa (conferir Nome + Final do Pedido na etiqueta 10×15)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '0.55rem' }}>
                  {filteredList.map((ship, idx) => {
                    const seq = idx + 1;
                    const ch = CHANNEL_META[ship.platform] || CHANNEL_META.ml;
                    const isDone = Boolean(checkedPackages[ship.uid]);
                    const shortOrder = String(ship.orderId || '').slice(-6);
                    const shortTrack = ship.trackingNumber ? String(ship.trackingNumber).slice(-6) : '';
                    return (
                      <div
                        key={`map_${ship.uid}`}
                        onClick={() => togglePackageChecked(ship.uid)}
                        style={{
                          padding: '0.68rem 0.8rem',
                          borderRadius: '11px',
                          background: isDone ? 'rgba(16,185,129,0.1)' : 'var(--bg-primary)',
                          border: isDone ? '1.5px solid #10b981' : `1.5px solid ${ch.border}`,
                          cursor: 'pointer',
                          opacity: isDone ? 0.72 : 1,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', marginBottom: '0.35rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <span style={{ padding: '2px 8px', borderRadius: '7px', background: '#0f172a', color: '#fff', fontWeight: 900, fontSize: '0.78rem' }}>
                              ETIQUETA #{seq}
                            </span>
                            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: ch.color }}>{ch.badge}</span>
                            <span style={{ fontFamily: 'monospace', fontSize: '0.75rem', fontWeight: 800 }}>
                              ..{shortOrder}{shortTrack ? ` / ..${shortTrack}` : ''}
                            </span>
                          </div>
                          <span style={{ fontSize: '0.75rem', fontWeight: 800, color: isDone ? '#059669' : 'var(--text-secondary)' }}>
                            {isDone ? '✅ Embalado' : '⬜ Conferir'}
                          </span>
                        </div>

                        <div style={{ fontWeight: 800, fontSize: '0.88rem', marginBottom: '0.32rem' }}>
                          👤 {ship.buyerName}
                          {ship.cityUf && (
                            <span style={{ fontWeight: 500, fontSize: '0.76rem', color: 'var(--text-secondary)', marginLeft: '5px' }}>
                              ({ship.cityUf})
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.79rem', paddingTop: '4px', borderTop: '1px dashed var(--border-color)' }}>
                          {(ship.items || []).map((it, ii) => (
                            <div key={ii}>
                              <strong>{it.quantity}×</strong>{' '}
                              {it.ft_id && <strong style={{ color: '#7c3aed' }}>[{it.ft_id}] </strong>}
                              {it.title}
                              {it.variation && <strong style={{ color: '#059669' }}> — {it.variation}</strong>}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Barra de Filtro por Canal + Impressão em Lote */}
      <div style={{ ...cardStyle, marginBottom: '1rem', padding: '0.75rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {[
            { id: 'all', label: `Todos (${filteredList.length})` },
            { id: 'ml', label: '🟡 Mercado Livre' },
            { id: 'shopee', label: '🟠 Shopee' },
            { id: 'site', label: '🌐 Site' },
          ].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setChannelFilter(c.id)}
              style={{
                padding: '0.35rem 0.78rem',
                borderRadius: '99px',
                border: channelFilter === c.id ? '2px solid #0ea5e9' : '1px solid var(--border-color)',
                background: channelFilter === c.id ? '#0ea5e91a' : 'var(--bg-primary)',
                color: channelFilter === c.id ? '#0284c7' : 'var(--text-primary)',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Botões de Lote Rápido */}
        {(activeBucket === 'ready_today' || activeBucket === 'printed') && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {readyMlAll.length > 0 && (
              <button
                type="button"
                disabled={batchBusy === 'ml'}
                onClick={() => handlePrintMl(selectedMl.length > 0 ? selectedMl : readyMlAll)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.46rem 0.85rem',
                  borderRadius: '9px',
                  border: 'none',
                  background: '#eab308',
                  color: '#0f172a',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  cursor: batchBusy === 'ml' ? 'wait' : 'pointer',
                }}
              >
                <Printer size={15} />
                {batchBusy === 'ml'
                  ? 'Gerando lote ML...'
                  : selectedMl.length > 0
                  ? `Imprimir ${selectedMl.length} ML Selecionada(s)`
                  : `Imprimir Todas ML (${readyMlAll.length})`}
              </button>
            )}

            {readyShopeeAll.length > 0 && (
              <button
                type="button"
                disabled={batchBusy === 'shopee'}
                onClick={() => handlePrintShopee(selectedShopee.length > 0 ? selectedShopee : readyShopeeAll)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.46rem 0.85rem',
                  borderRadius: '9px',
                  border: 'none',
                  background: '#ea580c',
                  color: '#fff',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  cursor: batchBusy === 'shopee' ? 'wait' : 'pointer',
                }}
              >
                <Printer size={15} />
                {batchBusy === 'shopee'
                  ? 'Organizando & Gerando Shopee...'
                  : selectedShopee.length > 0
                  ? `Gerar ${selectedShopee.length} Shopee 10×15`
                  : `Gerar Todas Shopee (${readyShopeeAll.length})`}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Lista de Pacotes */}
      {loading && shipments.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
          <RefreshCw size={28} className="spin" style={{ marginBottom: '0.6rem', opacity: 0.6 }} />
          <div>Consultando envios em tempo real no Mercado Livre, Shopee e Site...</div>
        </div>
      ) : filteredList.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
          <CheckCircle2 size={36} style={{ color: '#10b981', marginBottom: '0.5rem' }} />
          <div style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '1rem' }}>
            {activeBucket === 'ready_today'
              ? 'Tudo em dia! Nenhum envio pendente para hoje nesta visualização.'
              : activeBucket === 'future'
              ? 'Nenhum pedido agendado para dias futuros no momento.'
              : 'Nenhum pacote nesta fila.'}
          </div>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.84rem' }}>
            Assim que cair uma nova venda no ML, Shopee ou Site, ela aparecerá aqui pronta para imprimir na 10×15.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {filteredList.map((ship, shipIdx) => {
            const seq = shipIdx + 1;
            const ch = CHANNEL_META[ship.platform] || CHANNEL_META.ml;
            const isSelected = selectedUids.includes(ship.uid);
            const isBusy = busyUid === ship.uid;

            return (
              <div
                key={ship.uid}
                style={{
                  ...cardStyle,
                  border: isSelected ? `2px solid ${ch.color}` : '1px solid var(--border-color)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                }}
              >
                {/* Topo do Card: Número da Etiqueta + Canal + Pedido + Cliente + Prazo/Data Futura + Ação */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem' }}>
                    {ship.canPrintNow && (ship.platform === 'ml' || ship.platform === 'shopee') && (
                      <button
                        type="button"
                        onClick={() => toggleSelect(ship.uid)}
                        style={{ background: 'transparent', border: 'none', padding: '2px', cursor: 'pointer', color: isSelected ? ch.color : 'var(--text-secondary)' }}
                        title="Selecionar para impressão em lote"
                      >
                        {isSelected ? <CheckSquare size={20} /> : <Square size={20} />}
                      </button>
                    )}

                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            padding: '0.18rem 0.55rem',
                            borderRadius: '8px',
                            fontSize: '0.76rem',
                            fontWeight: 900,
                            background: '#0f172a',
                            color: '#fff',
                          }}
                          title="Ordem exata da etiqueta na fila / impressão em lote"
                        >
                          #{seq}
                        </span>
                        <span
                          style={{
                            padding: '0.2rem 0.6rem',
                            borderRadius: '99px',
                            fontSize: '0.75rem',
                            fontWeight: 800,
                            background: ch.bg,
                            color: ch.color,
                            border: `1px solid ${ch.border}`,
                          }}
                        >
                          {ch.badge}
                        </span>
                        <strong style={{ fontSize: '0.94rem' }}>Pedido {ship.orderId}</strong>
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                          • {ship.buyerName}
                        </span>
                        {ship.cityUf && (
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <MapPin size={12} /> {ship.cityUf}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.32rem', fontSize: '0.78rem' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>
                          🚚 {ship.carrier}
                        </span>
                        <span style={{ fontWeight: 700, color: '#059669' }}>
                          {fmtBRL(ship.totalAmount)}
                        </span>
                        {ship.trackingNumber && (
                          <span style={{ fontFamily: 'monospace', fontSize: '0.75rem', padding: '1px 6px', borderRadius: '6px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                            {ship.trackingNumber}
                          </span>
                        )}

                        {/* Badge de Data Futura ou Prazo Limite */}
                        {ship.bucket === 'future' ? (
                          <span
                            style={{
                              padding: '0.18rem 0.6rem',
                              borderRadius: '99px',
                              background: '#e0f2fe',
                              color: '#0369a1',
                              fontWeight: 800,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <CalendarClock size={13} />
                            🔓 Libera etiqueta em: {ship.releaseDate ? formatDateBR(ship.releaseDate) : 'Data futura ML'}
                          </span>
                        ) : ship.deadlineRaw ? (
                          <span
                            style={{
                              padding: '0.18rem 0.6rem',
                              borderRadius: '99px',
                              background: 'rgba(245,158,11,0.14)',
                              color: '#b45309',
                              fontWeight: 800,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <Clock size={12} />
                            Despachar até: {formatDateTimeBR(ship.deadlineRaw)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Botões de Ação do Pacote */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    {ship.bucket === 'future' ? (
                      <span
                        style={{
                          padding: '0.48rem 0.85rem',
                          borderRadius: '10px',
                          background: 'var(--bg-primary)',
                          border: '1px dashed #0ea5e9',
                          color: '#0284c7',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                        }}
                      >
                        ⏳ Aguardando liberação do ML ({ship.releaseDate ? formatDateBR(ship.releaseDate) : 'agendado'})
                      </span>
                    ) : ship.bucket === 'invoice_pending' ? (
                      <a
                        href={`https://www.mercadolivre.com.br/vendas/${encodeURIComponent(ship.orderId)}/detalhe`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                          padding: '0.52rem 0.9rem',
                          borderRadius: '10px',
                          background: '#fffbeb',
                          border: '1.5px solid #f59e0b',
                          color: '#b45309',
                          fontSize: '0.82rem',
                          fontWeight: 800,
                          textDecoration: 'none',
                        }}
                        title="Abre este pedido direto no Mercado Livre para emitir a DC-e ou NF-e"
                      >
                        📄 Abrir no ML p/ Emitir DC-e / NF-e
                        <ExternalLink size={14} />
                      </a>
                    ) : ship.platform === 'ml' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handlePrintMl([ship])}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                          padding: '0.52rem 0.95rem',
                          borderRadius: '10px',
                          border: 'none',
                          background: '#eab308',
                          color: '#0f172a',
                          fontWeight: 800,
                          fontSize: '0.82rem',
                          cursor: isBusy ? 'wait' : 'pointer',
                        }}
                      >
                        <Printer size={15} />
                        {isBusy ? 'Gerando...' : ship.bucket === 'printed' ? 'Reimprimir Etiqueta ML' : 'Imprimir Etiqueta ML'}
                      </button>
                    ) : ship.platform === 'shopee' ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handlePrintShopee([ship])}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            padding: '0.52rem 0.95rem',
                            borderRadius: '10px',
                            border: 'none',
                            background: '#ea580c',
                            color: '#fff',
                            fontWeight: 800,
                            fontSize: '0.82rem',
                            cursor: isBusy ? 'wait' : 'pointer',
                          }}
                        >
                          <Printer size={15} />
                          {isBusy
                            ? 'Organizando & Baixando...'
                            : ship.bucket === 'printed'
                            ? 'Reimprimir Etiqueta 10×15'
                            : ship.needsArrange
                            ? 'Organizar Envio & Etiqueta 10×15'
                            : 'Imprimir Etiqueta 10×15'}
                        </button>
                        {ship.bucket === 'ready_today' ? (
                          <button
                            type="button"
                            onClick={() => {
                              markLocallyPrinted([ship.uid]);
                              showToast('✅ Pedido movido para "Já Impressos" (sincronizado em todos os PCs).');
                            }}
                            style={{
                              padding: '0.5rem 0.72rem',
                              borderRadius: '10px',
                              border: '1px solid #cbd5e1',
                              background: '#fff',
                              color: '#475569',
                              fontWeight: 700,
                              fontSize: '0.76rem',
                              cursor: 'pointer',
                            }}
                            title="Marcar como já impresso (se imprimiu fora do sistema ou em outro PC)"
                          >
                            ✓ Já imprimi
                          </button>
                        ) : ship.printedLocally ? (
                          <button
                            type="button"
                            onClick={() => {
                              unmarkLocallyPrinted(ship.uid);
                              showToast('↩️ Pedido retornado para "Enviar Hoje".');
                            }}
                            style={{
                              padding: '0.5rem 0.72rem',
                              borderRadius: '10px',
                              border: '1px solid #cbd5e1',
                              background: '#fff',
                              color: '#64748b',
                              fontWeight: 700,
                              fontSize: '0.75rem',
                              cursor: 'pointer',
                            }}
                            title="Voltar este pedido para a aba Enviar Hoje"
                          >
                            ↩️ Voltar
                          </button>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSiteLabel(ship)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            padding: '0.52rem 0.95rem',
                            borderRadius: '10px',
                            border: 'none',
                            background: '#7c3aed',
                            color: '#fff',
                            fontWeight: 800,
                            fontSize: '0.82rem',
                            cursor: isBusy ? 'wait' : 'pointer',
                          }}
                        >
                          <Printer size={15} />
                          {isBusy ? 'Gerando...' : ship.labelUrl ? 'Imprimir Etiqueta Site' : 'Gerar Etiqueta Melhor Envio'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleMarkSiteShipped(ship)}
                          style={{
                            padding: '0.52rem 0.78rem',
                            borderRadius: '10px',
                            border: '1px solid #10b981',
                            background: 'rgba(16,185,129,0.1)',
                            color: '#059669',
                            fontWeight: 700,
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                          }}
                        >
                          ✅ Marcar Enviado
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Itens dentro do pacote (para conferência rápida na embalagem!) */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', paddingTop: '0.55rem', borderTop: '1px solid var(--border-color)' }}>
                  {(ship.items || []).map((it, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.55rem',
                        padding: '0.42rem 0.7rem',
                        borderRadius: '10px',
                        background: 'var(--bg-primary)',
                        border: '1px solid var(--border-color)',
                        flex: '1 1 260px',
                      }}
                    >
                      {it.thumbnail && (
                        <img
                          src={it.thumbnail}
                          alt=""
                          style={{ width: '38px', height: '38px', borderRadius: '8px', objectFit: 'cover', background: '#fff', flexShrink: 0 }}
                        />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '0.81rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ padding: '1px 6px', borderRadius: '6px', background: '#0f172a', color: '#fff', fontWeight: 900, fontSize: '0.76rem' }}>
                            {it.quantity}×
                          </span>
                          {it.ft_id && (
                            <span style={{ padding: '1px 6px', borderRadius: '6px', background: 'rgba(124,58,237,0.14)', color: '#7c3aed', fontWeight: 800, fontSize: '0.74rem' }}>
                              {it.ft_id}
                            </span>
                          )}
                          <span>{it.title}</span>
                        </div>
                        {it.variation && (
                          <div style={{ fontSize: '0.74rem', color: '#059669', fontWeight: 700, marginTop: '2px' }}>
                            Variação / Cor: {it.variation}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Visualizador PDF embutido (fallback automático caso o navegador bloqueie nova aba) */}
      {pdfPreviewModal && (
        <div
          onClick={() => setPdfPreviewModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15,23,42,0.82)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(900px, 95vw)',
              height: '90vh',
              background: '#fff',
              borderRadius: '14px',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
            }}
          >
            <div style={{ padding: '0.75rem 1rem', background: '#0f172a', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
              <strong style={{ fontSize: '0.92rem' }}>🖨️ {pdfPreviewModal.title}</strong>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <a
                  href={pdfPreviewModal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ padding: '0.38rem 0.75rem', borderRadius: '8px', background: '#0ea5e9', color: '#fff', textDecoration: 'none', fontSize: '0.8rem', fontWeight: 700 }}
                >
                  Abrir em Nova Aba ↗
                </a>
                <button
                  type="button"
                  onClick={() => setPdfPreviewModal(null)}
                  style={{ padding: '0.38rem 0.75rem', borderRadius: '8px', border: 'none', background: '#334155', color: '#fff', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  Fechar
                </button>
              </div>
            </div>
            <iframe
              src={pdfPreviewModal.url}
              title={pdfPreviewModal.title}
              style={{ flex: 1, width: '100%', border: 'none' }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
