// ============================================================================
// GERADOR VISUAL DE FOTOS PARA MARKETPLACES (1200x1200 — 100% GRÁTIS VIA CANVAS)
// - Infográfico de Medidas Reais da FT (sem IA errar números!)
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
  pesoGramas = '',
  material = 'PLA Premium',
  cor = '',
}) {
  const W = 1200;
  const H = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Fundo branco clean com detalhe editorial suave no topo e rodapé
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const topBarGrad = ctx.createLinearGradient(0, 0, W, 0);
  topBarGrad.addColorStop(0, '#7c3aed');
  topBarGrad.addColorStop(0.5, '#a855f7');
  topBarGrad.addColorStop(1, '#ec4899');
  ctx.fillStyle = topBarGrad;
  ctx.fillRect(0, 0, W, 14);

  // Cabeçalho limpo
  ctx.fillStyle = '#5b3b8c';
  ctx.font = '900 44px "Segoe UI", Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('MEDIDAS E ESPECIFICAÇÕES', W / 2, 48);

  const cleanName = String(productName || '').trim();
  const shortName = cleanName.length > 52 ? `${cleanName.slice(0, 49).trim()}...` : cleanName;
  ctx.fillStyle = '#475569';
  ctx.font = '600 28px "Segoe UI", Inter, sans-serif';
  ctx.fillText(shortName, W / 2, 108);

  // Moldura central da foto da peça
  const boxX = 110;
  const boxY = 175;
  const boxW = 980;
  const boxH = 660;

  ctx.save();
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 28);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.clip();

  const img = await loadImageCorsSafe(photoUrl);
  if (img) {
    const pad = 28;
    const sc = Math.min((boxW - pad * 2) / img.width, (boxH - pad * 2) / img.height);
    const dw = Math.round(img.width * sc);
    const dh = Math.round(img.height * sc);
    ctx.drawImage(img, Math.round(boxX + (boxW - dw) / 2), Math.round(boxY + (boxH - dh) / 2), dw, dh);
  }
  ctx.restore();

  // Cartões de especificações técnicas na parte inferior (3 colunas limpas e simétricas)
  const cardsY = 875;
  const cardH = 185;
  const gap = 24;
  const cardW = Math.floor((W - 110 * 2 - gap * 2) / 3);

  const specs = [
    {
      icon: '📐',
      label: 'DIMENSÕES APROX.',
      value: String(medidasSemCaixa || 'Consulte na descrição').trim(),
      accent: '#7c3aed',
    },
    {
      icon: '🖨️',
      label: 'MATERIAL & ACABAMENTO',
      value: `${material || 'PLA Premium'}${pesoGramas ? ` • ~${pesoGramas}g` : ''}`,
      accent: '#0284c7',
    },
    {
      icon: '📦',
      label: cor ? 'COR / VARIAÇÃO' : 'PRODUÇÃO PRÓPRIA',
      value: cor ? cor : 'A&M 3D • Envio Seguro',
      accent: '#059669',
    },
  ];

  specs.forEach((sp, i) => {
    const cx = 110 + i * (cardW + gap);
    ctx.save();
    drawRoundedRect(ctx, cx, cardsY, cardW, cardH, 20);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Linha de cor no topo do card
    drawRoundedRect(ctx, cx + 22, cardsY + 18, 56, 7, 4);
    ctx.fillStyle = sp.accent;
    ctx.fill();

    ctx.fillStyle = '#64748b';
    ctx.font = '800 20px "Segoe UI", Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`${sp.icon} ${sp.label}`, cx + 22, cardsY + 42);

    // Valor com quebra automática de até 2 linhas
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 27px "Segoe UI", Inter, sans-serif';
    const words = String(sp.value || '').split(/\s+/);
    const lines = [];
    let cur = '';
    const maxW = cardW - 44;
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    lines.slice(0, 2).forEach((ln, li) => {
      ctx.fillText(ln, cx + 22, cardsY + 86 + li * 36);
    });
    ctx.restore();
  });

  // Rodapé institucional discreto e profissional (sem URL externa para não violar regras do ML!)
  ctx.fillStyle = '#64748b';
  ctx.font = '700 24px "Segoe UI", Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('✨ Impressão 3D de Alta Precisão  •  Embalagem Reforçada  •  Pronta Entrega', W / 2, 1126);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao gerar infográfico.'))), 'image/jpeg', 0.92);
  });
  return {
    blob,
    dataUrl: canvas.toDataURL('image/jpeg', 0.92),
  };
}
