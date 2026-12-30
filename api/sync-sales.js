import crypto from 'crypto';
import { publishToInstagram } from './instagram-publish.js';

const DEFAULT_EMPRESA_ID = 'a0d8e8fc-66de-4e31-8c4d-eb4044c3c3a9';
const ML_API_BASE = 'https://api.mercadolibre.com';
const SHOPEE_LIVE_API_BASE = 'https://partner.shopeemobile.com';
const SHOPEE_VALID_PAID = ['READY_TO_SHIP', 'PROCESSED', 'SHIPPED', 'COMPLETED', 'TO_CONFIRM_RECEIVE'];
const SHOPEE_CANCELLED = ['CANCELLED', 'IN_CANCEL', 'TO_RETURN'];

function getSupaConfig() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error('Variáveis VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY não configuradas no servidor.');
  }
  return {
    url: url.replace(/\/$/, ''),
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json'
    }
  };
}

function getBrazilNow() {
  const now = new Date();
  const brMs = now.getTime() - 3 * 60 * 60 * 1000;
  return new Date(brMs);
}

function getCurrentBrazilMonth() {
  const br = getBrazilNow();
  const y = br.getUTCFullYear();
  const m = String(br.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function normStr(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

async function supaFetch(path, options = {}) {
  const { url, headers } = getSupaConfig();
  const resp = await fetch(`${url}/rest/v1/${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) }
  });
  const text = await resp.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!resp.ok) {
    throw new Error(`Supabase ${options.method || 'GET'} ${path} falhou (${resp.status}): ${typeof data === 'string' ? data : JSON.stringify(data)}`);
  }
  return data;
}

// ============================================================================
// TOKEN REFRESH (MERCADO LIVRE & SHOPEE)
// ============================================================================

async function getValidMlToken() {
  const rows = await supaFetch('marketplace_tokens?platform=eq.ml&order=updated_at.desc&limit=1');
  const stored = Array.isArray(rows) ? rows[0] : null;
  if (!stored || !stored.access_token) return null;

  const expiresMs = stored.expires_at ? new Date(stored.expires_at).getTime() : 0;
  const THIRTY_MIN = 30 * 60 * 1000;
  if (expiresMs && expiresMs - Date.now() > THIRTY_MIN) {
    return stored;
  }

  const clientId = String(process.env.VITE_ML_CLIENT_ID || process.env.ML_CLIENT_ID || '5281469754637132').trim();
  const clientSecret = String(process.env.VITE_ML_CLIENT_SECRET || process.env.ML_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret || !stored.refresh_token) {
    return stored;
  }

  const resp = await fetch(`${ML_API_BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: stored.refresh_token
    }).toString()
  });

  const data = await resp.json();
  if (!resp.ok || !data?.access_token) {
    throw new Error(`Falha ao renovar token ML: ${data?.message || data?.error || resp.status}`);
  }

  const updated = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || stored.refresh_token,
    ml_user_id: String(data.user_id || stored.ml_user_id || ''),
    expires_at: new Date(Date.now() + Number(data.expires_in || 21600) * 1000).toISOString(),
    updated_at: new Date().toISOString()
  };

  await supaFetch(`marketplace_tokens?id=eq.${stored.id}`, {
    method: 'PATCH',
    body: JSON.stringify(updated)
  });

  return { ...stored, ...updated };
}

async function shopeeSignedFetch(apiPath, { method = 'GET', token = null, shopId = null, query = {}, body = null } = {}) {
  const partnerId = String(process.env.VITE_SHOPEE_PARTNER_ID || process.env.SHOPEE_PARTNER_ID || '2053326').trim();
  const partnerKey = String(process.env.VITE_SHOPEE_PARTNER_KEY || process.env.SHOPEE_PARTNER_KEY || 'shpk4361716f6f794366754d7147594c5a4258514362574a636e6c4b557a486f').trim();
  const timestamp = Math.floor(Date.now() / 1000);

  let baseString = `${partnerId}${apiPath}${timestamp}`;
  if (token && shopId) {
    baseString += `${token}${shopId}`;
  }
  const sign = crypto.createHmac('sha256', partnerKey).update(baseString).digest('hex');

  const url = new URL(`${SHOPEE_LIVE_API_BASE}${apiPath}`);
  url.searchParams.set('partner_id', partnerId);
  url.searchParams.set('timestamp', String(timestamp));
  url.searchParams.set('sign', sign);
  if (token) url.searchParams.set('access_token', String(token));
  if (shopId) url.searchParams.set('shop_id', String(shopId));
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, String(v));
    }
  });

  const resp = await fetch(url.toString(), {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });

  const data = await resp.json();
  if (!resp.ok || (data?.error && data.error !== '')) {
    throw new Error(`Shopee ${apiPath} erro: ${data?.message || data?.error || resp.status}`);
  }
  return data;
}

async function getValidShopeeToken() {
  const rows = await supaFetch('marketplace_tokens?platform=eq.shopee&order=updated_at.desc&limit=1');
  const stored = Array.isArray(rows) ? rows[0] : null;
  if (!stored || !stored.access_token) return null;

  const expiresMs = stored.expires_at ? new Date(stored.expires_at).getTime() : 0;
  const THIRTY_MIN = 30 * 60 * 1000;
  if (expiresMs && expiresMs - Date.now() > THIRTY_MIN) {
    return stored;
  }

  if (!stored.refresh_token) return stored;

  const partnerId = Number(process.env.VITE_SHOPEE_PARTNER_ID || process.env.SHOPEE_PARTNER_ID || '2053326');
  const shopId = Number(stored.ml_user_id);

  const data = await shopeeSignedFetch('/api/v2/auth/access_token/get', {
    method: 'POST',
    body: {
      refresh_token: stored.refresh_token,
      partner_id: partnerId,
      shop_id: shopId
    }
  });

  if (!data?.access_token) {
    throw new Error('Shopee não retornou access_token ao renovar.');
  }

  const updated = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || stored.refresh_token,
    expires_at: new Date(Date.now() + Number(data.expire_in || 14400) * 1000).toISOString(),
    updated_at: new Date().toISOString()
  };

  await supaFetch(`marketplace_tokens?id=eq.${stored.id}`, {
    method: 'PATCH',
    body: JSON.stringify(updated)
  });

  return { ...stored, ...updated };
}

// ============================================================================
// MAPEAMENTO ITEM -> (FT_ID, VAR_ID)
// ============================================================================

function resolveFtAndVar({ itemId, variationId, sku, variationName, listingsById, ftsMap, ftsList }) {
  let rawLink = null;
  const listing = listingsById.get(String(itemId));
  let resolvedSku = String(sku || '').trim();

  if (listing) {
    if (variationId && Array.isArray(listing.variations)) {
      const mVar = listing.variations.find((v) => String(v.id) === String(variationId));
      if (mVar) {
        rawLink = mVar.ft_id || listing.ft_id || null;
        if (!resolvedSku && mVar.sku) resolvedSku = String(mVar.sku).trim();
      } else {
        rawLink = listing.ft_id || null;
      }
    } else {
      rawLink = listing.ft_id || null;
    }
    if (!resolvedSku && listing.sku) resolvedSku = String(listing.sku).trim();
  }

  let ftId = null;
  let varId = null;

  if (rawLink) {
    if (String(rawLink).includes('__var__')) {
      const [base, vId] = String(rawLink).split('__var__');
      ftId = base;
      varId = vId || null;
    } else {
      ftId = String(rawLink);
    }
  }

  // Fallback por SKU se ainda não achou FT
  if (!ftId && resolvedSku) {
    const skuNorm = normStr(resolvedSku);
    for (const ft of ftsList) {
      if (Array.isArray(ft.variacoesEstoque)) {
        const matchedVar = ft.variacoesEstoque.find((v) => v.sku && normStr(v.sku) === skuNorm);
        if (matchedVar) {
          ftId = ft.indiceFt;
          varId = matchedVar.id || null;
          break;
        }
      }
      if (ft.sku && normStr(ft.sku) === skuNorm) {
        ftId = ft.indiceFt;
        break;
      }
    }
  }

  // Se temos ftId mas não temos varId, tenta casar pela variação da FT (SKU ou nome da cor)
  if (ftId && !varId) {
    const ft = ftsMap.get(ftId);
    if (ft && Array.isArray(ft.variacoesEstoque) && ft.variacoesEstoque.length > 0) {
      const skuNorm = normStr(resolvedSku);
      const varNorm = normStr(variationName);
      let found = null;
      if (skuNorm) {
        found = ft.variacoesEstoque.find((v) => v.sku && normStr(v.sku) === skuNorm);
      }
      if (!found && varNorm) {
        found = ft.variacoesEstoque.find((v) => {
          const vn = normStr(v.nome);
          return vn && (vn === varNorm || varNorm.includes(vn) || vn.includes(varNorm));
        });
      }
      if (found) varId = found.id || null;
    }
  }

  return { ftId, varId, sku: resolvedSku };
}

// ============================================================================
// BAIXA / DEVOLUÇÃO DE ESTOQUE (GALPÃO PRIMEIRO, DEPOIS CASA)
// ============================================================================

function applyStockDeltaInMemory(ftRow, delta, varId = null) {
  // delta > 0 = venda (abate estoque); delta < 0 = cancelamento (devolve estoque)
  // Estoque unificado em estoqueGalpao (estoqueCasa = 0)
  if (!ftRow || !ftRow.data || delta === 0) return false;
  const ftData = ftRow.data;

  if (varId && Array.isArray(ftData.variacoesEstoque) && ftData.variacoesEstoque.length > 0) {
    const idx = ftData.variacoesEstoque.findIndex((v) => String(v.id) === String(varId));
    if (idx !== -1) {
      const v = { ...ftData.variacoesEstoque[idx] };
      const currentTotal = (Number(v.estoqueGalpao) || 0) + (Number(v.estoqueCasa) || 0);
      const nextTotal = Math.max(0, currentTotal - delta);

      v.estoqueGalpao = nextTotal;
      v.estoqueCasa = 0;
      const newVars = [...ftData.variacoesEstoque];
      newVars[idx] = v;
      ftData.variacoesEstoque = newVars;
      const sumAll = newVars.reduce((acc, item) => acc + (Number(item.estoqueGalpao) || 0) + (Number(item.estoqueCasa) || 0), 0);
      ftData.estoqueGalpao = sumAll;
      ftData.estoqueCasa = 0;
      ftRow.estoque = sumAll;
      ftRow._dirty = true;
      return true;
    }
  }

  // Sem variação específica: abate/devolve no estoque unificado da FT
  const currentTotal = (Number(ftData.estoqueGalpao) || 0) + (Number(ftData.estoqueCasa) || 0);
  const nextTotal = Math.max(0, currentTotal - delta);

  ftData.estoqueGalpao = nextTotal;
  ftData.estoqueCasa = 0;
  ftRow.estoque = nextTotal;
  ftRow._dirty = true;
  return true;
}

// ============================================================================
// BUSCA DE PEDIDOS DO MÊS (ML & SHOPEE)
// ============================================================================

async function fetchMlOrdersForMonth(tokenObj, monthStr) {
  const [yearStr, mStr] = monthStr.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(mStr, 10);
  const lastDay = new Date(year, month, 0).getDate();
  const fromIso = `${year}-${String(month).padStart(2, '0')}-01T00:00:00.000-03:00`;
  const toIso = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}T23:59:59.999-03:00`;

  const allOrders = [];
  let offset = 0;
  const limit = 50;

  while (true) {
    const query = new URLSearchParams({
      seller: String(tokenObj.ml_user_id),
      'order.date_created.from': fromIso,
      'order.date_created.to': toIso,
      sort: 'date_desc',
      offset: String(offset),
      limit: String(limit)
    }).toString();

    const resp = await fetch(`${ML_API_BASE}/orders/search?${query}`, {
      headers: { Authorization: `Bearer ${tokenObj.access_token}`, Accept: 'application/json' }
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(`ML orders/search erro ${resp.status}: ${data?.message || JSON.stringify(data)}`);
    }

    const results = Array.isArray(data?.results) ? data.results : [];
    allOrders.push(...results);
    if (results.length < limit) break;
    offset += limit;
    if (offset >= 1000) break;
  }

  const normalized = [];
  for (const order of allOrders) {
    const orderId = String(order.id || '');
    if (!orderId) continue;
    const isPaid = order.status === 'paid';
    const isCancelled = order.status === 'cancelled';
    if (!isPaid && !isCancelled) continue;

    const orderDate = order.date_created || null;
    const items = Array.isArray(order.order_items) ? order.order_items : [];
    items.forEach((oi, idx) => {
      const itemObj = oi.item || {};
      const itemId = String(itemObj.id || '');
      if (!itemId) return;
      const variationId = itemObj.variation_id ? String(itemObj.variation_id) : null;
      const itemKey = variationId ? `${itemId}__${variationId}__${idx}` : `${itemId}__${idx}`;
      const qty = Number(oi.quantity || 0);
      if (qty <= 0) return;

      const varAttrs = Array.isArray(itemObj.variation_attributes)
        ? itemObj.variation_attributes.map((a) => a.value_name || a.name).filter(Boolean).join(' / ')
        : '';

      normalized.push({
        platform: 'ml',
        order_id: orderId,
        order_item_key: itemKey,
        itemId,
        variationId,
        sku: String(itemObj.seller_sku || itemObj.seller_custom_field || '').trim(),
        title: itemObj.title || 'Item ML',
        variation_name: varAttrs,
        quantity: qty,
        unit_price: Number(oi.unit_price || 0),
        isPaid,
        isCancelled,
        order_date: orderDate
      });
    });
  }

  return normalized;
}

async function fetchShopeeOrdersForMonth(tokenObj, monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const startOfMonth = new Date(Date.UTC(y, m - 1, 1, 3, 0, 0)); // 00:00 BRT
  const endOfMonthRaw = new Date(Date.UTC(y, m, 0, 26, 59, 59)); // 23:59 BRT
  const nowDate = new Date();
  const effectiveEnd = endOfMonthRaw > nowDate ? nowDate : endOfMonthRaw;

  const ranges = [];
  const MAX_CHUNK_SEC = 14 * 24 * 60 * 60;
  let curFrom = Math.floor(startOfMonth.getTime() / 1000);
  const maxTo = Math.floor(effectiveEnd.getTime() / 1000);
  while (curFrom < maxTo) {
    const curTo = Math.min(curFrom + MAX_CHUNK_SEC, maxTo);
    ranges.push({ from: curFrom, to: curTo });
    curFrom = curTo + 1;
  }

  const allOrderSns = [];
  for (const range of ranges) {
    let cursor = '';
    while (true) {
      const listData = await shopeeSignedFetch('/api/v2/order/get_order_list', {
        method: 'GET',
        token: tokenObj.access_token,
        shopId: tokenObj.ml_user_id,
        query: {
          time_range_field: 'create_time',
          time_from: range.from,
          time_to: range.to,
          page_size: 50,
          cursor: cursor || undefined
        }
      });

      const orders = Array.isArray(listData?.response?.order_list) ? listData.response.order_list : [];
      orders.forEach((o) => {
        if (o?.order_sn && !allOrderSns.includes(o.order_sn)) {
          allOrderSns.push(o.order_sn);
        }
      });

      if (!listData?.response?.more || !listData?.response?.next_cursor) break;
      cursor = listData.response.next_cursor;
    }
  }

  if (allOrderSns.length === 0) return [];

  const detailedOrders = [];
  for (let i = 0; i < allOrderSns.length; i += 50) {
    const chunk = allOrderSns.slice(i, i + 50).join(',');
    const detailData = await shopeeSignedFetch('/api/v2/order/get_order_detail', {
      method: 'GET',
      token: tokenObj.access_token,
      shopId: tokenObj.ml_user_id,
      query: {
        order_sn_list: chunk,
        response_optional_fields: 'item_list,pay_time,total_amount,order_status,create_time'
      }
    });
    const orders = Array.isArray(detailData?.response?.order_list) ? detailData.response.order_list : [];
    detailedOrders.push(...orders);
  }

  const normalized = [];
  for (const order of detailedOrders) {
    const orderId = String(order.order_sn || '');
    if (!orderId) continue;
    const isPaid = SHOPEE_VALID_PAID.includes(order.order_status);
    const isCancelled = SHOPEE_CANCELLED.includes(order.order_status);
    if (!isPaid && !isCancelled) continue;

    const orderDate = order.create_time ? new Date(order.create_time * 1000).toISOString() : null;
    const items = Array.isArray(order.item_list) ? order.item_list : [];
    items.forEach((item, idx) => {
      const itemId = String(item.item_id || '');
      if (!itemId) return;
      const modelId = item.model_id && String(item.model_id) !== '0' ? String(item.model_id) : null;
      const itemKey = modelId ? `${itemId}__${modelId}__${idx}` : `${itemId}__${idx}`;
      const qty = Number(item.model_quantity_purchased || 1);
      if (qty <= 0) return;

      normalized.push({
        platform: 'shopee',
        order_id: orderId,
        order_item_key: itemKey,
        itemId,
        variationId: modelId,
        sku: String(item.model_sku || item.item_sku || '').trim(),
        title: item.item_name || 'Item Shopee',
        variation_name: item.model_name || '',
        quantity: qty,
        unit_price: Number(item.model_discounted_price || item.model_original_price || 0),
        isPaid,
        isCancelled,
        order_date: orderDate
      });
    });
  }

  return normalized;
}

// ============================================================================
// PROCESSAMENTO DE UMA PLATAFORMA (ML OU SHOPEE)
// ============================================================================

async function processPlatformOrders({
  platform,
  orders,
  monthStr,
  isBaseline,
  listingsById,
  ftsRowMap,
  ftsDataMap,
  ftsList,
  existingSyncedMap,
  overridesByFt
}) {
  let newOrdersCount = 0;
  let cancelledOrdersCount = 0;
  let stockDeductedUnits = 0;
  let stockRestoredUnits = 0;
  const rowsToUpsert = [];
  const processedPaidRows = [];

  for (const item of orders) {
    const compositeKey = `${platform}__${item.order_id}__${item.order_item_key}`;
    const existing = existingSyncedMap.get(compositeKey);
    const { ftId, varId, sku } = resolveFtAndVar({
      itemId: item.itemId,
      variationId: item.variationId,
      sku: item.sku,
      variationName: item.variation_name,
      listingsById,
      ftsMap: ftsDataMap,
      ftsList
    });

    if (item.isPaid) {
      const rowData = {
        empresa_id: DEFAULT_EMPRESA_ID,
        platform,
        order_id: item.order_id,
        order_item_key: item.order_item_key,
        month: monthStr,
        ft_id: ftId || existing?.ft_id || null,
        var_id: varId || existing?.var_id || null,
        sku: sku || existing?.sku || '',
        title: item.title,
        variation_name: item.variation_name || '',
        quantity: item.quantity,
        unit_price: item.unit_price,
        status: 'paid',
        stock_deducted: true,
        order_date: item.order_date,
        updated_at: new Date().toISOString()
      };

      if (!existing) {
        newOrdersCount += 1;
        if (!isBaseline && rowData.ft_id) {
          const ftRow = ftsRowMap.get(rowData.ft_id);
          if (applyStockDeltaInMemory(ftRow, item.quantity, rowData.var_id)) {
            stockDeductedUnits += item.quantity;
          }
        }
        rowsToUpsert.push(rowData);
        existingSyncedMap.set(compositeKey, rowData);
      } else if (!existing.stock_deducted && existing.status === 'cancelled') {
        // Pedido voltou a ser pago (raro)
        if (!isBaseline && rowData.ft_id) {
          const ftRow = ftsRowMap.get(rowData.ft_id);
          if (applyStockDeltaInMemory(ftRow, item.quantity, rowData.var_id)) {
            stockDeductedUnits += item.quantity;
          }
        }
        rowsToUpsert.push(rowData);
        existingSyncedMap.set(compositeKey, rowData);
      }

      processedPaidRows.push(rowData);
    } else if (item.isCancelled && existing && existing.stock_deducted) {
      cancelledOrdersCount += 1;
      const targetFtId = existing.ft_id || ftId;
      const targetVarId = existing.var_id || varId;
      if (!isBaseline && targetFtId) {
        const ftRow = ftsRowMap.get(targetFtId);
        if (applyStockDeltaInMemory(ftRow, -Number(existing.quantity || item.quantity), targetVarId)) {
          stockRestoredUnits += Number(existing.quantity || item.quantity);
        }
      }
      const cancelledRow = {
        ...existing,
        status: 'cancelled',
        stock_deducted: false,
        updated_at: new Date().toISOString()
      };
      rowsToUpsert.push(cancelledRow);
      existingSyncedMap.set(compositeKey, cancelledRow);
    }
  }

  // Upsert em lotes na tabela marketplace_orders_synced
  for (let i = 0; i < rowsToUpsert.length; i += 50) {
    const chunk = rowsToUpsert.slice(i, i + 50);
    await supaFetch('marketplace_orders_synced?on_conflict=platform,order_id,order_item_key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(chunk)
    });
  }

  // Recalcula totais do mês (FT + Variações) e preço médio real para ecommerce_monthly_sales e ecommerce_overrides
  const qtyByFt = new Map();
  const revByFt = new Map();
  const qtyByVarKey = new Map();

  for (const row of processedPaidRows) {
    if (!row.ft_id) continue;
    qtyByFt.set(row.ft_id, (qtyByFt.get(row.ft_id) || 0) + Number(row.quantity || 0));
    revByFt.set(row.ft_id, (revByFt.get(row.ft_id) || 0) + Number(row.quantity || 0) * Number(row.unit_price || 0));
    if (row.var_id) {
      const vKey = `${row.ft_id}__var__${row.var_id}`;
      qtyByVarKey.set(vKey, (qtyByVarKey.get(vKey) || 0) + Number(row.quantity || 0));
    }
  }

  const salesUpserts = [];
  for (const [ftId, qty] of qtyByFt.entries()) {
    if (qty > 0) {
      salesUpserts.push({
        month: monthStr,
        channel_id: platform,
        ft_id: ftId,
        quantity: qty
      });
    }
  }
  for (const [vKey, qty] of qtyByVarKey.entries()) {
    if (qty > 0) {
      salesUpserts.push({
        month: monthStr,
        channel_id: platform,
        ft_id: vKey,
        quantity: qty
      });
    }
  }

  // Atualiza preço médio real no ecommerce_overrides
  const overrideUpserts = [];
  for (const [ftId, qty] of qtyByFt.entries()) {
    const totalRev = revByFt.get(ftId) || 0;
    if (qty <= 0 || totalRev <= 0) continue;
    const avgPrice = Number((totalRev / qty).toFixed(2));
    const currentOv = overridesByFt.get(ftId) || {};
    const currentSettings = currentOv.settings || {};
    const prevMesMap = currentSettings.precoRealVendaMes || {};

    if (Number(prevMesMap[monthStr]) !== avgPrice || Number(currentSettings.precoRealVenda) !== avgPrice) {
      const nextSettings = {
        ...currentSettings,
        precoRealVenda: avgPrice,
        precoRealVendaMes: { ...prevMesMap, [monthStr]: avgPrice }
      };
      overrideUpserts.push({
        channel_id: platform,
        ft_id: ftId,
        settings: nextSettings
      });
      overridesByFt.set(ftId, { ...currentOv, settings: nextSettings });
    }
  }

  if (salesUpserts.length > 0 || overrideUpserts.length > 0) {
    await supaFetch('rpc/sync_apply_marketplace_updates', {
      method: 'POST',
      body: JSON.stringify({
        p_sales: salesUpserts,
        p_overrides: overrideUpserts,
        p_ft_stocks: []
      })
    });
  }

  return {
    totalPaidItems: processedPaidRows.length,
    newOrdersCount,
    cancelledOrdersCount,
    stockDeductedUnits,
    stockRestoredUnits,
    ftsUpdated: qtyByFt.size
  };
}

// ============================================================================
// SINCRONIZAÇÃO DE ESTOQUE ATUAL DOS ANÚNCIOS (ML & SHOPEE -> marketplace_listings)
// ============================================================================

async function syncMlListingsStocks(tokenObj, allListings) {
  const mlRows = (allListings || []).filter((l) => (!l.platform || l.platform === 'ml') && l.ml_item_id);
  if (mlRows.length === 0) return 0;

  const updates = [];
  const nowIso = new Date().toISOString();
  const mlHeaders = { Authorization: `Bearer ${tokenObj.access_token}`, Accept: 'application/json' };

  for (let i = 0; i < mlRows.length; i += 20) {
    const chunk = mlRows.slice(i, i + 20);
    const idsStr = chunk.map((r) => r.ml_item_id).join(',');
    let bodies = [];
    try {
      const resp = await fetch(`${ML_API_BASE}/items/bulk?ids=${encodeURIComponent(idsStr)}`, {
        headers: mlHeaders
      });
      if (resp.ok) {
        const multiData = await resp.json().catch(() => []);
        if (Array.isArray(multiData)) {
          bodies = multiData.map((e) => e?.body || e).filter((b) => b && b.id);
        }
      }
    } catch {
      // usa fallback individual abaixo
    }

    if (bodies.length === 0) {
      for (let j = 0; j < chunk.length; j += 6) {
        const sub = chunk.slice(j, j + 6);
        const settled = await Promise.all(
          sub.map(async (r) => {
            try {
              const rResp = await fetch(`${ML_API_BASE}/items/${encodeURIComponent(r.ml_item_id)}`, {
                headers: mlHeaders
              });
              return rResp.ok ? await rResp.json() : null;
            } catch {
              return null;
            }
          })
        );
        settled.forEach((b) => {
          if (b && b.id) bodies.push(b);
        });
      }
    }

    for (const body of bodies) {
      if (!body || !body.id) continue;
      const prev = chunk.find((r) => String(r.ml_item_id) === String(body.id));
      if (!prev) continue;

      const rawVars = Array.isArray(body.variations) ? body.variations : [];
      const prevVars = Array.isArray(prev.variations) ? prev.variations : [];
      let nextVars = prevVars;
      let nextStockMl = Number(body.available_quantity ?? prev.stock_ml ?? 0);

      if (rawVars.length > 0 && prevVars.length > 0) {
        const liveMap = new Map(rawVars.map((rv) => [String(rv.id), rv]));
        nextVars = prevVars.map((pv) => {
          const lv = liveMap.get(String(pv.id));
          if (!lv) return pv;
          return {
            ...pv,
            stock_ml: Number(lv.available_quantity ?? pv.stock_ml ?? 0),
            price: Number(lv.price ?? body.price ?? pv.price ?? 0)
          };
        });
        nextStockMl = nextVars.reduce((acc, v) => acc + Number(v.stock_ml || 0), 0);
      }

      if (nextStockMl !== Number(prev.stock_ml) || body.status !== prev.status || JSON.stringify(nextVars) !== JSON.stringify(prevVars)) {
        prev.status = body.status || prev.status;
        prev.stock_ml = nextStockMl;
        prev.variations = nextVars;
        prev.updated_at = nowIso;
        updates.push({
          ...prev,
          platform: prev.platform || 'ml',
          status: prev.status,
          stock_ml: nextStockMl,
          variations: nextVars,
          updated_at: nowIso
        });
      }
    }
  }

  if (updates.length > 0) {
    await supaFetch('marketplace_listings?on_conflict=platform,ml_item_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(updates)
    });
  }
  return updates.length;
}

async function syncShopeeListingsStocks(tokenObj, allListings) {
  const shopeeRows = (allListings || []).filter((l) => l.platform === 'shopee' && l.ml_item_id);
  if (shopeeRows.length === 0) return 0;

  const shopId = Number(tokenObj.ml_user_id);
  const accessToken = tokenObj.access_token;
  const updates = [];
  const nowIso = new Date().toISOString();

  for (let i = 0; i < shopeeRows.length; i += 40) {
    const chunk = shopeeRows.slice(i, i + 40);
    const idListStr = chunk.map((r) => r.ml_item_id).join(',');
    try {
      const baseResp = await shopeeSignedFetch('/api/v2/product/get_item_base_info', {
        method: 'GET',
        token: accessToken,
        shopId,
        query: { item_id_list: idListStr }
      });
      const itemList = baseResp?.response?.item_list || [];
      for (const item of itemList) {
        const itemIdStr = String(item.item_id);
        const prev = chunk.find((r) => String(r.ml_item_id) === itemIdStr);
        if (!prev) continue;

        let nextVars = Array.isArray(prev.variations) ? [...prev.variations] : [];
        let nextStock = Number(
          item?.stock_info_v2?.summary_info?.total_available_stock ??
          item?.stock_info?.[0]?.current_stock ??
          prev.stock_ml ??
          0
        );

        if (item.has_model && nextVars.length > 0) {
          try {
            const modelResp = await shopeeSignedFetch('/api/v2/product/get_model_list', {
              method: 'GET',
              token: accessToken,
              shopId,
              query: { item_id: itemIdStr }
            });
            const models = modelResp?.response?.model || [];
            if (models.length > 0) {
              const mMap = new Map(models.map((m) => [String(m.model_id), m]));
              nextVars = nextVars.map((pv) => {
                const lm = mMap.get(String(pv.id || pv.model_id));
                if (!lm) return pv;
                const st = Number(
                  lm?.stock_info_v2?.summary_info?.total_available_stock ??
                  lm?.stock_info?.[0]?.current_stock ??
                  pv.stock ??
                  0
                );
                return { ...pv, stock: st, stock_ml: st };
              });
              nextStock = nextVars.reduce((acc, v) => acc + Number(v.stock ?? v.stock_ml ?? 0), 0);
            }
          } catch {
            // ignore single model error
          }
        }

        if (nextStock !== Number(prev.stock_ml) || JSON.stringify(nextVars) !== JSON.stringify(prev.variations)) {
          prev.stock_ml = nextStock;
          prev.variations = nextVars;
          prev.updated_at = nowIso;
          updates.push({
            ...prev,
            platform: prev.platform || 'shopee',
            stock_ml: nextStock,
            variations: nextVars,
            updated_at: nowIso
          });
        }
      }
    } catch {
      // ignore chunk error
    }
  }

  if (updates.length > 0) {
    await supaFetch('marketplace_listings?on_conflict=platform,ml_item_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(updates)
    });
  }
  return updates.length;
}

// ============================================================================
// RESTAURAÇÃO AUTOMÁTICA DOS PREÇOS ORIGINAIS (30% MARGEM) PÓS-BLACK FRIDAY
// ============================================================================

const BF_RESTORE_ML_ITEMS = [
  { ml_item_id: 'MLB6732508408', name: 'Porta Batom Preto', cadastro_price: 39.50, standard_30_promo: 25.22 },
  { ml_item_id: 'MLB7789081214', name: 'Porta Batom Vermelho', cadastro_price: 39.50, standard_30_promo: 25.22 },
  { ml_item_id: 'MLB7944045080', name: 'Porta Batom Branco', cadastro_price: 39.50, standard_30_promo: 25.22 },
  { ml_item_id: 'MLB7944020420', name: 'Porta Batom Rosa', cadastro_price: 39.50, standard_30_promo: 25.22 },
  { ml_item_id: 'MLB5574487999', name: 'Porta Batom Lilás', cadastro_price: 39.50, standard_30_promo: 22.92 },
  { ml_item_id: 'MLB7819713322', name: 'Kit 2 Anjos LED Branco', cadastro_price: 107.53, standard_30_promo: 68.24 },
  { ml_item_id: 'MLB7631321526', name: 'Kit 2 Anjos LED Bege', cadastro_price: 107.53, standard_30_promo: 68.24 },
  { ml_item_id: 'MLB7173617702', name: 'Chaveiro Jesus 1x', cadastro_price: 52.44, standard_30_promo: 33.28 },
  { ml_item_id: 'MLB6670964742', name: 'Kit 3x Chaveiro Jesus', cadastro_price: 66.07, standard_30_promo: 41.93 },
  { ml_item_id: 'MLB4896838819', name: 'Kit 5x Chaveiro Jesus', cadastro_price: 81.44, standard_30_promo: 51.68 },
  { ml_item_id: 'MLB5027077455', name: 'Kit Organizador Rosa', cadastro_price: 103.99, standard_30_promo: 65.99 },
  { ml_item_id: 'MLB5027078453', name: 'Kit Organizador Branco', cadastro_price: 103.99, standard_30_promo: 65.99 },
  { ml_item_id: 'MLB5291611721', name: 'Kit Decoração Natalina 3pçs', cadastro_price: 100.49, standard_30_promo: 63.77 }
];

const BF_RESTORE_SHOPEE_ITEMS = [
  {
    discount_id: 520691988508944,
    item_id: 58259430292,
    name: 'FT-16 Porta Batom c/ Espelho Coração',
    top_price: 36.60,
    top_promo: 23.06,
    models: [
      { model_id: 169420790597, standard_30_promo: 23.06 },
      { model_id: 169420790598, standard_30_promo: 23.06 },
      { model_id: 199197271113, standard_30_promo: 23.06 },
      { model_id: 209196667974, standard_30_promo: 23.06 },
      { model_id: 209196667975, standard_30_promo: 23.06 }
    ]
  },
  {
    discount_id: 520707650040074,
    item_id: 58218019640,
    name: 'FT-153 / 141 / 142 Anjos Decorativos Luminária LED',
    top_price: 51.76,
    top_promo: 32.60,
    models: [
      { model_id: 219628216353, standard_30_promo: 43.52 },
      { model_id: 219628216354, standard_30_promo: 64.12 },
      { model_id: 219628216355, standard_30_promo: 32.60 },
      { model_id: 219628216356, standard_30_promo: 32.60 },
      { model_id: 219628216357, standard_30_promo: 43.52 },
      { model_id: 219628216358, standard_30_promo: 64.12 }
    ]
  },
  {
    discount_id: 520692135313576,
    item_id: 58264089270,
    name: 'FT-25 / 43 / 95 Kits Chaveiro Jesus 1x, 3x, 5x',
    top_price: 23.67,
    top_promo: 13.49,
    models: [
      { model_id: 239446278482, standard_30_promo: 13.49 },
      { model_id: 239446278483, standard_30_promo: 29.90 },
      { model_id: 179418588329, standard_30_promo: 44.90 }
    ]
  },
  {
    discount_id: 520691766210807,
    item_id: 58215864725,
    name: 'FT-131 / 130 / 129 Kit Organização Mesa Escritório',
    top_price: 49.69,
    top_promo: 31.30,
    models: [
      { model_id: 139658188810, standard_30_promo: 31.30 },
      { model_id: 139658188811, standard_30_promo: 31.30 },
      { model_id: 139658188812, standard_30_promo: 51.91 },
      { model_id: 139658188813, standard_30_promo: 31.30 },
      { model_id: 139658188814, standard_30_promo: 51.91 },
      { model_id: 139841519284, standard_30_promo: 31.30 },
      { model_id: 139841519285, standard_30_promo: 29.57 },
      { model_id: 139841519286, standard_30_promo: 51.91 },
      { model_id: 139841519287, standard_30_promo: 29.57 },
      { model_id: 229449289257, standard_30_promo: 51.91 },
      { model_id: 229449289258, standard_30_promo: 51.91 },
      { model_id: 229449289259, standard_30_promo: 51.91 }
    ]
  },
  {
    discount_id: 520695272653043,
    item_id: 22795158244,
    name: 'FT-111 / 112 Kit Pombinhas do Espírito Santo (25 e 50 un)',
    top_price: 36.39,
    top_promo: 22.92,
    models: [
      { model_id: 109729862711, standard_30_promo: 16.97 },
      { model_id: 109729862712, standard_30_promo: 22.92 }
    ]
  },
  {
    discount_id: 522878441439283,
    item_id: 58218992080,
    name: 'FT-161 Kit Enfeites de Natal Decoração Mesa',
    top_price: 69.80,
    top_promo: 43.97,
    models: [
      { model_id: 209627356128, standard_30_promo: 29.80 },
      { model_id: 209627356129, standard_30_promo: 24.86 },
      { model_id: 209627356130, standard_30_promo: 25.57 },
      { model_id: 209627356131, standard_30_promo: 59.23 },
      { model_id: 209627356132, standard_30_promo: 48.57 },
      { model_id: 209627356133, standard_30_promo: 45.35 },
      { model_id: 209627356134, standard_30_promo: 43.97 }
    ]
  }
];

async function executeBlackFridayRestore(allListings = []) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const mlResults = [];
  const shopeeResults = [];
  const listingUpdates = [];
  const listingsById = new Map((allListings || []).map((l) => [String(l.ml_item_id), l]));

  // 1. Restaura Mercado Livre
  const mlToken = await getValidMlToken();
  if (mlToken?.access_token) {
    const mlHeaders = {
      Authorization: `Bearer ${mlToken.access_token}`,
      'Content-Type': 'application/json'
    };
    const brNow = getBrazilNow();
    const brEnd = new Date(brNow.getTime() + 14 * 24 * 60 * 60 * 1000);
    const startDate = `${brNow.toISOString().slice(0, 10)}T00:00:00`;
    const finishDate = `${brEnd.toISOString().slice(0, 10)}T23:59:59`;

    for (const item of BF_RESTORE_ML_ITEMS) {
      try {
        const prResp = await fetch(`${ML_API_BASE}/seller-promotions/items/${item.ml_item_id}?app_version=v2`, {
          headers: mlHeaders
        });
        const prData = await prResp.json().catch(() => []);
        const promos = Array.isArray(prData) ? prData : (prData?.results || []);

        const started = promos.filter((p) => p.status === 'started');
        for (const sp of started) {
          const qs = new URLSearchParams({ promotion_type: sp.type, app_version: 'v2' });
          if (sp.id && sp.id !== sp.type) qs.set('promotion_id', sp.id);
          const offerId = sp.ref_id || sp.offer_id || (Array.isArray(sp.offers) && sp.offers[0]?.id) || null;
          if (offerId) qs.set('offer_id', offerId);
          await fetch(`${ML_API_BASE}/seller-promotions/items/${item.ml_item_id}?${qs.toString()}`, {
            method: 'DELETE',
            headers: mlHeaders
          });
          await sleep(1600);
        }

        let applied = false;
        for (let attempt = 1; attempt <= 2 && !applied; attempt++) {
          const postResp = await fetch(`${ML_API_BASE}/seller-promotions/items/${item.ml_item_id}?app_version=v2`, {
            method: 'POST',
            headers: mlHeaders,
            body: JSON.stringify({
              promotion_type: 'PRICE_DISCOUNT',
              deal_price: item.standard_30_promo,
              start_date: startDate,
              finish_date: finishDate
            })
          });
          if (postResp.ok) {
            applied = true;
          } else {
            await sleep(1800);
          }
        }

        mlResults.push({ ml_item_id: item.ml_item_id, restored_to: item.standard_30_promo, ok: applied });
        const existingListing = listingsById.get(String(item.ml_item_id));
        if (existingListing) {
          listingUpdates.push({
            ...existingListing,
            price: item.cadastro_price,
            price_promo: item.standard_30_promo,
            updated_at: new Date().toISOString()
          });
        }
      } catch (err) {
        mlResults.push({ ml_item_id: item.ml_item_id, error: err?.message || String(err) });
      }
    }
  }

  // 2. Restaura Shopee
  const shopeeToken = await getValidShopeeToken();
  if (shopeeToken?.access_token) {
    const token = shopeeToken.access_token;
    const shopId = Number(shopeeToken.ml_user_id);

    for (const camp of BF_RESTORE_SHOPEE_ITEMS) {
      try {
        const modelListPayload = camp.models.map((m) => ({
          model_id: Number(m.model_id),
          model_promotion_price: Number(m.standard_30_promo)
        }));
        await shopeeSignedFetch('/api/v2/discount/update_discount_item', {
          method: 'POST',
          token,
          shopId,
          body: {
            discount_id: Number(camp.discount_id),
            item_list: [
              {
                item_id: Number(camp.item_id),
                purchase_limit: 0,
                model_list: modelListPayload
              }
            ]
          }
        });
        shopeeResults.push({ item_id: camp.item_id, discount_id: camp.discount_id, ok: true });

        const existingListing = listingsById.get(String(camp.item_id));
        if (existingListing) {
          const promoMap = new Map(camp.models.map((m) => [String(m.model_id), Number(m.standard_30_promo)]));
          const nextVars = Array.isArray(existingListing.variations)
            ? existingListing.variations.map((v) => {
                const vId = String(v.model_id || v.id);
                return promoMap.has(vId)
                  ? { ...v, price_promo: promoMap.get(vId) }
                  : v;
              })
            : existingListing.variations;

          listingUpdates.push({
            ...existingListing,
            price: camp.top_price,
            price_promo: camp.top_promo,
            variations: nextVars,
            updated_at: new Date().toISOString()
          });
        }
      } catch (err) {
        shopeeResults.push({ item_id: camp.item_id, error: err?.message || String(err) });
      }
    }
  }

  if (listingUpdates.length > 0) {
    await supaFetch('marketplace_listings?on_conflict=platform,ml_item_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(listingUpdates)
    });
  }

  return {
    restoredAt: new Date().toISOString(),
    mlResults,
    shopeeResults,
    listingsUpdated: listingUpdates.length
  };
}

// ============================================================================
// TRAVA ABSOLUTA DE 15% DE MARGEM MÍNIMA (NUNCA RENOVA PROMO ABAIXO DO PISO)
// ============================================================================

const HARD_MIN_MARGIN_PERC = 15;

function parseNumSafe(val) {
  if (val === undefined || val === null || val === '') return 0;
  const n = Number(String(val).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

function parseTimeHoursSafe(timeStr) {
  if (!timeStr) return 0;
  const parts = String(timeStr).split(':');
  const h = parseInt(parts[0] || '0', 10);
  const m = parseInt(parts[1] || '0', 10);
  return Number.isNaN(h) || Number.isNaN(m) ? 0 : h + m / 60;
}

function computeHardFloorPrice15(ftData, channelDefaults, overrideSettings, channel) {
  if (!ftData) return 0;
  const defaults = channelDefaults || {
    custoEmbalagem: 1.5,
    custoExtra: 0,
    custoEnvio: 0,
    custoEnvioPerc: 0,
    taxaFixaVenda: channel === 'shopee' ? 4 : 6,
    impostosNF: 0,
    taxaMLPerc: channel === 'shopee' ? 20 : 16.5
  };
  const merged = { ...ftData, ...defaults, ...(overrideSettings || {}) };
  const qtd = Math.max(1, parseNumSafe(merged.quantidade));
  const tHoras = parseTimeHoursSafe(merged.tempoImpressao);
  const custoMat = (parseNumSafe(merged.pesoGramas) / 1000) * parseNumSafe(merged.precoKgMaterial);
  const custoEn = tHoras * parseNumSafe(merged.custoKwh);
  const custoMaq = tHoras * parseNumSafe(merged.custoDepreciacao);
  const extrasAdic =
    parseNumSafe(merged.extraValor1) +
    parseNumSafe(merged.extraValor2) +
    parseNumSafe(merged.extraValor3);
  const custoFisicoUnit = (custoMat + custoEn + custoMaq) / qtd + extrasAdic;
  const custosExtras =
    parseNumSafe(merged.custoEnvio) +
    parseNumSafe(merged.custoEmbalagem) +
    parseNumSafe(merged.custoExtra);
  const custoFixoUnit = custoFisicoUnit + custosExtras + parseNumSafe(merged.taxaFixaVenda);
  const aliquotaPerc =
    parseNumSafe(merged.impostosNF) +
    parseNumSafe(merged.taxaMLPerc) +
    parseNumSafe(merged.custoEnvioPerc);
  const denom = 1 - (aliquotaPerc + HARD_MIN_MARGIN_PERC) / 100;
  return denom > 0.05 ? Number((custoFixoUnit / denom).toFixed(2)) : 0;
}

// ============================================================================
// AUTO-RENOVAÇÃO AUTOMÁTICA DE PROMOÇÕES (SHOPEE + MERCADO LIVRE)
// ============================================================================

async function autoRenewShopeePromos(tokenObj, guardCtx = {}) {
  const token = tokenObj.access_token;
  const shopId = Number(tokenObj.ml_user_id);
  const nowSec = Math.floor(Date.now() / 1000);
  const ONE_DAY = 24 * 60 * 60;
  const SIXTY_DAYS = 60 * ONE_DAY;

  const [ongoingResp, upcomingResp] = await Promise.all([
    shopeeSignedFetch('/api/v2/discount/get_discount_list', {
      method: 'GET',
      token,
      shopId,
      query: { discount_status: 'ongoing', page_no: 1, page_size: 50 }
    }),
    shopeeSignedFetch('/api/v2/discount/get_discount_list', {
      method: 'GET',
      token,
      shopId,
      query: { discount_status: 'upcoming', page_no: 1, page_size: 50 }
    })
  ]);

  const ongoing = ongoingResp?.response?.discount_list || [];
  const upcoming = upcomingResp?.response?.discount_list || [];

  // Se já existe uma campanha futura (upcoming) agendada, não duplica
  if (upcoming.length > 0) {
    return { checked: true, renewed: false, reason: 'upcoming_already_scheduled' };
  }

  // Verifica se há campanhas ativas a menos de 24h de expirar
  const expiringSoon = ongoing.filter(
    (d) => Number(d.end_time || 0) > nowSec && Number(d.end_time) - nowSec <= ONE_DAY
  );

  let sourceDiscounts = expiringSoon;
  let nextStartSec = 0;

  if (expiringSoon.length > 0) {
    const maxEnd = Math.max(...expiringSoon.map((d) => Number(d.end_time || nowSec)));
    nextStartSec = maxEnd + 60; // inicia 1 minuto após o fim da atual (zero janela sem promo!)
  } else if (ongoing.length === 0) {
    // Nenhuma campanha ativa no momento — busca campanhas expiradas nos últimos 7 dias para reativar
    const expiredResp = await shopeeSignedFetch('/api/v2/discount/get_discount_list', {
      method: 'GET',
      token,
      shopId,
      query: { discount_status: 'expired', page_no: 1, page_size: 30 }
    });
    const expired = expiredResp?.response?.discount_list || [];
    sourceDiscounts = expired.filter(
      (d) => Number(d.end_time || 0) >= nowSec - 7 * ONE_DAY
    );
    nextStartSec = nowSec + 120;
  } else {
    return { checked: true, renewed: false, activeCount: ongoing.length };
  }

  if (sourceDiscounts.length === 0) {
    return { checked: true, renewed: false, reason: 'no_source_discounts' };
  }

  // Coleta todos os itens e preços promocionais das campanhas a renovar
  const itemsById = new Map();
  for (const src of sourceDiscounts) {
    try {
      const dd = await shopeeSignedFetch('/api/v2/discount/get_discount', {
        method: 'GET',
        token,
        shopId,
        query: { discount_id: src.discount_id, page_no: 1, page_size: 100 }
      });
      const list = dd?.response?.item_list || [];
      for (const it of list) {
        if (!it?.item_id) continue;
        itemsById.set(Number(it.item_id), it);
      }
    } catch {
      // ignora erro de campanha individual
    }
  }

  if (itemsById.size === 0) {
    return { checked: true, renewed: false, reason: 'no_items_in_source' };
  }

  const startIso = new Date(nextStartSec * 1000).toISOString().slice(0, 10);
  const created = await shopeeSignedFetch('/api/v2/discount/add_discount', {
    method: 'POST',
    token,
    shopId,
    body: {
      discount_name: `Auto-Renovação AM3D ${startIso}`,
      start_time: nextStartSec,
      end_time: nextStartSec + SIXTY_DAYS
    }
  });
  const newDiscountId = created?.response?.discount_id;
  if (!newDiscountId) {
    return { checked: true, renewed: false, reason: 'failed_create_discount' };
  }

  let addedItems = 0;
  let failedItems = 0;
  const skippedBelowMinMargin = [];
  const { shopeeListingsById, ftsDataMap, shopeeOverridesByFt, channelDefaultsByCh } = guardCtx;
  const shopeeDef = channelDefaultsByCh?.get?.('shopee') || null;

  const getFloorForShopeeTarget = (itemId, modelId = null) => {
    const listing = shopeeListingsById?.get?.(String(itemId));
    if (!listing) return 0;
    let ftKey = null;
    if (modelId && Array.isArray(listing.variations)) {
      const v = listing.variations.find((vr) => String(vr.model_id || vr.id) === String(modelId));
      if (v?.ft_id) ftKey = String(v.ft_id).split('__var__')[0];
    }
    if (!ftKey && listing.ft_id) ftKey = String(listing.ft_id).split('__var__')[0];
    if (!ftKey || ftKey === '__IGNORED__') return 0;
    const ftData = ftsDataMap?.get?.(ftKey);
    const ov = shopeeOverridesByFt?.get?.(ftKey)?.settings || null;
    return computeHardFloorPrice15(ftData, shopeeDef, ov, 'shopee');
  };

  for (const it of itemsById.values()) {
    try {
      const hasModels = Array.isArray(it.model_list) && it.model_list.length > 0;
      const itemPayload = hasModels
        ? {
            item_id: Number(it.item_id),
            purchase_limit: Number(it.purchase_limit || 0),
            model_list: it.model_list
              .filter((m) => {
                const p = Number(m.model_promotion_price || 0);
                if (p <= 0) return false;
                const floor15 = getFloorForShopeeTarget(it.item_id, m.model_id);
                if (floor15 > 0 && p < floor15 - 0.05) {
                  skippedBelowMinMargin.push({ item_id: it.item_id, model_id: m.model_id, promo: p, floor15 });
                  return false;
                }
                return true;
              })
              .map((m) => ({
                model_id: Number(m.model_id),
                model_promotion_price: Number(m.model_promotion_price)
              }))
          }
        : {
            item_id: Number(it.item_id),
            purchase_limit: Number(it.purchase_limit || 0),
            item_promotion_price: Number(it.item_promotion_price)
          };

      if (hasModels && (!itemPayload.model_list || itemPayload.model_list.length === 0)) continue;
      if (!hasModels) {
        const p = Number(itemPayload.item_promotion_price || 0);
        if (!(p > 0)) continue;
        const floor15 = getFloorForShopeeTarget(it.item_id, null);
        if (floor15 > 0 && p < floor15 - 0.05) {
          skippedBelowMinMargin.push({ item_id: it.item_id, promo: p, floor15 });
          continue;
        }
      }

      await shopeeSignedFetch('/api/v2/discount/add_discount_item', {
        method: 'POST',
        token,
        shopId,
        body: {
          discount_id: Number(newDiscountId),
          item_list: [itemPayload]
        }
      });
      addedItems++;
    } catch {
      failedItems++;
    }
  }

  return {
    checked: true,
    renewed: true,
    newDiscountId,
    startAt: new Date(nextStartSec * 1000).toISOString(),
    addedItems,
    failedItems,
    skippedBelowMinMargin
  };
}

// ============================================================================
// AUTO-IMPULSIONAR SHOPEE (5 PRODUTOS A CADA 4 HORAS — RODÍZIO + FAVORITOS)
// ============================================================================

async function autoBoostShopeeItems(tokenObj, allListings = [], { forceManual = false, ftsDataMap = null } = {}) {
  const token = tokenObj.access_token;
  const shopId = Number(tokenObj.ml_user_id);

  // 1. Carrega configuração salva (ou usa padrão ativo em rodízio total)
  let savedConfig = {
    enabled: true,
    mode: 'rotate_all', // 'rotate_all' | 'favorites_only'
    favoriteItemIds: [],
    cursor: 0,
    lastBoostAt: null,
    lastBoostedIds: []
  };
  try {
    const cfgObj = await supaFetch('rpc/sync_get_shopee_boost_config', {
      method: 'POST',
      body: '{}'
    });
    if (cfgObj && typeof cfgObj === 'object' && Object.keys(cfgObj).length > 0) {
      savedConfig = { ...savedConfig, ...cfgObj };
    }
  } catch {
    // fallback se RPC falhar
    try {
      const cfgRows = await supaFetch('ecommerce_channel_defaults?channel_id=eq.shopee_auto_boost&limit=1');
      if (Array.isArray(cfgRows) && cfgRows[0]?.settings) {
        savedConfig = { ...savedConfig, ...cfgRows[0].settings };
      }
    } catch {
      // usa default se ainda não existir
    }
  }

  // 2. Consulta slots atualmente impulsionados na Shopee
  const boostedResp = await shopeeSignedFetch('/api/v2/product/get_boosted_list', {
    method: 'GET',
    token,
    shopId
  });
  const activeBoosted = Array.isArray(boostedResp?.response?.item_list)
    ? boostedResp.response.item_list
    : [];
  const activeIdsSet = new Set(activeBoosted.map((it) => String(it.item_id)));
  const freeSlots = Math.max(0, 5 - activeBoosted.length);

  if (!savedConfig.enabled && !forceManual) {
    return {
      enabled: false,
      boostedNow: [],
      activeBoosted,
      freeSlots,
      reason: 'disabled_by_user'
    };
  }

  if (freeSlots === 0) {
    return {
      enabled: savedConfig.enabled,
      boostedNow: [],
      activeBoosted,
      freeSlots: 0,
      reason: 'all_5_slots_active'
    };
  }

  // 3. Filtra anúncios ativos da Shopee com estoque disponível > 0
  const getListingStock = (l) => {
    if (Array.isArray(l.variations) && l.variations.length > 0) {
      return l.variations.reduce((acc, v) => acc + Number(v.stock_ml ?? v.stock ?? 0), 0);
    }
    return Number(l.stock_ml ?? 0);
  };

  // Ignora itens marcados na Geladeira (sazonais fora de época) para não gastar os 5 impulsos grátis!
  const isListingInGeladeira = (l) => {
    if (!ftsDataMap || ftsDataMap.size === 0) return false;
    const baseFt = String(l.ft_id || '').split('__var__')[0].trim();
    if (baseFt && ftsDataMap.get(baseFt)?.geladeira?.ativo) return true;
    if (Array.isArray(l.variations) && l.variations.length > 0) {
      const varFts = l.variations
        .map((v) => String(v.ft_id || '').split('__var__')[0].trim())
        .filter(Boolean);
      if (varFts.length > 0 && varFts.every((fid) => Boolean(ftsDataMap.get(fid)?.geladeira?.ativo))) {
        return true;
      }
    }
    return false;
  };

  const eligibleAll = (allListings || [])
    .filter(
      (l) =>
        l.platform === 'shopee' &&
        l.status === 'active' &&
        l.ml_item_id &&
        getListingStock(l) > 0 &&
        !isListingInGeladeira(l)
    )
    .sort((a, b) => String(a.ml_item_id).localeCompare(String(b.ml_item_id), undefined, { numeric: true }));

  if (eligibleAll.length === 0) {
    return {
      enabled: savedConfig.enabled,
      boostedNow: [],
      activeBoosted,
      freeSlots,
      reason: 'no_eligible_active_items_with_stock'
    };
  }

  const favSet = new Set((savedConfig.favoriteItemIds || []).map((id) => String(id)));
  let pool = eligibleAll;
  if (savedConfig.mode === 'favorites_only' && favSet.size > 0) {
    const favPool = eligibleAll.filter((l) => favSet.has(String(l.ml_item_id)));
    if (favPool.length > 0) pool = favPool;
  } else if (favSet.size > 0) {
    // Em rodízio total, se o usuário marcou favoritos, eles ficam na frente da fila circular mas toda a loja gira
    const favs = eligibleAll.filter((l) => favSet.has(String(l.ml_item_id)));
    const rest = eligibleAll.filter((l) => !favSet.has(String(l.ml_item_id)));
    pool = [...favs, ...rest];
  }

  const poolSize = pool.length;
  const startCursor = ((Number(savedConfig.cursor || 0) % poolSize) + poolSize) % poolSize;
  const chosenIds = [];
  let nextCursor = startCursor;

  for (let step = 0; step < poolSize && chosenIds.length < freeSlots; step++) {
    const idx = (startCursor + step) % poolSize;
    const candidateId = String(pool[idx].ml_item_id);
    nextCursor = (idx + 1) % poolSize;
    if (!activeIdsSet.has(candidateId)) {
      chosenIds.push(Number(candidateId));
    }
  }

  if (chosenIds.length === 0) {
    return {
      enabled: savedConfig.enabled,
      boostedNow: [],
      activeBoosted,
      freeSlots,
      reason: 'no_non_boosted_candidates'
    };
  }

  // 4. Dispara POST /api/v2/product/boost_item na Shopee
  const boostRes = await shopeeSignedFetch('/api/v2/product/boost_item', {
    method: 'POST',
    token,
    shopId,
    body: {
      item_id_list: chosenIds
    }
  });

  const successList = boostRes?.response?.success_list?.item_id_list || [];
  const failureList = boostRes?.response?.failure_list || [];

  // 5. Atualiza o cursor e histórico no Supabase
  const nextSettings = {
    ...savedConfig,
    cursor: nextCursor,
    lastBoostAt: new Date().toISOString(),
    lastBoostedIds: successList.length > 0 ? successList.map(String) : chosenIds.map(String)
  };

  let saveConfigError = null;
  try {
    await supaFetch('rpc/sync_save_shopee_boost_config', {
      method: 'POST',
      body: JSON.stringify({ p_settings: nextSettings })
    });
  } catch (err) {
    saveConfigError = err?.message || String(err);
  }

  // Reconsulta a lista impulsionada atualizada para retornar o cooldown exato
  let refreshedBoosted = activeBoosted;
  try {
    const afterResp = await shopeeSignedFetch('/api/v2/product/get_boosted_list', {
      method: 'GET',
      token,
      shopId
    });
    if (Array.isArray(afterResp?.response?.item_list)) {
      refreshedBoosted = afterResp.response.item_list;
    }
  } catch {
    // mantém lista anterior
  }

  return {
    enabled: nextSettings.enabled,
    mode: nextSettings.mode,
    boostedNow: successList,
    failedList: failureList,
    activeBoosted: refreshedBoosted,
    cursor: nextCursor,
    poolSize,
    ...(saveConfigError ? { saveConfigError } : {})
  };
}

async function autoRenewMlPromos(mlToken, allListings = [], guardCtx = {}) {
  // Roda a checagem de expiração do ML apenas 1x por dia (às 03h BRT) para manter o cron horário leve
  const brNow = getBrazilNow();
  if (brNow.getUTCHours() !== 3) {
    return { checked: false, reason: 'scheduled_daily_03h' };
  }

  // Varre TODOS os anúncios ativos do ML (não só os que já têm price_promo salvo no banco!)
  const mlRows = (allListings || []).filter(
    (l) => l.platform === 'ml' && (!l.status || l.status === 'active') && l.ml_item_id
  );
  if (mlRows.length === 0) return { checked: true, renewed: 0 };

  const headers = {
    Authorization: `Bearer ${mlToken.access_token}`,
    'Content-Type': 'application/json'
  };
  const nowMs = Date.now();
  const TWO_DAYS_MS = 48 * 60 * 60 * 1000;
  const brEnd = new Date(brNow.getTime() + 14 * 24 * 60 * 60 * 1000);
  const startDate = `${brNow.toISOString().slice(0, 10)}T00:00:00`;
  const finishDate = `${brEnd.toISOString().slice(0, 10)}T23:59:59`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { ftsDataMap, mlOverridesByFt, channelDefaultsByCh } = guardCtx;
  const mlDef = channelDefaultsByCh?.get?.('ml') || null;
  const skippedBelowMinMargin = [];

  const getFloorForMlRow = (row) => {
    const ftKey = row.ft_id ? String(row.ft_id).split('__var__')[0] : null;
    if (!ftKey || ftKey === '__IGNORED__') return 0;
    const ftData = ftsDataMap?.get?.(ftKey);
    const ov = mlOverridesByFt?.get?.(ftKey)?.settings || null;
    return computeHardFloorPrice15(ftData, mlDef, ov, 'ml');
  };

  let renewed = 0;
  for (const row of mlRows) {
    try {
      const floor15 = getFloorForMlRow(row);
      const prResp = await fetch(
        `${ML_API_BASE}/seller-promotions/items/${encodeURIComponent(row.ml_item_id)}?app_version=v2`,
        { headers }
      );
      if (!prResp.ok) continue;
      const prData = await prResp.json().catch(() => []);
      const promos = Array.isArray(prData) ? prData : (prData?.results || []);

      const activePd = promos.find((p) => p.type === 'PRICE_DISCOUNT' && p.status === 'started');
      const candPd = promos.find((p) => p.type === 'PRICE_DISCOUNT' && p.status === 'candidate');
      const hasOtherActive = promos.some((p) => p.status === 'started' && p.type !== 'PRICE_DISCOUNT');

      // Caso A: PRICE_DISCOUNT ativa mas vence em menos de 48h -> renova por +14 dias no mesmo preço (bloqueado se abaixo de 15%)
      if (activePd && activePd.finish_date) {
        const finMs = new Date(activePd.finish_date).getTime();
        if (finMs > 0 && finMs - nowMs <= TWO_DAYS_MS) {
          const keepPrice = Number(activePd.price || row.price_promo);
          if (floor15 > 0 && keepPrice < floor15 - 0.05) {
            skippedBelowMinMargin.push({ ml_item_id: row.ml_item_id, promo: keepPrice, floor15 });
            continue;
          }
          await fetch(
            `${ML_API_BASE}/seller-promotions/items/${encodeURIComponent(row.ml_item_id)}?promotion_type=PRICE_DISCOUNT&app_version=v2`,
            { method: 'DELETE', headers }
          );
          await sleep(1800);
          const rePost = await fetch(
            `${ML_API_BASE}/seller-promotions/items/${encodeURIComponent(row.ml_item_id)}?app_version=v2`,
            {
              method: 'POST',
              headers,
              body: JSON.stringify({
                promotion_type: 'PRICE_DISCOUNT',
                deal_price: keepPrice,
                start_date: startDate,
                finish_date: finishDate
              })
            }
          );
          if (rePost.ok) renewed++;
        }
      } else if (!activePd && !hasOtherActive && candPd && Number(row.price_promo) > 0) {
        // Caso B: Estava em promoção no sistema mas expirou (virou candidate) -> reativa no mesmo preço (bloqueado se abaixo de 15%)
        const target = Number(row.price_promo);
        if (floor15 > 0 && target < floor15 - 0.05) {
          skippedBelowMinMargin.push({ ml_item_id: row.ml_item_id, promo: target, floor15 });
          continue;
        }
        const maxAllowed = Number(candPd.max_discounted_price || 0);
        if (maxAllowed === 0 || target <= maxAllowed + 0.01) {
          const rePost = await fetch(
            `${ML_API_BASE}/seller-promotions/items/${encodeURIComponent(row.ml_item_id)}?app_version=v2`,
            {
              method: 'POST',
              headers,
              body: JSON.stringify({
                promotion_type: 'PRICE_DISCOUNT',
                deal_price: target,
                start_date: startDate,
                finish_date: finishDate
              })
            }
          );
          if (rePost.ok) renewed++;
        }
      }
    } catch {
      // ignora erro individual
    }
  }
  return { checked: true, renewed, skippedBelowMinMargin };
}

// ============================================================================
// PILOTO AUTOMÁTICO DE PREÇOS, PROMOÇÕES & ALERTAS MANUAIS (ML + SHOPEE)
// ============================================================================

const DEFAULT_AUTOPILOT_CONFIG = {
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
  excludedItems: []
};

function computeChannelPriceMetrics(ftData, channelDefaults, overrideSettings, channel, currentPrice, minMarginPerc, healthyMarginPerc) {
  if (!ftData) return null;
  const safeMin = Math.max(HARD_MIN_MARGIN_PERC, parseNumSafe(minMarginPerc || HARD_MIN_MARGIN_PERC));
  const safeHealthy = Math.max(safeMin, parseNumSafe(healthyMarginPerc || 30));
  const defaults = channelDefaults || {
    custoEmbalagem: 1.5,
    custoExtra: 0,
    custoEnvio: 0,
    custoEnvioPerc: 0,
    taxaFixaVenda: channel === 'shopee' ? 4 : 6,
    impostosNF: 0,
    taxaMLPerc: channel === 'shopee' ? 20 : 16.5
  };
  const merged = { ...ftData, ...defaults, ...(overrideSettings || {}) };
  const qtd = Math.max(1, parseNumSafe(merged.quantidade));
  const tHoras = parseTimeHoursSafe(merged.tempoImpressao);
  const custoMat = (parseNumSafe(merged.pesoGramas) / 1000) * parseNumSafe(merged.precoKgMaterial);
  const custoEn = tHoras * parseNumSafe(merged.custoKwh);
  const custoMaq = tHoras * parseNumSafe(merged.custoDepreciacao);
  const extrasAdic =
    parseNumSafe(merged.extraValor1) +
    parseNumSafe(merged.extraValor2) +
    parseNumSafe(merged.extraValor3);
  const custoFisicoUnit = (custoMat + custoEn + custoMaq) / qtd + extrasAdic;
  const custosExtras =
    parseNumSafe(merged.custoEnvio) +
    parseNumSafe(merged.custoEmbalagem) +
    parseNumSafe(merged.custoExtra);
  const custoFixoUnit = custoFisicoUnit + custosExtras + parseNumSafe(merged.taxaFixaVenda);
  const aliquotaPerc =
    parseNumSafe(merged.impostosNF) +
    parseNumSafe(merged.taxaMLPerc) +
    parseNumSafe(merged.custoEnvioPerc);

  const denomFloor = 1 - (aliquotaPerc + safeMin) / 100;
  const denomHealthy = 1 - (aliquotaPerc + safeHealthy) / 100;
  const precoPiso = denomFloor > 0.05 ? Number((custoFixoUnit / denomFloor).toFixed(2)) : 0;
  const precoSaudavel = denomHealthy > 0.05 ? Number((custoFixoUnit / denomHealthy).toFixed(2)) : precoPiso;

  const p = parseNumSafe(currentPrice);
  const lucro = p > 0 ? p - custoFixoUnit - p * (aliquotaPerc / 100) : 0;
  const marginPerc = p > 0 ? Number(((lucro / p) * 100).toFixed(1)) : 0;
  return { precoPiso, precoSaudavel, marginPerc, lucro, custoFixoUnit, aliquotaPerc };
}

function getFtStockTotalServer(ftData) {
  if (!ftData) return 0;
  const vars = Array.isArray(ftData.variacoesEstoque) ? ftData.variacoesEstoque : [];
  if (vars.length > 0) {
    return vars.reduce((acc, v) => acc + Number(v.estoqueCasa || 0) + Number(v.estoqueGalpao || 0), 0);
  }
  if (ftData.estoqueCasa !== undefined || ftData.estoqueGalpao !== undefined) {
    return Number(ftData.estoqueCasa || 0) + Number(ftData.estoqueGalpao || 0);
  }
  return Number(ftData.estoque || 0);
}

async function runAutopilotCycle({
  forceManual = false,
  forceSimulate = false,
  skipHourCheck = false,
  userAuthHeader = null,
  mlToken = null,
  shopeeToken = null,
  allListings = [],
  ftsDataMap = new Map(),
  mlOverridesByFt = new Map(),
  shopeeOverridesByFt = new Map(),
  channelDefaultsByCh = new Map()
} = {}) {
  const savedStore = channelDefaultsByCh.get('ads_ia_autopilot') || {};
  const cfg = {
    ...DEFAULT_AUTOPILOT_CONFIG,
    ...(savedStore.config || {}),
    channels: {
      ...DEFAULT_AUTOPILOT_CONFIG.channels,
      ...(savedStore.config?.channels || {})
    }
  };
  cfg.minMarginPerc = Math.max(HARD_MIN_MARGIN_PERC, parseNumSafe(cfg.minMarginPerc || 15));
  cfg.targetHealthyMarginPerc = Math.max(cfg.minMarginPerc, parseNumSafe(cfg.targetHealthyMarginPerc || 30));

  const effectiveMode = forceSimulate ? 'simulation' : cfg.mode;
  if (!forceManual && effectiveMode === 'off') {
    return { ran: false, reason: 'autopilot_off' };
  }
  if (!forceManual && !skipHourCheck) {
    // No cron automático horário, roda 1x por dia às 04h BRT
    const brNow = getBrazilNow();
    if (brNow.getUTCHours() !== 4) {
      return { ran: false, reason: 'scheduled_daily_04h' };
    }
  }
  if (!forceManual && savedStore.lastRunAt) {
    const lastRunMs = new Date(savedStore.lastRunAt).getTime();
    if (Number.isFinite(lastRunMs) && Date.now() - lastRunMs < 12 * 60 * 60 * 1000) {
      return { ran: false, reason: 'already_ran_recently', lastRunAt: savedStore.lastRunAt };
    }
  }
  if (effectiveMode === 'off') {
    return { ran: false, reason: 'autopilot_off' };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cooldownMs = Math.max(1, Number(cfg.cooldownDays || 5)) * 24 * 60 * 60 * 1000;
  const rawMaxItems = Number(cfg.maxItemsPerCycle ?? 0);
  // 0 = sem limite (avalia todos os itens necessários); em modo simulação também libera todos
  const maxItems = effectiveMode === 'simulation' || rawMaxItems <= 0 ? 9999 : Math.min(200, rawMaxItems);
  const loopDeadlineMs = nowMs + 45 * 1000; // proteção contra timeout da Vercel no modo automático real
  const maxChangeRatio = Math.max(1, Math.min(25, parseNumSafe(cfg.maxChangePerc || 5))) / 100;
  const stepDownRatio = Math.min(maxChangeRatio, Math.max(0.5, parseNumSafe(cfg.stepDownPerc || 3)) / 100);
  const stepUpRatio = Math.min(maxChangeRatio, Math.max(0.5, parseNumSafe(cfg.stepUpPerc || 3)) / 100);
  const excludedSet = new Set((Array.isArray(cfg.excludedItems) ? cfg.excludedItems : []).map((x) => String(x).trim().toUpperCase()));

  // Busca pedidos pagos dos últimos 45 dias para saber giro/dias sem venda por anúncio e FT
  const recentOrders = await supaFetch('marketplace_orders_synced?status=eq.paid&order=order_date.desc&limit=600').catch(() => []);
  const lastSaleByKey = new Map();
  const sales15dByKey = new Map();
  const cutoff15dMs = nowMs - 15 * 24 * 60 * 60 * 1000;
  (recentOrders || []).forEach((o) => {
    const dtMs = new Date(o.order_date || o.synced_at || 0).getTime();
    if (!dtMs) return;
    const keys = [];
    if (o.ml_item_id) keys.push(`${o.platform}__id__${o.ml_item_id}`);
    const baseFt = String(o.ft_id || '').split('__var__')[0];
    if (baseFt) keys.push(`${o.platform}__ft__${baseFt}`);
    keys.forEach((k) => {
      if (!lastSaleByKey.has(k) || dtMs > lastSaleByKey.get(k)) lastSaleByKey.set(k, dtMs);
      if (dtMs >= cutoff15dMs) {
        sales15dByKey.set(k, (sales15dByKey.get(k) || 0) + Number(o.quantity || 1));
      }
    });
  });

  const lastActionByItem = { ...(savedStore.lastActionByItem || {}) };
  const prevHistory = Array.isArray(savedStore.history) ? savedStore.history : [];
  const prevManualTasks = Array.isArray(savedStore.manualTasks) ? savedStore.manualTasks : [];
  const doneTaskIds = new Set(prevManualTasks.filter((t) => t.done).map((t) => t.id));

  const newActions = [];
  const nextManualTasks = [];
  const addManualTask = (task) => {
    const id = task.id;
    if (nextManualTasks.some((t) => t.id === id)) return;
    nextManualTasks.push({
      ...task,
      createdAt: task.createdAt || nowIso,
      done: doneTaskIds.has(id)
    });
  };

  // 1. Varredura de Product Ads ML (30d) para gerar tarefas manuais de "Pausar Ads"
  if (cfg.channels.ml && mlToken?.access_token) {
    try {
      const mlHeaders = { Authorization: `Bearer ${mlToken.access_token}` };
      const advResp = await fetch(`${ML_API_BASE}/advertising/advertisers?product_id=PADS`, {
        headers: { ...mlHeaders, 'api-version': '1' }
      });
      const advData = advResp.ok ? await advResp.json().catch(() => ({})) : {};
      const advertisers = Array.isArray(advData?.advertisers) ? advData.advertisers : [];
      const adv = advertisers.find((a) => a.site_id === 'MLB') || advertisers[0];
      if (adv?.advertiser_id) {
        const today = new Date();
        const from30 = new Date(today);
        from30.setDate(today.getDate() - 29);
        const ymd = (d) => d.toISOString().slice(0, 10);
        const adsResp = await fetch(
          `${ML_API_BASE}/advertising/MLB/advertisers/${encodeURIComponent(adv.advertiser_id)}/product_ads/ads/search?date_from=${ymd(from30)}&date_to=${ymd(today)}&metrics=clicks,cost,acos,total_amount,units_quantity&limit=100`,
          { headers: { ...mlHeaders, 'api-version': '2' } }
        );
        if (adsResp.ok) {
          const adsJson = await adsResp.json().catch(() => ({}));
          const results = Array.isArray(adsJson?.results) ? adsJson.results : [];
          const minSpendAlert = parseNumSafe(cfg.adsAlertMinSpend || 15);
          const maxAcosAlert = parseNumSafe(cfg.adsAlertMaxAcos || 20);
          results.forEach((ad) => {
            if (ad.status !== 'active') return;
            const m = ad.metrics || ad || {};
            const cost = Number(m.cost || 0);
            const units = Number(m.units_quantity || 0);
            const acos = Number(m.acos || 0);
            const listing = allListings.find((l) => String(l.ml_item_id) === String(ad.item_id));
            const ftId = listing?.ft_id ? String(listing.ft_id).split('__var__')[0] : '';
            const title = listing?.title || ad.title || ad.item_id;
            if (cost >= minSpendAlert && units === 0) {
              addManualTask({
                id: `ml_ads_bleed_${ad.item_id}`,
                channel: 'ml',
                ftId,
                mlItemId: ad.item_id,
                title,
                type: 'pause_ads',
                severity: 'high',
                description: `Ads ATIVO gastou R$ ${cost.toFixed(2)} em 30d (${m.clicks || 0} cliques) com 0 vendas. Pausar no Painel ML Ads.`,
                actionUrl: 'https://www.mercadolivre.com.br/publicidade/product-ads'
              });
            } else if (cost >= minSpendAlert && acos > maxAcosAlert) {
              addManualTask({
                id: `ml_ads_acos_${ad.item_id}`,
                channel: 'ml',
                ftId,
                mlItemId: ad.item_id,
                title,
                type: 'review_ads',
                severity: 'medium',
                description: `Ads ATIVO com ACOS alto de ${acos.toFixed(1)}% (gasto R$ ${cost.toFixed(2)} em 30d). Revisar ou reduzir ACOS alvo no ML Ads.`,
                actionUrl: 'https://www.mercadolivre.com.br/publicidade/product-ads'
              });
            }
          });
        }
      }
    } catch {
      // silencioso
    }
  }

  // 2. Avalia anúncios ativos (ML + Shopee) com cota independente por canal (até maxItems por canal)
  const actionsByChannel = { ml: 0, shopee: 0 };
  let activeShopeeDiscountId = null;

  if (effectiveMode === 'auto' && cfg.channels.shopee && shopeeToken?.access_token) {
    try {
      const dl = await shopeeSignedFetch('/api/v2/discount/get_discount_list', {
        method: 'GET',
        token: shopeeToken.access_token,
        shopId: Number(shopeeToken.ml_user_id),
        query: { discount_status: 'ongoing', page_no: 1, page_size: 20 }
      });
      activeShopeeDiscountId = dl?.response?.discount_list?.[0]?.discount_id || null;
    } catch {
      // ignora
    }
  }

  const activeListings = (allListings || []).filter(
    (l) => l && (!l.status || l.status === 'active') && l.ml_item_id
  );

  // 2.1. Consulta preços E promoções AO VIVO do Mercado Livre em paralelo!
  // IMPORTANTE: Em contas User Products, GET /items/{id} devolve price cheio e original_price=null mesmo com PRICE_DISCOUNT ativa!
  // Por isso consultamos /seller-promotions/items/{id}?app_version=v2 junto para ler o preço promocional REAL e nunca zerar price_promo no banco!
  const liveMlItemMap = new Map();
  const liveMlPromosMap = new Map();
  if (cfg.channels.ml && mlToken?.access_token) {
    const mlIds = Array.from(
      new Set(
        activeListings
          .filter((l) => l.platform !== 'shopee' && l.ml_item_id && /^MLB/i.test(String(l.ml_item_id)))
          .map((l) => String(l.ml_item_id))
      )
    );
    const mlHeadersLive = { Authorization: `Bearer ${mlToken.access_token}` };
    const chunkSize = 8;
    for (let i = 0; i < mlIds.length; i += chunkSize) {
      const batch = mlIds.slice(i, i + chunkSize);
      await Promise.all(
        batch.map(async (itemId) => {
          try {
            const [itemResp, promoResp] = await Promise.all([
              fetch(
                `${ML_API_BASE}/items/${encodeURIComponent(itemId)}?attributes=id,price,original_price,base_price,status,available_quantity`,
                { headers: mlHeadersLive }
              ),
              fetch(
                `${ML_API_BASE}/seller-promotions/items/${encodeURIComponent(itemId)}?app_version=v2`,
                { headers: mlHeadersLive }
              )
            ]);
            if (itemResp.ok) {
              const body = await itemResp.json().catch(() => null);
              if (body?.id) {
                liveMlItemMap.set(String(body.id), body);
              }
            }
            if (promoResp.ok) {
              const prBody = await promoResp.json().catch(() => []);
              const list = Array.isArray(prBody) ? prBody : (prBody?.results || []);
              liveMlPromosMap.set(String(itemId), list);
            }
          } catch {
            // ignora erro pontual de rede
          }
        })
      );
    }
  }

  // Helper: sincroniza preço atualizado em marketplace_listings imediatamente para manter tela e robô sempre alinhados
  const syncListingPriceInDb = async (platform, itemId, patchFields) => {
    try {
      await supaFetch(
        `marketplace_listings?platform=eq.${encodeURIComponent(platform)}&ml_item_id=eq.${encodeURIComponent(String(itemId))}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ ...patchFields, updated_at: nowIso })
        }
      );
    } catch {
      // silencioso
    }
  };

  // 2.2. Expande anúncios em alvos de avaliação:
  // - Shopee com variações (ex: 25 peças FT-111 vs 50 peças FT-112): avalia CADA variação pela sua própria FT e custo!
  // - ML e Shopee simples: 1 alvo por anúncio (no ML, se houver variações com FTs diferentes, usa a FT de maior piso!)
  const evalTargets = [];
  for (const listing of activeListings) {
    const ch = listing.platform === 'shopee' ? 'shopee' : 'ml';
    if (!cfg.channels[ch]) continue;
    const vars = Array.isArray(listing.variations) ? listing.variations : [];

    if (ch === 'shopee' && vars.length > 0) {
      vars.forEach((v) => {
        const varFtId = String(v.ft_id || listing.ft_id || '').split('__var__')[0];
        const modelId = Number(v.model_id || v.id || 0);
        if (!varFtId || varFtId === '__IGNORED__' || !modelId) return;
        evalTargets.push({
          ch,
          listing,
          variation: v,
          modelId,
          ftId: varFtId,
          displayTitle: `${listing.title || varFtId} (${v.name || v.label || varFtId})`,
          origPrice: Number(v.price || listing.price || 0),
          currentPrice: Number(v.price_promo || v.price || listing.price_promo || listing.price || 0),
          stock: Number(v.stock_ml ?? v.stock ?? listing.stock_ml ?? 0),
          itemActionKey: `shopee__${listing.ml_item_id}__${modelId}`,
          historySuffix: `${listing.ml_item_id}_${modelId}`
        });
      });
    } else {
      const parentFtId = listing.ft_id ? String(listing.ft_id).split('__var__')[0] : null;
      if (!parentFtId || parentFtId === '__IGNORED__') continue;
      // No ML, coleta também FTs de variações se existirem para proteger pelo maior piso
      const candidateFtIds = Array.from(
        new Set([
          parentFtId,
          ...vars.map((v) => String(v.ft_id || '').split('__var__')[0]).filter((x) => x && x !== '__IGNORED__')
        ])
      );
      evalTargets.push({
        ch,
        listing,
        variation: null,
        modelId: null,
        ftId: parentFtId,
        candidateFtIds,
        displayTitle: listing.title || parentFtId,
        origPrice: Number(listing.price || 0),
        currentPrice: Number(listing.price_promo || listing.price || 0),
        stock: Number(listing.stock_ml ?? 0),
        itemActionKey: `${ch}__${listing.ml_item_id}`,
        historySuffix: String(listing.ml_item_id)
      });
    }
  }

  for (const target of evalTargets) {
    if (effectiveMode === 'auto' && Date.now() >= loopDeadlineMs) break;
    const { ch, listing, variation, modelId, itemActionKey, historySuffix } = target;
    if (actionsByChannel[ch] >= maxItems) continue;

    let ftId = target.ftId;
    if (excludedSet.has(ftId.toUpperCase()) || excludedSet.has(String(listing.ml_item_id).toUpperCase())) continue;

    let ftData = ftsDataMap.get(ftId);
    if (!ftData) continue;

    const chDef = channelDefaultsByCh.get(ch) || null;
    let ov = (ch === 'shopee' ? shopeeOverridesByFt : mlOverridesByFt).get(ftId)?.settings || null;
    let currentPrice = target.currentPrice;
    let liveOrigPrice = target.origPrice;
    let liveActiveMlPromo = null;
    let liveCandMlPromo = null;

    // Para ML: exige preço E promoções AO VIVO do Mercado Livre antes de qualquer decisão!
    if (ch === 'ml' && mlToken?.access_token) {
      const liveItem = liveMlItemMap.get(String(listing.ml_item_id));
      if (!liveItem) continue; // Sem leitura ao vivo: NUNCA agir em cima de cache antigo!
      if (liveItem.status && liveItem.status !== 'active') continue;
      const promosLive = liveMlPromosMap.get(String(listing.ml_item_id)) || [];
      const startedPromos = promosLive
        .filter((p) => p?.status === 'started' && Number(p.price || 0) > 0)
        .sort((a, b) => Number(a.price) - Number(b.price));
      liveActiveMlPromo =
        promosLive.find((p) => p.type === 'PRICE_DISCOUNT' && p.status === 'started') ||
        startedPromos[0] ||
        null;
      liveCandMlPromo = promosLive.find((p) => p.type === 'PRICE_DISCOUNT' && p.status === 'candidate') || null;

      const rawItemPrice = Number(liveItem.price || 0);
      const promoActivePrice = liveActiveMlPromo ? Number(liveActiveMlPromo.price || 0) : 0;
      const mlLivePrice = promoActivePrice > 0 ? promoActivePrice : rawItemPrice;
      const mlLiveOrig = Math.max(
        Number(liveActiveMlPromo?.original_price || 0),
        Number(liveItem.original_price || 0),
        Number(liveItem.base_price || 0),
        rawItemPrice,
        mlLivePrice
      );
      if (!(mlLivePrice > 0)) continue;

      currentPrice = mlLivePrice;
      liveOrigPrice = mlLiveOrig > mlLivePrice ? mlLiveOrig : mlLivePrice;

      // Mantém marketplace_listings 100% fiel ao preço promocional REAL do ML!
      const dbPrice = Number(listing.price || 0);
      const dbPromo = listing.price_promo ? Number(listing.price_promo) : null;
      const expectedDbPrice = liveOrigPrice;
      const expectedDbPromo = liveOrigPrice > mlLivePrice + 0.01 ? mlLivePrice : null;
      if (Math.abs(dbPrice - expectedDbPrice) > 0.02 || Math.abs((dbPromo || 0) - (expectedDbPromo || 0)) > 0.02) {
        listing.price = expectedDbPrice;
        listing.price_promo = expectedDbPromo;
        await syncListingPriceInDb('ml', listing.ml_item_id, {
          price: expectedDbPrice,
          price_promo: expectedDbPromo,
          stock_ml: liveItem.available_quantity ?? listing.stock_ml
        });
      }
    }

    if (!(currentPrice > 0)) continue;

    // Se ML tiver múltiplas FTs nas variações, calcula pelo maior Preço Piso para nunca furar nenhuma variação
    let metrics = computeChannelPriceMetrics(
      ftData,
      chDef,
      ov,
      ch,
      currentPrice,
      cfg.minMarginPerc,
      cfg.targetHealthyMarginPerc
    );
    if (ch === 'ml' && Array.isArray(target.candidateFtIds) && target.candidateFtIds.length > 1) {
      for (const altFtId of target.candidateFtIds) {
        const altFt = ftsDataMap.get(altFtId);
        if (!altFt) continue;
        const altOv = mlOverridesByFt.get(altFtId)?.settings || null;
        const altM = computeChannelPriceMetrics(altFt, chDef, altOv, ch, currentPrice, cfg.minMarginPerc, cfg.targetHealthyMarginPerc);
        if (altM && (!metrics || altM.precoPiso > metrics.precoPiso)) {
          metrics = altM;
          ftId = altFtId;
          ftData = altFt;
          ov = altOv;
        }
      }
    }
    if (!metrics || !(metrics.precoPiso > 0)) continue;

    const stock = Number(target.stock ?? getFtStockTotalServer(ftData) ?? 0);
    const lastSaleMs =
      lastSaleByKey.get(`${ch}__ft__${ftId}`) ||
      lastSaleByKey.get(`${ch}__id__${listing.ml_item_id}`) ||
      null;
    const daysSinceLastSale = lastSaleMs
      ? Math.floor((nowMs - lastSaleMs) / (24 * 60 * 60 * 1000))
      : 999;
    const sales15d =
      sales15dByKey.get(`${ch}__ft__${ftId}`) ||
      sales15dByKey.get(`${ch}__id__${listing.ml_item_id}`) ||
      0;

    const lastActMs = lastActionByItem[itemActionKey] ? new Date(lastActionByItem[itemActionKey]).getTime() : 0;
    const inCooldown = lastActMs > 0 && nowMs - lastActMs < cooldownMs;

    let proposedPrice = null;
    let reason = '';
    let actionType = '';

    const isGeladeiraItem = Boolean(ftData?.geladeira?.ativo);

    // Regra A: Proteção de Piso (sempre tem prioridade, ignora cooldown)
    if (cfg.protectFloor && currentPrice < metrics.precoPiso - 0.05) {
      proposedPrice = metrics.precoPiso;
      reason = `Escudo de Margem: preço R$ ${currentPrice.toFixed(2)} (${metrics.marginPerc}%) abaixo do Piso ${cfg.minMarginPerc}% (R$ ${metrics.precoPiso.toFixed(2)})`;
      actionType = 'protect_floor';
    } else if (cfg.optimizePrices && !inCooldown && stock > 0) {
      // Regra B: Estoque baixo ou vendendo bem -> sobe gradualmente rumo à Margem Saudável
      // (Itens na Geladeira/Sazonais NÃO sobem preço por estoque baixo — deixa liquidar o resto!)
      if (!isGeladeiraItem && (stock <= Number(cfg.lowStockThreshold || 3) || sales15d >= 3) && currentPrice < metrics.precoSaudavel - 0.15) {
        const nextP = Math.min(metrics.precoSaudavel, Number((currentPrice * (1 + stepUpRatio)).toFixed(2)));
        if (nextP > currentPrice + 0.05) {
          proposedPrice = nextP;
          reason =
            stock <= Number(cfg.lowStockThreshold || 3)
              ? `Proteção de estoque baixo (${stock} un): subindo +${(stepUpRatio * 100).toFixed(0)}% rumo à margem saudável (${cfg.targetHealthyMarginPerc}%)`
              : `Bom giro (${sales15d} vendas em 15d): subindo +${(stepUpRatio * 100).toFixed(0)}% rumo à margem saudável (${cfg.targetHealthyMarginPerc}%)`;
          actionType = 'optimize_up';
        }
      }
      // Regra C: Item parado há >= daysStagnantThreshold dias com folga acima do Piso -> reduz gradualmente até o Piso
      else if (daysSinceLastSale >= Number(cfg.daysStagnantThreshold || 15) && currentPrice > metrics.precoPiso + 0.15) {
        const nextP = Math.max(metrics.precoPiso, Number((currentPrice * (1 - stepDownRatio)).toFixed(2)));
        if (nextP < currentPrice - 0.05) {
          proposedPrice = nextP;
          reason = `Item parado (${daysSinceLastSale >= 999 ? 'sem vendas recentes' : `${daysSinceLastSale}d s/ venda`}): reduzindo -${(stepDownRatio * 100).toFixed(0)}% para destravar vendas (travado no Piso ${cfg.minMarginPerc}%)`;
          actionType = 'optimize_down';
        }
      }
      // Regra D: Auto-Ativar Promoção ML quando anúncio está SEM promoção ativa, mas ML liberou como candidate dentro da faixa de margem (15%–30%)!
      else if (ch === 'ml' && !liveActiveMlPromo && liveCandMlPromo) {
        const maxAllowed = Number(liveCandMlPromo.max_discounted_price || Number((liveOrigPrice * 0.95).toFixed(2)));
        const minAllowed = Number(liveCandMlPromo.min_discounted_price || 0);
        const manualPref = parseNumSafe(ov?.precoVendaManual);
        // Mira a Margem Saudável (30%) ou preço manual configurado (>= 30%), limitado ao teto máximo de desconto exigido pelo ML (-5% OFF) e sempre >= Piso 15%!
        const idealPrice =
          manualPref >= metrics.precoSaudavel && manualPref <= maxAllowed
            ? manualPref
            : metrics.precoSaudavel;
        const clampedDeal = Number(Math.min(maxAllowed, Math.max(metrics.precoPiso, minAllowed, idealPrice)).toFixed(2));
        if (clampedDeal >= metrics.precoPiso - 0.02 && clampedDeal <= maxAllowed + 0.01 && clampedDeal < liveOrigPrice * 0.955) {
          proposedPrice = clampedDeal;
          const pctOff = (((liveOrigPrice - clampedDeal) / liveOrigPrice) * 100).toFixed(0);
          reason = `Auto-Ativar Promo ML: anúncio sem desconto mas liberado pelo ML (-${pctOff}% OFF para R$ ${clampedDeal.toFixed(2)} mantendo margem dentro da faixa ${cfg.minMarginPerc}%–${cfg.targetHealthyMarginPerc}%)`;
          actionType = 'activate_promo';
        }
      }
    }

    if (!proposedPrice || proposedPrice < metrics.precoPiso - 0.02) continue;

    const afterMetrics = computeChannelPriceMetrics(
      ftData,
      chDef,
      ov,
      ch,
      proposedPrice,
      cfg.minMarginPerc,
      cfg.targetHealthyMarginPerc
    );

    let status = effectiveMode === 'simulation' ? 'simulated' : 'applied';
    let errorNote = null;

    if (effectiveMode === 'auto') {
      try {
        if (ch === 'ml' && mlToken?.access_token) {
          const nowUtc = new Date();
          const startUtc = new Date(nowUtc.getTime() + 2 * 60 * 1000); // +2 min p/ evitar rejeição de start_date no passado
          const endUtc = new Date(nowUtc.getTime() + 14 * 24 * 60 * 60 * 1000);
          const fmtBrIso = (d) => new Date(d.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 19);
          const startDate = fmtBrIso(startUtc);
          const finishDate = fmtBrIso(endUtc);
          const mlHeaders = {
            Authorization: `Bearer ${mlToken.access_token}`,
            'Content-Type': 'application/json'
          };
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const itemUrlEnc = encodeURIComponent(listing.ml_item_id);

          // 1. Consulta estado REAL do item (original_price / base_price) + promoções ANTES de qualquer alteração
          const [itemResp, prResp] = await Promise.all([
            fetch(`${ML_API_BASE}/items/${itemUrlEnc}?attributes=price,original_price,base_price,status`, { headers: mlHeaders }),
            fetch(`${ML_API_BASE}/seller-promotions/items/${itemUrlEnc}?app_version=v2`, { headers: mlHeaders })
          ]);
          const liveItemData = itemResp.ok ? await itemResp.json().catch(() => ({})) : {};
          const prData = prResp.ok ? await prResp.json().catch(() => []) : [];
          const promos = Array.isArray(prData) ? prData : (prData?.results || []);
          liveActiveMlPromo = promos.find((p) => p.type === 'PRICE_DISCOUNT' && p.status === 'started');
          liveCandMlPromo = promos.find((p) => p.type === 'PRICE_DISCOUNT' && p.status === 'candidate');

          // Resolve o VERDADEIRO preço cheio "De" (antes estava caindo em currentPrice e acusando falsamente desconto de 5.0%!)
          const origPrice = Math.max(
            Number(liveItemData?.original_price || 0),
            Number(liveItemData?.base_price || 0),
            Number(liveActiveMlPromo?.original_price || 0),
            Number(liveCandMlPromo?.original_price || 0),
            Number(liveOrigPrice || 0),
            Number(currentPrice || 0)
          );
          const discOffOrigPerc = origPrice > 0 ? ((origPrice - proposedPrice) / origPrice) * 100 : 0;

          const postPriceDiscount = async (dealPrice) =>
            fetch(`${ML_API_BASE}/seller-promotions/items/${itemUrlEnc}?app_version=v2`, {
              method: 'POST',
              headers: mlHeaders,
              body: JSON.stringify({
                promotion_type: 'PRICE_DISCOUNT',
                deal_price: Number(Number(dealPrice).toFixed(2)),
                start_date: startDate,
                finish_date: finishDate
              })
            });

          if (!liveActiveMlPromo) {
            // Sem promoção PRICE_DISCOUNT ativa: se desconto sobre preço cheio for < 4.95% (ou subindo preço), altera preço normal direto via PUT /items/{id}
            if (!liveCandMlPromo || discOffOrigPerc < 4.95 || (liveCandMlPromo.max_discounted_price && proposedPrice > Number(liveCandMlPromo.max_discounted_price) + 0.02)) {
              const putResp = await fetch(`${ML_API_BASE}/items/${itemUrlEnc}`, {
                method: 'PUT',
                headers: mlHeaders,
                body: JSON.stringify({ price: proposedPrice })
              });
              if (!putResp.ok) {
                const errTxt = await putResp.text().catch(() => '');
                throw new Error(`ML recusou preço direto (${putResp.status}): ${errTxt.slice(0, 160)}`);
              }
              listing.price = proposedPrice;
              listing.price_promo = null;
              await syncListingPriceInDb('ml', listing.ml_item_id, { price: proposedPrice, price_promo: null });
            } else {
              let postResp = await postPriceDiscount(proposedPrice);
              let errTxt = postResp.ok ? '' : await postResp.text().catch(() => '');
              for (let retryN = 1; retryN <= 2 && !postResp.ok && (postResp.status >= 500 || /internal_server_error|temporar/i.test(errTxt)); retryN++) {
                await sleep(2500);
                postResp = await postPriceDiscount(proposedPrice);
                errTxt = postResp.ok ? '' : await postResp.text().catch(() => '');
              }
              if (!postResp.ok) {
                throw new Error(`ML recusou promoção (${postResp.status}): ${errTxt.slice(0, 160)}`);
              }
              listing.price = origPrice;
              listing.price_promo = proposedPrice;
              await syncListingPriceInDb('ml', listing.ml_item_id, { price: origPrice, price_promo: proposedPrice });
            }
          } else {
            // Já existe PRICE_DISCOUNT ativa: valida contra o VERDADEIRO origPrice
            const prevPromoPrice = Number(liveActiveMlPromo.price || liveItemData?.price || currentPrice || 0);
            const delQs = new URLSearchParams({ promotion_type: 'PRICE_DISCOUNT', app_version: 'v2' });
            const activeOfferId = liveActiveMlPromo.ref_id || liveActiveMlPromo.offer_id || null;
            if (activeOfferId) delQs.set('offer_id', activeOfferId);

            // Se está SUBINDO preço para um valor acima de 95% do preço cheio "De" (ex: FT-197 subindo p/ R$ 41,75 com base R$ 40,50):
            // remove a promo antiga e atualiza o preço direto via PUT /items/{id} sem travar!
            if (proposedPrice > prevPromoPrice && discOffOrigPerc < 4.95) {
              await fetch(`${ML_API_BASE}/seller-promotions/items/${itemUrlEnc}?${delQs.toString()}`, {
                method: 'DELETE',
                headers: mlHeaders
              });
              await sleep(2500);
              const putResp = await fetch(`${ML_API_BASE}/items/${itemUrlEnc}`, {
                method: 'PUT',
                headers: mlHeaders,
                body: JSON.stringify({ price: proposedPrice })
              });
              if (!putResp.ok) {
                const errTxt = await putResp.text().catch(() => '');
                throw new Error(`ML recusou atualizar preço direto após remover promo (${putResp.status}): ${errTxt.slice(0, 140)}`);
              }
              listing.price = proposedPrice;
              listing.price_promo = null;
              await syncListingPriceInDb('ml', listing.ml_item_id, { price: proposedPrice, price_promo: null });
            } else {
              // Se está baixando ou ajustando dentro da faixa promocional: garante pelo menos 5.0% de desconto (ML aceita exato 5.0%!)
              if (discOffOrigPerc < 4.95) {
                const suggestedBase = Number((proposedPrice / 0.72).toFixed(2));
                throw new Error(
                  `Desconto sobre o preço cheio real (De R$ ${origPrice.toFixed(2)} → R$ ${proposedPrice.toFixed(2)} = ${discOffOrigPerc.toFixed(1)}%) ficaria abaixo do mínimo de 5% exigido pelo ML. Solução: suba o preço cheio "De" para ~R$ ${suggestedBase.toFixed(2)} no ML para manter o preço riscado.`
                );
              }

              // Evita cair em 4.99% por arredondamento de centavo (garante <= origPrice * 0.95)
              const safeDealPrice = Math.min(proposedPrice, Number((origPrice * 0.95).toFixed(2)));

              await fetch(`${ML_API_BASE}/seller-promotions/items/${itemUrlEnc}?${delQs.toString()}`, {
                method: 'DELETE',
                headers: mlHeaders
              });
              await sleep(3500);

              let postResp = await postPriceDiscount(safeDealPrice);
              let errTxt = postResp.ok ? '' : await postResp.text().catch(() => '');

              // Retry até 3x aguardando o ML reindexar o anúncio como candidate após o DELETE ou em erro 500 temporário
              for (let retryN = 1; retryN <= 3 && !postResp.ok && (postResp.status >= 500 || /no candidates found|invalid|conflict|locked|internal_server_error/i.test(errTxt)); retryN++) {
                await sleep(3500);
                postResp = await postPriceDiscount(safeDealPrice);
                errTxt = postResp.ok ? '' : await postResp.text().catch(() => '');
              }

              if (!postResp.ok) {
                // ROLLBACK DE SEGURANÇA: tenta restaurar o preço promocional anterior para NUNCA deixar o anúncio sem promoção!
                if (prevPromoPrice > 0) {
                  await sleep(2500);
                  await postPriceDiscount(prevPromoPrice).catch(() => {});
                }
                throw new Error(
                  `ML não liberou nova promoção após atualizar (tente aplicar R$ ${safeDealPrice.toFixed(2)} na Central de Promoções — detalhe: ${errTxt.slice(0, 120)}).`
                );
              }
              listing.price = origPrice;
              listing.price_promo = safeDealPrice;
              await syncListingPriceInDb('ml', listing.ml_item_id, { price: origPrice, price_promo: safeDealPrice });
            }
          }
        } else if (ch === 'shopee' && shopeeToken?.access_token) {
          if (!activeShopeeDiscountId) {
            throw new Error('Nenhuma campanha de desconto ativa na Shopee para aplicar o novo preço.');
          }
          const origPrice = Number(liveOrigPrice || 0);
          if (origPrice <= proposedPrice) {
            throw new Error(`Preço de cadastro na Shopee (R$ ${origPrice.toFixed(2)}) é menor/igual ao alvo (R$ ${proposedPrice.toFixed(2)}). Ajuste manual necessário.`);
          }
          // IMPORTANTE: quando for variação específica (modelId), envia SOMENTE aquele model_id — nunca sobrescreve outras variações/FTs!
          const itemPayload = modelId
            ? {
                item_id: Number(listing.ml_item_id),
                purchase_limit: 0,
                model_list: [
                  {
                    model_id: Number(modelId),
                    model_promotion_price: proposedPrice
                  }
                ]
              }
            : {
                item_id: Number(listing.ml_item_id),
                purchase_limit: 0,
                item_promotion_price: proposedPrice
              };
          const shpResp = await shopeeSignedFetch('/api/v2/discount/update_discount_item', {
            method: 'POST',
            token: shopeeToken.access_token,
            shopId: Number(shopeeToken.ml_user_id),
            body: { discount_id: Number(activeShopeeDiscountId), item_list: [itemPayload] }
          });
          const errList = shpResp?.response?.error_list || [];
          if (Array.isArray(errList) && errList.length > 0) {
            throw new Error(errList.map((e) => e.fail_message || e.fail_error).join(' | '));
          }

          // Atualiza imediatamente o preço promocional em marketplace_listings
          if (modelId && Array.isArray(listing.variations)) {
            listing.variations = listing.variations.map((v) =>
              Number(v.model_id || v.id) === Number(modelId)
                ? { ...v, price_promo: proposedPrice }
                : v
            );
            await syncListingPriceInDb('shopee', listing.ml_item_id, { variations: listing.variations });
          } else {
            listing.price_promo = proposedPrice;
            await syncListingPriceInDb('shopee', listing.ml_item_id, { price_promo: proposedPrice });
          }
        }
        lastActionByItem[itemActionKey] = nowIso;
      } catch (applyErr) {
        status = 'blocked_manual';
        errorNote = applyErr?.message || String(applyErr);

        // Monta link DIRETO do item/promo + explicação passo a passo em português do que fazer manualmente!
        const isPromoIssue = /promo|desconto|candidates|campanha|riscado/i.test(errorNote);
        const directUrl =
          ch === 'ml'
            ? isPromoIssue
              ? `https://www.mercadolivre.com.br/anuncios/lista/promos?search=${encodeURIComponent(listing.ml_item_id)}`
              : `https://www.mercadolivre.com.br/anuncios/lista?filters=OMNI_ACTIVE&search=${encodeURIComponent(listing.ml_item_id)}`
            : `https://seller.shopee.com.br/portal/product/${encodeURIComponent(listing.ml_item_id)}`;

        let howToFix = '';
        if (ch === 'ml') {
          if (/abaixo do mínimo de 5%|preço riscado/i.test(errorNote)) {
            const sugDe = Number((proposedPrice / 0.72).toFixed(2));
            howToFix = `O que fazer no ML: 1) Clique no link ao lado; 2) Aumente o preço cheio "De" para ~R$ ${sugDe.toFixed(2)} (ou ajuste o preço direto para R$ ${proposedPrice.toFixed(2)} sem promoção); 3) Depois aplique a promoção caindo para R$ ${proposedPrice.toFixed(2)}.`;
          } else if (/no candidates found|não liberou nova promoção/i.test(errorNote)) {
            howToFix = `O que fazer no ML: 1) Clique no link ao lado (Central de Promoções já filtrada em ${listing.ml_item_id}); 2) Verifique se o anúncio tem campanha bloqueando alteração ou edite o valor promocional manualmente para R$ ${proposedPrice.toFixed(2)}.`;
          } else {
            howToFix = `O que fazer no ML: 1) Clique no link ao lado para abrir o anúncio ${listing.ml_item_id}; 2) Ajuste o preço de R$ ${currentPrice.toFixed(2)} para R$ ${proposedPrice.toFixed(2)} manualmente.`;
          }
        } else {
          howToFix = `O que fazer na Shopee: 1) Abra o produto pelo link ao lado; 2) Verifique se o preço de cadastro é maior que R$ ${proposedPrice.toFixed(2)} e atualize a promoção manualmente para R$ ${proposedPrice.toFixed(2)}.`;
        }

        addManualTask({
          id: `blocked_${ch}_${historySuffix}`,
          channel: ch,
          ftId,
          mlItemId: listing.ml_item_id,
          title: target.displayTitle || ftId,
          type: 'price_blocked',
          severity: actionType === 'protect_floor' ? 'high' : 'medium',
          description: `Piloto Automático tentou ajustar de R$ ${currentPrice.toFixed(2)} → R$ ${proposedPrice.toFixed(2)}, mas a plataforma recusou: ${errorNote}`,
          howToFix,
          actionUrl: directUrl
        });
      }
    }

    const historyActionUrl =
      status === 'blocked_manual'
        ? ch === 'ml'
          ? /promo|desconto|candidates|riscado/i.test(errorNote || '')
            ? `https://www.mercadolivre.com.br/anuncios/lista/promos?search=${encodeURIComponent(listing.ml_item_id)}`
            : `https://www.mercadolivre.com.br/anuncios/lista?filters=OMNI_ACTIVE&search=${encodeURIComponent(listing.ml_item_id)}`
          : `https://seller.shopee.com.br/portal/product/${encodeURIComponent(listing.ml_item_id)}`
        : null;

    newActions.push({
      id: `${nowMs}_${ch}_${historySuffix}`,
      date: nowIso,
      mode: effectiveMode,
      channel: ch,
      ftId,
      mlItemId: listing.ml_item_id,
      modelId: modelId || null,
      title: target.displayTitle || ftData.nomePeca || ftId,
      actionType,
      fromPrice: currentPrice,
      toPrice: proposedPrice,
      marginBefore: metrics.marginPerc,
      marginAfter: afterMetrics?.marginPerc ?? metrics.marginPerc,
      reason: errorNote ? `${reason} • ⚠️ ${errorNote}` : reason,
      actionUrl: historyActionUrl,
      status
    });
    actionsByChannel[ch]++;
  }

  const mergedHistory = [...newActions, ...prevHistory].slice(0, 120);
  const nextStore = {
    ...savedStore,
    config: cfg,
    history: mergedHistory,
    manualTasks: nextManualTasks,
    lastActionByItem,
    lastRunAt: nowIso,
    lastRunSummary: {
      mode: effectiveMode,
      actionsCount: newActions.length,
      manualTasksCount: nextManualTasks.filter((t) => !t.done).length
    }
  };

  let persistedOnServer = false;
  try {
    await supaFetch('rpc/sync_save_autopilot_store', {
      method: 'POST',
      body: JSON.stringify({ p_settings: nextStore })
    });
    persistedOnServer = true;
  } catch (rpcErr) {
    try {
      await supaFetch('ecommerce_channel_defaults?on_conflict=channel_id', {
        method: 'POST',
        headers: {
          Prefer: 'resolution=merge-duplicates,return=minimal',
          ...(userAuthHeader ? { Authorization: userAuthHeader } : {})
        },
        body: JSON.stringify({
          channel_id: 'ads_ia_autopilot',
          nome: 'Piloto Automático IA de Ads (Parâmetros, Histórico e Relatório)',
          settings: nextStore,
          empresa_id: DEFAULT_EMPRESA_ID
        })
      });
      persistedOnServer = true;
    } catch (persistErr) {
      console.warn('[Autopilot] Aviso ao persistir no servidor (RLS):', persistErr?.message || rpcErr?.message || persistErr);
    }
  }

  return {
    ran: true,
    mode: effectiveMode,
    actionsCount: newActions.length,
    manualTasksPending: nextManualTasks.filter((t) => !t.done).length,
    newActions,
    manualTasks: nextManualTasks,
    lastRunAt: nowIso,
    persistedOnServer,
    store: nextStore
  };
}

// ============================================================================
// PUBLICAÇÃO AUTOMÁTICA DE POSTS AGENDADOS DO INSTAGRAM (24/7 VIA CRON)
// ============================================================================

async function autoPublishScheduledInstagramPosts() {
  const payload = await supaFetch('rpc/sync_get_due_marketing_posts', {
    method: 'POST',
    body: JSON.stringify({ p_empresa_id: DEFAULT_EMPRESA_ID })
  });

  const igAccountId = String(payload?.igAccountId || '').trim();
  const igAccessToken = String(payload?.igAccessToken || '').trim();
  const igAutoPublish = payload?.igAutoPublish !== false;
  const duePosts = Array.isArray(payload?.posts) ? payload.posts : [];

  if (!igAutoPublish) {
    return { checked: true, published: 0, reason: 'auto_publish_disabled' };
  }
  if (!igAccountId || !igAccessToken) {
    return { checked: true, published: 0, dueCount: duePosts.length, reason: 'instagram_not_connected' };
  }
  if (duePosts.length === 0) {
    return { checked: true, published: 0, reason: 'no_due_posts' };
  }

  const results = [];
  let publishedCount = 0;

  for (const post of duePosts) {
    try {
      const fullCaption = [post.caption, post.hashtags].filter(Boolean).join('\n\n').trim();
      const mediaUrls = Array.isArray(post.media_urls) ? post.media_urls : [];
      const resPub = await publishToInstagram({
        igAccountId,
        igAccessToken,
        postType: post.post_type || 'feed',
        caption: fullCaption,
        mediaUrls
      });
      await supaFetch('rpc/sync_mark_marketing_post_status', {
        method: 'POST',
        body: JSON.stringify({
          p_post_id: post.id,
          p_status: 'published',
          p_ig_media_id: resPub.igMediaId,
          p_ig_permalink: resPub.igPermalink,
          p_error: null
        })
      });
      publishedCount += 1;
      results.push({ id: post.id, ok: true, igMediaId: resPub.igMediaId });
    } catch (err) {
      const errMsg = err?.message || String(err);
      await supaFetch('rpc/sync_mark_marketing_post_status', {
        method: 'POST',
        body: JSON.stringify({
          p_post_id: post.id,
          p_status: 'failed',
          p_ig_media_id: null,
          p_ig_permalink: null,
          p_error: errMsg
        })
      }).catch(() => {});
      results.push({ id: post.id, ok: false, error: errMsg });
    }
  }

  return { checked: true, dueCount: duePosts.length, published: publishedCount, results };
}

// ============================================================================
// HANDLER PRINCIPAL
// ============================================================================

// ============================================================================
// DIVISÃO AUTOMÁTICA 50/50 DE ESTOQUE ENTRE MERCADO LIVRE & SHOPEE
// Regras:
//   - Apenas produtos simples e variações de cor (NUNCA altera KITs nem ML Full)
//   - Se está nos 2 canais (ML + Shopee):
//       * físico == 0 -> 0 ML / 0 Shopee
//       * físico == 1 -> 1 ML / 1 Shopee (ao vender 1, físico cai p/ 0 e zera o outro em até 10 min!)
//       * físico >= 2 -> Math.ceil(fisico / 2) no ML e Math.floor(fisico / 2) na Shopee
//   - Se está em apenas 1 canal -> 100% do físico naquele canal
// ============================================================================
function computeSplitStockTargets(physicalStock, hasMl, hasShopee) {
  const phys = Math.max(0, Math.floor(Number(physicalStock || 0)));
  if (hasMl && hasShopee) {
    if (phys === 0) return { mlTarget: 0, shopeeTarget: 0 };
    if (phys === 1) return { mlTarget: 1, shopeeTarget: 1 };
    return { mlTarget: Math.ceil(phys / 2), shopeeTarget: Math.floor(phys / 2) };
  }
  if (hasMl) return { mlTarget: phys, shopeeTarget: null };
  if (hasShopee) return { mlTarget: null, shopeeTarget: phys };
  return { mlTarget: null, shopeeTarget: null };
}

async function rebalanceMarketplacesForDirtyFts({ dirtyFts, allListings, mlToken, shopeeToken, maxApiUpdates = 30 }) {
  if (!Array.isArray(dirtyFts) || dirtyFts.length === 0) {
    return { checked: 0, updatedMl: 0, updatedShopee: 0, details: [] };
  }

  const mlHeaders = mlToken?.access_token
    ? { Authorization: `Bearer ${mlToken.access_token}`, 'Content-Type': 'application/json' }
    : null;
  const shopeeShopId = shopeeToken ? Number(shopeeToken.ml_user_id) : 0;
  const shopeeAccessToken = shopeeToken?.access_token || '';

  const mlListings = (allListings || []).filter(
    (l) =>
      l.platform !== 'shopee' &&
      l.ml_item_id &&
      String(l.logistic_type || '').toLowerCase() !== 'fulfillment' &&
      (l.status === 'active' || l.status === 'paused')
  );
  const shopeeListings = (allListings || []).filter(
    (l) =>
      l.platform === 'shopee' &&
      l.ml_item_id &&
      (l.status === 'active' || l.status === 'NORMAL' || l.status === 'paused')
  );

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
  const matchVarIdStrict = (ftVars, { sku, variationName, title }) => {
    if (!Array.isArray(ftVars) || ftVars.length === 0) return null;
    const cSku = normStr(sku);
    if (cSku) {
      const skuHits = ftVars.filter((v) => v.sku && normStr(v.sku) === cSku);
      if (skuHits.length === 1) return String(skuHits[0].id);
    }
    const cVar = normStr(variationName);
    if (cVar) {
      const exactFull = ftVars.filter((v) => normStr(v.nome) === cVar);
      if (exactFull.length === 1) return String(exactFull[0].id);
      const segments = cVar.split(/[,/|]/).map((s) => s.trim()).filter(Boolean);
      if (segments.some((seg) => seg.includes('+'))) return null;
      const segHits = ftVars.filter((v) => {
        const vn = normStr(v.nome);
        return segments.some((seg) => sameWord(seg, vn));
      });
      if (segHits.length === 1) return String(segHits[0].id);
      const varPhraseHits = ftVars.filter((v) => hasWholePhrase(cVar, normStr(v.nome)));
      if (varPhraseHits.length === 1) return String(varPhraseHits[0].id);
    }
    if (cSku) {
      const suffix = cSku.replace(/^ft\s*-?\s*\d+\s*[-_]?\s*/i, '').trim();
      if (suffix && !suffix.includes('+')) {
        const sufExact = ftVars.filter((v) => sameWord(suffix, normStr(v.nome)));
        if (sufExact.length === 1) return String(sufExact[0].id);
        if (suffix.length === 1) {
          const initHits = ftVars.filter((v) => normStr(v.nome).startsWith(suffix));
          if (initHits.length === 1) return String(initHits[0].id);
        }
      }
    }
    const cTitle = normStr(title);
    if (cTitle && !cVar) {
      const titleHits = ftVars.filter((v) => hasWholePhrase(cTitle, normStr(v.nome)));
      if (titleHits.length === 1) return String(titleHits[0].id);
    }
    return null;
  };
  const shopeeLocationCache = new Map();
  const resolveShopeeLocationId = async (itemId, modelId) => {
    const cacheKey = `${itemId}_${modelId || 0}`;
    if (shopeeLocationCache.has(cacheKey)) return shopeeLocationCache.get(cacheKey);
    let locId = '';
    try {
      if (Number(modelId) > 0) {
        const mResp = await shopeeSignedFetch('/api/v2/product/get_model_list', {
          method: 'GET',
          token: shopeeAccessToken,
          shopId: shopeeShopId,
          query: { item_id: Number(itemId) },
        });
        const models = Array.isArray(mResp?.response?.model) ? mResp.response.model : [];
        models.forEach((m) => {
          const lid = String(m?.stock_info_v2?.seller_stock?.[0]?.location_id || '').trim();
          shopeeLocationCache.set(`${itemId}_${m.model_id}`, lid);
        });
        locId = shopeeLocationCache.get(cacheKey) || '';
      } else {
        const bResp = await shopeeSignedFetch('/api/v2/product/get_item_base_info', {
          method: 'GET',
          token: shopeeAccessToken,
          shopId: shopeeShopId,
          query: { item_id_list: String(itemId) },
        });
        const itemInfo = Array.isArray(bResp?.response?.item_list) ? bResp.response.item_list[0] : null;
        locId = String(itemInfo?.stock_info_v2?.seller_stock?.[0]?.location_id || '').trim();
        shopeeLocationCache.set(cacheKey, locId);
      }
    } catch {
      shopeeLocationCache.set(cacheKey, '');
    }
    return locId;
  };

  let checked = 0;
  let updatedMl = 0;
  let updatedShopee = 0;
  const details = [];
  const listingPatches = new Map();

  for (const ftRow of dirtyFts) {
    const ftData = ftRow?.data || {};
    const ftId = ftData.indiceFt || ftRow.id;
    if (!ftId) continue;

    // Ignora KITs na divisão automática (apenas produtos simples e variações de cor)
    if (ftData.isKit && Array.isArray(ftData.components) && ftData.components.length > 0) {
      continue;
    }

    const varsEst = Array.isArray(ftData.variacoesEstoque) && ftData.variacoesEstoque.length > 0
      ? ftData.variacoesEstoque
      : null;

    // Monta lista de unidades a rebalancear: ou a FT inteira (simples) ou cada variação individual
    const buckets = varsEst
      ? varsEst.map((v) => ({
          ftId,
          varId: String(v.id || ''),
          varName: String(v.nome || ''),
          targetKey: `${ftId}__var__${v.id}`,
          physical: Math.max(0, Number(v.estoqueGalpao || 0) + Number(v.estoqueCasa || 0)),
        }))
      : [
          {
            ftId,
            varId: null,
            varName: '',
            targetKey: ftId,
            physical: Math.max(0, Number(ftData.estoqueGalpao || 0) + Number(ftData.estoqueCasa || 0)),
          },
        ];

    for (const bucket of buckets) {
      checked += 1;

      // Encontra anúncios ML vinculados a este bucket
      const mlTargets = [];
      for (const l of mlListings) {
        const lVars = Array.isArray(l.variations) ? l.variations : [];
        if (lVars.length > 0) {
          for (const lv of lVars) {
            const rawLink = String(lv.ft_id || l.ft_id || '').trim();
            const isMatch = bucket.varId
              ? rawLink === bucket.targetKey ||
                (rawLink === bucket.ftId &&
                  matchVarIdStrict(varsEst, {
                    sku: lv.sku || l.sku,
                    variationName: lv.label || lv.name || lv.attributes || '',
                    title: l.title,
                  }) === String(bucket.varId))
              : rawLink === bucket.ftId;
            if (isMatch) {
              mlTargets.push({ listing: l, variationId: lv.id, currentStock: Number(lv.stock_ml ?? lv.stock ?? 0) });
            }
          }
        } else {
          const rawLink = String(l.ft_id || '').trim();
          const isMatch = bucket.varId
            ? rawLink === bucket.targetKey ||
              (rawLink === bucket.ftId &&
                matchVarIdStrict(varsEst, {
                  sku: l.sku,
                  variationName: '',
                  title: l.title,
                }) === String(bucket.varId))
            : rawLink === bucket.ftId;
          if (isMatch) {
            mlTargets.push({ listing: l, variationId: null, currentStock: Number(l.stock_ml || 0) });
          }
        }
      }

      // Encontra anúncios Shopee vinculados a este bucket
      const shopeeTargets = [];
      for (const l of shopeeListings) {
        const sVars = Array.isArray(l.variations) ? l.variations : [];
        if (sVars.length > 0) {
          for (const sv of sVars) {
            const rawLink = String(sv.ft_id || l.ft_id || '').trim();
            const isMatch = bucket.varId
              ? rawLink === bucket.targetKey ||
                (rawLink === bucket.ftId &&
                  matchVarIdStrict(varsEst, {
                    sku: sv.sku || l.sku,
                    variationName: sv.name || sv.label || '',
                    title: l.title,
                  }) === String(bucket.varId))
              : rawLink === bucket.ftId;
            if (isMatch) {
              shopeeTargets.push({
                listing: l,
                modelId: Number(sv.model_id || sv.id || 0),
                currentStock: Number(sv.stock_ml ?? sv.stock ?? 0),
              });
            }
          }
        } else {
          const rawLink = String(l.ft_id || '').trim();
          const isMatch = bucket.varId
            ? rawLink === bucket.targetKey ||
              (rawLink === bucket.ftId &&
                matchVarIdStrict(varsEst, {
                  sku: l.sku,
                  variationName: '',
                  title: l.title,
                }) === String(bucket.varId))
            : rawLink === bucket.ftId;
          if (isMatch) {
            shopeeTargets.push({ listing: l, modelId: 0, currentStock: Number(l.stock_ml || 0) });
          }
        }
      }

      const activeMlTargets = mlTargets.filter(
        (t) => t.listing.status === 'active' || (t.listing.status === 'paused' && t.currentStock === 0 && bucket.physical > 0)
      );
      const activeShopeeTargets = shopeeTargets.filter(
        (t) =>
          t.listing.status === 'active' ||
          t.listing.status === 'NORMAL' ||
          (t.listing.status === 'paused' && t.currentStock === 0 && bucket.physical > 0)
      );
      const hasMl = activeMlTargets.length > 0;
      const hasShopee = activeShopeeTargets.length > 0;
      if (!hasMl && !hasShopee) continue;

      const { mlTarget, shopeeTarget } = computeSplitStockTargets(bucket.physical, hasMl, hasShopee);

      // Atualiza Mercado Livre se necessário
      if (mlHeaders && mlTarget !== null) {
        for (const t of activeMlTargets) {
          if (updatedMl + updatedShopee >= maxApiUpdates) break;
          if (t.currentStock === mlTarget) continue;
          // Evita tentar enviar 0 para anúncio que já está pausado com 0
          if (t.listing.status === 'paused' && mlTarget === 0) continue;
          try {
            const url = `${ML_API_BASE}/items/${encodeURIComponent(t.listing.ml_item_id)}`;
            const bodyPayload = t.variationId
              ? { variations: [{ id: Number(t.variationId), available_quantity: mlTarget }] }
              : { available_quantity: mlTarget };
            const r = await fetch(url, {
              method: 'PUT',
              headers: mlHeaders,
              body: JSON.stringify(bodyPayload),
            });
            if (r.ok) {
              updatedMl += 1;
              details.push(`ML ${t.listing.ml_item_id} (${bucket.ftId}${bucket.varName ? ` ${bucket.varName}` : ''}): ${t.currentStock} -> ${mlTarget}`);
              const pKey = `ml__${t.listing.ml_item_id}`;
              const baseObj = listingPatches.get(pKey) || { ...t.listing };
              if (t.variationId && Array.isArray(baseObj.variations)) {
                baseObj.variations = baseObj.variations.map((v) =>
                  String(v.id) === String(t.variationId) ? { ...v, stock_ml: mlTarget } : v
                );
                baseObj.stock_ml = baseObj.variations.reduce((s, v) => s + Number(v.stock_ml || 0), 0);
              } else {
                baseObj.stock_ml = mlTarget;
                if (mlTarget === 0) baseObj.status = 'paused';
              }
              baseObj.updated_at = new Date().toISOString();
              listingPatches.set(pKey, baseObj);
            }
          } catch {
            // segue nos próximos itens
          }
        }
      }

      // Atualiza Shopee se necessário
      if (shopeeAccessToken && shopeeShopId && shopeeTarget !== null) {
        for (const t of activeShopeeTargets) {
          if (updatedMl + updatedShopee >= maxApiUpdates) break;
          if (t.currentStock === shopeeTarget) continue;
          try {
            const locId = await resolveShopeeLocationId(t.listing.ml_item_id, t.modelId || 0);
            const sellerStockEntry = locId ? { location_id: locId, stock: shopeeTarget } : { stock: shopeeTarget };
            const resp = await shopeeSignedFetch('/api/v2/product/update_stock', {
              method: 'POST',
              token: shopeeAccessToken,
              shopId: shopeeShopId,
              body: {
                item_id: Number(t.listing.ml_item_id),
                stock_list: [
                  {
                    model_id: Number(t.modelId || 0),
                    seller_stock: [sellerStockEntry],
                  },
                ],
              },
            });
            const hasFailures = Array.isArray(resp?.response?.failure_list) && resp.response.failure_list.length > 0;
            if (!resp?.error && !hasFailures) {
              updatedShopee += 1;
              details.push(`Shopee ${t.listing.ml_item_id} (${bucket.ftId}${bucket.varName ? ` ${bucket.varName}` : ''}): ${t.currentStock} -> ${shopeeTarget}`);
              const pKey = `shopee__${t.listing.ml_item_id}`;
              const baseObj = listingPatches.get(pKey) || { ...t.listing };
              if (t.modelId && Array.isArray(baseObj.variations)) {
                baseObj.variations = baseObj.variations.map((v) =>
                  Number(v.model_id || v.id) === Number(t.modelId)
                    ? { ...v, stock: shopeeTarget, stock_ml: shopeeTarget }
                    : v
                );
                baseObj.stock_ml = baseObj.variations.reduce((s, v) => s + Number(v.stock_ml ?? v.stock ?? 0), 0);
              } else {
                baseObj.stock_ml = shopeeTarget;
              }
              baseObj.updated_at = new Date().toISOString();
              listingPatches.set(pKey, baseObj);
            }
          } catch {
            // segue nos próximos itens
          }
        }
      }
    }
  }

  if (listingPatches.size > 0) {
    await supaFetch('marketplace_listings?on_conflict=platform,ml_item_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(Array.from(listingPatches.values())),
    }).catch(() => {});
  }

  return { checked, updatedMl, updatedShopee, details: details.slice(0, 20) };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-sync-secret');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    // Validação opcional de segredo se configurado na Vercel
    const configuredSecret = process.env.SYNC_CRON_SECRET;
    if (configuredSecret) {
      const provided =
        req.headers['x-sync-secret'] ||
        (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '') ||
        req.query?.secret;
      if (provided !== configuredSecret) {
        return res.status(401).json({ error: 'Não autorizado (x-sync-secret inválido).' });
      }
    }

    const mode = String(req.query?.mode || req.body?.mode || 'sync').toLowerCase();
    const runType = String(req.query?.source || req.body?.source || (mode === 'baseline' ? 'baseline' : 'cron'));
    const isBaseline = mode === 'baseline';
    const monthStr = String(req.query?.month || req.body?.month || getCurrentBrazilMonth());

    if (mode === 'restore_bf') {
      const snapshot = await supaFetch('rpc/sync_get_catalog_snapshot', { method: 'POST', body: '{}' });
      const allListings = snapshot?.listings || [];
      const restoreRes = await executeBlackFridayRestore(allListings);
      await supaFetch('marketplace_sync_logs', {
        method: 'POST',
        body: JSON.stringify({
          empresa_id: DEFAULT_EMPRESA_ID,
          run_type: 'restore_bf_22h',
          month: monthStr,
          ml_new_orders: 0,
          ml_cancelled_orders: 0,
          shopee_new_orders: 0,
          shopee_cancelled_orders: 0,
          stock_deducted_units: 0,
          stock_restored_units: 0,
          status: 'ok',
          details: restoreRes
        })
      });
      return res.status(200).json({ ok: true, mode: 'restore_bf', ...restoreRes });
    }

    if (mode === 'boost_shopee') {
      const shopeeToken = await getValidShopeeToken();
      if (!shopeeToken) {
        return res.status(400).json({ ok: false, error: 'Conta Shopee não conectada.' });
      }
      const snapshot = await supaFetch('rpc/sync_get_catalog_snapshot', { method: 'POST', body: '{}' });
      const allListings = snapshot?.listings || [];
      const boostFtsMap = new Map();
      (snapshot?.fts || []).forEach((row) => {
        const indice = row?.data?.indiceFt || row.id;
        if (indice) boostFtsMap.set(indice, row.data);
      });
      const isAutoCron = String(req.query?.auto || '') === '1' || runType === 'cron_boost';
      const boostRes = await autoBoostShopeeItems(shopeeToken, allListings, { forceManual: !isAutoCron, ftsDataMap: boostFtsMap });
      return res.status(200).json({ ok: true, mode: 'boost_shopee', ...boostRes });
    }

    if (mode === 'autopilot' || mode === 'autopilot_simulate' || mode === 'autopilot_cron') {
      const userAuthHeader = req.headers['authorization'] || null;
      const isCronAutopilot = mode === 'autopilot_cron';
      const [snapshot, channelDefaultsRows, mlToken, shopeeToken] = await Promise.all([
        supaFetch('rpc/sync_get_catalog_snapshot', { method: 'POST', body: '{}' }),
        supaFetch('rpc/sync_get_channel_defaults', { method: 'POST', body: '{}' }).catch(() =>
          supaFetch('ecommerce_channel_defaults?select=channel_id,settings', {
            headers: userAuthHeader ? { Authorization: userAuthHeader } : {}
          }).catch(() => [])
        ),
        getValidMlToken().catch(() => null),
        getValidShopeeToken().catch(() => null)
      ]);
      const channelDefaultsByCh = new Map();
      (channelDefaultsRows || []).forEach((d) => {
        if (d?.channel_id && d?.settings) channelDefaultsByCh.set(d.channel_id, d.settings);
      });
      const ftsDataMap = new Map();
      (snapshot?.fts || []).forEach((row) => {
        const indice = row?.data?.indiceFt || row.id;
        if (indice) ftsDataMap.set(indice, row.data);
      });
      const mlOverridesByFt = new Map();
      const shopeeOverridesByFt = new Map();
      (snapshot?.overrides || []).forEach((o) => {
        if (o.channel_id === 'shopee') shopeeOverridesByFt.set(o.ft_id, o);
        else mlOverridesByFt.set(o.ft_id, o);
      });
      const apRes = await runAutopilotCycle({
        forceManual: !isCronAutopilot,
        forceSimulate: mode === 'autopilot_simulate',
        skipHourCheck: isCronAutopilot,
        userAuthHeader,
        mlToken,
        shopeeToken,
        allListings: snapshot?.listings || [],
        ftsDataMap,
        mlOverridesByFt,
        shopeeOverridesByFt,
        channelDefaultsByCh
      });
      return res.status(200).json({ ok: true, mode, ...apRes });
    }

    if (mode === 'publish_instagram') {
      const igRes = await autoPublishScheduledInstagramPosts();
      return res.status(200).json({ ok: true, mode: 'publish_instagram', ...igRes });
    }

    // 1. Carrega FTs, Listings, Overrides e Channel Defaults (via RPCs seguros) e Pedidos já sincronizados do mês
    const [snapshot, existingSynced, channelDefaultsRows] = await Promise.all([
      supaFetch('rpc/sync_get_catalog_snapshot', { method: 'POST', body: '{}' }),
      supaFetch(`marketplace_orders_synced?month=eq.${encodeURIComponent(monthStr)}&select=*`),
      supaFetch('rpc/sync_get_channel_defaults', { method: 'POST', body: '{}' }).catch(() =>
        supaFetch('ecommerce_channel_defaults?select=channel_id,settings').catch(() => [])
      )
    ]);
    const channelDefaultsByCh = new Map();
    (channelDefaultsRows || []).forEach((d) => {
      if (d?.channel_id && d?.settings) channelDefaultsByCh.set(d.channel_id, d.settings);
    });
    const ftRows = snapshot?.fts || [];
    const allListings = snapshot?.listings || [];
    const allOverrides = snapshot?.overrides || [];

    const ftsRowMap = new Map();
    const ftsDataMap = new Map();
    const ftsList = [];
    (ftRows || []).forEach((row) => {
      const indice = row?.data?.indiceFt || row.id;
      if (indice) {
        ftsRowMap.set(indice, row);
        ftsDataMap.set(indice, row.data);
        ftsList.push(row.data);
      }
    });

    const mlListingsById = new Map();
    const shopeeListingsById = new Map();
    (allListings || []).forEach((l) => {
      if (l.platform === 'shopee') shopeeListingsById.set(String(l.ml_item_id), l);
      else mlListingsById.set(String(l.ml_item_id), l);
    });

    const mlOverridesByFt = new Map();
    const shopeeOverridesByFt = new Map();
    (allOverrides || []).forEach((o) => {
      if (o.channel_id === 'shopee') shopeeOverridesByFt.set(o.ft_id, o);
      else mlOverridesByFt.set(o.ft_id, o);
    });

    const existingSyncedMap = new Map();
    (existingSynced || []).forEach((row) => {
      existingSyncedMap.set(`${row.platform}__${row.order_id}__${row.order_item_key}`, row);
    });

    const summary = {
      ok: true,
      mode,
      runType,
      month: monthStr,
      timestamp: new Date().toISOString(),
      ml: { skipped: false, error: null },
      shopee: { skipped: false, error: null },
      stockDeductedUnits: 0,
      stockRestoredUnits: 0
    };

    // 2. Sincroniza Mercado Livre
    try {
      const mlToken = await getValidMlToken();
      if (!mlToken) {
        summary.ml = { skipped: true, reason: 'Conta ML não conectada' };
      } else {
        const mlOrders = await fetchMlOrdersForMonth(mlToken, monthStr);
        const mlRes = await processPlatformOrders({
          platform: 'ml',
          orders: mlOrders,
          monthStr,
          isBaseline,
          listingsById: mlListingsById,
          ftsRowMap,
          ftsDataMap,
          ftsList,
          existingSyncedMap,
          overridesByFt: mlOverridesByFt
        });
        const mlStocksSynced = await syncMlListingsStocks(mlToken, allListings).catch((e) => ({ error: e?.message || String(e) }));
        const mlPromoRenew = await autoRenewMlPromos(mlToken, allListings, {
          ftsDataMap,
          mlOverridesByFt,
          channelDefaultsByCh
        }).catch((e) => ({ error: e?.message || String(e) }));
        summary.ml = { ...mlRes, listingsStockSynced: mlStocksSynced, promoAutoRenew: mlPromoRenew };
        summary.stockDeductedUnits += mlRes.stockDeductedUnits;
        summary.stockRestoredUnits += mlRes.stockRestoredUnits;
      }
    } catch (err) {
      summary.ml = { error: err?.message || String(err) };
    }

    // 3. Sincroniza Shopee
    try {
      const shopeeToken = await getValidShopeeToken();
      if (!shopeeToken) {
        summary.shopee = { skipped: true, reason: 'Conta Shopee não conectada' };
      } else {
        const shopeeOrders = await fetchShopeeOrdersForMonth(shopeeToken, monthStr);
        const shopeeRes = await processPlatformOrders({
          platform: 'shopee',
          orders: shopeeOrders,
          monthStr,
          isBaseline,
          listingsById: shopeeListingsById,
          ftsRowMap,
          ftsDataMap,
          ftsList,
          existingSyncedMap,
          overridesByFt: shopeeOverridesByFt
        });
        const shopeeStocksSynced = await syncShopeeListingsStocks(shopeeToken, allListings).catch((e) => ({ error: e?.message || String(e) }));
        const shopeePromoRenew = await autoRenewShopeePromos(shopeeToken, {
          shopeeListingsById,
          ftsDataMap,
          shopeeOverridesByFt,
          channelDefaultsByCh
        }).catch((e) => ({ error: e?.message || String(e) }));
        const shopeeAutoBoost = await autoBoostShopeeItems(shopeeToken, allListings, { ftsDataMap }).catch((e) => ({ error: e?.message || String(e) }));
        summary.shopee = { ...shopeeRes, listingsStockSynced: shopeeStocksSynced, promoAutoRenew: shopeePromoRenew, autoBoost: shopeeAutoBoost };
        summary.stockDeductedUnits += shopeeRes.stockDeductedUnits;
        summary.stockRestoredUnits += shopeeRes.stockRestoredUnits;
      }
    } catch (err) {
      summary.shopee = { error: err?.message || String(err) };
    }

    // 4. Persiste somente as FTs que tiveram alteração real de estoque (via RPC seguro)
    const dirtyFts = Array.from(ftsRowMap.values()).filter((r) => r._dirty);
    if (dirtyFts.length > 0) {
      await supaFetch('rpc/sync_apply_marketplace_updates', {
        method: 'POST',
        body: JSON.stringify({
          p_sales: [],
          p_overrides: [],
          p_ft_stocks: dirtyFts.map((ftRow) => ({
            id: ftRow.id,
            estoque: ftRow.estoque,
            data: ftRow.data
          }))
        })
      });
    }

    // 4.1. Auto-Divisão / Auto-Rebalanceamento 50/50 contínuo nos Marketplaces (ML + Shopee)
    // Prioriza FTs com venda/cancelamento agora e depois corrige qualquer outro produto simples/variação desalinhado!
    if (!isBaseline) {
      try {
        const [mlTokReb, shpTokReb] = await Promise.all([
          getValidMlToken().catch(() => null),
          getValidShopeeToken().catch(() => null)
        ]);
        const dirtySet = new Set(dirtyFts.map((r) => r.id));
        const orderedFts = [
          ...dirtyFts,
          ...Array.from(ftsRowMap.values()).filter((r) => !dirtySet.has(r.id))
        ];
        summary.stockSplitRebalance = await rebalanceMarketplacesForDirtyFts({
          dirtyFts: orderedFts,
          allListings,
          mlToken: mlTokReb,
          shopeeToken: shpTokReb,
          maxApiUpdates: 30
        });
      } catch (rebErr) {
        summary.stockSplitRebalance = { error: rebErr?.message || String(rebErr) };
      }
    }

    // 4.5. Executa o Piloto Automático 1x/dia às 04h BRT (se ativado ou em modo simulação)
    try {
      const [mlTokAp, shpTokAp] = await Promise.all([
        getValidMlToken().catch(() => null),
        getValidShopeeToken().catch(() => null)
      ]);
      summary.autopilot = await runAutopilotCycle({
        forceManual: false,
        forceSimulate: false,
        mlToken: mlTokAp,
        shopeeToken: shpTokAp,
        allListings,
        ftsDataMap,
        mlOverridesByFt,
        shopeeOverridesByFt,
        channelDefaultsByCh
      });
    } catch (apErr) {
      summary.autopilot = { error: apErr?.message || String(apErr) };
    }

    // 4.6. Publica posts agendados do Instagram vencidos (se conta conectada e autoPublish ativo)
    try {
      summary.instagram = await autoPublishScheduledInstagramPosts();
    } catch (igErr) {
      summary.instagram = { error: igErr?.message || String(igErr) };
    }

    const overallStatus =
      summary.ml?.error && summary.shopee?.error
        ? 'error'
        : summary.ml?.error || summary.shopee?.error
          ? 'partial'
          : 'ok';

    // 5. Grava log da execução em marketplace_sync_logs
    await supaFetch('marketplace_sync_logs', {
      method: 'POST',
      body: JSON.stringify({
        empresa_id: DEFAULT_EMPRESA_ID,
        run_type: runType,
        month: monthStr,
        ml_new_orders: summary.ml?.newOrdersCount || 0,
        ml_cancelled_orders: summary.ml?.cancelledOrdersCount || 0,
        shopee_new_orders: summary.shopee?.newOrdersCount || 0,
        shopee_cancelled_orders: summary.shopee?.cancelledOrdersCount || 0,
        stock_deducted_units: summary.stockDeductedUnits,
        stock_restored_units: summary.stockRestoredUnits,
        status: overallStatus,
        details: {
          ml: summary.ml,
          shopee: summary.shopee,
          stockSplitRebalance: summary.stockSplitRebalance || null,
          autopilot: summary.autopilot
            ? {
                ran: !!summary.autopilot.ran,
                mode: summary.autopilot.mode || null,
                reason: summary.autopilot.reason || null,
                actionsCount: summary.autopilot.actionsCount || 0,
                persistedOnServer: !!summary.autopilot.persistedOnServer,
                error: summary.autopilot.error || null
              }
            : null,
          dirtyFtsCount: dirtyFts.length
        }
      })
    });

    return res.status(200).json({ ...summary, status: overallStatus, dirtyFtsCount: dirtyFts.length });
  } catch (error) {
    console.error('[sync-sales] Erro fatal:', error);
    return res.status(500).json({
      ok: false,
      error: error?.message || String(error)
    });
  }
}
