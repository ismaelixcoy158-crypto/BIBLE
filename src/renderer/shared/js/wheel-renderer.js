/**
 * IMA — Renderizador Compartido de Ruleta en Canvas
 * Calcula tamaños de letra dinámicos, ajuste de texto y renderizado de alta nitidez
 * tanto para la vista de operador como para la pantalla de proyección (hasta 150").
 */

export const WHEEL_COLOR_PALETTE = [
  '#2563EB', // Azul cobalto
  '#7C3AED', // Violeta
  '#DB2777', // Magenta
  '#DC2626', // Rojo
  '#EA580C', // Naranja
  '#D97706', // Ámbar
  '#16A34A', // Verde
  '#059669', // Esmeralda
  '#0D9488', // Turquesa
  '#0284C7'  // Cian
];

/**
 * Calcula las métricas de fuente y el máximo ancho radial disponible dentro de un sector.
 */
export function computeWheelFontMetrics({ radius, numSlices, sliceFontScale = 100 }) {
  const safeSlices = Math.max(1, Number(numSlices) || 1);
  const scaleFactor = Math.max(70, Math.min(200, Number(sliceFontScale) || 100)) / 100;
  const sliceAngle = (Math.PI * 2) / safeSlices;

  // Zona segura exterior y respecto al centro (hub ocupa ~14% de ancho total -> ~22% del radio con margen)
  const innerSafeRadius = radius * 0.23;
  const outerMargin = Math.max(24, radius * 0.055);
  const textOuterX = radius - outerMargin;
  const maxTextWidth = Math.max(80, textOuterX - innerSafeRadius);

  // Altura disponible de la rebanada en su zona media-exterior (65% del radio)
  const chordHeight = safeSlices <= 2
    ? radius * 0.55
    : 2 * (radius * 0.64) * Math.sin(sliceAngle / 2) * 0.78;

  const baseTarget = Math.min(chordHeight, radius * 0.145) * scaleFactor;
  const minFont = Math.max(14, Math.round(radius * 0.028));
  const maxFont = Math.max(minFont, Math.round(Math.min(chordHeight * 0.88, radius * 0.21)));
  const idealFont = Math.max(minFont, Math.min(maxFont, Math.round(baseTarget)));

  return {
    sliceAngle,
    textOuterX,
    maxTextWidth,
    idealFont,
    minFont
  };
}

/**
 * Ajusta el tamaño de fuente y recorta con elipsis solo si supera el ancho al tamaño mínimo legible.
 */
export function fitWheelLabelText(ctx, rawLabel, maxWidth, idealFont, minFont) {
  const label = String(rawLabel || '').trim();
  if (!label) {
    return { text: '', fontSize: idealFont };
  }

  const fontSpec = (px) => `800 ${px}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;

  ctx.font = fontSpec(idealFont);
  let measured = ctx.measureText(label).width;
  if (measured <= maxWidth) {
    return { text: label, fontSize: idealFont };
  }

  // Reducir tamaño proporcionalmente antes de truncar
  const proportional = Math.floor(idealFont * (maxWidth / Math.max(1, measured)));
  let fontSize = Math.max(minFont, Math.min(idealFont, proportional));

  while (fontSize > minFont) {
    ctx.font = fontSpec(fontSize);
    if (ctx.measureText(label).width <= maxWidth) {
      return { text: label, fontSize };
    }
    fontSize -= 2;
  }

  fontSize = minFont;
  ctx.font = fontSpec(fontSize);
  if (ctx.measureText(label).width <= maxWidth) {
    return { text: label, fontSize };
  }

  // Recorte con búsqueda binaria manteniendo la máxima cantidad posible de texto
  let low = 1;
  let high = label.length;
  let best = '…';
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidate = `${label.slice(0, mid).trimEnd()}…`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return { text: best, fontSize };
}

/**
 * Renderiza la ruleta completa sobre un contexto 2D.
 */
export function drawRouletteWheel(ctx, width, height, options = {}) {
  if (!ctx || !width || !height) return;

  const {
    items = [],
    rotation = 0,
    sliceFontScale = 100,
    emptyMessage = 'Agrega valores para activar la ruleta'
  } = options;

  const centerX = width / 2;
  const centerY = height / 2;
  const radius = Math.min(width, height) / 2 - Math.max(18, Math.min(width, height) * 0.025);

  ctx.clearRect(0, 0, width, height);

  if (!items || items.length === 0) {
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(4, Math.round(radius * 0.012));
    ctx.stroke();

    if (emptyMessage) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#94a3b8';
      ctx.font = `700 ${Math.round(radius * 0.055)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(emptyMessage, centerX, centerY);
    }
    return;
  }

  const numSlices = items.length;
  const {
    sliceAngle,
    textOuterX,
    maxTextWidth,
    idealFont,
    minFont
  } = computeWheelFontMetrics({ radius, numSlices, sliceFontScale });

  const sliceBorderWidth = Math.max(3, Math.round(radius * 0.008));
  const rimWidth = Math.max(6, Math.round(radius * 0.016));

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(rotation);

  for (let i = 0; i < numSlices; i++) {
    const angle = i * sliceAngle;
    const item = items[i];
    const fillColor = item.color || WHEEL_COLOR_PALETTE[i % WHEEL_COLOR_PALETTE.length];

    // Rebanada
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, angle, angle + sliceAngle);
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = sliceBorderWidth;
    ctx.stroke();

    // Etiqueta con contraste alto (contorno + relleno blanco)
    ctx.save();
    ctx.rotate(angle + sliceAngle / 2);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    const { text, fontSize } = fitWheelLabelText(ctx, item.label, maxTextWidth, idealFont, minFont);
    ctx.font = `800 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;

    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.16));
    ctx.strokeStyle = 'rgba(10, 15, 30, 0.85)';
    ctx.strokeText(text, textOuterX, 0);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = Math.max(4, Math.round(fontSize * 0.18));
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(text, textOuterX, 0);
    ctx.restore();
  }

  ctx.restore();

  // Aro exterior metálico
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = rimWidth;
  ctx.stroke();
}

