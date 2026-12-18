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

function normalizeHex(color, fallback = '#FFFFFF') {
  if (!color || typeof color !== 'string') return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    const toHex = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0').toUpperCase();
    return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }
  return fallback;
}

function extractStyleProp(styleStr, propName) {
  if (!styleStr) return null;
  const re = new RegExp(`(?:^|;)\\s*${propName}\\s*:\\s*([^;]+)`, 'i');
  const m = styleStr.match(re);
  return m ? m[1].trim() : null;
}

/**
 * Convierte el HTML enriquecido de pptxtojson (<p><span>...</span></p>) a texto limpio y estilos dominantes
 */
function parseRichHtmlContent(html, scaleY = 2) {
  if (!html || typeof html !== 'string') {
    return {
      text: '',
      fontSize: Math.round(24 * scaleY),
      fontFamily: 'Segoe UI',
      fontWeight: 'normal',
      fontStyle: 'normal',
      underline: false,
      color: '#FFFFFF',
      textAlign: 'left',
      stylesByChar: null
    };
  }

  const paragraphMatches = [...html.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)];
  if (!paragraphMatches.length) {
    const plain = decodeHtmlEntities(html.replace(/<[^>]+>/g, '')).trim();
    return {
      text: plain,
      fontSize: Math.round(24 * scaleY),
      fontFamily: 'Segoe UI',
      fontWeight: 'normal',
      fontStyle: 'normal',
      underline: false,
      color: '#FFFFFF',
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
        const pxSize = parsedPt ? Math.max(14, Math.round(parsedPt * scaleY)) : Math.round(24 * scaleY);
        const hexColor = colorVal ? normalizeHex(colorVal, '#FFFFFF') : '#FFFFFF';
        const family = fontFamilyRaw ? fontFamilyRaw.replace(/['"]/g, '').split(',')[0].trim() : 'Segoe UI';
        const isBold = Boolean(weightRaw && (weightRaw === 'bold' || Number(weightRaw) >= 600));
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
            fontFamily: family || 'Segoe UI',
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

  // Construir mapa styles de Fabric.js por línea/carácter para preservar colores mixtos en párrafos
  const fabricStyles = {};
  lineRunStyles.forEach((runs, lineIdx) => {
    if (!runs.length) return;
    fabricStyles[lineIdx] = {};
    for (const run of runs) {
      for (let c = run.start; c < run.end; c++) {
        fabricStyles[lineIdx][c] = run.style;
      }
    }
  });

  return {
    text: lines.join('\n'),
    fontSize: firstFontSize || Math.round(24 * scaleY),
    fontFamily: firstFontFamily || 'Segoe UI',
    fontWeight: firstBold ? 'bold' : 'normal',
    fontStyle: firstItalic ? 'italic' : 'normal',
    underline: firstUnderline,
    color: firstColor || '#FFFFFF',
    textAlign: firstAlign || 'left',
    stylesByChar: Object.keys(fabricStyles).length ? fabricStyles : null
  };
}

function normalizeFill(fill) {
  if (!fill || !fill.type) return null;
  if (fill.type === 'color') {
    return { type: 'color', color: normalizeHex(fill.value, '#0F172A') };
  }
  if (fill.type === 'gradient' && fill.value) {
    return {
      type: 'gradient',
      path: fill.value.path || 'line',
      rot: Number(fill.value.rot || 0),
      colors: Array.isArray(fill.value.colors)
        ? fill.value.colors.map(c => ({
            pos: parseFloat(c.pos) || 0,
            color: normalizeHex(c.color, '#0F172A')
          }))
        : []
    };
  }
  if (fill.type === 'image' && fill.value?.base64) {
    return {
      type: 'image',
      src: fill.value.base64,
      opacity: fill.value.opacity !== undefined ? Number(fill.value.opacity) : 1
    };
  }
  return null;
}

function flattenElements(elements = [], offsetX = 0, offsetY = 0) {
  const flat = [];
  for (const el of (Array.isArray(elements) ? elements : [])) {
    if (!el) continue;
    if (el.type === 'group' && Array.isArray(el.elements)) {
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

function mapElementToSceneObjects(el, sx, sy, indexPrefix = '') {
  const left = Number(((Number(el.left) || 0) * sx).toFixed(2));
  const top = Number(((Number(el.top) || 0) * sy).toFixed(2));
  const width = Math.max(8, Number(((Number(el.width) || 40) * sx).toFixed(2)));
  const height = Math.max(8, Number(((Number(el.height) || 20) * sy).toFixed(2)));
  const angle = Number(el.rotate || 0);
  const scaleAvg = (sx + sy) / 2;
  const order = Number(el.order || 0);

  if (el.type === 'image' && (el.base64 || el.blob)) {
    return [{
      id: `obj_${indexPrefix}_${el.id || Math.random().toString(36).slice(2, 7)}`,
      kind: 'image',
      left,
      top,
      width,
      height,
      angle,
      opacity: el.opacity !== undefined ? Number(el.opacity) : 1,
      src: el.base64 || el.blob,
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
      objects.push({
        id: `shp_${indexPrefix}_${el.id || Math.random().toString(36).slice(2, 7)}`,
        kind: 'shape',
        shapType: el.shapType || 'rect',
        path: el.path || null,
        pathViewBox: el.pathViewBox || null,
        strokeOnly: Boolean(el.strokeOnly),
        left,
        top,
        width,
        height,
        angle,
        fill,
        borderColor: hasBorder ? normalizeHex(el.borderColor, '#FFFFFF') : null,
        borderWidth: hasBorder ? Math.max(1, Number((el.borderWidth * scaleAvg).toFixed(2))) : 0,
        order,
        name: el.name || 'Forma'
      });
    }

    const rich = parseRichHtmlContent(el.content, sy);
    if (rich.text.trim().length > 0 || el.type === 'text') {
      const insetL = Number(el.textInset?.l || 0) * sx;
      const insetT = Number(el.textInset?.t || 0) * sy;
      const insetR = Number(el.textInset?.r || 0) * sx;
      objects.push({
        id: `txt_${indexPrefix}_${el.id || Math.random().toString(36).slice(2, 7)}`,
        kind: 'textbox',
        left: Number((left + insetL).toFixed(2)),
        top: Number((top + insetT).toFixed(2)),
        width: Math.max(60, Number((width - insetL - insetR).toFixed(2))),
        height,
        angle,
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
  const parsed = await parsePptxRaw(arrayBuffer, { imageMode: 'base64', videoMode: 'none', audioMode: 'none' });

  const rawW = Number(parsed?.size?.width || 960);
  const rawH = Number(parsed?.size?.height || 540);
  const sx = CANVAS_W / rawW;
  const sy = CANVAS_H / rawH;

  const slides = (parsed?.slides || []).map((slide, idx) => {
    const layoutEls = flattenElements(slide.layoutElements || []).map((el, i) => ({ ...el, _isLayout: true, _seq: i }));
    const mainEls = flattenElements(slide.elements || []).map((el, i) => ({ ...el, _isLayout: false, _seq: i + 1000 }));

    const layoutObjects = [];
    layoutEls.forEach((el, i) => {
      layoutObjects.push(...mapElementToSceneObjects(el, sx, sy, `L${idx}_${i}`));
    });
    layoutObjects.sort((a, b) => (a.order || 0) - (b.order || 0));

    const slideObjects = [];
    mainEls.forEach((el, i) => {
      slideObjects.push(...mapElementToSceneObjects(el, sx, sy, `S${idx}_${i}`));
    });
    slideObjects.sort((a, b) => (a.order || 0) - (b.order || 0));

    return {
      slideIndex: idx,
      width: CANVAS_W,
      height: CANVAS_H,
      fill: normalizeFill(slide.fill) || { type: 'color', color: '#0F172A' },
      objects: [...layoutObjects, ...slideObjects],
      note: slide.note || ''
    };
  });

  return {
    width: CANVAS_W,
    height: CANVAS_H,
    themeColors: Array.isArray(parsed?.themeColors) ? parsed.themeColors.map(c => normalizeHex(c, '#3B82F6')) : [],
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
      const w = Math.max(0.2, Number(((Number(obj.width) || 120) / PX_PER_IN).toFixed(3)));
      const h = Math.max(0.15, Number(((Number(obj.height) || 60) / PX_PER_IN).toFixed(3)));
      const rotate = Number(obj.angle || 0);

      if (obj.kind === 'image' && obj.src) {
        const imgOpts = { x, y, w, h, rotate };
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

        const shpOpts = { x, y, w, h, rotate };
        if (obj.fill?.type === 'color' && obj.fill.color && obj.fill.color !== 'transparent') {
          shpOpts.fill = { color: normalizeHex(obj.fill.color, '#2563EB').replace('#', '') };
        }
        if (obj.borderColor && obj.borderWidth > 0) {
          shpOpts.line = {
            color: normalizeHex(obj.borderColor, '#FFFFFF').replace('#', ''),
            width: Math.max(0.5, Number((obj.borderWidth / 2).toFixed(1)))
          };
        }
        slide.addShape(shapeType, shpOpts);
      } else if (obj.kind === 'textbox') {
        const txtOpts = {
          x,
          y,
          w,
          h,
          rotate,
          fontSize: Math.max(8, Math.round((Number(obj.fontSize || 48)) / 2)),
          fontFace: obj.fontFamily || 'Segoe UI',
          color: normalizeHex(obj.color || '#FFFFFF', '#FFFFFF').replace('#', ''),
          bold: obj.fontWeight === 'bold' || obj.fontWeight === '700',
          italic: obj.fontStyle === 'italic',
          underline: Boolean(obj.underline),
          align: ['left', 'center', 'right', 'justify'].includes(obj.textAlign) ? obj.textAlign : 'left',
          valign: 'top',
          margin: 2
        };
        if (obj.backgroundColor && obj.backgroundColor !== 'transparent') {
          txtOpts.fill = { color: normalizeHex(obj.backgroundColor, '#0F172A').replace('#', '') };
        }
        slide.addText(String(obj.text || ''), txtOpts);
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
  normalizeHex
};

