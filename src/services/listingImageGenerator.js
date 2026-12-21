// ============================================================================
// GERADOR VISUAL DE FOTOS PARA MARKETPLACES (1200x1200 — 100% GRÁTIS VIA CANVAS)
// - Foto Técnica Minimalista de Medidas Reais (linhas finas + losangos alinhados
//   automaticamente ao contorno da peça + Logo A&M 3D + detalhes discretos)
// - Normalizador 1200x1200 JPEG puro para upload seguro em ML / Shopee / Site
// ============================================================================

async function loadImageCorsSafe(src) {
  if (!src) return null;
  const loadDirect = (url) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = (e) => reject(e);
      img.src = url;
    });

  if (src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('/')) {
    return await loadDirect(src);
  }
  try {
    return await loadDirect(src);
  } catch {
    const proxied = `/api/instagram-publish?img_proxy=${encodeURIComponent(src)}`;
    return await loadDirect(proxied);
  }
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

// Extrai { largura, altura, profundidade } a partir de strings como "22x24x6", "12 x 8 cm", etc.
export function parseDimensionParts(raw = '') {
  const nums = String(raw || '')
    .replace(/,/g, '.')
    .match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length === 0) {
    return { largura: '', altura: '', profundidade: '' };
  }
  if (nums.length === 1) {
    return { largura: nums[0], altura: nums[0], profundidade: '' };
  }
  if (nums.length === 2) {
    return { largura: nums[0], altura: nums[1], profundidade: '' };
  }
  return { largura: nums[0], altura: nums[1], profundidade: nums[2] };
}

// Detecta o bounding box exato de um objeto sobre fundo branco/transparente
function detectContentBoundingBox(img, whiteThreshold = 240, minCoverage = 0.003) {
  try {
    const maxScan = 360;
    const scale = Math.min(1, maxScan / Math.max(img.width, img.height));
    const sw = Math.max(16, Math.round(img.width * scale));
    const sh = Math.max(16, Math.round(img.height * scale));

    const off = document.createElement('canvas');
    off.width = sw;
    off.height = sh;
    const octx = off.getContext('2d', { willReadFrequently: true });
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, sw, sh);
    octx.drawImage(img, 0, 0, sw, sh);

    const { data } = octx.getImageData(0, 0, sw, sh);

    const isContent = (idx) => {
      const a = data[idx + 3];
      if (a < 25) return false;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      return r < whiteThreshold || g < whiteThreshold || b < whiteThreshold;
    };

    // Verifica se as bordas da imagem são majoritariamente brancas (foto de estúdio/recortada)
    let borderTotal = 0;
    let borderNonWhite = 0;
    for (let x = 0; x < sw; x += 2) {
      borderTotal += 2;
      if (isContent((0 * sw + x) * 4)) borderNonWhite++;
      if (isContent(((sh - 1) * sw + x) * 4)) borderNonWhite++;
    }
    for (let y = 0; y < sh; y += 2) {
      borderTotal += 2;
      if (isContent((y * sw + 0) * 4)) borderNonWhite++;
      if (isContent((y * sw + (sw - 1)) * 4)) borderNonWhite++;
    }
    const isWhiteBgPhoto = borderTotal > 0 && borderNonWhite / borderTotal < 0.32;
    if (!isWhiteBgPhoto) {
      return {
        sx: 0,
        sy: 0,
        sw: img.width,
        sh: img.height,
        isWhiteBg: false,
      };
    }

    const rowMinPixels = Math.max(2, Math.floor(sw * minCoverage));
    const colMinPixels = Math.max(2, Math.floor(sh * minCoverage));

    let minY = 0;
    for (let y = 0; y < sh; y++) {
      let hits = 0;
      for (let x = 0; x < sw; x++) {
        if (isContent((y * sw + x) * 4)) hits++;
      }
      if (hits >= rowMinPixels) {
        minY = y;
        break;
      }
    }

    let maxY = sh - 1;
    for (let y = sh - 1; y >= minY; y--) {
      let hits = 0;
      for (let x = 0; x < sw; x++) {
        if (isContent((y * sw + x) * 4)) hits++;
      }
      if (hits >= rowMinPixels) {
        maxY = y;
        break;
      }
    }

    let minX = 0;
    for (let x = 0; x < sw; x++) {
      let hits = 0;
      for (let y = minY; y <= maxY; y++) {
        if (isContent((y * sw + x) * 4)) hits++;
      }
      if (hits >= colMinPixels) {
        minX = x;
        break;
      }
    }

    let maxX = sw - 1;
    for (let x = sw - 1; x >= minX; x--) {
      let hits = 0;
      for (let y = minY; y <= maxY; y++) {
        if (isContent((y * sw + x) * 4)) hits++;
      }
      if (hits >= colMinPixels) {
        maxX = x;
        break;
      }
    }

    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    if (bw < sw * 0.12 || bh < sh * 0.12) {
      return { sx: 0, sy: 0, sw: img.width, sh: img.height, isWhiteBg: true };
    }

    // Margem mínima de respiro (2px) para não cortar sombra suave de contato
    const padX = Math.max(1, Math.round(sw * 0.008));
    const padY = Math.max(1, Math.round(sh * 0.008));
    const sx = Math.max(0, Math.floor(((minX - padX) / sw) * img.width));
    const sy = Math.max(0, Math.floor(((minY - padY) / sh) * img.height));
    const ex = Math.min(img.width, Math.ceil(((maxX + 1 + padX) / sw) * img.width));
    const ey = Math.min(img.height, Math.ceil(((maxY + 1 + padY) / sh) * img.height));

    return {
      sx,
      sy,
      sw: Math.max(10, ex - sx),
      sh: Math.max(10, ey - sy),
      isWhiteBg: true,
    };
  } catch {
    return { sx: 0, sy: 0, sw: img.width, sh: img.height, isWhiteBg: false };
  }
}

function drawDiamond(ctx, cx, cy, radius = 9, color = '#1f2937') {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx + radius, cy);
  ctx.lineTo(cx, cy + radius);
  ctx.lineTo(cx - radius, cy);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function formatCmNumber(val) {
  const s = String(val || '').trim().replace(/cm$/i, '').trim();
  if (!s) return '';
  return s.replace('.', ',');
}

function drawTwoToneMeasure(ctx, numStr, unitStr, x, y, { fontSize = 54, vertical = false } = {}) {
  ctx.save();
  ctx.translate(x, y);
  if (vertical) ctx.rotate(-Math.PI / 2);

  const numFont = `400 ${fontSize}px "Segoe UI", "Helvetica Neue", Inter, Arial, sans-serif`;
  const unitFont = `700 ${fontSize}px "Segoe UI", "Helvetica Neue", Inter, Arial, sans-serif`;

  ctx.font = numFont;
  const numW = ctx.measureText(numStr).width;
  ctx.font = unitFont;
  const unitW = ctx.measureText(unitStr).width;
  const totalW = numW + 4 + unitW;
  const startX = -totalW / 2;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // Número em tom bronze/taupe suave sofisticado (estilo catálogo editorial)
  ctx.font = numFont;
  ctx.fillStyle = '#9c7c65';
  ctx.fillText(numStr, startX, 0);

  // Unidade "cm" em grafite escuro nítido
  ctx.font = unitFont;
  ctx.fillStyle = '#262a33';
  ctx.fillText(unitStr, startX + numW + 4, 0);

  ctx.restore();
}

export async function normalizeToSquareMarketplaceBlob(src, size = 1200, quality = 0.91) {
  const img = await loadImageCorsSafe(src);
  if (!img) throw new Error('Não foi possível carregar a imagem para normalização.');

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const scale = Math.min(size / img.width, size / img.height);
  const dw = Math.round(img.width * scale);
  const dh = Math.round(img.height * scale);
  ctx.drawImage(img, Math.round((size - dw) / 2), Math.round((size - dh) / 2), dw, dh);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('Falha ao converter imagem para JPEG 1200×1200.'));
        resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

export async function generateDimensionsInfographic({
  photoUrl,
  productName = 'Peça em Impressão 3D',
  medidasSemCaixa = '',
  larguraCm = '',
  alturaCm = '',
  profundidadeCm = '',
  pesoGramas = '',
  material = 'PLA Premium',
  cor = '',
  extraDetail = '',
  showLogo = true,
  showDetailsFooter = true,
  logoUrl = '/logo.png',
}) {
  const W = 1200;
  const H = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1. Fundo branco puro de estúdio (#FFFFFF) — ultra limpo e profissional
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Resolve medidas finais (prioriza campos explícitos; fallback para parse de medidasSemCaixa)
  const parsed = parseDimensionParts(medidasSemCaixa);
  const widthVal = formatCmNumber(larguraCm !== '' ? larguraCm : parsed.largura);
  const heightVal = formatCmNumber(alturaCm !== '' ? alturaCm : parsed.altura);
  const depthVal = formatCmNumber(profundidadeCm !== '' ? profundidadeCm : parsed.profundidade);

  // 2. Cabeçalho minimalista (Logo A&M 3D sutil à esquerda + título discreto à direita)
  const hasHeader = Boolean(showLogo || productName);
  const headerBottomY = hasHeader ? 128 : 48;

  if (showLogo) {
    try {
      const logoImg = await loadImageCorsSafe(logoUrl);
      if (logoImg) {
        const lBox = detectContentBoundingBox(logoImg, 244, 0.002);
        const maxLogoW = 165;
        const maxLogoH = 88;
        const lScale = Math.min(maxLogoW / lBox.sw, maxLogoH / lBox.sh);
        const ldw = Math.round(lBox.sw * lScale);
        const ldh = Math.round(lBox.sh * lScale);
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.drawImage(logoImg, lBox.sx, lBox.sy, lBox.sw, lBox.sh, 54, Math.round(24 + (maxLogoH - ldh) / 2), ldw, ldh);
        ctx.restore();
      }
    } catch {
      // fallback discreto de texto se a logo não carregar
      ctx.fillStyle = '#334155';
      ctx.font = '800 28px "Segoe UI", Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('A&M 3D', 58, 68);
    }
  }

  if (hasHeader) {
    const cleanName = String(productName || '').trim();
    const shortName = cleanName.length > 44 ? `${cleanName.slice(0, 41).trim()}...` : cleanName;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 16px "Segoe UI", Inter, sans-serif';
    ctx.fillText('DIMENSÕES APROXIMADAS', W - 56, 40);
    if (shortName) {
      ctx.fillStyle = '#1e293b';
      ctx.font = '600 25px "Segoe UI", Inter, sans-serif';
      ctx.fillText(shortName, W - 56, 66);
    }

    // Linha divisória hairline quase invisível
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(56, 126);
    ctx.lineTo(W - 56, 126);
    ctx.stroke();
  }

  // 3. Zona principal da peça (com espaço generoso à direita para Altura e embaixo para Largura)
  const footerReserve = showDetailsFooter ? 112 : 36;
  const rightDimReserve = heightVal ? 215 : 80;
  const bottomDimReserve = widthVal ? 150 : 60;
  const leftPad = heightVal ? 110 : 80;

  const zoneLeft = leftPad;
  const zoneTop = headerBottomY + 34;
  const zoneW = W - leftPad - rightDimReserve;
  const zoneH = H - zoneTop - bottomDimReserve - footerReserve;

  let prodLeft = zoneLeft + 40;
  let prodTop = zoneTop + 30;
  let prodRight = zoneLeft + zoneW - 40;
  let prodBottom = zoneTop + zoneH - 30;

  const img = await loadImageCorsSafe(photoUrl);
  if (img) {
    const bbox = detectContentBoundingBox(img, 240, 0.003);
    const scale = Math.min(zoneW / bbox.sw, zoneH / bbox.sh);
    const dw = Math.round(bbox.sw * scale);
    const dh = Math.round(bbox.sh * scale);
    const dx = Math.round(zoneLeft + (zoneW - dw) / 2);
    const dy = Math.round(zoneTop + (zoneH - dh) / 2);

    ctx.save();
    if (!bbox.isWhiteBg) {
      drawRoundedRect(ctx, dx, dy, dw, dh, 20);
      ctx.clip();
    }
    ctx.drawImage(img, bbox.sx, bbox.sy, bbox.sw, bbox.sh, dx, dy, dw, dh);
    ctx.restore();

    prodLeft = dx;
    prodTop = dy;
    prodRight = dx + dw;
    prodBottom = dy + dh;
  }

  // 4. Linhas finas de cota com losangos (◆━━━━━━━◆) alinhadas no pixel exato da peça!
  const lineColor = '#1f2937';
  const guideColor = '#e2e8f0';

  // 4A. Cota VERTICAL à direita (ALTURA)
  if (heightVal) {
    const vLineX = Math.min(W - 148, prodRight + 54);
    const y1 = prodTop + 6;
    const y2 = prodBottom - 6;

    // Guias pontilhadas ultra suaves ligando topo/base da peça à linha de cota
    ctx.save();
    ctx.strokeStyle = guideColor;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(prodRight + 10, y1);
    ctx.lineTo(vLineX - 14, y1);
    ctx.moveTo(prodRight + 10, y2);
    ctx.lineTo(vLineX - 14, y2);
    ctx.stroke();
    ctx.restore();

    // Linha principal fina e nítida
    ctx.save();
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(vLineX, y1);
    ctx.lineTo(vLineX, y2);
    ctx.stroke();
    ctx.restore();

    drawDiamond(ctx, vLineX, y1, 9, lineColor);
    drawDiamond(ctx, vLineX, y2, 9, lineColor);

    // Texto rotacionado "-90°" igual ao estilo do print (25cm)
    drawTwoToneMeasure(ctx, heightVal, 'cm', vLineX + 54, (y1 + y2) / 2, {
      fontSize: 54,
      vertical: true,
    });
  }

  // 4B. Cota HORIZONTAL embaixo (LARGURA)
  if (widthVal) {
    const hLineY = Math.min(H - footerReserve - 86, prodBottom + 44);
    const x1 = prodLeft + 6;
    const x2 = prodRight - 6;

    ctx.save();
    ctx.strokeStyle = guideColor;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(x1, prodBottom + 10);
    ctx.lineTo(x1, hLineY - 14);
    ctx.moveTo(x2, prodBottom + 10);
    ctx.lineTo(x2, hLineY - 14);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, hLineY);
    ctx.lineTo(x2, hLineY);
    ctx.stroke();
    ctx.restore();

    drawDiamond(ctx, x1, hLineY, 9, lineColor);
    drawDiamond(ctx, x2, hLineY, 9, lineColor);

    drawTwoToneMeasure(ctx, widthVal, 'cm', (x1 + x2) / 2, hLineY + 46, {
      fontSize: 54,
      vertical: false,
    });
  }

  // 5. Rodapé editorial ultra-discreto com detalhes técnicos da peça
  if (showDetailsFooter) {
    const lineY = H - 86;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(76, lineY);
    ctx.lineTo(W - 76, lineY);
    ctx.stroke();

    const detailItems = [];
    if (depthVal) detailItems.push({ label: 'Profundidade', value: `${depthVal} cm` });
    if (material) detailItems.push({ label: 'Material', value: String(material).trim() });
    if (pesoGramas && Number(String(pesoGramas).replace(/[^0-9.]/g, '')) > 0) {
      detailItems.push({ label: 'Peso aprox.', value: `${String(pesoGramas).replace(/[^0-9.,]/g, '')} g` });
    }
    if (extraDetail && String(extraDetail).trim()) {
      detailItems.push({ label: 'Detalhe', value: String(extraDetail).trim() });
    } else if (cor && String(cor).trim() && detailItems.length < 4) {
      const cleanCor = String(cor).trim();
      detailItems.push({ label: 'Cor', value: cleanCor.length > 26 ? `${cleanCor.slice(0, 24)}...` : cleanCor });
    }
    if (detailItems.length < 3) {
      detailItems.push({ label: 'Fabricação', value: 'Impressão 3D de Precisão' });
    }

    // Mede largura total para centralizar perfeitamente
    const sepGap = 28;
    const labelFont = '600 20px "Segoe UI", Inter, sans-serif';
    const valFont = '700 21px "Segoe UI", Inter, sans-serif';

    const measured = detailItems.slice(0, 4).map((item) => {
      ctx.font = labelFont;
      const lw = ctx.measureText(`${item.label}: `).width;
      ctx.font = valFont;
      const vw = ctx.measureText(item.value).width;
      return { ...item, lw, vw, total: lw + vw };
    });

    const totalRowW =
      measured.reduce((s, m) => s + m.total, 0) + Math.max(0, measured.length - 1) * (sepGap * 2 + 2);

    // Se ficar largo demais, reduz levemente a fonte automaticamente
    const fitScale = totalRowW > W - 120 ? (W - 120) / totalRowW : 1;
    const rowY = H - 44;

    ctx.save();
    ctx.translate(W / 2, rowY);
    ctx.scale(fitScale, fitScale);
    let cursorX = -totalRowW / 2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    measured.forEach((m, idx) => {
      ctx.font = labelFont;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`${m.label}: `, cursorX, 0);
      cursorX += m.lw;

      ctx.font = valFont;
      ctx.fillStyle = '#1e293b';
      ctx.fillText(m.value, cursorX, 0);
      cursorX += m.vw;

      if (idx < measured.length - 1) {
        cursorX += sepGap;
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cursorX, -11);
        ctx.lineTo(cursorX, 11);
        ctx.stroke();
        cursorX += sepGap + 2;
      }
    });
    ctx.restore();
  }

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao gerar foto de medidas.'))), 'image/jpeg', 0.93);
  });
  return {
    blob,
    dataUrl: canvas.toDataURL('image/jpeg', 0.93),
  };
}
