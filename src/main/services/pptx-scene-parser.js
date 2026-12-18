const fs = require('fs');
const path = require('path');
const { parse: parsePptxRaw } = require('../vendor/pptxtojson.cjs');
const PptxGenJS = require('pptxgenjs');

const CANVAS_W = 1920;
const CANVAS_H = 1080;

function decodeHtmlEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function parseColorAndAlpha(color, fallback = '#FFFFFF') {
  if (!color || typeof color !== 'string') return { color: fallback, opacity: 1 };
  const trimmed = color.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return { color: trimmed.toUpperCase(), opacity: 1 };
  }
  if (/^#[0-9a-f]{8}$/i.test(trimmed)) {
    const alpha = parseInt(trimmed.slice(7, 9), 16) / 255;
    return { color: trimmed.slice(0, 7).toUpperCase(), opacity: Number(alpha.toFixed(3)) };
  }
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return { color: `#${r}${r}${g}${g}${b}${b}`.toUpperCase(), opacity: 1 };
  }
  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/i);
  if (rgbMatch) {
    const toHex = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0').toUpperCase();
    const alpha = rgbMatch[4] !== undefined ? Math.max(0, Math.min(1, parseFloat(rgbMatch[4]))) : 1;
    return {
      color: `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`,
      opacity: Number.isFinite(alpha) ? Number(alpha.toFixed(3)) : 1
    };
  }
  return { color: fallback, opacity: 1 };
}

function normalizeHex(color, fallback = '#FFFFFF') {
  return parseColorAndAlpha(color, fallback).color;
}

function extractStyleProp(styleStr, propName) {
  if (!styleStr) return null;
  const re = new RegExp(`(?:^|;)\\s*${propName}\\s*:\\s*([^;]+)`, 'i');
  const m = styleStr.match(re);
  return m ? m[1].trim() : null;
}

/**
 * Convierte el HTML enriquecido de pptxtojson (<p><span>...</span></p>) a texto limpio,
 * propiedades dominantes del cuadro y únicamente las diferencias de estilo por carácter cuando haya mezcla.
 */
function parseRichHtmlContent(html, scaleY = 2, defaults = {}) {
  const defaultFontSize = defaults.fontSize || Math.round(24 * scaleY);
  const defaultColor = defaults.color || '#FFFFFF';
  const defaultFontFamily = defaults.fontFamily || 'Segoe UI';
  const defaultBold = Boolean(defaults.bold);

  if (!html || typeof html !== 'string') {
    return {
      text: '',
      fontSize: defaultFontSize,
      fontFamily: defaultFontFamily,
      fontWeight: defaultBold ? 'bold' : 'normal',
      fontStyle: 'normal',
      underline: false,
      color: defaultColor,
      textAlign: 'left',
      stylesByChar: null
    };
  }

  const paragraphMatches = [...html.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)];
  if (!paragraphMatches.length) {
    const plain = decodeHtmlEntities(html.replace(/<[^>]+>/g, '')).trim();
    return {
      text: plain,
      fontSize: defaultFontSize,
      fontFamily: defaultFontFamily,
      fontWeight: defaultBold ? 'bold' : 'normal',
      fontStyle: 'normal',
      underline: false,
      color: defaultColor,
      textAlign: 'left',
      stylesByChar: null
    };
  }

  const lines = [];
  let firstAlign = null;
  let firstColor = null;
  let firstFontSize = null;
  let firstFontFamily = null;
  let firstBold = false;
  let firstItalic = false;
  let firstUnderline = false;
  const lineRunStyles = [];

  for (const pMatch of paragraphMatches) {
    const pAttrs = pMatch[1] || '';
    const pStyle = (pAttrs.match(/style="([^"]*)"/i) || [])[1] || '';
    const alignRaw = extractStyleProp(pStyle, 'text-align');
    if (!firstAlign && alignRaw) {
      firstAlign = ['left', 'center', 'right', 'justify'].includes(alignRaw.toLowerCase())
        ? alignRaw.toLowerCase()
        : 'left';
    }

    const inner = pMatch[2] || '';
    const spans = [...inner.matchAll(/<span\b([^>]*)>([\s\S]*?)<\/span>/gi)];
    let lineText = '';
    const spanStyles = [];

    if (spans.length > 0) {
      for (const sMatch of spans) {
        const sAttrs = sMatch[1] || '';
        const sStyle = (sAttrs.match(/style="([^"]*)"/i) || [])[1] || '';
        const rawText = decodeHtmlEntities(
          sMatch[2].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
        );
        if (!rawText) continue;

        const colorVal = extractStyleProp(sStyle, 'color');
        const fontSizeRaw = extractStyleProp(sStyle, 'font-size');
        const fontFamilyRaw = extractStyleProp(sStyle, 'font-family');
        const weightRaw = extractStyleProp(sStyle, 'font-weight');
        const styleRaw = extractStyleProp(sStyle, 'font-style');
        const decoRaw = extractStyleProp(sStyle, 'text-decoration');

        const parsedPt = fontSizeRaw ? parseFloat(fontSizeRaw) : null;
        const pxSize = parsedPt ? Math.max(14, Math.round(parsedPt * scaleY)) : defaultFontSize;
        const hexColor = colorVal ? normalizeHex(colorVal, defaultColor) : defaultColor;
        const family = fontFamilyRaw ? fontFamilyRaw.replace(/['"]/g, '').split(',')[0].trim() : defaultFontFamily;
        const isBold = weightRaw ? (weightRaw === 'bold' || Number(weightRaw) >= 600) : defaultBold;
        const isItalic = Boolean(styleRaw && styleRaw.toLowerCase() === 'italic');
        const isUnderline = Boolean(decoRaw && decoRaw.toLowerCase().includes('underline'));

        if (!firstColor && colorVal) firstColor = hexColor;
        if (!firstFontSize && parsedPt) firstFontSize = pxSize;
        if (!firstFontFamily && family) firstFontFamily = family;
        if (!firstBold && isBold) firstBold = true;
        if (!firstItalic && isItalic) firstItalic = true;
        if (!firstUnderline && isUnderline) firstUnderline = true;

        spanStyles.push({
          start: lineText.length,
          end: lineText.length + rawText.length,
          style: {
            fill: hexColor,
            fontSize: pxSize,
            fontFamily: family || defaultFontFamily,
            fontWeight: isBold ? 'bold' : 'normal',
            fontStyle: isItalic ? 'italic' : 'normal',
            underline: isUnderline
          }
        });
        lineText += rawText;
      }
    } else {
      lineText = decodeHtmlEntities(inner.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''));
    }

    lines.push(lineText);
    lineRunStyles.push(spanStyles);
  }

  const baseStyle = {
    fill: firstColor || defaultColor,
    fontSize: firstFontSize || defaultFontSize,
    fontFamily: firstFontFamily || defaultFontFamily,
    fontWeight: firstBold ? 'bold' : 'normal',
    fontStyle: firstItalic ? 'italic' : 'normal',
    underline: firstUnderline
  };

  // Solo conservar estilos por carácter para propiedades que realmente difieran del estilo base
  const fabricStyles = {};
  lineRunStyles.forEach((runs, lineIdx) => {
    if (!runs.length) return;
    for (const run of runs) {
      const diff = {};
      if (run.style.fill !== baseStyle.fill) diff.fill = run.style.fill;
      if (run.style.fontSize !== baseStyle.fontSize) diff.fontSize = run.style.fontSize;
      if (run.style.fontFamily !== baseStyle.fontFamily) diff.fontFamily = run.style.fontFamily;
      if (run.style.fontWeight !== baseStyle.fontWeight) diff.fontWeight = run.style.fontWeight;
      if (run.style.fontStyle !== baseStyle.fontStyle) diff.fontStyle = run.style.fontStyle;
      if (run.style.underline !== baseStyle.underline) diff.underline = run.style.underline;

      if (Object.keys(diff).length > 0) {
        if (!fabricStyles[lineIdx]) fabricStyles[lineIdx] = {};
        for (let c = run.start; c < run.end; c++) {
          fabricStyles[lineIdx][c] = { ...diff };
        }
      }
    }
  });

  return {
    text: lines.join('\n'),
    fontSize: baseStyle.fontSize,
    fontFamily: baseStyle.fontFamily,
    fontWeight: baseStyle.fontWeight,
    fontStyle: baseStyle.fontStyle,
    underline: baseStyle.underline,
    color: baseStyle.fill,
    textAlign: firstAlign || 'left',
    stylesByChar: Object.keys(fabricStyles).length ? fabricStyles : null
  };
}

function normalizeFill(fill) {
  if (!fill || !fill.type || fill.type === 'noFill') return null;
  if (fill.type === 'color') {
    const parsed = parseColorAndAlpha(fill.value, '#0F172A');
    return { type: 'color', color: parsed.color, opacity: parsed.opacity };
  }
  if (fill.type === 'gradient' && fill.value) {
    return {
      type: 'gradient',
      path: fill.value.path || 'line',
      rot: Number(fill.value.rot || 0),
      colors: Array.isArray(fill.value.colors)
        ? fill.value.colors.map(c => {
            const parsed = parseColorAndAlpha(c.color, '#0F172A');
            return {
              pos: parseFloat(c.pos) || 0,
              color: parsed.color,
              opacity: parsed.opacity
            };
          })
        : []
    };
  }
  if (fill.type === 'image' && (fill.value?.base64 || fill.value?.picBase64)) {
    return {
      type: 'image',
      src: fill.value.base64 || fill.value.picBase64,
      opacity: fill.value.opacity !== undefined ? Number(fill.value.opacity) : 1
    };
  }
  return null;
}

function flattenElements(elements = [], offsetX = 0, offsetY = 0) {
  const flat = [];
  for (const el of (Array.isArray(elements) ? elements : [])) {
    if (!el) continue;
    if ((el.type === 'group' || el.type === 'diagram') && Array.isArray(el.elements)) {
      const sub = flattenElements(
        el.elements,
        offsetX + (Number(el.left) || 0),
        offsetY + (Number(el.top) || 0)
      );
      flat.push(...sub);
    } else {
      flat.push({
        ...el,
        left: (Number(el.left) || 0) + offsetX,
        top: (Number(el.top) || 0) + offsetY
      });
    }
  }
  return flat;
}

function isLayoutPlaceholderPrompt(text) {
  const clean = String(text || '').trim();
  if (!clean) return false;
  return /^(haga\s+clic\s+para\s+(agregar|añadir|editar|modificar|escribir)|clic\s+para\s+(agregar|editar)|click\s+to\s+(add|edit))/i.test(clean);
}

function estimateTextBlockHeight(text, widthPx, fontSizePx, lineHeight = 1.12) {
  const safeW = Math.max(80, Number(widthPx) || 400);
  const fSize = Math.max(14, Number(fontSizePx) || 32);
  const avgCharW = fSize * 0.47;
  const paragraphs = String(text || '').split(/\r?\n/);
  let totalLines = 0;
  for (const p of paragraphs) {
    const lineW = Math.max(1, p.length) * avgCharW;
    totalLines += Math.max(1, Math.ceil(lineW / safeW));
  }
  return Math.max(fSize * lineHeight, totalLines * fSize * lineHeight);
}

function mapTableToSceneObjects(el, sx, sy, indexPrefix) {
  const objects = [];
  const data = Array.isArray(el.data) ? el.data : [];
  if (!data.length) return objects;

  const totalLeft = Number(el.left || 0) * sx;
  const totalTop = Number(el.top || 0) * sy;
  const colWidths = Array.isArray(el.colWidths) && el.colWidths.length
    ? el.colWidths.map(w => Number(w || 100) * sx)
    : data[0].map(() => (Number(el.width || 400) * sx) / Math.max(1, data[0].length));
  const rowHeights = Array.isArray(el.rowHeights) && el.rowHeights.length
    ? el.rowHeights.map(h => Number(h || 40) * sy)
    : data.map(() => (Number(el.height || 120) * sy) / Math.max(1, data.length));

  const baseOrder = Number(el.order || 0);
  let curY = totalTop;

  for (let r = 0; r < data.length; r++) {
    const row = Array.isArray(data[r]) ? data[r] : [];
    const rowH = rowHeights[r] || 60;
    let curX = totalLeft;

    for (let c = 0; c < row.length; c++) {
      const cell = row[c] || {};
      const colW = colWidths[c] || 180;
      if (cell.vMerge || cell.hMerge) {
        curX += colW;
        continue;
      }

      const spanCols = Math.max(1, Number(cell.colSpan || 1));
      const spanRows = Math.max(1, Number(cell.rowSpan || 1));
      let cellW = 0;
      for (let sc = 0; sc < spanCols && (c + sc) < colWidths.length; sc++) cellW += colWidths[c + sc] || colW;
      let cellH = 0;
      for (let sr = 0; sr < spanRows && (r + sr) < rowHeights.length; sr++) cellH += rowHeights[r + sr] || rowH;
      cellW = Math.max(20, cellW || colW);
      cellH = Math.max(20, cellH || rowH);

      const bgParsed = cell.fillColor ? parseColorAndAlpha(cell.fillColor, '#1E293B') : null;
      const borderInfo = cell.borders?.bottom || cell.borders?.top || cell.borders?.left || cell.borders?.right || {};
      const hasBorder = Number(borderInfo.borderWidth || 0) > 0;

      objects.push({
        id: `tbl_cell_${indexPrefix}_${r}_${c}`,
        kind: 'shape',
        shapType: 'rect',
        left: Number(curX.toFixed(2)),
        top: Number(curY.toFixed(2)),
        width: Number(cellW.toFixed(2)),
        height: Number(cellH.toFixed(2)),
        angle: 0,
        opacity: bgParsed ? bgParsed.opacity : 1,
        fill: bgParsed ? { type: 'color', color: bgParsed.color, opacity: bgParsed.opacity } : { type: 'color', color: '#FFFFFF', opacity: 0.92 },
        borderColor: hasBorder ? normalizeHex(borderInfo.borderColor, '#CBD5E1') : '#94A3B8',
        borderWidth: hasBorder ? Math.max(1, Math.round(borderInfo.borderWidth * ((sx + sy) / 2))) : 1,
        order: baseOrder + r * 0.01 + c * 0.001,
        name: `Celda ${r + 1},${c + 1}`
      });

      const rich = parseRichHtmlContent(cell.text, sy, {
        fontSize: Math.round(14 * sy),
        color: cell.fontColor ? normalizeHex(cell.fontColor, '#0F172A') : '#0F172A',
        bold: Boolean(cell.fontBold)
      });

      if (rich.text.trim()) {
        const padX = Number(cell.margins?.l || 6) * sx;
        const padY = Number(cell.margins?.t || 4) * sy;
        const padR = Number(cell.margins?.r || 6) * sx;
        const availW = Math.max(30, cellW - padX - padR);
        const estH = estimateTextBlockHeight(rich.text, availW, rich.fontSize);
        let textTop = curY + padY;
        if (cell.vAlign === 'mid' || cell.vAlign === 'middle') {
          textTop = curY + Math.max(padY, (cellH - estH) / 2);
        } else if (cell.vAlign === 'down' || cell.vAlign === 'bottom') {
          textTop = curY + Math.max(padY, cellH - estH - padY);
        }

        objects.push({
          id: `tbl_txt_${indexPrefix}_${r}_${c}`,
          kind: 'textbox',
          left: Number((curX + padX).toFixed(2)),
          top: Number(textTop.toFixed(2)),
          width: Number(availW.toFixed(2)),
          height: Number(Math.max(24, estH).toFixed(2)),
          angle: 0,
          opacity: 1,
          backgroundColor: 'transparent',
          text: rich.text,
          fontSize: rich.fontSize,
          fontFamily: rich.fontFamily,
          fontWeight: rich.fontWeight,
          fontStyle: rich.fontStyle,
          underline: rich.underline,
          color: rich.color,
          textAlign: rich.textAlign,
          stylesByChar: rich.stylesByChar,
          order: baseOrder + r * 0.01 + c * 0.001 + 0.0005,
          name: `Tabla (${r + 1},${c + 1})`
        });
      }

      curX += colW;
    }
    curY += rowH;
  }

  return objects;
}

function mapBorderDashType(borderType) {
  const b = String(borderType || '').toLowerCase();
  if (b.includes('dot')) return 'dotted';
  if (b.includes('dash')) return 'dashed';
  return 'solid';
}

function mapElementToSceneObjects(el, sx, sy, indexPrefix = '', { isLayout = false } = {}) {
  if (el.type === 'table') {
    return mapTableToSceneObjects(el, sx, sy, indexPrefix);
  }

  const left = Number(((Number(el.left) || 0) * sx).toFixed(2));
  const top = Number(((Number(el.top) || 0) * sy).toFixed(2));
  const rawW = Number(el.width) || 0;
  const rawH = Number(el.height) || 0;
  const isLine = el.shapType === 'line';
  const width = isLine ? Math.max(0, Number((rawW * sx).toFixed(2))) : Math.max(8, Number(((rawW || 40) * sx).toFixed(2)));
  const height = isLine ? Math.max(0, Number((rawH * sy).toFixed(2))) : Math.max(8, Number(((rawH || 20) * sy).toFixed(2)));
  const angle = Number(el.rotate || 0);
  const scaleAvg = (sx + sy) / 2;
  const order = Number(el.order || 0);
  const flipX = Boolean(el.isFlipH);
  const flipY = Boolean(el.isFlipV);
  const baseOpacity = el.opacity !== undefined ? Math.max(0, Math.min(1, Number(el.opacity))) : 1;

  if (el.type === 'image' && (el.base64 || el.blob || el.src)) {
    return [{
      id: `obj_${indexPrefix}_${el.id || Math.random().toString(36).slice(2, 7)}`,
      kind: 'image',
      left,
      top,
      width: Math.max(12, width),
      height: Math.max(12, height),
      angle,
      flipX,
      flipY,
      opacity: baseOpacity,
      src: el.base64 || el.blob || el.src,
      borderColor: el.borderWidth ? normalizeHex(el.borderColor, '#FFFFFF') : null,
      borderWidth: el.borderWidth ? Number((el.borderWidth * scaleAvg).toFixed(2)) : 0,
      order,
      name: el.name || 'Imagen'
    }];
  }

  if (el.type === 'text' || el.type === 'shape') {
    const objects = [];
    const fill = normalizeFill(el.fill);
    const hasBorder = Number(el.borderWidth || 0) > 0;
    const isVisibleShape = Boolean(fill || hasBorder || (el.type === 'shape' && !el.content));

    if (isVisibleShape && el.type === 'shape') {
      if (fill?.type === 'image' && fill.src) {
        objects.push({
          id: `imgshp_${indexPrefix}_${el.id || Math.random().toString(36).slice(2, 7)}`,
          kind: 'image',
          left,
          top,
          width: Math.max(12, width),
          height: Math.max(12, height),
          angle,
          flipX,
          flipY,
          opacity: Number((baseOpacity * (fill.opacity ?? 1)).toFixed(3)),
          src: fill.src,
          borderColor: hasBorder ? normalizeHex(el.borderColor, '#FFFFFF') : null,
          borderWidth: hasBorder ? Math.max(1, Number((el.borderWidth * scaleAvg).toFixed(2))) : 0,
          order,
          name: el.name || 'Imagen de forma'
        });
      } else {
        const fillOpacity = fill?.type === 'color' && fill.opacity !== undefined ? fill.opacity : 1;
        objects.push({
          id: `shp_${indexPrefix}_${el.id || Math.random().toString(36).slice(2, 7)}`,
          kind: 'shape',
          shapType: el.shapType || 'rect',
          path: el.path || null,
          pathViewBox: el.pathViewBox || null,
          strokeOnly: Boolean(el.strokeOnly),
          left,
          top,
          width: isLine ? Math.max(2, width) : width,
          height: isLine ? Math.max(2, height) : height,
          rawWidth: width,
          rawHeight: height,
          angle,
          flipX,
          flipY,
          opacity: Number((baseOpacity * fillOpacity).toFixed(3)),
          fill,
          borderColor: hasBorder ? normalizeHex(el.borderColor, '#FFFFFF') : null,
          borderWidth: hasBorder ? Math.max(1, Number((el.borderWidth * scaleAvg).toFixed(2))) : 0,
          borderDash: mapBorderDashType(el.borderType),
          order,
          name: el.name || (isLine ? 'Línea' : 'Forma')
        });
      }
    }

    const rich = parseRichHtmlContent(el.content, sy);
    if (isLayout && isLayoutPlaceholderPrompt(rich.text)) {
      return objects;
    }

    if (rich.text.trim().length > 0 || (el.type === 'text' && !isLayout)) {
      const insetL = Number(el.textInset?.l || 0) * sx;
      const insetT = Number(el.textInset?.t || 0) * sy;
      const insetR = Number(el.textInset?.r || 0) * sx;
      const insetB = Number(el.textInset?.b || 0) * sy;
      const textWidth = Math.max(60, Number((width - insetL - insetR).toFixed(2)));
      const availH = Math.max(24, height - insetT - insetB);
      const lineHeight = 1.12;
      const estTextH = estimateTextBlockHeight(rich.text || 'Texto', textWidth, rich.fontSize, lineHeight);

      let textTop = top + insetT;
      const vAlign = String(el.vAlign || 'up').toLowerCase();
      if ((vAlign === 'mid' || vAlign === 'middle' || vAlign === 'ctr') && availH > estTextH) {
        textTop = top + insetT + (availH - estTextH) / 2;
      } else if ((vAlign === 'down' || vAlign === 'bottom' || vAlign === 'b') && availH > estTextH) {
        textTop = top + height - insetB - estTextH;
      }

      let shadow = null;
      if (el.shadow && typeof el.shadow === 'object') {
        const sc = parseColorAndAlpha(el.shadow.color || '#000000B3', '#000000');
        shadow = {
          color: sc.color,
          opacity: sc.opacity,
          blur: Math.max(0, Math.round((Number(el.shadow.blur) || 6) * scaleAvg)),
          offsetX: Math.round((Number(el.shadow.h) || 0) * sx),
          offsetY: Math.round((Number(el.shadow.v) || 2) * sy)
        };
      }

      objects.push({
        id: `txt_${indexPrefix}_${el.id || Math.random().toString(36).slice(2, 7)}`,
        kind: 'textbox',
        left: Number((left + insetL).toFixed(2)),
        top: Number(textTop.toFixed(2)),
        width: textWidth,
        height: Math.max(24, Number(Math.max(estTextH, availH).toFixed(2))),
        angle,
        opacity: baseOpacity,
        vAlign,
        lineHeight,
        shadow,
        backgroundColor: el.type === 'text' && fill?.type === 'color' ? fill.color : 'transparent',
        text: rich.text || 'Texto',
        fontSize: rich.fontSize,
        fontFamily: rich.fontFamily,
        fontWeight: rich.fontWeight,
        fontStyle: rich.fontStyle,
        underline: rich.underline,
        color: rich.color,
        textAlign: rich.textAlign,
        stylesByChar: rich.stylesByChar,
        order: order + 0.5,
        name: el.name || 'Cuadro de texto'
      });
    }

    return objects;
  }

  return [];
}

/**
 * Extrae una presentación .pptx completa en escenas vectoriales 1920x1080 editables estilo PowerPoint (MIT)
 */
async function parsePptxToEditorScene(pptxPath) {
  if (!pptxPath || !fs.existsSync(pptxPath)) {
    throw new Error('Archivo PowerPoint (.pptx) no encontrado.');
  }

  const buf = fs.readFileSync(pptxPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const parsed = await parsePptxRaw(arrayBuffer);

  const rawW = Number(parsed?.size?.width || 960);
  const rawH = Number(parsed?.size?.height || 540);
  const sx = CANVAS_W / rawW;
  const sy = CANVAS_H / rawH;

  const slides = (parsed?.slides || []).map((slide, idx) => {
    const layoutEls = flattenElements(slide.layoutElements || []).map((el, i) => ({ ...el, _seq: i }));
    const mainEls = flattenElements(slide.elements || []).map((el, i) => ({ ...el, _seq: i + 1000 }));

    const layoutObjects = [];
    layoutEls.forEach((el, i) => {
      layoutObjects.push(...mapElementToSceneObjects(el, sx, sy, `L${idx}_${i}`, { isLayout: true }));
    });
    layoutObjects.sort((a, b) => (a.order || 0) - (b.order || 0));

    const slideObjects = [];
    mainEls.forEach((el, i) => {
      slideObjects.push(...mapElementToSceneObjects(el, sx, sy, `S${idx}_${i}`, { isLayout: false }));
    });
    slideObjects.sort((a, b) => (a.order || 0) - (b.order || 0));

    return {
      slideIndex: idx,
      width: CANVAS_W,
      height: CANVAS_H,
      fill: normalizeFill(slide.fill) || { type: 'color', color: '#0F172A', opacity: 1 },
      objects: [...layoutObjects, ...slideObjects],
      note: slide.note || ''
    };
  });

  return {
    width: CANVAS_W,
    height: CANVAS_H,
    themeColors: Array.isArray(parsed?.themeColors)
      ? [...new Set(parsed.themeColors.map(c => normalizeHex(c, '#3B82F6')))]
      : [],
    usedFonts: Array.isArray(parsed?.usedFonts) ? parsed.usedFonts : [],
    slides
  };
}

/**
 * Reconstruye o exporta un archivo .pptx real y compatible con Microsoft PowerPoint / LibreOffice
 * a partir de las escenas vectoriales 1920x1080 editadas en IMA (usando PptxGenJS MIT).
 */
async function buildPptxFromEditorScenes(slidesData = [], outPptxPath) {
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_WIDE'; // 13.333 in x 7.5 in (1920x1080 / 144)
  const PX_PER_IN = 144;

  for (const s of (Array.isArray(slidesData) ? slidesData : [])) {
    const slide = pres.addSlide();

    if (s.fill?.type === 'image' && s.fill.src) {
      if (s.fill.src.startsWith('data:')) {
        slide.background = { data: s.fill.src };
      } else if (fs.existsSync(s.fill.src)) {
        slide.background = { path: s.fill.src };
      }
    } else if (s.fill?.type === 'color' && s.fill.color) {
      slide.background = { color: normalizeHex(s.fill.color, '#0F172A').replace('#', '') };
    } else if (s.fill?.type === 'gradient' && Array.isArray(s.fill.colors) && s.fill.colors.length) {
      slide.background = { color: normalizeHex(s.fill.colors[0].color, '#0F172A').replace('#', '') };
    } else if (s.fallbackImagePath && fs.existsSync(s.fallbackImagePath)) {
      slide.background = { path: s.fallbackImagePath };
    } else {
      slide.background = { color: '000000' };
    }

    for (const obj of (Array.isArray(s.objects) ? s.objects : [])) {
      const x = Number(((Number(obj.left) || 0) / PX_PER_IN).toFixed(3));
      const y = Number(((Number(obj.top) || 0) / PX_PER_IN).toFixed(3));
      const rawW = obj.kind === 'shape' && obj.shapType === 'line' && obj.rawWidth !== undefined ? obj.rawWidth : obj.width;
      const rawH = obj.kind === 'shape' && obj.shapType === 'line' && obj.rawHeight !== undefined ? obj.rawHeight : obj.height;
      const w = obj.kind === 'shape' && obj.shapType === 'line'
        ? Number(((Number(rawW) || 0) / PX_PER_IN).toFixed(3))
        : Math.max(0.15, Number(((Number(obj.width) || 120) / PX_PER_IN).toFixed(3)));
      const h = obj.kind === 'shape' && obj.shapType === 'line'
        ? Number(((Number(rawH) || 0) / PX_PER_IN).toFixed(3))
        : Math.max(0.12, Number(((Number(obj.height) || 60) / PX_PER_IN).toFixed(3)));
      const rotate = Number(obj.angle || 0);
      const opacity = obj.opacity !== undefined ? Math.max(0, Math.min(1, Number(obj.opacity))) : 1;
      const transparency = opacity < 1 ? Math.round((1 - opacity) * 100) : 0;

      if (obj.kind === 'image' && obj.src) {
        const imgOpts = {
          x,
          y,
          w,
          h,
          rotate,
          flipH: Boolean(obj.flipX),
          flipV: Boolean(obj.flipY)
        };
        if (transparency > 0) imgOpts.transparency = transparency;
        if (obj.src.startsWith('data:')) {
          imgOpts.data = obj.src;
          slide.addImage(imgOpts);
        } else if (fs.existsSync(obj.src)) {
          imgOpts.path = obj.src;
          slide.addImage(imgOpts);
        }
      } else if (obj.kind === 'shape') {
        let shapeType = pres.ShapeType.rect;
        if (obj.shapType === 'ellipse' || obj.shapType === 'circle') shapeType = pres.ShapeType.ellipse;
        else if (obj.shapType === 'roundRect') shapeType = pres.ShapeType.roundRect;
        else if (obj.shapType === 'triangle') shapeType = pres.ShapeType.triangle;
        else if (obj.shapType === 'line') shapeType = pres.ShapeType.line;

        const shpOpts = {
          x,
          y,
          w,
          h,
          rotate,
          flipH: Boolean(obj.flipX),
          flipV: Boolean(obj.flipY)
        };
        if (obj.shapType !== 'line') {
          if (obj.fill?.type === 'color' && obj.fill.color && obj.fill.color !== 'transparent') {
            shpOpts.fill = {
              color: normalizeHex(obj.fill.color, '#2563EB').replace('#', ''),
              ...(transparency > 0 ? { transparency } : {})
            };
          } else if (obj.fill?.type === 'gradient' && Array.isArray(obj.fill.colors) && obj.fill.colors.length) {
            shpOpts.fill = {
              color: normalizeHex(obj.fill.colors[0].color, '#2563EB').replace('#', ''),
              ...(transparency > 0 ? { transparency } : {})
            };
          }
        }
        if ((obj.borderColor && obj.borderWidth > 0) || obj.shapType === 'line') {
          shpOpts.line = {
            color: normalizeHex(obj.borderColor || '#FFFFFF', '#FFFFFF').replace('#', ''),
            width: Math.max(0.5, Number(((obj.borderWidth || 2) / 2).toFixed(1))),
            dashType: obj.borderDash === 'dotted' ? 'sysDot' : (obj.borderDash === 'dashed' ? 'dash' : 'solid')
          };
        }
        slide.addShape(shapeType, shpOpts);
      } else if (obj.kind === 'textbox') {
        const baseColor = normalizeHex(obj.color || '#FFFFFF', '#FFFFFF').replace('#', '');
        const baseFontSize = Math.max(8, Math.round((Number(obj.fontSize || 48)) / 2));
        const baseFontFace = obj.fontFamily || 'Segoe UI';
        const baseBold = obj.fontWeight === 'bold' || obj.fontWeight === '700' || Number(obj.fontWeight) >= 600;
        const baseItalic = obj.fontStyle === 'italic';
        const baseUnderline = Boolean(obj.underline);

        const txtOpts = {
          x,
          y,
          w,
          h,
          rotate,
          fontSize: baseFontSize,
          fontFace: baseFontFace,
          color: baseColor,
          bold: baseBold,
          italic: baseItalic,
          underline: baseUnderline,
          align: ['left', 'center', 'right', 'justify'].includes(obj.textAlign) ? obj.textAlign : 'left',
          valign: 'top',
          margin: 2
        };
        if (transparency > 0) txtOpts.transparency = transparency;
        if (obj.backgroundColor && obj.backgroundColor !== 'transparent') {
          txtOpts.fill = { color: normalizeHex(obj.backgroundColor, '#0F172A').replace('#', '') };
        }

        const hasCharStyles = obj.stylesByChar && typeof obj.stylesByChar === 'object' && Object.keys(obj.stylesByChar).length > 0;
        if (hasCharStyles) {
          const runs = [];
          const lines = String(obj.text || '').split('\n');
          for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
            const lineText = lines[lineIdx];
            const lineMap = obj.stylesByChar[lineIdx] || obj.stylesByChar[String(lineIdx)] || {};
            const hasMoreLines = lineIdx < lines.length - 1;

            if (!lineText.length) {
              runs.push({
                text: '',
                options: {
                  color: baseColor,
                  fontSize: baseFontSize,
                  fontFace: baseFontFace,
                  bold: baseBold,
                  italic: baseItalic,
                  underline: baseUnderline,
                  ...(hasMoreLines ? { breakLine: true } : {})
                }
              });
              continue;
            }

            let curKey = null;
            let curText = '';
            let curOpts = null;

            for (let chIdx = 0; chIdx < lineText.length; chIdx++) {
              const st = lineMap[chIdx] || lineMap[String(chIdx)] || {};
              const rColor = st.fill ? normalizeHex(st.fill, `#${baseColor}`).replace('#', '') : baseColor;
              const rSize = st.fontSize ? Math.max(8, Math.round(Number(st.fontSize) / 2)) : baseFontSize;
              const rFace = st.fontFamily || baseFontFace;
              const rBold = st.fontWeight !== undefined
                ? (st.fontWeight === 'bold' || st.fontWeight === '700' || Number(st.fontWeight) >= 600)
                : baseBold;
              const rItalic = st.fontStyle !== undefined ? (st.fontStyle === 'italic') : baseItalic;
              const rUnderline = st.underline !== undefined ? Boolean(st.underline) : baseUnderline;
              const key = `${rColor}|${rSize}|${rFace}|${rBold}|${rItalic}|${rUnderline}`;

              if (curKey === key) {
                curText += lineText[chIdx];
              } else {
                if (curText.length && curOpts) {
                  runs.push({ text: curText, options: curOpts });
                }
                curKey = key;
                curText = lineText[chIdx];
                curOpts = {
                  color: rColor,
                  fontSize: rSize,
                  fontFace: rFace,
                  bold: rBold,
                  italic: rItalic,
                  underline: rUnderline
                };
              }
            }

            if (curText.length && curOpts) {
              if (hasMoreLines) curOpts.breakLine = true;
              runs.push({ text: curText, options: curOpts });
            }
          }
          slide.addText(runs.length ? runs : String(obj.text || ''), txtOpts);
        } else {
          slide.addText(String(obj.text || ''), txtOpts);
        }
      }
    }

    if (s.note) {
      slide.addNotes(String(s.note));
    }
  }

  const outDir = path.dirname(outPptxPath);
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const buf = await pres.write({ outputType: 'nodebuffer' });
  const tmp = `${outPptxPath}.tmp_${Date.now()}`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, outPptxPath);
  return outPptxPath;
}

module.exports = {
  CANVAS_W,
  CANVAS_H,
  parsePptxToEditorScene,
  buildPptxFromEditorScenes,
  parseRichHtmlContent,
  parseColorAndAlpha,
  normalizeHex
};
