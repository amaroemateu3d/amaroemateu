// ============================================================================
// CENTRAL DE ENVIOS & ETIQUETAS (ML, SHOPEE & SITE MELHOR ENVIO — A&M 3D)
// Ações suportadas via POST /api/shipping-labels:
//   - list_pending : lista envios pendentes dos 3 canais (Hoje, Agendados Futuros,
//                    Aguardando NF-e e Já Impressos) + Picking List por FT
//   - ml_label     : baixa PDF (ou ZPL2) oficial de 1 ou várias etiquetas do ML
//   - shopee_label : organiza envio (Ponto de Entrega dropoff), gera e baixa
//                    etiqueta PDF Térmica 10x15 (ou A4) de 1 ou vários pedidos Shopee
// ============================================================================

import crypto from 'crypto';
import zlib from 'zlib';

// Extrai TODOS os arquivos de dentro de um buffer ZIP (Shopee devolve ZPL + DACE dentro do mesmo .zip!)
function extractAllZipEntries(zipBuf) {
  if (!zipBuf || zipBuf.length < 22 || zipBuf[0] !== 0x50 || zipBuf[1] !== 0x4b) {
    return [];
  }
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuf.length - 65557);
  for (let i = zipBuf.length - 22; i >= minOffset; i--) {
    if (
      zipBuf[i] === 0x50 &&
      zipBuf[i + 1] === 0x4b &&
      zipBuf[i + 2] === 0x05 &&
      zipBuf[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return [];

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);

  let ptr = cdOffset;
  const entries = [];

  for (let i = 0; i < totalEntries && ptr + 46 <= zipBuf.length; i++) {
    if (zipBuf.readUInt32LE(ptr) !== 0x02014b50) break;
    const method = zipBuf.readUInt16LE(ptr + 10);
    const compSize = zipBuf.readUInt32LE(ptr + 20);
    const nameLen = zipBuf.readUInt16LE(ptr + 28);
    const extraLen = zipBuf.readUInt16LE(ptr + 30);
    const commentLen = zipBuf.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(ptr + 42);
    const fileName = zipBuf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');

    ptr += 46 + nameLen + extraLen + commentLen;
    if (compSize === 0 || fileName.endsWith('/')) continue;

    const lh = localHeaderOffset;
    if (lh + 30 > zipBuf.length || zipBuf.readUInt32LE(lh) !== 0x04034b50) continue;
    const lhNameLen = zipBuf.readUInt16LE(lh + 26);
    const lhExtraLen = zipBuf.readUInt16LE(lh + 28);
    const dataStart = lh + 30 + lhNameLen + lhExtraLen;
    const compSlice = zipBuf.subarray(dataStart, dataStart + compSize);

    try {
      let data = null;
      if (method === 0) data = compSlice;
      else if (method === 8) data = zlib.inflateRawSync(compSlice);
      if (data && data.length > 0) {
        entries.push({ fileName, data });
      }
    } catch {
      // ignora entrada corrompida
    }
  }
  return entries;
}

// Converte ZPL (etiqueta térmica 10x15 da Shopee) em PDF vetorial 4x6" pronto p/ imprimir no navegador
async function convertZplToPdf10x15(zplText) {
  const cleanZpl = String(zplText || '').trim();
  if (!cleanZpl) return { ok: false, error: 'Conteúdo ZPL vazio.' };

  // Endpoint sem índice final gera PDF multi-página quando há várias etiquetas ZPL no lote!
  const resp = await fetch('https://api.labelary.com/v1/printers/8dpmm/labels/4x6/', {
    method: 'POST',
    headers: {
      Accept: 'application/pdf',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: cleanZpl,
  });

  if (!resp.ok) {
    const errTxt = await resp.text().catch(() => '');
    return { ok: false, error: `Conversor ZPL→PDF retornou HTTP ${resp.status}: ${errTxt.slice(0, 140)}` };
  }

  const pdfBuf = Buffer.from(await resp.arrayBuffer());
  if (pdfBuf.length >= 4 && pdfBuf.subarray(0, 4).toString('latin1') === '%PDF') {
    return { ok: true, pdf: pdfBuf };
  }
  return { ok: false, error: 'Conversor ZPL→PDF não retornou um PDF válido.' };
}

async function normalizeLabelBufferToPdf(buf) {
  if (!buf || buf.length < 4) return { ok: false, error: 'Resposta vazia do marketplace.' };
  const head4 = buf.subarray(0, 4).toString('latin1');
  if (head4 === '%PDF') return { ok: true, pdf: buf };

  // Se vier ZPL puro fora de ZIP
  const headText = buf.subarray(0, 60).toString('utf8').trim();
  if (headText.includes('^XA')) {
    return await convertZplToPdf10x15(buf.toString('utf8'));
  }

  // Se vier ZIP (padrão Shopee THERMAL_AIR_WAYBILL: traz etiqueta .txt/.zpl + DACE .pdf)
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    const entries = extractAllZipEntries(buf);
    if (!entries.length) {
      return { ok: false, error: 'O marketplace retornou um arquivo ZIP vazio.' };
    }

    const isDaceName = (name) => /dace|declarac|declaration|conteudo|invoice|nf/i.test(String(name || ''));

    // 1º Prioridade: PDF que seja a própria etiqueta de envio (NÃO a DACE!)
    const shippingPdf = entries.find(
      (e) =>
        /\.pdf$/i.test(e.fileName) &&
        !isDaceName(e.fileName) &&
        e.data.length >= 4 &&
        e.data.subarray(0, 4).toString('latin1') === '%PDF'
    );
    if (shippingPdf) {
      return { ok: true, pdf: shippingPdf.data };
    }

    // 2º Prioridade: Etiqueta térmica ZPL (.txt / .zpl) dentro do ZIP -> converte em PDF 10x15 (ignora DACE!)
    const zplEntries = entries.filter(
      (e) => /\.(txt|zpl)$/i.test(e.fileName) || e.data.subarray(0, 120).toString('utf8').includes('^XA')
    );
    if (zplEntries.length > 0) {
      const combinedZpl = zplEntries.map((e) => e.data.toString('utf8').trim()).filter(Boolean).join('\n');
      const conv = await convertZplToPdf10x15(combinedZpl);
      if (conv.ok) return conv;
      return { ok: false, error: `Falha ao converter etiqueta térmica ZPL da Shopee: ${conv.error}` };
    }

    // 3º Fallback: qualquer PDF disponível
    const anyPdf = entries.find(
      (e) => e.data.length >= 4 && e.data.subarray(0, 4).toString('latin1') === '%PDF'
    );
    if (anyPdf) return { ok: true, pdf: anyPdf.data };

    return {
      ok: false,
      error: `ZIP sem etiqueta reconhecida (arquivos: ${entries.map((e) => e.fileName).join(', ')}).`,
    };
  }

  const asText = buf.subarray(0, 400).toString('utf8').trim();
  if (asText.startsWith('{')) {
    try {
      const j = JSON.parse(buf.toString('utf8'));
      return { ok: false, error: j?.message || j?.error || asText.slice(0, 200) };
    } catch {}
  }
  return { ok: false, error: `Arquivo retornado não é um PDF válido (${asText.slice(0, 120)}).` };
}

const DEFAULT_EMPRESA_ID = 'a0d8e8fc-66de-4e31-8c4d-eb4044c3c3a9';
const ML_API_BASE = 'https://api.mercadolibre.com';
const SHOPEE_LIVE_API_BASE = 'https://partner.shopeemobile.com';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getSupaConfig() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Variáveis Supabase não configuradas no servidor.');
  return {
    url: url.replace(/\/$/, ''),
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
  };
}

async function supaFetch(path, options = {}) {
  const { url, headers } = getSupaConfig();
  const resp = await fetch(`${url}/rest/v1/${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
  });
  const text = await resp.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!resp.ok) {
    throw new Error(`Supabase ${path} (${resp.status}): ${typeof data === 'string' ? data : JSON.stringify(data)}`);
  }
  return data;
}

function getBrazilDateStr(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const br = new Date(d.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const y = br.getFullYear();
  const m = String(br.getMonth() + 1).padStart(2, '0');
  const day = String(br.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Extrai YYYY-MM-DD de datas date-only ou ISO sem sofrer shift de fuso
function extractSafeDateStr(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}T00:00:00/.test(s)) return s.slice(0, 10);
  return getBrazilDateStr(s);
}

// ============================================================================
// TOKENS (ML & SHOPEE)
// ============================================================================

async function getValidMlToken(empresaId = DEFAULT_EMPRESA_ID) {
  const rows = await supaFetch(`marketplace_tokens?platform=eq.ml&empresa_id=eq.${empresaId}&order=updated_at.desc&limit=1`);
  const stored = Array.isArray(rows) ? rows[0] : null;
  if (!stored?.access_token) return null;

  const expiresMs = stored.expires_at ? new Date(stored.expires_at).getTime() : 0;
  if (expiresMs && expiresMs - Date.now() > 25 * 60 * 1000) {
    return stored;
  }

  const clientId = String(process.env.VITE_ML_CLIENT_ID || process.env.ML_CLIENT_ID || '5281469754637132').trim();
  const clientSecret = String(process.env.VITE_ML_CLIENT_SECRET || process.env.ML_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret || !stored.refresh_token) return stored;

  const resp = await fetch(`${ML_API_BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: stored.refresh_token,
    }).toString(),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.access_token) return stored;

  const updated = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || stored.refresh_token,
    ml_user_id: String(data.user_id || stored.ml_user_id || ''),
    expires_at: new Date(Date.now() + Number(data.expires_in || 21600) * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  };
  await supaFetch(`marketplace_tokens?id=eq.${stored.id}`, {
    method: 'PATCH',
    body: JSON.stringify(updated),
  }).catch(() => {});
  return { ...stored, ...updated };
}

function buildShopeeSignedUrl(apiPath, { token = null, shopId = null, query = {} } = {}) {
  const partnerId = String(process.env.VITE_SHOPEE_PARTNER_ID || process.env.SHOPEE_PARTNER_ID || '2053326').trim();
  const partnerKey = String(
    process.env.VITE_SHOPEE_PARTNER_KEY ||
      process.env.SHOPEE_PARTNER_KEY ||
      'shpk4361716f6f794366754d7147594c5a4258514362574a636e6c4b557a486f'
  ).trim();
  const timestamp = Math.floor(Date.now() / 1000);
  let baseString = `${partnerId}${apiPath}${timestamp}`;
  if (token && shopId) baseString += `${token}${shopId}`;
  const sign = crypto.createHmac('sha256', partnerKey).update(baseString).digest('hex');

  const url = new URL(`${SHOPEE_LIVE_API_BASE}${apiPath}`);
  url.searchParams.set('partner_id', partnerId);
  url.searchParams.set('timestamp', String(timestamp));
  url.searchParams.set('sign', sign);
  if (token) url.searchParams.set('access_token', String(token));
  if (shopId) url.searchParams.set('shop_id', String(shopId));
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  });
  return url.toString();
}

async function shopeeSignedJson(apiPath, { method = 'GET', token = null, shopId = null, query = {}, body = null } = {}) {
  const url = buildShopeeSignedUrl(apiPath, { token, shopId, query });
  const resp = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || (data?.error && data.error !== '')) {
    throw new Error(`Shopee ${apiPath}: ${data?.message || data?.error || resp.status}`);
  }
  return data;
}

async function getValidShopeeToken(empresaId = DEFAULT_EMPRESA_ID) {
  const rows = await supaFetch(`marketplace_tokens?platform=eq.shopee&empresa_id=eq.${empresaId}&order=updated_at.desc&limit=1`);
  const stored = Array.isArray(rows) ? rows[0] : null;
  if (!stored?.access_token) return null;

  const expiresMs = stored.expires_at ? new Date(stored.expires_at).getTime() : 0;
  if (expiresMs && expiresMs - Date.now() > 25 * 60 * 1000) {
    return stored;
  }
  if (!stored.refresh_token) return stored;

  const partnerId = Number(process.env.VITE_SHOPEE_PARTNER_ID || process.env.SHOPEE_PARTNER_ID || '2053326');
  const shopId = Number(stored.ml_user_id);
  const data = await shopeeSignedJson('/api/v2/auth/access_token/get', {
    method: 'POST',
    body: { refresh_token: stored.refresh_token, partner_id: partnerId, shop_id: shopId },
  });
  if (!data?.access_token) return stored;

  const updated = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || stored.refresh_token,
    expires_at: new Date(Date.now() + Number(data.expire_in || 14400) * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  };
  await supaFetch(`marketplace_tokens?id=eq.${stored.id}`, {
    method: 'PATCH',
    body: JSON.stringify(updated),
  }).catch(() => {});
  return { ...stored, ...updated };
}

// ============================================================================
// RESOLUÇÃO DE FT A PARTIR DOS ANÚNCIOS CADASTRADOS NO BANCO
// ============================================================================

function buildListingsLookup(listings = []) {
  const byItemId = new Map();
  const bySku = new Map();
  for (const l of listings) {
    if (l.ml_item_id) byItemId.set(String(l.ml_item_id), l);
    if (l.sku) bySku.set(String(l.sku).trim().toUpperCase(), l);
  }
  return { byItemId, bySku };
}

function resolveFtCode({ itemId, variationId, sku, lookup }) {
  const skuClean = String(sku || '').trim();
  const skuMatch = skuClean.match(/FT[-\s_]?(\d+)/i);
  if (skuMatch) return `FT-${skuMatch[1]}`;

  const listing = lookup.byItemId.get(String(itemId)) || lookup.bySku.get(skuClean.toUpperCase());
  if (!listing) return '';
  if (variationId && Array.isArray(listing.variations)) {
    const mv = listing.variations.find((v) => String(v.id || v.model_id) === String(variationId));
    if (mv?.ft_id) return String(mv.ft_id).split('__var__')[0].trim();
  }
  if (listing.ft_id) return String(listing.ft_id).split('__var__')[0].trim();
  return '';
}

// ============================================================================
// CARREGAR ENVIOS PENDENTES — MERCADO LIVRE
// ============================================================================

async function fetchMlPendingShipments(empresaId, lookup, warnings) {
  const tokenObj = await getValidMlToken(empresaId);
  if (!tokenObj?.access_token || !tokenObj?.ml_user_id) {
    warnings.push('Mercado Livre não conectado ou sem token válido.');
    return [];
  }

  const mlHeaders = {
    Authorization: `Bearer ${tokenObj.access_token}`,
    Accept: 'application/json',
  };

  // Busca últimos 50 pedidos pagos (cobre pendentes de hoje + agendados futuros + impressos recentes)
  const ordUrl = `${ML_API_BASE}/orders/search?seller=${encodeURIComponent(tokenObj.ml_user_id)}&order.status=paid&sort=date_desc&limit=50`;
  const ordResp = await fetch(ordUrl, { headers: mlHeaders });
  const ordJson = await ordResp.json().catch(() => ({}));
  if (!ordResp.ok) {
    warnings.push(`ML pedidos: ${ordJson?.message || ordResp.status}`);
    return [];
  }

  const orders = Array.isArray(ordJson.results) ? ordJson.results : [];
  // Agrupa pedidos pelo mesmo shipment_id (pacotes/carrinho ML compartilham 1 única etiqueta!)
  const byShipId = new Map();
  for (const ord of orders) {
    const shipId = ord?.shipping?.id;
    if (!shipId) continue;
    const key = String(shipId);
    if (!byShipId.has(key)) {
      byShipId.set(key, { shipmentId: key, orders: [] });
    }
    byShipId.get(key).orders.push(ord);
  }

  const todayBr = getBrazilDateStr(new Date());
  const entries = Array.from(byShipId.values()).slice(0, 35);
  const results = [];

  // Processa em lotes de 6 para ficar rápido sem estourar rate limit do ML
  for (let i = 0; i < entries.length; i += 6) {
    const chunk = entries.slice(i, i + 6);
    const settled = await Promise.all(
      chunk.map(async (entry) => {
        try {
          const [shipResp, slaResp] = await Promise.all([
            fetch(`${ML_API_BASE}/shipments/${entry.shipmentId}`, {
              headers: { ...mlHeaders, 'x-format-new': 'true' },
            }),
            fetch(`${ML_API_BASE}/shipments/${entry.shipmentId}/sla`, {
              headers: mlHeaders,
            }).catch(() => null),
          ]);
          if (!shipResp.ok) return null;
          const ship = await shipResp.json().catch(() => null);
          if (!ship) return null;
          const sla = slaResp && slaResp.ok ? await slaResp.json().catch(() => null) : null;

          const status = String(ship.status || '').toLowerCase();
          const substatus = String(ship.substatus || '').toLowerCase();
          const logisticType = String(ship.logistic_type || ship.logistic?.type || '').toLowerCase();

          // Ignora ML Full (enviado pelo galpão do ML) e pedidos já despachados/entregues/cancelados
          if (logisticType === 'fulfillment') return null;
          if (!['pending', 'handling', 'ready_to_ship'].includes(status)) return null;

          // Ignora pacotes que já foram entregues no ponto de coleta / coletados pela transportadora
          // (no ML xd_drop_off, status continua 'ready_to_ship' com substatus 'dropped_off' até o caminhão bipar)
          const ML_ALREADY_DROPPED_SUBSTATUSES = new Set([
            'dropped_off',
            'picked_up',
            'in_hub',
            'in_warehouse',
            'in_transit',
            'out_for_delivery',
            'delivered',
            'handed_to_carrier',
            'shipped',
            'dispatched',
            'returned_to_hub',
            'returned_to_warehouse',
          ]);
          if (ML_ALREADY_DROPPED_SUBSTATUSES.has(substatus)) return null;

          const leadTime = ship.lead_time || ship.shipping_option || {};
          const bufferingDateRaw =
            leadTime?.buffering?.date ||
            ship?.shipping_option?.buffering?.date ||
            ship?.buffering?.date ||
            entry.orders.find((o) => o?.manufacturing_ending_date)?.manufacturing_ending_date ||
            '';
          const deadlineRaw =
            sla?.expected_date ||
            leadTime?.estimated_handling_limit?.date ||
            ship?.shipping_option?.estimated_handling_limit?.date ||
            leadTime?.estimated_delivery_time?.date ||
            '';

          const releaseDate = extractSafeDateStr(bufferingDateRaw);
          const deadlineDate = extractSafeDateStr(deadlineRaw);

          let bucket = 'ready_today';
          let statusLabel = 'Pronto p/ imprimir';

          const ML_PRINTED_SUBSTATUSES = new Set([
            'printed',
            'in_packing_list',
            'in_pickup_list',
            'ready_for_pickup',
            'ready_for_dropoff',
            'waiting_for_carrier_authorization',
          ]);

          if (['invoice_pending', 'fiscal_data_pending'].includes(substatus)) {
            bucket = 'invoice_pending';
            statusLabel = 'Aguardando DC-e / NF-e';
          } else if (ML_PRINTED_SUBSTATUSES.has(substatus)) {
            bucket = 'printed';
            statusLabel = 'Etiqueta já impressa';
          } else if (
            substatus === 'buffered' ||
            substatus === 'buffering' ||
            status === 'handling' ||
            status === 'pending' ||
            (releaseDate && releaseDate > todayBr && substatus !== 'ready_to_print')
          ) {
            bucket = 'future';
            statusLabel = releaseDate
              ? `Libera em ${releaseDate.split('-').reverse().join('/')}`
              : 'Agendado / Em preparação';
          } else if (substatus === 'ready_to_print') {
            bucket = 'ready_today';
            statusLabel = 'Pronto p/ imprimir';
          }

          // Extrai itens do pacote + resolve FT
          const items = [];
          let totalAmount = 0;
          let buyerName = '';
          let packOrOrderId = '';
          let createdAt = '';

          for (const ord of entry.orders) {
            if (!packOrOrderId) packOrOrderId = String(ord.pack_id || ord.id);
            if (!createdAt || (ord.date_created && ord.date_created < createdAt)) createdAt = ord.date_created || createdAt;
            if (!buyerName) {
              const fn = ord?.buyer?.first_name || '';
              const ln = ord?.buyer?.last_name || '';
              buyerName = `${fn} ${ln}`.trim() || ord?.buyer?.nickname || 'Cliente ML';
            }
            totalAmount += Number(ord.total_amount || 0);
            for (const oi of ord.order_items || []) {
              const it = oi.item || {};
              const varText = Array.isArray(it.variation_attributes)
                ? it.variation_attributes.map((a) => a.value_name).filter(Boolean).join(' / ')
                : '';
              const sku = it.seller_sku || it.seller_custom_field || '';
              const ftId = resolveFtCode({
                itemId: it.id,
                variationId: it.variation_id,
                sku,
                lookup,
              });
              const listing = lookup.byItemId.get(String(it.id));
              items.push({
                ft_id: ftId,
                sku: sku || ftId,
                title: it.title || 'Produto ML',
                variation: varText,
                quantity: Math.max(1, Number(oi.quantity || 1)),
                unit_price: Number(oi.unit_price || 0),
                thumbnail: listing?.thumbnail_url || '',
              });
            }
          }

          const dest = ship?.destination?.shipping_address || ship?.receiver_address || {};
          const cityUf = [dest?.city?.name, dest?.state?.name || dest?.state?.id?.replace(/^BR-/, '')]
            .filter(Boolean)
            .join(' - ');

          return {
            uid: `ml_${entry.shipmentId}`,
            platform: 'ml',
            orderId: packOrOrderId,
            shipmentId: entry.shipmentId,
            trackingNumber: ship.tracking_number || '',
            carrier: ship.tracking_method || ship?.lead_time?.shipping_method?.name || 'Mercado Envios',
            logisticType,
            status,
            substatus,
            bucket,
            statusLabel,
            canPrintNow: bucket === 'ready_today' || bucket === 'printed',
            needsArrange: false,
            releaseDate: releaseDate || (bucket === 'future' ? deadlineDate : ''),
            deadlineRaw,
            deadlineDate,
            createdAt,
            buyerName,
            cityUf,
            totalAmount: Number(totalAmount.toFixed(2)),
            items,
          };
        } catch {
          return null;
        }
      })
    );
    results.push(...settled.filter(Boolean));
  }

  return results;
}

// ============================================================================
// CARREGAR ENVIOS PENDENTES — SHOPEE
// ============================================================================

async function fetchShopeePendingShipments(empresaId, lookup, warnings) {
  const tokenObj = await getValidShopeeToken(empresaId);
  if (!tokenObj?.access_token || !tokenObj?.ml_user_id) {
    warnings.push('Shopee não conectada ou sem token válido.');
    return [];
  }

  const token = tokenObj.access_token;
  const shopId = Number(tokenObj.ml_user_id);
  const nowSec = Math.floor(Date.now() / 1000);
  const fromSec = nowSec - 14 * 86400; // últimos 14 dias

  const orderSns = [];
  for (const st of ['READY_TO_SHIP', 'PROCESSED']) {
    try {
      const listRes = await shopeeSignedJson('/api/v2/order/get_order_list', {
        method: 'GET',
        token,
        shopId,
        query: {
          time_range_field: 'create_time',
          time_from: fromSec,
          time_to: nowSec,
          page_size: 50,
          order_status: st,
        },
      });
      const list = listRes?.response?.order_list || [];
      for (const o of list) {
        if (o?.order_sn) orderSns.push(o.order_sn);
      }
    } catch (err) {
      warnings.push(`Shopee (${st}): ${err?.message || err}`);
    }
  }

  const uniqueSns = Array.from(new Set(orderSns));
  if (!uniqueSns.length) return [];

  const results = [];
  for (let i = 0; i < uniqueSns.length; i += 40) {
    const batch = uniqueSns.slice(i, i + 40);
    try {
      const detRes = await shopeeSignedJson('/api/v2/order/get_order_detail', {
        method: 'GET',
        token,
        shopId,
        query: {
          order_sn_list: batch.join(','),
          response_optional_fields:
            'buyer_username,item_list,package_list,shipping_carrier,ship_by_date,total_amount,recipient_address',
        },
      });
      const detailList = detRes?.response?.order_list || [];
      for (const ord of detailList) {
        const st = String(ord.order_status || '').toUpperCase();
        if (!['READY_TO_SHIP', 'PROCESSED'].includes(st)) continue;

        const pkgList = Array.isArray(ord.package_list) ? ord.package_list : [];
        const pkg = pkgList[0] || {};
        const logStatus = String(pkg.logistics_status || '').toUpperCase();
        // Ignora pacotes Shopee já entregues no ponto de coleta / coletados
        if (['LOGISTICS_PICKUP_DONE', 'LOGISTICS_IN_TRANSIT', 'LOGISTICS_DELIVERY_DONE'].includes(logStatus)) {
          continue;
        }
        const isSplitOrder = pkgList.length > 1;
        const shipByDateRaw = ord.ship_by_date ? new Date(ord.ship_by_date * 1000).toISOString() : '';
        const deadlineDate = extractSafeDateStr(shipByDateRaw);
        const createdAt = ord.create_time ? new Date(ord.create_time * 1000).toISOString() : '';

        const items = (ord.item_list || []).map((it) => {
          const sku = it.model_sku || it.item_sku || '';
          const ftId = resolveFtCode({
            itemId: it.item_id,
            variationId: it.model_id,
            sku,
            lookup,
          });
          const listing = lookup.byItemId.get(String(it.item_id));
          return {
            ft_id: ftId,
            sku: sku || ftId,
            title: it.item_name || 'Produto Shopee',
            variation: it.model_name || '',
            quantity: Math.max(1, Number(it.model_quantity_purchased || 1)),
            unit_price: Number(it.model_discounted_price || it.model_original_price || 0),
            thumbnail: it?.image_info?.image_url || listing?.thumbnail_url || '',
          };
        });

        const addr = ord.recipient_address || {};
        const cleanUnmasked = (v) => {
          const s = String(v || '').trim();
          return s && !/^[*•\s-]+$/.test(s) ? s : '';
        };
        const cityUf = [cleanUnmasked(addr.city), cleanUnmasked(addr.state)].filter(Boolean).join(' - ');
        const cleanBuyer = cleanUnmasked(addr.name) || cleanUnmasked(ord.buyer_username) || 'Cliente Shopee';
        const isReadyToArrange = st === 'READY_TO_SHIP';

        results.push({
          uid: `shopee_${ord.order_sn}`,
          platform: 'shopee',
          orderId: ord.order_sn,
          shipmentId: ord.order_sn,
          packageNumber: pkg.package_number || '',
          isSplitOrder,
          trackingNumber: pkg.tracking_number || '',
          carrier: ord.shipping_carrier || pkg.shipping_carrier || 'Shopee Xpress / Correios',
          logisticType: 'dropoff',
          status: st,
          substatus: pkg.logistics_status || st,
          bucket: 'ready_today',
          statusLabel: isReadyToArrange
            ? 'Organizar Envio (Ponto de Entrega)'
            : 'Envio organizado • Pronto p/ etiqueta',
          canPrintNow: true,
          needsArrange: isReadyToArrange,
          releaseDate: '',
          deadlineRaw: shipByDateRaw,
          deadlineDate,
          createdAt,
          buyerName: cleanBuyer,
          cityUf,
          totalAmount: Number(Number(ord.total_amount || 0).toFixed(2)),
          items,
        });
      }
    } catch (err) {
      warnings.push(`Shopee detalhes: ${err?.message || err}`);
    }
  }

  return results;
}

// ============================================================================
// CARREGAR ENVIOS PENDENTES — SITE OFICIAL (aem3d.com.br / Melhor Envio)
// ============================================================================

async function fetchSitePendingShipments(empresaId, warnings) {
  try {
    const rows = await supaFetch(
      `loja_pedidos?empresa_id=eq.${empresaId}&order=created_at.desc&limit=40`
    );
    const list = Array.isArray(rows) ? rows : [];
    const results = [];

    for (const p of list) {
      const st = String(p.status || '').toLowerCase();
      const mpSt = String(p.mp_status || '').toLowerCase();
      const isPaid = st === 'pago' || st === 'separando' || st === 'pronto' || mpSt === 'approved';
      const isAlreadyShippedOrClosed = ['enviado', 'entregue', 'concluido', 'cancelado', 'recusado'].includes(st);
      if (!isPaid || isAlreadyShippedOrClosed) continue;

      const end = p.endereco || {};
      const cityUf = [end.cidade || end.city, end.estado || end.uf || end.state].filter(Boolean).join(' - ');
      const items = (Array.isArray(p.itens) ? p.itens : []).map((it) => ({
        ft_id: String(it.ft_id || it.id || '').split('__var__')[0].trim(),
        sku: String(it.ft_id || ''),
        title: it.titulo || it.nome || 'Produto Site',
        variation: it.variacao || it.cor || '',
        quantity: Math.max(1, Number(it.qty || it.quantidade || 1)),
        unit_price: Number(it.preco || it.unit_price || 0),
        thumbnail: it.foto || '',
      }));

      const hasLabel = Boolean(p.melhor_envio_etiqueta_url);
      results.push({
        uid: `site_${p.id}`,
        platform: 'site',
        orderId: `#${p.numero_pedido || String(p.id).slice(0, 6)}`,
        sitePedidoUuid: p.id,
        shipmentId: p.melhor_envio_order_id || p.id,
        trackingNumber: p.codigo_rastreio || '',
        carrier: p.frete_servico || 'Melhor Envio',
        logisticType: 'melhor_envio',
        status: st || 'pago',
        substatus: hasLabel ? 'etiqueta_gerada' : 'aguardando_etiqueta',
        bucket: 'ready_today',
        statusLabel: hasLabel ? 'Etiqueta Melhor Envio pronta' : 'Gerar etiqueta Melhor Envio',
        canPrintNow: true,
        needsArrange: !hasLabel,
        labelUrl: p.melhor_envio_etiqueta_url || '',
        releaseDate: '',
        deadlineRaw: '',
        deadlineDate: getBrazilDateStr(new Date()),
        createdAt: p.created_at || '',
        buyerName: p.cliente_nome || 'Cliente Site',
        cityUf,
        totalAmount: Number(Number(p.total || p.subtotal || 0).toFixed(2)),
        items,
      });
    }
    return results;
  } catch (err) {
    warnings.push(`Site pedidos: ${err?.message || err}`);
    return [];
  }
}

// ============================================================================
// HANDLER PRINCIPAL
// ============================================================================

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Use POST.' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const action = String(body.action || '').trim();
    const empresaId = String(body.empresaId || DEFAULT_EMPRESA_ID).trim();

    // =========================================================================
    // 1. LISTAR TODOS OS ENVIOS PENDENTES (ML + SHOPEE + SITE)
    // =========================================================================
    if (action === 'list_pending') {
      const warnings = [];
      let listings = [];
      try {
        listings = await supaFetch(
          `marketplace_listings?empresa_id=eq.${empresaId}&select=platform,ml_item_id,sku,ft_id,thumbnail_url,variations`
        );
      } catch {
        listings = [];
      }
      const lookup = buildListingsLookup(Array.isArray(listings) ? listings : []);

      const [mlList, shopeeList, siteList] = await Promise.all([
        fetchMlPendingShipments(empresaId, lookup, warnings),
        fetchShopeePendingShipments(empresaId, lookup, warnings),
        fetchSitePendingShipments(empresaId, warnings),
      ]);

      const allShipments = [...mlList, ...shopeeList, ...siteList].sort((a, b) => {
        // Mais urgente (menor deadline) primeiro!
        const da = a.deadlineRaw ? new Date(a.deadlineRaw).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.deadlineRaw ? new Date(b.deadlineRaw).getTime() : Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      });

      const readyToday = allShipments.filter((s) => s.bucket === 'ready_today');
      const future = allShipments.filter((s) => s.bucket === 'future');
      const printed = allShipments.filter((s) => s.bucket === 'printed');
      const invoicePending = allShipments.filter((s) => s.bucket === 'invoice_pending');

      const nextReleaseDate = future
        .map((f) => f.releaseDate)
        .filter(Boolean)
        .sort()[0] || '';

      return res.status(200).json({
        ok: true,
        updatedAt: new Date().toISOString(),
        summary: {
          readyTodayCount: readyToday.length,
          futureCount: future.length,
          printedCount: printed.length,
          invoicePendingCount: invoicePending.length,
          nextReleaseDate,
          byChannel: {
            ml: readyToday.filter((s) => s.platform === 'ml').length,
            shopee: readyToday.filter((s) => s.platform === 'shopee').length,
            site: readyToday.filter((s) => s.platform === 'site').length,
          },
        },
        shipments: allShipments,
        warnings,
      });
    }

    // =========================================================================
    // 2. GERAR / BAIXAR ETIQUETAS DO MERCADO LIVRE (PDF OU ZPL2 — INDIVIDUAL OU LOTE)
    // =========================================================================
    if (action === 'ml_label') {
      const shipmentIds = (Array.isArray(body.shipmentIds) ? body.shipmentIds : [body.shipmentId])
        .map((id) => String(id || '').replace(/\D/g, ''))
        .filter(Boolean);
      const format = String(body.format || 'pdf').toLowerCase() === 'zpl2' ? 'zpl2' : 'pdf';

      if (!shipmentIds.length) {
        return res.status(400).json({ ok: false, error: 'Informe ao menos 1 shipmentId do Mercado Livre.' });
      }

      const tokenObj = await getValidMlToken(empresaId);
      if (!tokenObj?.access_token) {
        return res.status(400).json({ ok: false, error: 'Token do Mercado Livre não encontrado.' });
      }

      const url = `${ML_API_BASE}/shipment_labels?shipment_ids=${shipmentIds.join(',')}&response_type=${format}`;
      const resp = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${tokenObj.access_token}` },
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        let errMsg = `Mercado Livre recusou a etiqueta (HTTP ${resp.status}).`;
        try {
          const j = JSON.parse(errText);
          errMsg = j?.message || j?.error || errMsg;
        } catch {
          if (errText) errMsg = `${errMsg} ${errText.slice(0, 220)}`;
        }
        return res.status(resp.status).json({ ok: false, error: errMsg });
      }

      const buf = Buffer.from(await resp.arrayBuffer());
      if (format === 'zpl2') {
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="etiquetas_ml_zpl_${Date.now()}.zip"`);
        return res.status(200).send(buf);
      }

      const norm = await normalizeLabelBufferToPdf(buf);
      if (!norm.ok) {
        return res.status(400).json({ ok: false, error: `Etiqueta ML inválida: ${norm.error}` });
      }
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="etiquetas_ml_${Date.now()}.pdf"`);
      return res.status(200).send(norm.pdf);
    }

    // =========================================================================
    // 3. ORGANIZAR ENVIO (PONTO DE ENTREGA) + GERAR & BAIXAR ETIQUETA SHOPEE (10x15 / A4)
    // =========================================================================
    if (action === 'shopee_label') {
      const ordersInput = Array.isArray(body.orders) ? body.orders : [];
      const format = String(body.format || 'thermal').toLowerCase() === 'a4' ? 'NORMAL_AIR_WAYBILL' : 'THERMAL_AIR_WAYBILL';

      if (!ordersInput.length) {
        return res.status(400).json({ ok: false, error: 'Selecione ao menos 1 pedido da Shopee.' });
      }

      const tokenObj = await getValidShopeeToken(empresaId);
      if (!tokenObj?.access_token || !tokenObj?.ml_user_id) {
        return res.status(400).json({ ok: false, error: 'Token da Shopee não encontrado.' });
      }
      const token = tokenObj.access_token;
      const shopId = Number(tokenObj.ml_user_id);

      const docOrdersList = [];
      const arrangeErrors = [];

      for (const ord of ordersInput) {
        const orderSn = String(ord.order_sn || ord.orderId || '').trim();
        const isSplitOrder = Boolean(ord.isSplitOrder);
        const packageNumber = isSplitOrder ? String(ord.package_number || ord.packageNumber || '').trim() : '';
        const needsArrange = Boolean(ord.needsArrange) || String(ord.status || '').toUpperCase() === 'READY_TO_SHIP';
        if (!orderSn) continue;

        try {
          // Passo 1: Se ainda está READY_TO_SHIP, organiza envio via Ponto de Entrega (dropoff)
          if (needsArrange) {
            const paramRes = await shopeeSignedJson('/api/v2/logistics/get_shipping_parameter', {
              method: 'GET',
              token,
              shopId,
              query: { order_sn: orderSn, ...(packageNumber ? { package_number: packageNumber } : {}) },
            });
            const infoNeeded = paramRes?.response?.info_needed || {};
            const shipBody = { order_sn: orderSn };
            if (packageNumber) shipBody.package_number = packageNumber;

            if (Array.isArray(infoNeeded.dropoff)) {
              const dropoffObj = {};
              const branches = paramRes?.response?.dropoff?.branch_list || [];
              if (infoNeeded.dropoff.includes('branch_id') && branches[0]?.branch_id) {
                dropoffObj.branch_id = branches[0].branch_id;
              }
              shipBody.dropoff = dropoffObj;
            } else if (Array.isArray(infoNeeded.pickup)) {
              const addrs = paramRes?.response?.pickup?.address_list || [];
              const firstAddr = addrs[0] || {};
              const firstSlot = firstAddr.time_slot_list?.[0] || {};
              shipBody.pickup = {
                ...(firstAddr.address_id ? { address_id: firstAddr.address_id } : {}),
                ...(firstSlot.pickup_time_id ? { pickup_time_id: firstSlot.pickup_time_id } : {}),
              };
            } else {
              // Padrão Ponto de Entrega
              shipBody.dropoff = {};
            }

            await shopeeSignedJson('/api/v2/logistics/ship_order', {
              method: 'POST',
              token,
              shopId,
              body: shipBody,
            });
            await sleep(900);
          }

          // Passo 2: Busca tracking_number (exigido pela Shopee na criação da etiqueta)
          let trackingNumber = String(ord.trackingNumber || '').trim();
          for (let attempt = 0; attempt < 4 && !trackingNumber; attempt++) {
            try {
              const trkRes = await shopeeSignedJson('/api/v2/logistics/get_tracking_number', {
                method: 'GET',
                token,
                shopId,
                query: { order_sn: orderSn, ...(packageNumber ? { package_number: packageNumber } : {}) },
              });
              trackingNumber = String(trkRes?.response?.tracking_number || '').trim();
            } catch {
              // tenta novamente
            }
            if (!trackingNumber) await sleep(900);
          }

          docOrdersList.push({
            order_sn: orderSn,
            ...(packageNumber ? { package_number: packageNumber } : {}),
            ...(trackingNumber ? { tracking_number: trackingNumber } : {}),
            shipping_document_type: format,
          });
        } catch (err) {
          arrangeErrors.push(`${orderSn}: ${err?.message || err}`);
        }
      }

      if (!docOrdersList.length) {
        return res.status(400).json({
          ok: false,
          error: `Não foi possível organizar o envio na Shopee: ${arrangeErrors.join(' | ')}`,
        });
      }

      // Passo 3: Solicita geração do documento (PDF Térmico 10x15 ou A4)
      await shopeeSignedJson('/api/v2/logistics/create_shipping_document', {
        method: 'POST',
        token,
        shopId,
        body: { order_list: docOrdersList },
      });

      // Passo 4: Aguarda ficar READY (polling curto)
      const checkPayload = {
        order_list: docOrdersList.map((o) => ({
          order_sn: o.order_sn,
          ...(o.package_number ? { package_number: o.package_number } : {}),
          shipping_document_type: format,
        })),
      };

      let allReady = false;
      for (let attempt = 0; attempt < 8; attempt++) {
        await sleep(1100);
        try {
          const stRes = await shopeeSignedJson('/api/v2/logistics/get_shipping_document_result', {
            method: 'POST',
            token,
            shopId,
            body: checkPayload,
          });
          const resList = stRes?.response?.result_list || [];
          if (resList.length > 0 && resList.every((r) => r.status === 'READY')) {
            allReady = true;
            break;
          }
          const failed = resList.find((r) => r.status === 'FAILED');
          if (failed) {
            return res.status(400).json({
              ok: false,
              error: `Shopee falhou ao gerar etiqueta de ${failed.order_sn}: ${failed.fail_message || failed.fail_error || 'tente novamente'}`,
            });
          }
        } catch {
          // continua tentando
        }
      }

      if (!allReady) {
        // Mesmo se ainda processando, tenta o download direto 1x antes de desistir
        await sleep(800);
      }

      // Passo 5: Baixa o PDF binário direto da Shopee!
      const dlUrl = buildShopeeSignedUrl('/api/v2/logistics/download_shipping_document', { token, shopId });
      const dlResp = await fetch(dlUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/pdf, application/json' },
        body: JSON.stringify({
          shipping_document_type: format,
          order_list: docOrdersList.map((o) => ({
            order_sn: o.order_sn,
            ...(o.package_number ? { package_number: o.package_number } : {}),
          })),
        }),
      });

      const ct = String(dlResp.headers.get('content-type') || '').toLowerCase();
      if (!dlResp.ok || ct.includes('application/json')) {
        const errJson = await dlResp.json().catch(() => ({}));
        return res.status(400).json({
          ok: false,
          error: `Shopee download etiqueta: ${errJson?.message || errJson?.error || `HTTP ${dlResp.status}`}`,
        });
      }

      const rawBuf = Buffer.from(await dlResp.arrayBuffer());
      const norm = await normalizeLabelBufferToPdf(rawBuf);
      if (!norm.ok) {
        return res.status(400).json({ ok: false, error: `Etiqueta Shopee inválida: ${norm.error}` });
      }
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="etiquetas_shopee_10x15_${Date.now()}.pdf"`);
      return res.status(200).send(norm.pdf);
    }

    return res.status(400).json({ ok: false, error: `Ação desconhecida: ${action}` });
  } catch (err) {
    console.error('[shipping-labels] Erro:', err);
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
}
