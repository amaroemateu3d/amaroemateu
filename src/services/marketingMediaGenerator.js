// ============================================================================
// MOTOR CRIATIVO GRATUITO (CANVAS + MEDIARECORDER) — A&M 3D
// Gera diretamente no navegador (custo R$ 0):
//  1) Carrossel de 3 imagens (1080x1080): Capa + Detalhes/Oferta + Logo/Site
//  2) Arte única Story (1080x1920) ou Feed (1080x1080) com logo oficial
//  3) Vídeo Reels Animado (720x1280, 9:16, ~13s, 30fps) com efeito Ken Burns,
//     preço Pix 5% OFF e tela final com logo A&M 3D + aem3d.com.br
// ============================================================================

const fmtBRL = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const CREATIVE_THEMES = {
  dark_premium: {
    label: 'Roxo & Azul Noite (Premium)',
    bg1: '#0f172a',
    bg2: '#1e1b4b',
    bg3: '#3b0764',
    accent: '#8b5cf6',
    accentSoft: 'rgba(139, 92, 246, 0.24)',
    textMain: '#ffffff',
    textSub: '#cbd5e1',
    pixBg: '#10b981',
    pixText: '#ffffff',
    pillBg: 'rgba(255,255,255,0.12)',
    pillBorder: 'rgba(255,255,255,0.22)',
  },
  clean_light: {
    label: 'Claro Clean (Minimalista)',
    bg1: '#ffffff',
    bg2: '#f8fafc',
    bg3: '#ede9fe',
    accent: '#7c3aed',
    accentSoft: 'rgba(124, 58, 237, 0.12)',
    textMain: '#0f172a',
    textSub: '#475569',
    pixBg: '#059669',
    pixText: '#ffffff',
    pillBg: 'rgba(124, 58, 237, 0.10)',
    pillBorder: 'rgba(124, 58, 237, 0.25)',
  },
  warm_promo: {
    label: 'Oferta Quente (Laranja/Vinho)',
    bg1: '#1c1917',
    bg2: '#431407',
    bg3: '#7c2d12',
    accent: '#f97316',
    accentSoft: 'rgba(249, 115, 22, 0.25)',
    textMain: '#ffffff',
    textSub: '#fed7aa',
    pixBg: '#10b981',
    pixText: '#ffffff',
    pillBg: 'rgba(255,255,255,0.12)',
    pillBorder: 'rgba(255,255,255,0.24)',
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
  // Se sobrou texto além de maxLines, adiciona reticências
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
  const dx = x + (w - dw) / 2 + panX;
  const dy = y + (h - dh) / 2 + panY;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function drawContainImage(ctx, img, x, y, w, h) {
  if (!img) return;
  const scale = Math.min(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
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

  // Se for local (/logo.png), carrega direto
  if (url.startsWith('/') || url.startsWith('data:')) {
    return await tryLoad(url);
  }

  const direct = await tryLoad(url);
  if (direct) return direct;

  // Fallback via proxy seguro do próprio servidor para evitar bloqueio CORS no Canvas
  const proxiedUrl = `/api/instagram-publish?img_proxy=${encodeURIComponent(url)}`;
  return await tryLoad(proxiedUrl);
}

function paintBackground(ctx, W, H, theme) {
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, theme.bg1);
  grad.addColorStop(0.55, theme.bg2);
  grad.addColorStop(1, theme.bg3);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Elementos geométricos sutis de fundo
  ctx.fillStyle = theme.accentSoft;
  ctx.beginPath();
  ctx.arc(W * 0.88, H * 0.12, W * 0.28, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(W * 0.12, H * 0.90, W * 0.24, 0, Math.PI * 2);
  ctx.fill();
}

function drawDotsIndicator(ctx, W, y, activeIdx, total = 3, theme) {
  const gap = 22;
  const startX = W / 2 - ((total - 1) * gap) / 2;
  for (let i = 0; i < total; i++) {
    ctx.beginPath();
    ctx.arc(startX + i * gap, y, i === activeIdx ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = i === activeIdx ? theme.accent : theme.pillBorder;
    ctx.fill();
  }
}

function canvasToBlob(canvas, type = 'image/png', quality = 0.95) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

// ============================================================================
// 1. GERADOR DE CARROSSEL (3 SLIDES 1080x1080)
// ============================================================================
export async function generateCarouselSlides({
  product,
  headline,
  badgeTop = '✨ IMPRESSÃO 3D EXCLUSIVA',
  photos = [],
  logoUrl = '/logo.png',
  themeKey = 'dark_premium',
  igUsername = 'aem3d_',
}) {
  const theme = CREATIVE_THEMES[themeKey] || CREATIVE_THEMES.dark_premium;
  const W = 1080;
  const H = 1080;

  const photoList = (photos.length > 0 ? photos : product?.fotos || []).filter(Boolean);
  const [img1, img2, img3, logoImg] = await Promise.all([
    loadSafeImage(photoList[0]),
    loadSafeImage(photoList[1] || photoList[0]),
    loadSafeImage(photoList[2] || photoList[1] || photoList[0]),
    loadSafeImage(logoUrl),
  ]);

  const title = (headline || product?.titulo || 'Peça em Impressão 3D').trim();
  const preco = Number(product?.preco || 0);
  const pixPrice = preco * 0.95;
  const variacoes = Array.isArray(product?.variacoes)
    ? product.variacoes.map((v) => v.nome).filter(Boolean)
    : [];

  const slides = [];

  // ── SLIDE 1: CAPA DE IMPACTO ──────────────────────────────────────────────
  {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    paintBackground(ctx, W, H, theme);

    // Selo topo
    ctx.font = '800 26px Inter, sans-serif';
    const badgeW = Math.min(W - 140, ctx.measureText(badgeTop).width + 64);
    drawRoundRect(ctx, (W - badgeW) / 2, 42, badgeW, 54, 27);
    ctx.fillStyle = theme.pillBg;
    ctx.fill();
    ctx.strokeStyle = theme.pillBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = theme.textMain;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeTop, W / 2, 69);

    // Moldura grande com foto principal
    const boxW = 720;
    const boxH = 600;
    const boxX = (W - boxW) / 2;
    const boxY = 122;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    drawRoundRect(ctx, boxX, boxY, boxW, boxH, 36);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundRect(ctx, boxX, boxY, boxW, boxH, 36);
    ctx.clip();
    if (img1) {
      drawCoverImage(ctx, img1, boxX, boxY, boxW, boxH, 1.02);
    } else {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(boxX, boxY, boxW, boxH);
    }
    ctx.restore();

    // Título em destaque
    ctx.fillStyle = theme.textMain;
    ctx.font = '900 46px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const lines = wrapTextLines(ctx, title, W - 130, 2);
    let ty = 788;
    lines.forEach((ln) => {
      ctx.fillText(ln, W / 2, ty);
      ty += 56;
    });

    // Subtítulo + Preço rápido
    ctx.fillStyle = theme.textSub;
    ctx.font = '600 28px Inter, sans-serif';
    ctx.fillText(
      preco > 0
        ? `A partir de ${fmtBRL(pixPrice)} no Pix (5% OFF) • Pronta entrega`
        : 'Produção própria em impressão 3D • Envio para todo o Brasil',
      W / 2,
      ty + 18
    );

    // Rodapé: indicadores + arraste
    drawDotsIndicator(ctx, W, H - 56, 0, 3, theme);
    ctx.fillStyle = theme.textSub;
    ctx.font = '700 24px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('Arraste para ver mais 👉', W - 54, H - 48);

    if (logoImg) {
      drawContainImage(ctx, logoImg, 48, H - 86, 130, 56);
    }

    const blob = await canvasToBlob(canvas);
    slides.push({
      index: 1,
      label: 'Slide 1 — Capa',
      filename: `AM3D_${product?.ft_id || 'post'}_carrossel_1_capa.png`,
      dataUrl: canvas.toDataURL('image/png'),
      blob,
    });
  }

  // ── SLIDE 2: DETALHES, CORES/VARIAÇÕES & OFERTA PIX ──────────────────────
  {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    paintBackground(ctx, W, H, theme);

    ctx.fillStyle = theme.textMain;
    ctx.font = '900 40px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DETALHES & CONDIÇÃO ESPECIAL', W / 2, 86);

    // Grade de 2 fotos (ou foto 2 ampliada se só houver 1)
    if (photoList.length >= 2 && img2) {
      const cardW = 450;
      const cardH = 440;
      const gap = 36;
      const startX = (W - (cardW * 2 + gap)) / 2;
      const cardY = 128;

      [img2, img3 || img1].forEach((im, idx) => {
        const cx = startX + idx * (cardW + gap);
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.22)';
        ctx.shadowBlur = 24;
        drawRoundRect(ctx, cx, cardY, cardW, cardH, 28);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.restore();

        ctx.save();
        drawRoundRect(ctx, cx, cardY, cardW, cardH, 28);
        ctx.clip();
        if (im) drawCoverImage(ctx, im, cx, cardY, cardW, cardH, idx === 0 ? 1.08 : 1.0);
        ctx.restore();
      });
    } else {
      const boxW = 640;
      const boxH = 440;
      const boxX = (W - boxW) / 2;
      const boxY = 128;
      ctx.save();
      drawRoundRect(ctx, boxX, boxY, boxW, boxH, 32);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.clip();
      if (img1) drawCoverImage(ctx, img1, boxX, boxY, boxW, boxH, 1.18);
      ctx.restore();
    }

    // Variações ou diferenciais
    let infoY = 626;
    if (variacoes.length > 0) {
      ctx.fillStyle = theme.textSub;
      ctx.font = '700 24px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🎨 Cores / Variações disponíveis: ${variacoes.slice(0, 5).join('  •  ')}`, W / 2, infoY);
      infoY += 46;
    } else {
      ctx.fillStyle = theme.textSub;
      ctx.font = '700 25px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('✨ Acabamento fino em 3D  •  📦 Embalagem reforçada', W / 2, infoY);
      infoY += 46;
    }

    // Card de Preço & Pix
    const offerW = 860;
    const offerH = 210;
    const offerX = (W - offerW) / 2;
    const offerY = infoY + 12;

    drawRoundRect(ctx, offerX, offerY, offerW, offerH, 30);
    ctx.fillStyle = theme.pixBg;
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    if (preco > 0) {
      ctx.font = '700 26px Inter, sans-serif';
      ctx.fillText('OFERTA DIRETO NO NOSSO SITE (5% OFF NO PIX)', W / 2, offerY + 52);

      ctx.font = '900 72px Inter, sans-serif';
      ctx.fillText(fmtBRL(pixPrice), W / 2, offerY + 132);

      ctx.font = '600 26px Inter, sans-serif';
      ctx.fillStyle = '#ecfdf5';
      ctx.fillText(`ou ${fmtBRL(preco)} no cartão via Mercado Pago • Envio p/ todo o Brasil`, W / 2, offerY + 180);
    } else {
      ctx.font = '900 44px Inter, sans-serif';
      ctx.fillText('5% OFF NO PIX NO SITE!', W / 2, offerY + 95);
      ctx.font = '600 28px Inter, sans-serif';
      ctx.fillText('Consulte valores e prazos em aem3d.com.br', W / 2, offerY + 150);
    }

    drawDotsIndicator(ctx, W, H - 56, 1, 3, theme);
    ctx.fillStyle = theme.textSub;
    ctx.font = '700 24px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('Onde comprar 👉', W - 54, H - 48);

    const blob = await canvasToBlob(canvas);
    slides.push({
      index: 2,
      label: 'Slide 2 — Detalhes & Oferta',
      filename: `AM3D_${product?.ft_id || 'post'}_carrossel_2_oferta.png`,
      dataUrl: canvas.toDataURL('image/png'),
      blob,
    });
  }

  // ── SLIDE 3: LOGO OFICIAL + SITE aem3d.com.br + CTA ──────────────────────
  {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    paintBackground(ctx, W, H, theme);

    // Card central para destacar a Logo A&M 3D
    const logoCardW = 460;
    const logoCardH = 260;
    const logoCardX = (W - logoCardW) / 2;
    const logoCardY = 120;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.22)';
    ctx.shadowBlur = 32;
    drawRoundRect(ctx, logoCardX, logoCardY, logoCardW, logoCardH, 36);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    if (logoImg) {
      drawContainImage(ctx, logoImg, logoCardX + 36, logoCardY + 26, logoCardW - 72, logoCardH - 52);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 72px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('A&M 3D', W / 2, logoCardY + 155);
    }

    // Chamada principal
    ctx.fillStyle = theme.textMain;
    ctx.font = '900 50px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Garanta o seu agora!', W / 2, 470);

    ctx.fillStyle = theme.textSub;
    ctx.font = '600 30px Inter, sans-serif';
    ctx.fillText('Acesse nossa loja oficial no link da bio:', W / 2, 526);

    // Botão visual chamativo do site
    const btnW = 700;
    const btnH = 116;
    const btnX = (W - btnW) / 2;
    const btnY = 576;

    const btnGrad = ctx.createLinearGradient(btnX, btnY, btnX + btnW, btnY + btnH);
    btnGrad.addColorStop(0, '#7c3aed');
    btnGrad.addColorStop(1, '#ec4899');
    drawRoundRect(ctx, btnX, btnY, btnW, btnH, 58);
    ctx.fillStyle = btnGrad;
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 46px Inter, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('🛍️  aem3d.com.br', W / 2, btnY + btnH / 2);
    ctx.textBaseline = 'alphabetic';

    // Selos de confiança
    const perks = [
      '✅ 5% OFF no Pix em toda a loja',
      '📦 Envio seguro para todo o Brasil',
      '🔒 Pagamento protegido via Mercado Pago',
    ];
    let py = 768;
    ctx.font = '700 27px Inter, sans-serif';
    ctx.fillStyle = theme.textMain;
    perks.forEach((pk) => {
      ctx.fillText(pk, W / 2, py);
      py += 48;
    });

    // Rodapé social
    ctx.fillStyle = theme.textSub;
    ctx.font = '700 28px Inter, sans-serif';
    ctx.fillText(`📸 Siga @${igUsername || 'aem3d_'}  •  💬 Dúvidas? Chame no Direct ou WhatsApp`, W / 2, H - 105);

    drawDotsIndicator(ctx, W, H - 52, 2, 3, theme);

    const blob = await canvasToBlob(canvas);
    slides.push({
      index: 3,
      label: 'Slide 3 — Logo & Site',
      filename: `AM3D_${product?.ft_id || 'post'}_carrossel_3_site.png`,
      dataUrl: canvas.toDataURL('image/png'),
      blob,
    });
  }

  return slides;
}

// ============================================================================
// 2. GERADOR DE ARTE ÚNICA (STORY 1080x1920 OU FEED 1080x1080) COM LOGO
// ============================================================================
export async function generateSingleArt({
  product,
  headline,
  format = 'story',
  photos = [],
  logoUrl = '/logo.png',
  themeKey = 'dark_premium',
  igUsername = 'aem3d_',
}) {
  const theme = CREATIVE_THEMES[themeKey] || CREATIVE_THEMES.dark_premium;
  const isStory = format === 'story';
  const W = 1080;
  const H = isStory ? 1920 : 1080;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  paintBackground(ctx, W, H, theme);

  const photoList = (photos.length > 0 ? photos : product?.fotos || []).filter(Boolean);
  const [prodImg, logoImg] = await Promise.all([
    loadSafeImage(photoList[0]),
    loadSafeImage(logoUrl),
  ]);

  // Logo no topo
  if (logoImg) {
    const lW = isStory ? 260 : 190;
    const lH = isStory ? 100 : 72;
    drawRoundRect(ctx, (W - lW) / 2, isStory ? 64 : 26, lW, lH, 20);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    drawContainImage(ctx, logoImg, (W - lW) / 2 + 18, (isStory ? 64 : 26) + 10, lW - 36, lH - 20);
  }

  // Foto principal
  const imgSize = isStory ? 820 : 520;
  const imgX = (W - imgSize) / 2;
  const imgY = isStory ? 210 : 122;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 32;
  drawRoundRect(ctx, imgX, imgY, imgSize, imgSize, 42);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundRect(ctx, imgX, imgY, imgSize, imgSize, 42);
  ctx.clip();
  if (prodImg) drawCoverImage(ctx, prodImg, imgX, imgY, imgSize, imgSize, 1.02);
  ctx.restore();

  // Título
  const title = (headline || product?.titulo || '').trim();
  ctx.fillStyle = theme.textMain;
  ctx.font = `900 ${isStory ? 54 : 42}px Inter, sans-serif`;
  ctx.textAlign = 'center';
  const lines = wrapTextLines(ctx, title, W - 120, 2);
  let textY = imgY + imgSize + (isStory ? 110 : 74);
  lines.forEach((ln) => {
    ctx.fillText(ln, W / 2, textY);
    textY += isStory ? 66 : 50;
  });

  // Preço
  const preco = Number(product?.preco || 0);
  if (preco > 0) {
    const pixVal = preco * 0.95;
    const pillW = isStory ? 780 : 680;
    const pillH = isStory ? 132 : 102;
    const pillX = (W - pillW) / 2;
    const pillY = textY + (isStory ? 34 : 14);

    drawRoundRect(ctx, pillX, pillY, pillW, pillH, 30);
    ctx.fillStyle = theme.pixBg;
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${isStory ? 52 : 42}px Inter, sans-serif`;
    ctx.fillText(`${fmtBRL(pixVal)} no Pix (5% OFF)`, W / 2, pillY + (isStory ? 62 : 50));

    ctx.fillStyle = '#ecfdf5';
    ctx.font = `600 ${isStory ? 28 : 24}px Inter, sans-serif`;
    ctx.fillText(`ou ${fmtBRL(preco)} no cartão  •  Pronta entrega`, W / 2, pillY + (isStory ? 106 : 84));
  }

  // Rodapé
  const footY = isStory ? H - 150 : H - 44;
  ctx.fillStyle = theme.textSub;
  ctx.font = `800 ${isStory ? 36 : 26}px Inter, sans-serif`;
  ctx.fillText(`🛍️ aem3d.com.br   •   📸 @${igUsername || 'aem3d_'}`, W / 2, footY);
  if (isStory) {
    ctx.fillStyle = theme.accent;
    ctx.font = '700 28px Inter, sans-serif';
    ctx.fillText('Envio para todo o Brasil 🇧🇷', W / 2, footY + 50);
  }

  const blob = await canvasToBlob(canvas);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    blob,
    filename: `AM3D_${product?.ft_id || 'arte'}_${format}.png`,
  };
}

// ============================================================================
// 3. GERADOR DE VÍDEO REELS ANIMADO GRATUITO (9:16 • 720x1280 • ~12s • 30fps)
// ============================================================================
export async function generateReelsVideo({
  product,
  headline,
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
  const DURATION_MS = 12000; // 12 segundos (Cena 1: 0-4s | Cena 2: 4-8s | Cena 3 Logo/Site: 8-12s)

  const photoList = (photos.length > 0 ? photos : product?.fotos || []).filter(Boolean);
  const [img1, img2, logoImg] = await Promise.all([
    loadSafeImage(photoList[0]),
    loadSafeImage(photoList[1] || photoList[0]),
    loadSafeImage(logoUrl),
  ]);

  const title = (headline || product?.titulo || 'Peça Exclusiva 3D').trim();
  const preco = Number(product?.preco || 0);
  const pixPrice = preco * 0.95;
  const variacoes = Array.isArray(product?.variacoes)
    ? product.variacoes.map((v) => v.nome).filter(Boolean)
    : [];

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Escolhe melhor formato suportado pelo navegador (prefere MP4 H.264 quando disponível no Chrome/Edge)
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
    paintBackground(ctx, W, H, theme);

    // Barra de progresso discreta no topo
    const totalProgress = Math.min(1, elapsedMs / DURATION_MS);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(40, 26, W - 80, 5);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(40, 26, (W - 80) * totalProgress, 5);

    if (elapsedMs < 4000) {
      // ── CENA 1 (0–4s): CAPA COM ZOOM KEN BURNS + GANCHO ────────────────
      const p = elapsedMs / 4000;
      const enter = easeOutCubic(Math.min(1, p * 3));
      const fadeOut = p > 0.88 ? 1 - (p - 0.88) / 0.12 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, enter * fadeOut));

      // Badge topo
      drawRoundRect(ctx, (W - 430) / 2, 74, 430, 46, 23);
      ctx.fillStyle = theme.pillBg;
      ctx.fill();
      ctx.fillStyle = theme.textMain;
      ctx.font = '800 20px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('✨ IMPRESSÃO 3D  •  A&M 3D', W / 2, 104);

      // Foto 1 com zoom suave (1.0 -> 1.14)
      const boxS = 560;
      const boxX = (W - boxS) / 2;
      const boxY = 165;
      ctx.save();
      drawRoundRect(ctx, boxX, boxY, boxS, boxS, 32);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.clip();
      if (img1) {
        drawCoverImage(ctx, img1, boxX, boxY, boxS, boxS, 1.0 + p * 0.14, -p * 14, 0);
      }
      ctx.restore();

      // Título subindo suavemente
      const slideOffset = (1 - enter) * 32;
      ctx.fillStyle = theme.textMain;
      ctx.font = '900 38px Inter, sans-serif';
      ctx.textAlign = 'center';
      const lines = wrapTextLines(ctx, title, W - 90, 2);
      let ty = 815 + slideOffset;
      lines.forEach((ln) => {
        ctx.fillText(ln, W / 2, ty);
        ty += 48;
      });

      ctx.fillStyle = theme.textSub;
      ctx.font = '700 23px Inter, sans-serif';
      ctx.fillText('Produção própria com acabamento premium 🖨️', W / 2, ty + 24);
      ctx.restore();
    } else if (elapsedMs < 8000) {
      // ── CENA 2 (4–8s): DETALHE + CORES + OFERTA PIX 5% OFF ──────────────
      const p = (elapsedMs - 4000) / 4000;
      const enter = easeOutCubic(Math.min(1, p * 3));
      const fadeOut = p > 0.88 ? 1 - (p - 0.88) / 0.12 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, enter * fadeOut));

      // Foto 2 com zoom inverso / pan suave
      const boxS = 540;
      const boxX = (W - boxS) / 2;
      const boxY = 100;
      ctx.save();
      drawRoundRect(ctx, boxX, boxY, boxS, boxS, 32);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.clip();
      if (img2) {
        drawCoverImage(ctx, img2, boxX, boxY, boxS, boxS, 1.15 - p * 0.11, p * 16, 0);
      }
      ctx.restore();

      // Variações
      ctx.fillStyle = theme.textSub;
      ctx.font = '700 22px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        variacoes.length > 0
          ? `🎨 Cores: ${variacoes.slice(0, 4).join(' • ')}`
          : '📦 Estoque pronto • Envio rápido para todo o Brasil',
        W / 2,
        705
      );

      // Card Oferta Pix com leve pulso
      const pulse = 1 + Math.sin(p * Math.PI * 4) * 0.015;
      const pillW = 600 * pulse;
      const pillH = 175 * pulse;
      const pillX = (W - pillW) / 2;
      const pillY = 750 + (1 - enter) * 35;

      drawRoundRect(ctx, pillX, pillY, pillW, pillH, 26);
      ctx.fillStyle = theme.pixBg;
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      if (preco > 0) {
        ctx.font = '700 20px Inter, sans-serif';
        ctx.fillText('CONDIÇÃO ESPECIAL NO SITE (5% OFF NO PIX)', W / 2, pillY + 42);
        ctx.font = '900 54px Inter, sans-serif';
        ctx.fillText(fmtBRL(pixPrice), W / 2, pillY + 108);
        ctx.font = '600 21px Inter, sans-serif';
        ctx.fillStyle = '#ecfdf5';
        ctx.fillText(`ou ${fmtBRL(preco)} no cartão via Mercado Pago`, W / 2, pillY + 148);
      } else {
        ctx.font = '900 36px Inter, sans-serif';
        ctx.fillText('5% OFF NO PIX!', W / 2, pillY + 84);
        ctx.font = '600 22px Inter, sans-serif';
        ctx.fillText('Confira em aem3d.com.br', W / 2, pillY + 132);
      }

      ctx.fillStyle = theme.textMain;
      ctx.font = '700 22px Inter, sans-serif';
      ctx.fillText('🔒 Compra segura • 🚚 Envio para todo o Brasil', W / 2, 1020);
      ctx.restore();
    } else {
      // ── CENA 3 (8–12s): LOGO OFICIAL + SITE aem3d.com.br ────────────────
      const p = (elapsedMs - 8000) / 4000;
      const enter = easeOutCubic(Math.min(1, p * 2.8));
      ctx.save();
      ctx.globalAlpha = enter;

      const scaleLogo = 0.88 + enter * 0.12;
      const cardW = 360 * scaleLogo;
      const cardH = 210 * scaleLogo;
      const cardX = (W - cardW) / 2;
      const cardY = 230 + (210 - cardH) / 2;

      drawRoundRect(ctx, cardX, cardY, cardW, cardH, 30);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      if (logoImg) {
        drawContainImage(ctx, logoImg, cardX + 26, cardY + 20, cardW - 52, cardH - 40);
      } else {
        ctx.fillStyle = '#0f172a';
        ctx.font = '900 56px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('A&M 3D', W / 2, cardY + 125);
      }

      ctx.fillStyle = theme.textMain;
      ctx.font = '900 42px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Garanta o seu hoje!', W / 2, 540);

      ctx.fillStyle = theme.textSub;
      ctx.font = '600 24px Inter, sans-serif';
      ctx.fillText('Acesse nosso site oficial no link da bio:', W / 2, 594);

      // Botão chamativo site
      const btnW = 540;
      const btnH = 92;
      const btnX = (W - btnW) / 2;
      const btnY = 640;
      const btnGrad = ctx.createLinearGradient(btnX, btnY, btnX + btnW, btnY + btnH);
      btnGrad.addColorStop(0, '#7c3aed');
      btnGrad.addColorStop(1, '#ec4899');
      drawRoundRect(ctx, btnX, btnY, btnW, btnH, 46);
      ctx.fillStyle = btnGrad;
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 36px Inter, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('🛍️  aem3d.com.br', W / 2, btnY + btnH / 2);
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = theme.textMain;
      ctx.font = '700 24px Inter, sans-serif';
      ctx.fillText('✅ 5% OFF no Pix   •   📦 Envio Nacional', W / 2, 815);

      ctx.fillStyle = theme.textSub;
      ctx.font = '800 26px Inter, sans-serif';
      ctx.fillText(`📸 @${igUsername || 'aem3d_'}`, W / 2, 885);

      ctx.restore();
    }

    // Marca d'água discreta no rodapé das cenas 1 e 2
    if (elapsedMs < 8000) {
      ctx.fillStyle = theme.textSub;
      ctx.font = '700 22px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🛍️ aem3d.com.br  •  @${igUsername || 'aem3d_'}`, W / 2, H - 56);
    }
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
