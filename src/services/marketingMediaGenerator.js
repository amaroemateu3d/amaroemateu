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

// Desenha um coração vetorial suave (preenchido ou só contorno)
function drawHeart(ctx, cx, cy, size, { fill = null, stroke = null, lineWidth = 4 } = {}) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  const s = size;
  ctx.moveTo(0, s * 0.32);
  ctx.bezierCurveTo(-s * 0.65, -s * 0.25, -s * 0.62, -s * 0.78, 0, -s * 0.34);
  ctx.bezierCurveTo(s * 0.62, -s * 0.78, s * 0.65, -s * 0.25, 0, s * 0.32);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

// Desenha o ícone oficial do Instagram vetorial (alta resolução, sem pixelar)
function drawInstagramIcon(ctx, x, y, size) {
  ctx.save();
  const r = size * 0.24;
  const igGrad = ctx.createLinearGradient(x, y + size, x + size, y);
  igGrad.addColorStop(0, '#feda75');
  igGrad.addColorStop(0.28, '#fa7e1e');
  igGrad.addColorStop(0.58, '#d62976');
  igGrad.addColorStop(0.82, '#962fbf');
  igGrad.addColorStop(1, '#4f5bd5');

  drawRoundRect(ctx, x, y, size, size, r);
  ctx.fillStyle = igGrad;
  ctx.fill();

  // Contorno interno branco arredondado
  const pad = size * 0.16;
  drawRoundRect(ctx, x + pad, y + pad, size - pad * 2, size - pad * 2, size * 0.16);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.085;
  ctx.stroke();

  // Lente central
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size * 0.17, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.085;
  ctx.stroke();

  // Pontinho flash superior direito
  ctx.beginPath();
  ctx.arc(x + size * 0.71, y + size * 0.29, size * 0.048, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
}

// ============================================================================
// SLIDE 3 REUTILIZÁVEL: IDENTIDADE OFICIAL A&M 3D (ESTILO CARTÃO DA MARCA)
// - Fundo branco clean + moldura degradê (lilás -> azul -> menta) + tracejado
// - Logo A&M 3D grande no topo + título roxo com raios + fita rosa pastel
// - Ícone Instagram + @aem3d_ + coraçãozinho no rodapé (100% GRÁTIS — R$ 0,00!)
// ============================================================================
export async function generateBrandClosingSlide({
  product,
  scene3Text = 'Garanta o seu!',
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

  // 1) Fundo branco puro clean
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // 2) Moldura externa degradê pastel (lilás -> azul celeste -> menta)
  const outerMargin = 26;
  const outerBorderW = 14;
  const borderGrad = ctx.createLinearGradient(0, 0, W, H);
  borderGrad.addColorStop(0, '#c084fc');     // Lilás
  borderGrad.addColorStop(0.35, '#a78bfa');  // Roxo suave
  borderGrad.addColorStop(0.68, '#7dd3fc');  // Azul celeste
  borderGrad.addColorStop(1, '#5eead4');     // Menta

  ctx.save();
  drawRoundRect(
    ctx,
    outerMargin,
    outerMargin,
    W - outerMargin * 2,
    H - outerMargin * 2,
    46
  );
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = outerBorderW;
  ctx.stroke();
  ctx.restore();

  // 3) Moldura interna tracejada delicada
  const innerMargin = outerMargin + 26;
  ctx.save();
  drawRoundRect(
    ctx,
    innerMargin,
    innerMargin,
    W - innerMargin * 2,
    H - innerMargin * 2,
    30
  );
  ctx.setLineDash([16, 12]);
  ctx.strokeStyle = 'rgba(139, 92, 246, 0.36)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 4) Logo oficial A&M 3D grande no topo (clipada dentro da moldura interna)
  const logoTop = innerMargin + 10;
  const logoMaxW = W - innerMargin * 2 - 36;
  const logoMaxH = Math.round(H * 0.42);
  if (logoImg) {
    ctx.save();
    drawRoundRect(
      ctx,
      innerMargin + 8,
      innerMargin + 8,
      W - (innerMargin + 8) * 2,
      H - (innerMargin + 8) * 2,
      26
    );
    ctx.clip();
    const scale = Math.min(logoMaxW / logoImg.width, logoMaxH / logoImg.height);
    const dw = logoImg.width * scale;
    const dh = logoImg.height * scale;
    const dx = (W - dw) / 2;
    const dy = logoTop;
    ctx.drawImage(logoImg, dx, dy, dw, dh);

    // Esfumaça suavemente as bordas esquerda, direita e base da imagem da logo para fundir 100% com o fundo branco
    const fadeEdge = 46;
    const leftG = ctx.createLinearGradient(dx, 0, dx + fadeEdge, 0);
    leftG.addColorStop(0, '#ffffff');
    leftG.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = leftG;
    ctx.fillRect(dx - 2, dy, fadeEdge + 2, dh);

    const rightG = ctx.createLinearGradient(dx + dw - fadeEdge, 0, dx + dw, 0);
    rightG.addColorStop(0, 'rgba(255,255,255,0)');
    rightG.addColorStop(1, '#ffffff');
    ctx.fillStyle = rightG;
    ctx.fillRect(dx + dw - fadeEdge, dy, fadeEdge + 2, dh);

    const botG = ctx.createLinearGradient(0, dy + dh - fadeEdge, 0, dy + dh);
    botG.addColorStop(0, 'rgba(255,255,255,0)');
    botG.addColorStop(1, '#ffffff');
    ctx.fillStyle = botG;
    ctx.fillRect(dx - 2, dy + dh - fadeEdge, dw + 4, fadeEdge + 2);
    ctx.restore();
  } else {
    ctx.fillStyle = '#5b3b8c';
    ctx.font = '900 84px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('A&M 3D', W / 2, Math.round(H * 0.25));
  }

  // 5) Título principal em roxo profundo com 3 raios/risquinhos decorativos de cada lado
  const rawTitle = String(scene3Text || 'Garanta o seu!').trim();
  const shortTitle = rawTitle.length <= 24 ? rawTitle : 'Garanta o seu!';
  const titleY = Math.round(H * 0.525);
  ctx.save();
  ctx.fillStyle = '#5b3b8c';
  ctx.font = '900 76px "Segoe UI", "Trebuchet MS", Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shortTitle, W / 2, titleY);

  // Raios roxos de destaque dos dois lados (estilo cartão da marca)
  const titleHalfW = Math.min(ctx.measureText(shortTitle).width / 2, W * 0.34);
  const drawSideRays = (side) => {
    const bx = W / 2 + side * (titleHalfW + 34);
    ctx.strokeStyle = '#6d44a6';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    const rays = [
      { dx1: 0, dy1: -34, dx2: 26, dy2: -50 },
      { dx1: 4, dy1: 0, dx2: 34, dy2: 0 },
      { dx1: 0, dy1: 34, dx2: 26, dy2: 50 },
    ];
    rays.forEach((r) => {
      ctx.beginPath();
      ctx.moveTo(bx + side * r.dx1, titleY + r.dy1);
      ctx.lineTo(bx + side * r.dx2, titleY + r.dy2);
      ctx.stroke();
    });
  };
  drawSideRays(-1);
  drawSideRays(1);
  ctx.restore();

  // 6) Fita/Ribbon rosa pastel com pontinhas em "V" + corações (CTA do site!)
  const ribW = 680;
  const ribH = 96;
  const ribCx = W / 2;
  const ribCy = titleY + 106;
  ctx.save();
  ctx.translate(ribCx, ribCy);
  ctx.rotate(-0.022); // Leve inclinação artesanal charmosa

  const ribGrad = ctx.createLinearGradient(-ribW / 2, 0, ribW / 2, 0);
  ribGrad.addColorStop(0, '#f9a8d4');
  ribGrad.addColorStop(0.5, '#f472b6');
  ribGrad.addColorStop(1, '#f9a8d4');

  const hw = ribW / 2;
  const hh = ribH / 2;
  const notch = 26;
  ctx.beginPath();
  ctx.moveTo(-hw, -hh);
  ctx.lineTo(hw, -hh);
  ctx.lineTo(hw - notch, 0);
  ctx.lineTo(hw, hh);
  ctx.lineTo(-hw, hh);
  ctx.lineTo(-hw + notch, 0);
  ctx.closePath();
  ctx.fillStyle = ribGrad;
  ctx.fill();

  // Texto branco bold na fita
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 46px "Segoe UI", Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('aem3d.com.br', 0, 2);

  // Dois coraçõezinhos rosa no canto direito da fita
  drawHeart(ctx, hw - 18, 16, 46, { fill: '#f472b6' });
  drawHeart(ctx, hw + 10, -10, 30, { fill: '#ec4899' });
  ctx.restore();

  // 7) Mensagem carinhosa / diferenciais em roxo escuro
  const msgY = ribCy + 114;
  ctx.fillStyle = '#4c2c7a';
  ctx.font = '600 32px "Segoe UI", Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('Produção própria em impressão 3D', W / 2, msgY);

  const line2Text = 'feita com muito amor e dedicação';
  ctx.fillText(line2Text, W / 2 - 20, msgY + 46);
  const line2W = ctx.measureText(line2Text).width;
  drawHeart(ctx, W / 2 - 20 + line2W / 2 + 26, msgY + 38, 34, { fill: '#7c3aed' });

  ctx.fillStyle = '#64748b';
  ctx.font = '600 25px Inter, sans-serif';
  ctx.fillText('5% OFF no Pix  •  Envio seguro para todo o Brasil', W / 2, msgY + 94);

  // 8) Linha de engajamento com coraçãozinho degradê (menta -> lilás)
  const shareY = msgY + 160;
  ctx.font = '600 30px "Segoe UI", Inter, sans-serif';
  const part1 = 'Siga a gente e confira as ';
  const part2 = 'novidades';
  const part3 = '!';
  const w1 = ctx.measureText(part1).width;
  const w2 = ctx.measureText(part2).width;
  const w3 = ctx.measureText(part3).width;
  const heartGap = 54;
  const totalShareW = heartGap + w1 + w2 + w3;
  const startX = (W - totalShareW) / 2;

  const heartGrad = ctx.createLinearGradient(startX, shareY - 26, startX + 36, shareY + 14);
  heartGrad.addColorStop(0, '#5eead4');
  heartGrad.addColorStop(0.5, '#60a5fa');
  heartGrad.addColorStop(1, '#c084fc');
  drawHeart(ctx, startX + 20, shareY - 4, 42, { stroke: heartGrad, lineWidth: 5 });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#4c2c7a';
  ctx.fillText(part1, startX + heartGap, shareY);
  ctx.fillStyle = '#ec4899';
  ctx.font = '800 30px "Segoe UI", Inter, sans-serif';
  ctx.fillText(part2, startX + heartGap + w1, shareY);
  ctx.fillStyle = '#4c2c7a';
  ctx.font = '600 30px "Segoe UI", Inter, sans-serif';
  ctx.fillText(part3, startX + heartGap + w1 + w2, shareY);

  // 9) Ícone oficial do Instagram + @aem3d_ grande e centralizado
  const igY = shareY + 72;
  const igHandle = `@${igUsername || 'aem3d_'}`;
  ctx.font = '800 54px "Segoe UI", Inter, sans-serif';
  const handleW = ctx.measureText(igHandle).width;
  const iconSize = 64;
  const igGap = 20;
  const igTotalW = iconSize + igGap + handleW;
  const igStartX = (W - igTotalW) / 2;

  drawInstagramIcon(ctx, igStartX, igY - iconSize / 2, iconSize);
  ctx.fillStyle = '#4c2c7a';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(igHandle, igStartX + iconSize + igGap, igY + 2);
  ctx.textBaseline = 'alphabetic';

  // 10) Coraçãozinho rosa vazado no rodapé com risquinhos menta dos lados (igual ao cartão!)
  const footHeartY = H - innerMargin - 48;
  drawHeart(ctx, W / 2, footHeartY + 4, 52, { stroke: '#f472b6', lineWidth: 5.5 });

  ctx.save();
  ctx.strokeStyle = '#5eead4';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  [-1, 1].forEach((side) => {
    ctx.beginPath();
    ctx.moveTo(W / 2 + side * 48, footHeartY - 8);
    ctx.lineTo(W / 2 + side * 66, footHeartY - 14);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(W / 2 + side * 48, footHeartY + 10);
    ctx.lineTo(W / 2 + side * 64, footHeartY + 14);
    ctx.stroke();
  });
  ctx.restore();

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
