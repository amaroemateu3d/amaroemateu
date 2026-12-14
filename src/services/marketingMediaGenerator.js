// ============================================================================
// MOTOR CRIATIVO FULL-BLEED EDITORIAL (CANVAS + MEDIARECORDER) — A&M 3D
// - ZERO quadradinho / moldura artificial
// - ZERO corte no produto (mostra a peça inteira respeitando a proporção real)
// - Feed & Carrossel em 1080x1350 (4:5 padrão oficial do Instagram)
// - Story em 1080x1920 (9:16) e Vídeo Reels Animado em 720x1280 (9:16 • 12s)
// ============================================================================

const fmtBRL = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const CREATIVE_THEMES = {
  dark_premium: {
    label: 'Editorial Noite (Roxo & Escuro)',
    bg1: '#0f172a',
    bg2: '#1e1b4b',
    bg3: '#3b0764',
    gradBottom: 'rgba(15, 23, 42, 0.96)',
    gradMid: 'rgba(30, 27, 75, 0.72)',
    accent: '#a855f7',
    accent2: '#ec4899',
    textMain: '#ffffff',
    textSub: '#e2e8f0',
    pixBg: '#10b981',
  },
  clean_light: {
    label: 'Editorial Claro (Sofisticado)',
    bg1: '#faf8ff',
    bg2: '#f1f5f9',
    bg3: '#ede9fe',
    gradBottom: 'rgba(15, 23, 42, 0.92)',
    gradMid: 'rgba(30, 41, 59, 0.58)',
    accent: '#7c3aed',
    accent2: '#db2777',
    textMain: '#ffffff',
    textSub: '#e2e8f0',
    pixBg: '#059669',
  },
  warm_promo: {
    label: 'Editorial Quente (Âmbar & Terroso)',
    bg1: '#1c1917',
    bg2: '#431407',
    bg3: '#7c2d12',
    gradBottom: 'rgba(28, 25, 23, 0.96)',
    gradMid: 'rgba(67, 20, 7, 0.70)',
    accent: '#f97316',
    accent2: '#eab308',
    textMain: '#ffffff',
    textSub: '#fed7aa',
    pixBg: '#10b981',
  },
};

function drawRoundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
      if (lines.length === maxLines - 1) break;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  const usedWords = lines.join(' ').split(/\s+/).length;
  if (usedWords < words.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 4 && ctx.measureText(`${last}...`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last.trim()}...`;
  }
  return lines.slice(0, maxLines);
}

function drawCoverImage(ctx, img, x, y, w, h, zoom = 1, panX = 0, panY = 0) {
  if (!img) return;
  const baseScale = Math.max(w / img.width, h / img.height);
  const scale = baseScale * zoom;
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2 + panX, y + (h - dh) / 2 + panY, dw, dh);
}

function drawContainImage(ctx, img, x, y, w, h) {
  if (!img) return;
  const scale = Math.min(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

// Detecta se os cantos da foto são fundo branco/claro uniforme (foto de catálogo/estúdio)
function analyzePhotoBackground(img) {
  try {
    const probe = document.createElement('canvas');
    probe.width = 24;
    probe.height = 24;
    const pctx = probe.getContext('2d');
    pctx.drawImage(img, 0, 0, 24, 24);
    const pts = [
      pctx.getImageData(1, 1, 1, 1).data,
      pctx.getImageData(22, 1, 1, 1).data,
      pctx.getImageData(1, 22, 1, 1).data,
      pctx.getImageData(22, 22, 1, 1).data,
    ];
    const avgR = Math.round(pts.reduce((a, p) => a + p[0], 0) / 4);
    const avgG = Math.round(pts.reduce((a, p) => a + p[1], 0) / 4);
    const avgB = Math.round(pts.reduce((a, p) => a + p[2], 0) / 4);
    const spread = Math.max(
      ...pts.map((p) => Math.abs(p[0] - avgR) + Math.abs(p[1] - avgG) + Math.abs(p[2] - avgB))
    );
    const luminance = 0.299 * avgR + 0.587 * avgG + 0.114 * avgB;
    return {
      isCleanLightStudio: luminance >= 225 && spread < 45,
      edgeCss: `rgb(${avgR}, ${avgG}, ${avgB})`,
    };
  } catch {
    return { isCleanLightStudio: false, edgeCss: '#ffffff' };
  }
}

// Desenha a foto do produto em TELA CHEIA (full-bleed), SEM quadradinho e SEM cortar a peça!
function drawFullBleedSmartPhoto(ctx, img, W, H, { zoom = 1, panX = 0, panY = 0, topSafe = 0.06, bottomSafe = 0.26 } = {}) {
  if (!img) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, W, H);
    return { isLightTop: false };
  }

  const info = analyzePhotoBackground(img);
  const availH = H * (1 - topSafe - bottomSafe);
  const availY = H * topSafe;
  const imgRatio = img.width / img.height;
  const canvasRatio = W / H;

  if (info.isCleanLightStudio) {
    // Fundo contínuo com a cor exata da foto (zero borda / zero quadradinho!)
    ctx.fillStyle = info.edgeCss;
    ctx.fillRect(0, 0, W, H);

    // Desenha o produto INTEIRO em escala máxima na área nobre (sem cortar cabeça nem base)
    const padX = W * 0.04;
    const targetW = W - padX * 2;
    const baseScale = Math.min(targetW / img.width, availH / img.height);
    const scale = baseScale * zoom;
    const dw = img.width * scale;
    const dh = img.height * scale;
    const dx = (W - dw) / 2 + panX;
    const dy = availY + (availH - dh) / 2 + panY;
    ctx.drawImage(img, dx, dy, dw, dh);
    return { isLightTop: true };
  }

  // Foto de ambiente/cenário: se a proporção já for próxima da tela, usa cover suave;
  // se for muito diferente (evita cortar a peça!), usa fundo full-bleed desfocado + produto inteiro no centro sem borda!
  const ratioDiff = Math.max(imgRatio / canvasRatio, canvasRatio / imgRatio);
  if (ratioDiff <= 1.38) {
    drawCoverImage(ctx, img, 0, 0, W, H, zoom, panX, panY);
    return { isLightTop: false };
  }

  // Fundo full-bleed desfocado cinematográfico
  ctx.save();
  ctx.filter = 'blur(26px) brightness(0.75) saturate(1.15)';
  drawCoverImage(ctx, img, -30, -30, W + 60, H + 60, 1.08);
  ctx.restore();

  // Foto principal INTEIRA (contain) ocupando quase toda a largura/altura sem cortar nada
  const padX = W * 0.03;
  const targetW = W - padX * 2;
  const baseScale = Math.min(targetW / img.width, (H * 0.78) / img.height);
  const scale = baseScale * zoom;
  const dw = img.width * scale;
  const dh = img.height * scale;
  const dx = (W - dw) / 2 + panX;
  const dy = availY + (availH - dh) / 2 + panY;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 42;
  drawRoundRect(ctx, dx, dy, dw, dh, 22);
  ctx.clip();
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();

  return { isLightTop: false };
}

// Overlay gradiente editorial sofisticado na base (garante leitura perfeita do texto sobre qualquer foto)
function drawEditorialScrim(ctx, W, H, theme, startRatio = 0.56) {
  const grad = ctx.createLinearGradient(0, H * startRatio, 0, H);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
  grad.addColorStop(0.38, theme.gradMid);
  grad.addColorStop(1, theme.gradBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, H * startRatio, W, H * (1 - startRatio));
}

function drawTopPillAndLogo(ctx, W, logoImg, badgeText, isLightTop, theme) {
  // Selo clean no canto superior esquerdo
  if (badgeText) {
    ctx.font = '800 22px Inter, sans-serif';
    const padX = 24;
    const pillW = Math.min(W - 220, ctx.measureText(badgeText).width + padX * 2);
    const pillH = 46;
    drawRoundRect(ctx, 44, 42, pillW, pillH, 23);
    ctx.fillStyle = isLightTop ? 'rgba(15, 23, 42, 0.84)' : 'rgba(15, 23, 42, 0.62)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, 44 + padX, 42 + pillH / 2);
    ctx.textBaseline = 'alphabetic';
  }

  // Logo no canto superior direito SEM quadrado branco feio
  if (logoImg) {
    if (isLightTop) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      drawContainImage(ctx, logoImg, W - 178, 30, 134, 68);
      ctx.restore();
    } else {
      ctx.save();
      drawRoundRect(ctx, W - 182, 34, 140, 62, 16);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fill();
      drawContainImage(ctx, logoImg, W - 172, 40, 120, 50);
      ctx.restore();
    }
  }
}

function drawDotsIndicator(ctx, W, y, activeIdx, total = 3, theme) {
  const gap = 20;
  const startX = W / 2 - ((total - 1) * gap) / 2;
  for (let i = 0; i < total; i++) {
    ctx.beginPath();
    ctx.arc(startX + i * gap, y, i === activeIdx ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = i === activeIdx ? theme.accent : 'rgba(255,255,255,0.35)';
    ctx.fill();
  }
}

function paintBrandBg(ctx, W, H, theme) {
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, theme.bg1);
  grad.addColorStop(0.55, theme.bg2);
  grad.addColorStop(1, theme.bg3);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(168, 85, 247, 0.18)';
  ctx.beginPath();
  ctx.arc(W * 0.85, H * 0.14, W * 0.34, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(236, 72, 153, 0.14)';
  ctx.beginPath();
  ctx.arc(W * 0.14, H * 0.88, W * 0.30, 0, Math.PI * 2);
  ctx.fill();
}

export async function loadSafeImage(url) {
  if (!url) return null;
  const tryLoad = (src) =>
    new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  if (url.startsWith('/') || url.startsWith('data:')) {
    return await tryLoad(url);
  }
  const direct = await tryLoad(url);
  if (direct) return direct;
  return await tryLoad(`/api/instagram-publish?img_proxy=${encodeURIComponent(url)}`);
}

function canvasToBlob(canvas, type = 'image/png', quality = 0.95) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

// ============================================================================
// SLIDE 3 REUTILIZÁVEL: ENCERRAMENTO DE MARCA COM LOGO OFICIAL + CORES A&M 3D
// (Paleta oficial da logo: Menta -> Azul Celeste -> Lilás sobre fundo estúdio clean)
// (Usado tanto no Carrossel Rápido quanto como Slide 3 do Carrossel IA — R$ 0,00!)
// ============================================================================
export async function generateBrandClosingSlide({
  product,
  scene3Text = 'Conheça esse e outros modelos no nosso site!',
  logoUrl = '/logo.png',
  igUsername = 'aem3d_',
  width = 1080,
  height = 1350,
}) {
  const W = width;
  const H = height;
  const logoImg = await loadSafeImage(logoUrl);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1) Fundo estúdio clean que se funde 100% com o fundo branco da logo no topo
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#ffffff');
  bgGrad.addColorStop(0.44, '#ffffff');
  bgGrad.addColorStop(0.72, '#f8faff');
  bgGrad.addColorStop(1, '#f3e8ff');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Halos suaves nas cores exatas do filamento da logo (menta, azul celeste, lilás) na metade inferior
  const drawSoftOrb = (cx, cy, r, rgbaCenter) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, rgbaCenter);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  drawSoftOrb(W * 0.12, H * 0.74, W * 0.44, 'rgba(94, 234, 212, 0.22)');  // Menta
  drawSoftOrb(W * 0.88, H * 0.68, W * 0.42, 'rgba(167, 139, 250, 0.22)'); // Lilás
  drawSoftOrb(W * 0.50, H * 0.96, W * 0.50, 'rgba(96, 165, 250, 0.18)');  // Azul celeste

  // 2) Logo A&M 3D em destaque no topo (bico da impressora 3D saindo direto da borda superior, ZERO retângulo!)
  const logoAreaTop = 0;
  const logoAreaH = Math.round(H * 0.42);
  if (logoImg) {
    // Encaixa a logo larga no topo preservando 100% da imagem sem corte
    const targetW = W * 0.92;
    const scale = Math.min(targetW / logoImg.width, logoAreaH / logoImg.height);
    const dw = logoImg.width * scale;
    const dh = logoImg.height * scale;
    const dx = (W - dw) / 2;
    const dy = logoAreaTop;
    ctx.drawImage(logoImg, dx, dy, dw, dh);

    // Suaviza discretamente a transição da base da foto da logo para o fundo
    const fadeH = 44;
    const fadeGrad = ctx.createLinearGradient(0, dy + dh - fadeH, 0, dy + dh + 6);
    fadeGrad.addColorStop(0, 'rgba(255,255,255,0)');
    fadeGrad.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = fadeGrad;
    ctx.fillRect(0, dy + dh - fadeH, W, fadeH + 6);
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 84px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('A&M 3D', W / 2, Math.round(H * 0.24));
  }

  // 3) Filete degradê oficial da marca (menta -> azul -> lilás)
  const dividerY = Math.round(H * 0.445);
  const divW = 260;
  const divGrad = ctx.createLinearGradient((W - divW) / 2, dividerY, (W + divW) / 2, dividerY);
  divGrad.addColorStop(0, '#34d399');
  divGrad.addColorStop(0.5, '#38bdf8');
  divGrad.addColorStop(1, '#a855f7');
  drawRoundRect(ctx, (W - divW) / 2, dividerY, divW, 8, 4);
  ctx.fillStyle = divGrad;
  ctx.fill();

  // 4) Chamada principal editorial (alto contraste)
  const ctaTitle = (scene3Text || 'Conheça esse e outros modelos no nosso site!').trim();
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 48px Inter, sans-serif';
  ctx.textAlign = 'center';
  const c3Lines = wrapTextLines(ctx, ctaTitle, W - 130, 2);
  let cy = dividerY + 86;
  c3Lines.forEach((ln) => {
    ctx.fillText(ln, W / 2, cy);
    cy += 60;
  });

  ctx.fillStyle = '#475569';
  ctx.font = '600 28px Inter, sans-serif';
  ctx.fillText('Acesse nossa loja oficial no link da bio:', W / 2, cy + 20);

  // 5) Botão pílula oficial com degradê da logo (Menta -> Azul -> Lilás)
  const btnW = 740;
  const btnH = 116;
  const btnX = (W - btnW) / 2;
  const btnY = cy + 56;
  const btnGrad = ctx.createLinearGradient(btnX, btnY, btnX + btnW, btnY + btnH);
  btnGrad.addColorStop(0, '#14b8a6');
  btnGrad.addColorStop(0.48, '#3b82f6');
  btnGrad.addColorStop(1, '#8b5cf6');

  ctx.save();
  ctx.shadowColor = 'rgba(59, 130, 246, 0.34)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 12;
  drawRoundRect(ctx, btnX, btnY, btnW, btnH, 58);
  ctx.fillStyle = btnGrad;
  ctx.fill();
  ctx.restore();

  // Brilho sutil interno na borda do botão
  ctx.save();
  drawRoundRect(ctx, btnX + 2, btnY + 2, btnW - 4, btnH - 4, 56);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 46px Inter, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('aem3d.com.br', W / 2, btnY + btnH / 2);
  ctx.textBaseline = 'alphabetic';

  // 6) Card glass limpo com os 3 diferenciais da A&M 3D
  const cardW = 820;
  const cardH = 210;
  const cardX = (W - cardW) / 2;
  const cardY = btnY + btnH + 56;

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.07)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 8;
  drawRoundRect(ctx, cardX, cardY, cardW, cardH, 30);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(139, 92, 246, 0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  const perks = [
    '✨  Produção própria em Impressão 3D',
    '📦  Envio seguro para todo o Brasil',
    '💳  5% OFF no Pix  •  Mercado Pago',
  ];
  let py = cardY + 62;
  ctx.font = '700 27px Inter, sans-serif';
  ctx.fillStyle = '#1e293b';
  perks.forEach((pk) => {
    ctx.fillText(pk, W / 2, py);
    py += 54;
  });

  // 7) Rodapé institucional + indicadores do carrossel nas cores da marca
  ctx.fillStyle = '#475569';
  ctx.font = '700 26px Inter, sans-serif';
  ctx.fillText(`@${igUsername || 'aem3d_'}  •  Atendimento via WhatsApp`, W / 2, H - 88);

  // Pontinhos do carrossel (versão clara com destaque lilás)
  const dotGap = 20;
  const dotStartX = W / 2 - dotGap;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(dotStartX + i * dotGap, H - 44, i === 2 ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = i === 2 ? '#8b5cf6' : 'rgba(100, 116, 139, 0.30)';
    ctx.fill();
  }

  const blob = await canvasToBlob(canvas);
  return {
    index: 3,
    label: 'Slide 3 — Logo & Site',
    filename: `AM3D_${product?.ft_id || 'post'}_carrossel_3_site.png`,
    dataUrl: canvas.toDataURL('image/png'),
    blob,
  };
}

// ============================================================================
// 1. CARROSSEL FULL-BLEED EDITORIAL (3 SLIDES 1080x1350 • PROPORÇÃO 4:5)
// ============================================================================
export async function generateCarouselSlides({
  product,
  headline,
  scene1Sub = '',
  scene2Text = '',
  scene3Text = '',
  showPrice = false,
  badgeTop = '✨ IMPRESSÃO 3D EXCLUSIVA',
  photos = [],
  logoUrl = '/logo.png',
  themeKey = 'dark_premium',
  igUsername = 'aem3d_',
}) {
  const theme = CREATIVE_THEMES[themeKey] || CREATIVE_THEMES.dark_premium;
  const W = 1080;
  const H = 1350; // 4:5 retrato oficial do Instagram Feed (muito mais impacto e zero corte!)

  const photoList = (photos.length > 0 ? photos : product?.fotos || []).filter(Boolean);
  const [img1, img2, logoImg] = await Promise.all([
    loadSafeImage(photoList[0]),
    loadSafeImage(photoList[1] || photoList[0]),
    loadSafeImage(logoUrl),
  ]);

  const title = (headline || product?.titulo || 'Peça Exclusiva em Impressão 3D').trim();
  const preco = Number(product?.preco || 0);
  const pixPrice = preco * 0.95;
  const variacoes = Array.isArray(product?.variacoes)
    ? product.variacoes.map((v) => v.nome).filter(Boolean)
    : [];
  const customScene2 = (
    scene2Text ||
    'Produção própria camada por camada com acabamento fino para transformar seu espaço ou presentear com criatividade.'
  ).trim();

  const slides = [];

  // ── SLIDE 1: CAPA FULL-BLEED EDITORIAL ───────────────────────────────────
  {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const { isLightTop } = drawFullBleedSmartPhoto(ctx, img1, W, H, {
      zoom: 1.0,
      topSafe: 0.08,
      bottomSafe: 0.25,
    });
    drawEditorialScrim(ctx, W, H, theme, 0.56);
    drawTopPillAndLogo(ctx, W, logoImg, badgeTop, isLightTop, theme);

    // Barra vertical de destaque editorial
    const textX = 58;
    const textMaxW = W - 116;
    ctx.fillStyle = theme.accent;
    drawRoundRect(ctx, textX, H - 318, 96, 8, 4);
    ctx.fill();

    // Título editorial grande
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 56px Inter, sans-serif';
    ctx.textAlign = 'left';
    const lines = wrapTextLines(ctx, title, textMaxW, 2);
    let ty = H - 246;
    lines.forEach((ln) => {
      ctx.fillText(ln, textX, ty);
      ty += 66;
    });

    // Subtítulo limpo
    ctx.fillStyle = theme.textSub;
    ctx.font = '600 28px Inter, sans-serif';
    const sub1 =
      scene1Sub.trim() ||
      (showPrice && preco > 0
        ? `A partir de ${fmtBRL(pixPrice)} no Pix (5% OFF) • Envio p/ todo o Brasil`
        : 'Design exclusivo em impressão 3D • Conheça mais no nosso site');
    const subLines = wrapTextLines(ctx, sub1, textMaxW, 2);
    subLines.forEach((ln, i) => ctx.fillText(ln, textX, ty + 8 + i * 36));

    // Rodapé
    drawDotsIndicator(ctx, W, H - 46, 0, 3, theme);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('Arraste para ver mais 👉', W - 52, H - 38);

    const blob = await canvasToBlob(canvas);
    slides.push({
      index: 1,
      label: 'Slide 1 — Capa (4:5)',
      filename: `AM3D_${product?.ft_id || 'post'}_carrossel_1_capa.png`,
      dataUrl: canvas.toDataURL('image/png'),
      blob,
    });
  }

  // ── SLIDE 2: DETALHE FULL-BLEED + MENSAGEM / OFERTA ─────────────────────
  {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const { isLightTop } = drawFullBleedSmartPhoto(ctx, img2, W, H, {
      zoom: photoList.length >= 2 ? 1.0 : 1.12,
      topSafe: 0.08,
      bottomSafe: 0.30,
    });
    drawEditorialScrim(ctx, W, H, theme, 0.50);
    drawTopPillAndLogo(
      ctx,
      W,
      logoImg,
      showPrice ? '🔥 CONDIÇÃO ESPECIAL NO SITE' : '✨ FEITO NOS MÍNIMOS DETALHES',
      isLightTop,
      theme
    );

    const textX = 58;
    const textMaxW = W - 116;

    if (variacoes.length > 0) {
      ctx.font = '700 24px Inter, sans-serif';
      const varTxt = `🎨 Cores disponíveis: ${variacoes.slice(0, 4).join(' • ')}`;
      ctx.fillStyle = '#e9d5ff';
      ctx.textAlign = 'left';
      ctx.fillText(varTxt, textX, H - 340);
    }

    if (showPrice && preco > 0) {
      drawRoundRect(ctx, textX, H - 310, textMaxW, 198, 28);
      ctx.fillStyle = theme.pixBg;
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '700 24px Inter, sans-serif';
      ctx.fillText('5% OFF NO PIX DIRETO NO SITE', W / 2, H - 262);
      ctx.font = '900 72px Inter, sans-serif';
      ctx.fillText(fmtBRL(pixPrice), W / 2, H - 186);
      ctx.font = '600 25px Inter, sans-serif';
      ctx.fillStyle = '#ecfdf5';
      ctx.fillText(`ou ${fmtBRL(preco)} no cartão • Pronta entrega`, W / 2, H - 138);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 38px Inter, sans-serif';
      ctx.textAlign = 'left';
      const s2Lines = wrapTextLines(ctx, customScene2, textMaxW, 4);
      let sy = H - 295;
      s2Lines.forEach((ln) => {
        ctx.fillText(ln, textX, sy);
        sy += 50;
      });
    }

    drawDotsIndicator(ctx, W, H - 46, 1, 3, theme);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('Acesse o site 👉', W - 52, H - 38);

    const blob = await canvasToBlob(canvas);
    slides.push({
      index: 2,
      label: 'Slide 2 — Destaque (4:5)',
      filename: `AM3D_${product?.ft_id || 'post'}_carrossel_2_destaque.png`,
      dataUrl: canvas.toDataURL('image/png'),
      blob,
    });
  }

  // ── SLIDE 3: LOGO OFICIAL A&M 3D + SITE aem3d.com.br ────────────────────
  const slide3 = await generateBrandClosingSlide({
    product,
    scene3Text,
    logoUrl,
    themeKey,
    igUsername,
    width: W,
    height: H,
  });
  slides.push(slide3);

  return slides;
}

// ============================================================================
// 2. ARTE ÚNICA FULL-BLEED (STORY 1080x1920 OU FEED 1080x1350)
// ============================================================================
export async function generateSingleArt({
  product,
  headline,
  scene2Text = '',
  showPrice = false,
  format = 'story',
  photos = [],
  logoUrl = '/logo.png',
  themeKey = 'dark_premium',
  igUsername = 'aem3d_',
}) {
  const theme = CREATIVE_THEMES[themeKey] || CREATIVE_THEMES.dark_premium;
  const isStory = format === 'story';
  const W = 1080;
  const H = isStory ? 1920 : 1350;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const photoList = (photos.length > 0 ? photos : product?.fotos || []).filter(Boolean);
  const [prodImg, logoImg] = await Promise.all([
    loadSafeImage(photoList[0]),
    loadSafeImage(logoUrl),
  ]);

  const { isLightTop } = drawFullBleedSmartPhoto(ctx, prodImg, W, H, {
    zoom: 1.0,
    topSafe: isStory ? 0.09 : 0.08,
    bottomSafe: isStory ? 0.28 : 0.26,
  });
  drawEditorialScrim(ctx, W, H, theme, isStory ? 0.56 : 0.54);
  drawTopPillAndLogo(ctx, W, logoImg, '✨ A&M 3D • IMPRESSÃO 3D', isLightTop, theme);

  const textX = 60;
  const textMaxW = W - 120;
  const title = (headline || product?.titulo || '').trim();

  ctx.fillStyle = theme.accent;
  drawRoundRect(ctx, textX, H - (isStory ? 480 : 340), 96, 8, 4);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${isStory ? 60 : 54}px Inter, sans-serif`;
  ctx.textAlign = 'left';
  const lines = wrapTextLines(ctx, title, textMaxW, 2);
  let ty = H - (isStory ? 404 : 268);
  lines.forEach((ln) => {
    ctx.fillText(ln, textX, ty);
    ty += isStory ? 72 : 64;
  });

  const preco = Number(product?.preco || 0);
  if (showPrice && preco > 0) {
    const pixVal = preco * 0.95;
    drawRoundRect(ctx, textX, ty + 16, textMaxW, 118, 24);
    ctx.fillStyle = theme.pixBg;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 46px Inter, sans-serif';
    ctx.fillText(`${fmtBRL(pixVal)} no Pix (5% OFF)`, W / 2, ty + 72);
    ctx.font = '600 24px Inter, sans-serif';
    ctx.fillStyle = '#ecfdf5';
    ctx.fillText(`ou ${fmtBRL(preco)} no cartão • Pronta entrega`, W / 2, ty + 112);
  } else {
    ctx.fillStyle = theme.textSub;
    ctx.font = `600 ${isStory ? 32 : 28}px Inter, sans-serif`;
    const subLines = wrapTextLines(
      ctx,
      scene2Text || 'Conheça esse e outros modelos exclusivos no nosso site oficial!',
      textMaxW,
      2
    );
    subLines.forEach((ln, idx) => ctx.fillText(ln, textX, ty + 16 + idx * (isStory ? 42 : 36)));
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${isStory ? 32 : 26}px Inter, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(`🛍️ aem3d.com.br   •   📸 @${igUsername || 'aem3d_'}`, textX, H - (isStory ? 96 : 44));

  const blob = await canvasToBlob(canvas);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    blob,
    filename: `AM3D_${product?.ft_id || 'arte'}_${format}.png`,
  };
}

// ============================================================================
// 3. VÍDEO REELS ANIMADO FULL-BLEED (9:16 • 720x1280 • 12s • GRÁTIS)
// ============================================================================
export async function generateReelsVideo({
  product,
  headline,
  scene1Sub = '',
  scene2Text = '',
  scene3Text = '',
  showPrice = false,
  badgeTop = '✨ IMPRESSÃO 3D EXCLUSIVA',
  photos = [],
  logoUrl = '/logo.png',
  themeKey = 'dark_premium',
  igUsername = 'aem3d_',
  onProgress = () => {},
}) {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Seu navegador não suporta gravação de vídeo (use Chrome ou Edge atualizado).');
  }

  const theme = CREATIVE_THEMES[themeKey] || CREATIVE_THEMES.dark_premium;
  const W = 720;
  const H = 1280;
  const FPS = 30;
  const DURATION_MS = 12000;

  const photoList = (photos.length > 0 ? photos : product?.fotos || []).filter(Boolean);
  const [img1, img2, logoImg] = await Promise.all([
    loadSafeImage(photoList[0]),
    loadSafeImage(photoList[1] || photoList[0]),
    loadSafeImage(logoUrl),
  ]);

  const title = (headline || product?.titulo || 'Peça Exclusiva 3D').trim();
  const sub1 = (scene1Sub || 'Design exclusivo em impressão 3D • A&M 3D').trim();
  const customScene2 = (
    scene2Text ||
    'Produção própria camada por camada com acabamento fino para destacar o seu ambiente.'
  ).trim();
  const customScene3 = (scene3Text || 'Conheça esse e outros modelos no site!').trim();
  const preco = Number(product?.preco || 0);
  const pixPrice = preco * 0.95;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const mimeCandidates = [
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  const chosen = mimeCandidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) || {
    mime: '',
    ext: 'webm',
  };

  const stream = canvas.captureStream(FPS);
  const recorder = chosen.mime
    ? new MediaRecorder(stream, { mimeType: chosen.mime, videoBitsPerSecond: 4_500_000 })
    : new MediaRecorder(stream);

  const chunks = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const easeOutCubic = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);

  const renderFrame = (elapsedMs) => {
    const totalProgress = Math.min(1, elapsedMs / DURATION_MS);

    if (elapsedMs < 4000) {
      // CENA 1: PRODUTO INTEIRO FULL-BLEED COM ZOOM SUAVE
      const p = elapsedMs / 4000;
      const enter = easeOutCubic(Math.min(1, p * 3));
      const { isLightTop } = drawFullBleedSmartPhoto(ctx, img1, W, H, {
        zoom: 1.0 + p * 0.08,
        panY: -p * 10,
        topSafe: 0.09,
        bottomSafe: 0.28,
      });
      drawEditorialScrim(ctx, W, H, theme, 0.56);

      ctx.save();
      ctx.globalAlpha = enter;
      drawTopPillAndLogo(ctx, W, logoImg, badgeTop, isLightTop, theme);

      const tx = 44;
      const maxW = W - 88;
      ctx.fillStyle = theme.accent;
      drawRoundRect(ctx, tx, H - 332 + (1 - enter) * 20, 74, 6, 3);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 40px Inter, sans-serif';
      ctx.textAlign = 'left';
      const lines = wrapTextLines(ctx, title, maxW, 2);
      let ty = H - 274 + (1 - enter) * 20;
      lines.forEach((ln) => {
        ctx.fillText(ln, tx, ty);
        ty += 48;
      });

      ctx.fillStyle = theme.textSub;
      ctx.font = '600 22px Inter, sans-serif';
      wrapTextLines(ctx, sub1, maxW, 2).forEach((ln, i) => {
        ctx.fillText(ln, tx, ty + 8 + i * 30);
      });
      ctx.restore();
    } else if (elapsedMs < 8000) {
      // CENA 2: DETALHE FULL-BLEED + TEXTO DE DIVULGAÇÃO (OU PREÇO)
      const p = (elapsedMs - 4000) / 4000;
      const enter = easeOutCubic(Math.min(1, p * 3));
      const { isLightTop } = drawFullBleedSmartPhoto(ctx, img2, W, H, {
        zoom: photoList.length >= 2 ? 1.08 - p * 0.07 : 1.12 - p * 0.06,
        panX: p * 10,
        topSafe: 0.09,
        bottomSafe: 0.30,
      });
      drawEditorialScrim(ctx, W, H, theme, 0.52);

      ctx.save();
      ctx.globalAlpha = enter;
      drawTopPillAndLogo(
        ctx,
        W,
        logoImg,
        showPrice ? '🔥 5% OFF NO PIX' : '✨ DETALHES QUE ENCANTAM',
        isLightTop,
        theme
      );

      const tx = 44;
      const maxW = W - 88;

      if (showPrice && preco > 0) {
        drawRoundRect(ctx, tx, H - 305 + (1 - enter) * 22, maxW, 172, 22);
        ctx.fillStyle = theme.pixBg;
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.font = '700 18px Inter, sans-serif';
        ctx.fillText('OFERTA NO SITE (5% OFF NO PIX)', W / 2, H - 264 + (1 - enter) * 22);
        ctx.font = '900 50px Inter, sans-serif';
        ctx.fillText(fmtBRL(pixPrice), W / 2, H - 196 + (1 - enter) * 22);
        ctx.font = '600 19px Inter, sans-serif';
        ctx.fillStyle = '#ecfdf5';
        ctx.fillText(`ou ${fmtBRL(preco)} no cartão • Pronta entrega`, W / 2, H - 156 + (1 - enter) * 22);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 30px Inter, sans-serif';
        ctx.textAlign = 'left';
        const s2Lines = wrapTextLines(ctx, customScene2, maxW, 4);
        let sy = H - 295 + (1 - enter) * 20;
        s2Lines.forEach((ln) => {
          ctx.fillText(ln, tx, sy);
          sy += 40;
        });
      }

      ctx.fillStyle = theme.textSub;
      ctx.font = '700 20px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`🛍️ aem3d.com.br  •  @${igUsername || 'aem3d_'}`, tx, H - 62);
      ctx.restore();
    } else {
      // CENA 3: ENCERRAMENTO DE MARCA COM LOGO OFICIAL A&M 3D + SITE
      const p = (elapsedMs - 8000) / 4000;
      const enter = easeOutCubic(Math.min(1, p * 2.8));
      paintBrandBg(ctx, W, H, theme);

      ctx.save();
      ctx.globalAlpha = enter;
      const sc = 0.90 + enter * 0.10;
      const cardW = 360 * sc;
      const cardH = 210 * sc;
      const cardX = (W - cardW) / 2;
      const cardY = 230 + (210 - cardH) / 2;

      drawRoundRect(ctx, cardX, cardY, cardW, cardH, 30);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      if (logoImg) {
        drawContainImage(ctx, logoImg, cardX + 26, cardY + 20, cardW - 52, cardH - 40);
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 38px Inter, sans-serif';
      ctx.textAlign = 'center';
      const c3Lines = wrapTextLines(ctx, customScene3, W - 90, 2);
      let c3y = c3Lines.length > 1 ? 520 : 548;
      c3Lines.forEach((ln) => {
        ctx.fillText(ln, W / 2, c3y);
        c3y += 46;
      });

      ctx.fillStyle = theme.textSub;
      ctx.font = '600 23px Inter, sans-serif';
      ctx.fillText('Acesse nossa loja oficial no link da bio:', W / 2, 622);

      const btnW = 540;
      const btnH = 90;
      const btnX = (W - btnW) / 2;
      const btnY = 662;
      const btnGrad = ctx.createLinearGradient(btnX, btnY, btnX + btnW, btnY + btnH);
      btnGrad.addColorStop(0, theme.accent);
      btnGrad.addColorStop(1, theme.accent2);
      drawRoundRect(ctx, btnX, btnY, btnW, btnH, 45);
      ctx.fillStyle = btnGrad;
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 35px Inter, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('🛍️  aem3d.com.br', W / 2, btnY + btnH / 2);
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 23px Inter, sans-serif';
      ctx.fillText('✨ Impressão 3D  •  📦 Envio p/ todo o Brasil', W / 2, 825);
      ctx.fillStyle = theme.textSub;
      ctx.font = '800 25px Inter, sans-serif';
      ctx.fillText(`📸 @${igUsername || 'aem3d_'}`, W / 2, 888);
      ctx.restore();
    }

    // Barra discreta de progresso no topo
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(36, 18, W - 72, 4);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(36, 18, (W - 72) * totalProgress, 4);
  };

  return await new Promise((resolve, reject) => {
    recorder.onerror = (err) => reject(err?.error || new Error('Erro durante a gravação do vídeo.'));
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: chosen.mime || 'video/webm' });
      const url = URL.createObjectURL(blob);
      onProgress(100);
      resolve({
        blob,
        url,
        mimeType: blob.type,
        ext: chosen.ext,
        durationSec: Math.round(DURATION_MS / 1000),
        filename: `AM3D_${product?.ft_id || 'reels'}_reels.${chosen.ext}`,
      });
    };

    recorder.start(250);
    const startPerf = performance.now();
    const step = () => {
      const elapsed = performance.now() - startPerf;
      if (elapsed >= DURATION_MS) {
        renderFrame(DURATION_MS);
        onProgress(99);
        setTimeout(() => {
          if (recorder.state !== 'inactive') recorder.stop();
        }, 120);
        return;
      }
      renderFrame(elapsed);
      onProgress(Math.min(98, Math.round((elapsed / DURATION_MS) * 100)));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
