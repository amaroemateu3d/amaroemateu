// ============================================================================
// GERADOR VISUAL DE FOTOS PARA MARKETPLACES (1200x1200 — 100% GRÁTIS VIA CANVAS)
// - Foto Técnica Minimalista de Medidas Reais:
//     • Detecta automaticamente o fundo claro (mesmo off-white / cinza claro)
//       e limpa para branco puro (#FFFFFF) sem deixar borda quadrada!
//     • Encontra a silhueta exata do PRODUTO (ponta a ponta) e alinha as linhas
//       finas de cota (◆━━━━━◆) diretamente na peça, não no quadro da imagem!
//     • Usa as cores padrão da marca A&M 3D (roxo/lavanda/grafite + Logo limpa).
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

// Extrai { largura, altura, profundidade } a partir de strings como "22x24x6", "17 x 17 cm", etc.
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

// Analisa o fundo real da foto (amostrando as bordas/cantos), limpa fundo claro/off-white para #FFFFFF
// e devolve um canvas limpo + o retângulo EXATO da silhueta do produto!
function extractCleanStudioSubject(img, { subjectThreshold = 26, bleachThreshold = 22, minCoverage = 0.0025 } = {}) {
  const maxWork = 1000;
  const scale = Math.min(1, maxWork / Math.max(img.width, img.height));
  const w = Math.max(32, Math.round(img.width * scale));
  const h = Math.max(32, Math.round(img.height * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wctx = work.getContext('2d', { willReadFrequently: true });
  wctx.fillStyle = '#ffffff';
  wctx.fillRect(0, 0, w, h);
  wctx.drawImage(img, 0, 0, w, h);

  const imgData = wctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // 1. Amostra todos os pixels da moldura externa (3px de borda) para descobrir a cor real do fundo
  const borderR = [];
  const borderG = [];
  const borderB = [];
  const step = Math.max(1, Math.floor(Math.min(w, h) / 140));
  const pushPx = (x, y) => {
    const i = (y * w + x) * 4;
    if (data[i + 3] < 30) {
      borderR.push(255);
      borderG.push(255);
      borderB.push(255);
    } else {
      borderR.push(data[i]);
      borderG.push(data[i + 1]);
      borderB.push(data[i + 2]);
    }
  };
  for (let x = 0; x < w; x += step) {
    pushPx(x, 1);
    pushPx(x, h - 2);
  }
  for (let y = 0; y < h; y += step) {
    pushPx(1, y);
    pushPx(w - 2, y);
  }

  const median = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)] ?? 255;
  };
  const bgR = median(borderR);
  const bgG = median(borderG);
  const bgB = median(borderB);
  const bgLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;

  // Checa quão uniforme é a borda (se >= 72% dos pixels da borda estão próximos da cor mediana e o fundo é claro)
  let uniformCount = 0;
  for (let i = 0; i < borderR.length; i++) {
    const d = Math.abs(borderR[i] - bgR) + Math.abs(borderG[i] - bgG) + Math.abs(borderB[i] - bgB);
    if (d <= 45) uniformCount++;
  }
  const borderUniformity = borderR.length ? uniformCount / borderR.length : 0;
  const isStudioLightBg = bgLuma >= 195 && borderUniformity >= 0.72;

  if (!isStudioLightBg) {
    return {
      canvas: work,
      sx: 0,
      sy: 0,
      sw: w,
      sh: h,
      isStudioBg: false,
    };
  }

  // Distância de cor de cada pixel em relação ao fundo amostrado (funciona tanto p/ branco puro quanto cinza claro #EFEFEF!)
  const colorDist = (idx) => {
    if (data[idx + 3] < 25) return 0;
    const dr = data[idx] - bgR;
    const dg = data[idx + 1] - bgG;
    const db = data[idx + 2] - bgB;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  // 2. Flood-fill rápido a partir das 4 bordas para identificar o fundo contínuo (sem apagar detalhes brancos DENTRO do produto!)
  const totalPx = w * h;
  const isBgMask = new Uint8Array(totalPx);
  const queue = new Int32Array(totalPx);
  let qHead = 0;
  let qTail = 0;

  const tryEnqueue = (px) => {
    if (isBgMask[px]) return;
    const d = colorDist(px * 4);
    // Só marca como fundo se for parecido com a cor de fundo E claro/neutro
    const i = px * 4;
    const sat = Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
    if (d <= bleachThreshold && sat <= 24) {
      isBgMask[px] = 1;
      queue[qTail++] = px;
    }
  };

  for (let x = 0; x < w; x++) {
    tryEnqueue(x);
    tryEnqueue((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    tryEnqueue(y * w);
    tryEnqueue(y * w + (w - 1));
  }

  while (qHead < qTail) {
    const p = queue[qHead++];
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) tryEnqueue(p - 1);
    if (x < w - 1) tryEnqueue(p + 1);
    if (y > 0) tryEnqueue(p - w);
    if (y < h - 1) tryEnqueue(p + w);
  }

  // 3. Limpa o fundo conectado para branco puro #FFFFFF (eliminando 100% o quadrado acinzentado!)
  //    e suaviza a borda imediata (anti-aliasing natural)
  for (let p = 0; p < totalPx; p++) {
    const i = p * 4;
    if (isBgMask[p]) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = 255;
    } else {
      // Se o pixel é uma sombra muito fraca quase branca fora do produto, clareia levemente para harmonizar com #FFFFFF
      const d = colorDist(i);
      const sat = Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
      if (d < bleachThreshold * 1.15 && sat < 18 && data[i] > 215 && data[i + 1] > 215 && data[i + 2] > 215) {
        const t = Math.max(0, Math.min(1, (d - bleachThreshold * 0.5) / (bleachThreshold * 0.65)));
        data[i] = Math.round(255 - (255 - data[i]) * t);
        data[i + 1] = Math.round(255 - (255 - data[i + 1]) * t);
        data[i + 2] = Math.round(255 - (255 - data[i + 2]) * t);
      }
    }
  }
  wctx.putImageData(imgData, 0, 0);

  // 4. Encontra a SILHUETA REAL DO PRODUTO (ignorando sombras muito clarinhas no chão!)
  const isSolidProductPixel = (p) => {
    if (isBgMask[p]) return false;
    const i = p * 4;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    const distFromWhite = Math.sqrt((255 - r) ** 2 + (255 - g) ** 2 + (255 - b) ** 2);
    // Produto real tem cor (saturação) OU contraste bem maior que sombra suave
    return sat >= 20 || distFromWhite >= subjectThreshold * 1.45;
  };

  const rowMin = Math.max(2, Math.floor(w * minCoverage));
  const colMin = Math.max(2, Math.floor(h * minCoverage));

  let minY = 0;
  for (let y = 0; y < h; y++) {
    let hits = 0;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      if (isSolidProductPixel(rowOff + x)) hits++;
    }
    if (hits >= rowMin) {
      minY = y;
      break;
    }
  }

  let maxY = h - 1;
  for (let y = h - 1; y >= minY; y--) {
    let hits = 0;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      if (isSolidProductPixel(rowOff + x)) hits++;
    }
    if (hits >= rowMin) {
      maxY = y;
      break;
    }
  }

  let minX = 0;
  for (let x = 0; x < w; x++) {
    let hits = 0;
    for (let y = minY; y <= maxY; y++) {
      if (isSolidProductPixel(y * w + x)) hits++;
    }
    if (hits >= colMin) {
      minX = x;
      break;
    }
  }

  let maxX = w - 1;
  for (let x = w - 1; x >= minX; x--) {
    let hits = 0;
    for (let y = minY; y <= maxY; y++) {
      if (isSolidProductPixel(y * w + x)) hits++;
    }
    if (hits >= colMin) {
      maxX = x;
      break;
    }
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  if (bw < w * 0.1 || bh < h * 0.1) {
    return { canvas: work, sx: 0, sy: 0, sw: w, sh: h, isStudioBg: true };
  }

  return {
    canvas: work,
    sx: minX,
    sy: minY,
    sw: bw,
    sh: bh,
    isStudioBg: true,
  };
}

function drawDiamond(ctx, cx, cy, radius = 8.5, color = '#4c1d95') {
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

  const numFont = `500 ${fontSize}px "Segoe UI", "Helvetica Neue", Inter, Arial, sans-serif`;
  const unitFont = `800 ${fontSize}px "Segoe UI", "Helvetica Neue", Inter, Arial, sans-serif`;

  ctx.font = numFont;
  const numW = ctx.measureText(numStr).width;
  ctx.font = unitFont;
  const unitW = ctx.measureText(unitStr).width;
  const totalW = numW + 5 + unitW;
  const startX = -totalW / 2;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // Cores padrão A&M 3D: número em roxo assinatura (#7c3aed) + unidade "cm" em grafite-índigo escuro (#1e1b4b)
  ctx.font = numFont;
  ctx.fillStyle = '#7c3aed';
  ctx.fillText(numStr, startX, 0);

  ctx.font = unitFont;
  ctx.fillStyle = '#1e1b4b';
  ctx.fillText(unitStr, startX + numW + 5, 0);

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

  // 1. Fundo branco puro de estúdio (#FFFFFF)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const parsed = parseDimensionParts(medidasSemCaixa);
  const widthVal = formatCmNumber(larguraCm !== '' ? larguraCm : parsed.largura);
  const heightVal = formatCmNumber(alturaCm !== '' ? alturaCm : parsed.altura);
  const depthVal = formatCmNumber(profundidadeCm !== '' ? profundidadeCm : parsed.profundidade);

  // 2. Cabeçalho minimalista (Logo A&M 3D limpa sem borda à esquerda + título à direita)
  const hasHeader = Boolean(showLogo || productName);
  const headerBottomY = hasHeader ? 128 : 48;

  if (showLogo) {
    try {
      const logoImg = await loadImageCorsSafe(logoUrl);
      if (logoImg) {
        const cleanLogo = extractCleanStudioSubject(logoImg, {
          subjectThreshold: 22,
          bleachThreshold: 28,
          minCoverage: 0.002,
        });
        const maxLogoW = 160;
        const maxLogoH = 86;
        const lScale = Math.min(maxLogoW / cleanLogo.sw, maxLogoH / cleanLogo.sh);
        const ldw = Math.round(cleanLogo.sw * lScale);
        const ldh = Math.round(cleanLogo.sh * lScale);
        ctx.drawImage(
          cleanLogo.canvas,
          cleanLogo.sx,
          cleanLogo.sy,
          cleanLogo.sw,
          cleanLogo.sh,
          56,
          Math.round(24 + (maxLogoH - ldh) / 2),
          ldw,
          ldh
        );
      }
    } catch {
      ctx.fillStyle = '#5b21b6';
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
    ctx.fillStyle = '#8b5cf6';
    ctx.font = '700 16px "Segoe UI", Inter, sans-serif';
    ctx.fillText('DIMENSÕES APROXIMADAS', W - 56, 38);
    if (shortName) {
      ctx.fillStyle = '#1e1b4b';
      ctx.font = '700 25px "Segoe UI", Inter, sans-serif';
      ctx.fillText(shortName, W - 56, 65);
    }

    // Linha divisória hairline lavanda ultra suave
    ctx.strokeStyle = '#ede9fe';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(56, 126);
    ctx.lineTo(W - 56, 126);
    ctx.stroke();
  }

  // 3. Zona principal da peça (recortada na silhueta exata sobre fundo branco puro!)
  const footerReserve = showDetailsFooter ? 108 : 34;
  const rightDimReserve = heightVal ? 225 : 85;
  const bottomDimReserve = widthVal ? 155 : 65;
  const leftPad = heightVal ? 115 : 85;

  const zoneLeft = leftPad;
  const zoneTop = headerBottomY + 46;
  const zoneW = W - leftPad - rightDimReserve;
  const zoneH = H - zoneTop - bottomDimReserve - footerReserve;

  let prodLeft = zoneLeft + 40;
  let prodTop = zoneTop + 30;
  let prodRight = zoneLeft + zoneW - 40;
  let prodBottom = zoneTop + zoneH - 30;

  const img = await loadImageCorsSafe(photoUrl);
  if (img) {
    const subject = extractCleanStudioSubject(img, {
      subjectThreshold: 26,
      bleachThreshold: 24,
      minCoverage: 0.0025,
    });
    const scale = Math.min(zoneW / subject.sw, zoneH / subject.sh);
    const dw = Math.round(subject.sw * scale);
    const dh = Math.round(subject.sh * scale);
    const dx = Math.round(zoneLeft + (zoneW - dw) / 2);
    const dy = Math.round(zoneTop + (zoneH - dh) / 2);

    ctx.save();
    if (!subject.isStudioBg) {
      drawRoundedRect(ctx, dx, dy, dw, dh, 20);
      ctx.clip();
    }
    ctx.drawImage(subject.canvas, subject.sx, subject.sy, subject.sw, subject.sh, dx, dy, dw, dh);
    ctx.restore();

    prodLeft = dx;
    prodTop = dy;
    prodRight = dx + dw;
    prodBottom = dy + dh;
  }

  // 4. Linhas finas de cota com losangos (◆━━━━━━━◆) nas cores padrão A&M 3D, alinhadas à SILHUETA EXATA da peça!
  const lineColor = '#4c1d95'; // Roxo escuro refinado (harmoniza com a logo A&M 3D!)
  const guideColor = '#ddd6fe'; // Lavanda suave

  // 4A. Cota VERTICAL à direita (ALTURA exata do topo à base da peça)
  if (heightVal) {
    const vLineX = Math.min(W - 146, prodRight + 56);
    const y1 = prodTop;
    const y2 = prodBottom;

    // Guias pontilhadas discretas conectando o topo e a base exatos da peça à linha de cota
    ctx.save();
    ctx.strokeStyle = guideColor;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(prodRight + 8, y1);
    ctx.lineTo(vLineX - 13, y1);
    ctx.moveTo(prodRight + 8, y2);
    ctx.lineTo(vLineX - 13, y2);
    ctx.stroke();
    ctx.restore();

    // Linha principal fina e nítida
    ctx.save();
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(vLineX, y1);
    ctx.lineTo(vLineX, y2);
    ctx.stroke();
    ctx.restore();

    drawDiamond(ctx, vLineX, y1, 8.5, lineColor);
    drawDiamond(ctx, vLineX, y2, 8.5, lineColor);

    drawTwoToneMeasure(ctx, heightVal, 'cm', vLineX + 54, (y1 + y2) / 2, {
      fontSize: 54,
      vertical: true,
    });
  }

  // 4B. Cota HORIZONTAL embaixo (LARGURA exata da ponta esquerda à direita da peça)
  if (widthVal) {
    const hLineY = Math.min(H - footerReserve - 84, prodBottom + 48);
    const x1 = prodLeft;
    const x2 = prodRight;

    ctx.save();
    ctx.strokeStyle = guideColor;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(x1, prodBottom + 8);
    ctx.lineTo(x1, hLineY - 13);
    ctx.moveTo(x2, prodBottom + 8);
    ctx.lineTo(x2, hLineY - 13);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, hLineY);
    ctx.lineTo(x2, hLineY);
    ctx.stroke();
    ctx.restore();

    drawDiamond(ctx, x1, hLineY, 8.5, lineColor);
    drawDiamond(ctx, x2, hLineY, 8.5, lineColor);

    drawTwoToneMeasure(ctx, widthVal, 'cm', (x1 + x2) / 2, hLineY + 46, {
      fontSize: 54,
      vertical: false,
    });
  }

  // 5. Rodapé editorial ultra-discreto nas cores A&M 3D
  if (showDetailsFooter) {
    const lineY = H - 84;
    ctx.strokeStyle = '#ede9fe';
    ctx.lineWidth = 2;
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
    const fitScale = totalRowW > W - 120 ? (W - 120) / totalRowW : 1;
    const rowY = H - 42;

    ctx.save();
    ctx.translate(W / 2, rowY);
    ctx.scale(fitScale, fitScale);
    let cursorX = -totalRowW / 2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    measured.forEach((m, idx) => {
      ctx.font = labelFont;
      ctx.fillStyle = '#7c3aed';
      ctx.fillText(`${m.label}: `, cursorX, 0);
      cursorX += m.lw;

      ctx.font = valFont;
      ctx.fillStyle = '#1e1b4b';
      ctx.fillText(m.value, cursorX, 0);
      cursorX += m.vw;

      if (idx < measured.length - 1) {
        cursorX += sepGap;
        ctx.strokeStyle = '#ddd6fe';
        ctx.lineWidth = 1.8;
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
