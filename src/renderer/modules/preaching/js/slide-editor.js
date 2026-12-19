import * as fabric from '../../../vendor/fabric.min.mjs';

const CANVAS_W = 1920;
const CANVAS_H = 1080;

const SELECTION_STYLE = {
  borderColor: '#3B82F6',
  borderScaleFactor: 2.5,
  cornerColor: '#FFFFFF',
  cornerStrokeColor: '#2563EB',
  cornerStyle: 'circle',
  cornerSize: 14,
  touchCornerSize: 16,
  transparentCorners: false,
  padding: 4
};

/**
 * BIBLE / IMA — PreachingSlideEditorModal (Motor PowerPoint Profesional MIT)
 * Utiliza Fabric.js (MIT) + escenas extraídas por pptxtojson (MIT) + exportación PptxGenJS (MIT)
 * e integración directa con LibreOffice Impress (MPL 2.0) para editar libremente sin parches.
 */
export class PreachingSlideEditorModal {
  constructor({ onSaved, onExternalSync, onSlideDuplicated, onSlideActivated } = {}) {
    this.onSaved = typeof onSaved === 'function' ? onSaved : () => {};
    this.onExternalSync = typeof onExternalSync === 'function' ? onExternalSync : () => {};
    this.onSlideDuplicated = typeof onSlideDuplicated === 'function' ? onSlideDuplicated : () => {};
    this.onSlideActivated = typeof onSlideActivated === 'function' ? onSlideActivated : () => {};
    this.preaching = null;
    this.slideIndex = 0;
    this.slide = null;
    this.sceneMeta = { mode: 'image-scene', hasPptxFile: false, hasLibreOffice: false, themeColors: [] };
    this.isSaving = false;
    this._historyPaused = false;
    this._undoStack = [];
    this._redoStack = [];
    this._cleanSnapshot = null;
    this._cleanMetaSnapshot = null;
    this._pendingNavIndex = null;
    this._eyedropperActive = false;
    this._coverPatchActive = false;
    this._lastPickedColor = null;
    this._savedFragmentSelection = null;
    this.canvas = null;

    this.modalEl = document.getElementById('slideEditorModal');
    this.backdropEl = document.getElementById('slideEditorBackdrop');
    this.btnClose = document.getElementById('btnCloseSlideEditor');
    this.btnCancel = document.getElementById('btnCancelSlideEditor');
    this.btnSave = document.getElementById('btnSaveSlideEditor');
    this.btnRestore = document.getElementById('btnRestoreSlideOriginal');
    this.chkExportPptx = document.getElementById('chkExportToPptx');
    this.titleLabel = document.getElementById('slideEditorTitleBadge');
    this.btnSlidePrev = document.getElementById('btnEditorSlidePrev');
    this.btnSlideNext = document.getElementById('btnEditorSlideNext');
    this.btnDuplicateSlide = document.getElementById('btnEditorDuplicateSlide');
    this.dirtyBanner = document.getElementById('editorDirtyBanner');
    this.btnDirtySaveGo = document.getElementById('btnEditorDirtySaveGo');
    this.btnDirtyDiscardGo = document.getElementById('btnEditorDirtyDiscardGo');
    this.btnDirtyStay = document.getElementById('btnEditorDirtyStay');
    this.statusLabel = document.getElementById('slideEditorStatusText');

    // Escenario, guías y cuentagotas
    this.stageContainer = document.getElementById('editorStageContainer');
    this.canvasEl = document.getElementById('editorFabricCanvas');
    this.guideVertical = document.getElementById('editorGuideVertical');
    this.guideHorizontal = document.getElementById('editorGuideHorizontal');
    this.eyedropperBadge = document.getElementById('editorEyedropperBadge');
    this.eyedropperDot = document.getElementById('editorEyedropperDot');
    this.eyedropperHex = document.getElementById('editorEyedropperHex');

    // Cinta de herramientas PowerPoint
    this.btnAddText = document.getElementById('btnEditorAddText');
    this.shapeButtons = Array.from(document.querySelectorAll('.editor-add-shape-btn'));
    this.btnAddImage = document.getElementById('btnEditorAddImage');
    this.btnEyedropper = document.getElementById('btnEditorEyedropper');
    this.btnCoverAndText = document.getElementById('btnEditorCoverAndText');
    this.btnUndo = document.getElementById('btnEditorUndo');
    this.btnRedo = document.getElementById('btnEditorRedo');
    this.btnOpenImpress = document.getElementById('btnEditorOpenImpress');
    this.btnSyncImpress = document.getElementById('btnEditorSyncImpress');

    // Capas e inspector
    this.layerListContainer = document.getElementById('editorLayersList');
    this.overlayEmptyHint = document.getElementById('editorOverlayEmptyHint');
    this.objectPropsCard = document.getElementById('editorObjectPropsCard');
    this.textPropsGroup = document.getElementById('editorTextPropsGroup');
    this.shapePropsGroup = document.getElementById('editorShapePropsGroup');

    // Propiedades de Texto
    this.inputObjText = document.getElementById('inputEditorObjText');
    this.fragmentStatusEl = document.getElementById('editorFragmentStatus');
    this.fragmentStatusText = document.getElementById('editorFragmentStatusText');
    this.btnClearTextFragment = document.getElementById('btnEditorClearTextFragment');
    this.selectFontFamily = document.getElementById('selectEditorFontFamily');
    this.rangeFontSize = document.getElementById('rangeEditorFontSize');
    this.btnFontDec = document.getElementById('btnEditorFontDec');
    this.btnFontInc = document.getElementById('btnEditorFontInc');
    this.inputFontSizeNum = document.getElementById('inputEditorFontSizeNum');
    this.labelFontSize = document.getElementById('labelEditorFontSize');
    this.inputTextColor = document.getElementById('inputEditorTextColor');
    this.labelTextHex = document.getElementById('labelEditorTextHex');
    this.btnBold = document.getElementById('btnEditorBold');
    this.btnItalic = document.getElementById('btnEditorItalic');
    this.btnUnderline = document.getElementById('btnEditorUnderline');
    this.btnShadow = document.getElementById('btnEditorShadow');
    this.alignButtons = Array.from(document.querySelectorAll('.editor-align-btn'));
    this.inputTextBoxBg = document.getElementById('inputEditorTextBoxBg');
    this.btnClearTextBoxBg = document.getElementById('btnEditorClearTextBoxBg');

    // Propiedades de Forma
    this.inputFillColor = document.getElementById('inputEditorFillColor');
    this.btnClearShapeFill = document.getElementById('btnEditorClearShapeFill');
    this.inputStrokeColor = document.getElementById('inputEditorStrokeColor');
    this.inputStrokeWidth = document.getElementById('rangeEditorStrokeWidth');

    // Comunes
    this.rangeOpacity = document.getElementById('rangeEditorOpacity');
    this.labelOpacity = document.getElementById('labelEditorOpacity');
    this.rangeAngle = document.getElementById('rangeEditorAngle');
    this.labelAngle = document.getElementById('labelEditorAngle');
    this.posButtons = Array.from(document.querySelectorAll('.editor-pos-btn'));
    this.btnStepUp = document.getElementById('btnEditorStepUp');
    this.btnStepDown = document.getElementById('btnEditorStepDown');
    this.btnBringFront = document.getElementById('btnEditorBringFront');
    this.btnSendBack = document.getElementById('btnEditorSendBack');
    this.btnDuplicateObj = document.getElementById('btnEditorDuplicate');
    this.btnDeleteObj = document.getElementById('btnEditorDeleteObj');

    // Fondo de Diapositiva y Tema
    this.inputSlideBgColor = document.getElementById('inputEditorSlideBgColor');
    this.btnSetSlideBgImg = document.getElementById('btnEditorSetSlideBgImg');
    this.btnClearSlideBg = document.getElementById('btnEditorClearSlideBg');
    this.themeColorsWrap = document.getElementById('editorThemeColorsWrap');
    this.themeColorsRow = document.getElementById('editorThemeColorsRow');
    this.swatchButtons = Array.from(document.querySelectorAll('.editor-color-swatch'));

    // Fondo del Culto & Notas
    this.inputSlideTitle = document.getElementById('inputEditorSlideTitle');
    this.inputSlideText = document.getElementById('inputEditorSlideText');
    this.inputSlideNotes = document.getElementById('inputEditorSlideNotes');

    this.initCanvas();
    this.bindEvents();
  }

  initCanvas() {
    if (!this.canvasEl || this.canvas) return;
    this.canvas = new fabric.Canvas(this.canvasEl, {
      width: CANVAS_W,
      height: CANVAS_H,
      backgroundColor: '#0F172A',
      preserveObjectStacking: true,
      selection: true
    });
    this.syncCanvasViewportSize();

    if (typeof ResizeObserver === 'function' && this.stageContainer) {
      this._resizeObserver = new ResizeObserver(() => this.syncCanvasViewportSize());
      this._resizeObserver.observe(this.stageContainer);
    }

    const refreshSelectionUI = () => {
      this.syncInspector();
      this.renderLayerList();
    };

    this.canvas.on('selection:created', (opt) => {
      const sel = opt?.selected?.[0];
      if (this._savedFragmentSelection && this._savedFragmentSelection.obj !== sel) {
        this._savedFragmentSelection = null;
      }
      refreshSelectionUI();
    });
    this.canvas.on('selection:updated', (opt) => {
      const sel = opt?.selected?.[0];
      if (this._savedFragmentSelection && this._savedFragmentSelection.obj !== sel) {
        this._savedFragmentSelection = null;
      }
      refreshSelectionUI();
    });
    this.canvas.on('selection:cleared', () => {
      this._savedFragmentSelection = null;
      this.hideSnapGuides();
      refreshSelectionUI();
    });

    this.canvas.on('text:changed', () => {
      const obj = this.canvas.getActiveObject();
      if (obj && this.isTextbox(obj) && this.inputObjText) {
        this.inputObjText.value = obj.text || '';
      }
      this.renderLayerList();
    });

    this.canvas.on('text:selection:changed', () => {
      this.captureTextFragmentSelection('canvas');
      this.syncInspector();
    });

    this.canvas.on('text:editing:entered', () => {
      const obj = this.canvas.getActiveObject();
      if (obj?.hiddenTextarea && typeof obj.hiddenTextarea.focus === 'function') {
        try {
          obj.hiddenTextarea.focus({ preventScroll: true });
        } catch {
          obj.hiddenTextarea.focus();
        }
      }
      this.captureTextFragmentSelection('canvas');
      refreshSelectionUI();
    });

    this.canvas.on('text:editing:exited', () => {
      this.pushHistory();
      refreshSelectionUI();
    });

    this.canvas.on('mouse:dblclick', (opt) => {
      if (this._eyedropperActive || this._coverPatchActive) return;
      let target = opt?.target;
      if (!this.isTextbox(target)) {
        const sub = Array.isArray(opt?.subTargets) ? opt.subTargets.find(o => this.isTextbox(o)) : null;
        if (sub) {
          target = sub;
        } else {
          const pt = opt?.scenePoint || (opt?.e && typeof this.canvas.getScenePoint === 'function' ? this.canvas.getScenePoint(opt.e) : null);
          if (pt) {
            const objs = this.canvas.getObjects();
            for (let i = objs.length - 1; i >= 0; i--) {
              if (this.isTextbox(objs[i]) && objs[i].containsPoint(pt)) {
                target = objs[i];
                break;
              }
            }
          }
        }
      }
      if (this.isTextbox(target)) {
        this.enterTextboxInlineEdit(target, opt?.e || null, false);
      }
    });

    this.canvas.on('object:moving', (opt) => {
      const obj = opt.target;
      if (!obj) return;
      const center = obj.getCenterPoint();
      let snappedX = false;
      let snappedY = false;

      if (Math.abs(center.x - CANVAS_W / 2) <= 22) {
        obj.setPositionByOrigin(new fabric.Point(CANVAS_W / 2, center.y), 'center', 'center');
        snappedX = true;
      }
      if (Math.abs(center.y - CANVAS_H / 2) <= 18) {
        const cur = obj.getCenterPoint();
        obj.setPositionByOrigin(new fabric.Point(cur.x, CANVAS_H / 2), 'center', 'center');
        snappedY = true;
      }

      if (this.guideVertical) this.guideVertical.style.display = snappedX ? 'block' : 'none';
      if (this.guideHorizontal) this.guideHorizontal.style.display = snappedY ? 'block' : 'none';
    });

    this.canvas.on('object:modified', (opt) => {
      this.hideSnapGuides();
      const target = opt?.target;
      if (target && this.isTextbox(target) && (target.scaleX !== 1 || target.scaleY !== 1)) {
        this.normalizeTextboxScale(target);
      }
      this.pushHistory();
      refreshSelectionUI();
    });

    this.canvas.on('object:added', () => {
      if (!this._historyPaused) {
        this.pushHistory();
        refreshSelectionUI();
      }
    });

    this.canvas.on('object:removed', () => {
      if (!this._historyPaused) {
        this.pushHistory();
        refreshSelectionUI();
      }
    });

    this.canvas.on('mouse:up', () => {
      this.hideSnapGuides();
    });
  }

  syncCanvasViewportSize() {
    if (!this.canvas) return;
    this.canvas.setDimensions({ width: '100%', height: '100%' }, { cssOnly: true });
    this.canvas.calcOffset();
  }

  applyInteractiveObjectBehavior(obj) {
    if (!obj) return;
    obj.set(SELECTION_STYLE);
    if (this.isTextbox(obj)) {
      obj.set({
        editable: true,
        editingBorderColor: '#3B82F6'
      });
      if (typeof obj.setControlsVisibility === 'function') {
        obj.setControlsVisibility({ mt: false, mb: false });
      }
    } else if (this.isShapeObj(obj)) {
      const fillVal = typeof obj.fill === 'string' ? obj.fill.trim().toLowerCase() : '';
      const isHollow = !obj.fill || fillVal === 'transparent' || fillVal === 'rgba(0,0,0,0)' || String(obj._imaMeta?.shapType || '').toLowerCase() === 'line';
      obj.set({
        perPixelTargetFind: isHollow,
        targetFindTolerance: isHollow ? 12 : 4
      });
    }
    obj.setCoords();
  }

  enterTextboxInlineEdit(tb, nativeEvent = null, selectAll = false) {
    if (!this.canvas || !this.isTextbox(tb)) return;
    this.applyInteractiveObjectBehavior(tb);
    this.canvas.setActiveObject(tb);
    if (!tb.isEditing) {
      tb.enterEditing(nativeEvent || undefined);
      if (selectAll && typeof tb.selectAll === 'function') {
        tb.selectAll();
      }
    } else if (selectAll && typeof tb.selectAll === 'function') {
      tb.selectAll();
    }
    if (tb.hiddenTextarea && typeof tb.hiddenTextarea.focus === 'function') {
      try {
        tb.hiddenTextarea.focus({ preventScroll: true });
      } catch {
        tb.hiddenTextarea.focus();
      }
    }
    this.canvas.requestRenderAll();
    this.syncInspector();
    this.renderLayerList();
  }

  normalizeTextboxScale(tb) {
    if (!this.isTextbox(tb)) return;
    const sx = Number(tb.scaleX || 1);
    const sy = Number(tb.scaleY || 1);
    if (sx === 1 && sy === 1) return;

    const nextWidth = Math.max(80, Math.round((tb.width || 400) * sx));
    const nextFontSize = Math.max(12, Math.min(420, Math.round((tb.fontSize || 54) * sy)));

    if (tb.styles && sy !== 1) {
      for (const lineKey of Object.keys(tb.styles)) {
        const lineObj = tb.styles[lineKey];
        if (!lineObj) continue;
        for (const charKey of Object.keys(lineObj)) {
          if (lineObj[charKey]?.fontSize) {
            lineObj[charKey].fontSize = Math.max(12, Math.min(420, Math.round(lineObj[charKey].fontSize * sy)));
          }
        }
      }
    }

    tb.set({
      width: nextWidth,
      fontSize: nextFontSize,
      scaleX: 1,
      scaleY: 1
    });
    if (typeof tb.initDimensions === 'function') tb.initDimensions();
    tb.setCoords();
  }

  isOpen() {
    return Boolean(this.modalEl && this.modalEl.style.display !== 'none');
  }

  isTextbox(obj) {
    return Boolean(obj && (obj.type === 'textbox' || obj.type === 'Textbox' || obj.type === 'i-text' || obj.type === 'IText'));
  }

  isShapeObj(obj) {
    if (!obj || this.isTextbox(obj)) return false;
    const t = String(obj.type || '').toLowerCase();
    return ['rect', 'ellipse', 'circle', 'triangle', 'line', 'path'].includes(t);
  }

  hideSnapGuides() {
    if (this.guideVertical) this.guideVertical.style.display = 'none';
    if (this.guideHorizontal) this.guideHorizontal.style.display = 'none';
  }

  buildFabricGradient(gradDesc, width, height) {
    const colors = Array.isArray(gradDesc?.colors) ? gradDesc.colors : [];
    if (colors.length < 2) return null;
    const angleRad = ((Number(gradDesc.rot || 0)) * Math.PI) / 180;
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const cx = width / 2;
    const cy = height / 2;
    const halfLen = Math.max(width, height) / 2;
    return new fabric.Gradient({
      type: gradDesc.path === 'circle' ? 'radial' : 'linear',
      coords: gradDesc.path === 'circle'
        ? { x1: cx, y1: cy, r1: 0, x2: cx, y2: cy, r2: halfLen }
        : {
            x1: cx - cos * halfLen,
            y1: cy - sin * halfLen,
            x2: cx + cos * halfLen,
            y2: cy + sin * halfLen
          },
      colorStops: colors.map((c, i) => ({
        offset: Math.max(0, Math.min(1, Number(c.pos) > 1 ? Number(c.pos) / 100 : (Number.isFinite(Number(c.pos)) ? Number(c.pos) : i / (colors.length - 1)))),
        color: c.color
      }))
    });
  }

  getMetaSnapshot() {
    return JSON.stringify({
      title: this.inputSlideTitle?.value || '',
      text: this.inputSlideText?.value || '',
      notes: this.inputSlideNotes?.value || ''
    });
  }

  isDirty() {
    const currentScene = this._undoStack[this._undoStack.length - 1];
    const sceneChanged = Boolean(this._cleanSnapshot && currentScene && currentScene !== this._cleanSnapshot);
    const metaChanged = Boolean(this._cleanMetaSnapshot && this.getMetaSnapshot() !== this._cleanMetaSnapshot);
    return sceneChanged || metaChanged;
  }

  hideDirtyBanner() {
    this._pendingNavIndex = null;
    if (this.dirtyBanner) this.dirtyBanner.style.display = 'none';
  }

  requestNavigateSlide(targetIdx) {
    if (!this.preaching || !Array.isArray(this.preaching.slides)) return;
    const clamped = Math.max(0, Math.min(this.preaching.slides.length - 1, targetIdx));
    if (clamped === this.slideIndex) return;

    if (!this.isDirty()) {
      this.onSlideActivated(clamped);
      this.open(this.preaching, clamped);
      return;
    }

    this._pendingNavIndex = clamped;
    if (this.dirtyBanner) this.dirtyBanner.style.display = 'flex';
  }

  toggleEyedropper(forceState = null) {
    const next = forceState !== null ? Boolean(forceState) : !this._eyedropperActive;
    if (next && this._coverPatchActive) {
      this.toggleCoverPatchMode(false);
    }
    this._eyedropperActive = next;
    this.btnEyedropper?.classList.toggle('active', next);
    const anyPickerActive = this._eyedropperActive || this._coverPatchActive;
    this.stageContainer?.classList.toggle('eyedropper-active', anyPickerActive);
    if (!anyPickerActive && this.eyedropperBadge) {
      this.eyedropperBadge.style.display = 'none';
    }
    if (this.canvas) {
      this.canvas.selection = !anyPickerActive;
      if (next) this.canvas.discardActiveObject();
      this.canvas.requestRenderAll();
    }
    if (this.statusLabel && next) {
      this.statusLabel.textContent = 'Cuentagotas activo: haz clic sobre cualquier píxel de la diapositiva';
    }
  }

  toggleCoverPatchMode(forceState = null) {
    const next = forceState !== null ? Boolean(forceState) : !this._coverPatchActive;
    if (next && this._eyedropperActive) {
      this.toggleEyedropper(false);
    }
    this._coverPatchActive = next;
    this.btnCoverAndText?.classList.toggle('active', next);
    const anyPickerActive = this._eyedropperActive || this._coverPatchActive;
    this.stageContainer?.classList.toggle('eyedropper-active', anyPickerActive);
    if (!anyPickerActive && this.eyedropperBadge) {
      this.eyedropperBadge.style.display = 'none';
    }
    if (this.canvas) {
      this.canvas.selection = !anyPickerActive;
      if (next) this.canvas.discardActiveObject();
      this.canvas.requestRenderAll();
    }
    if (this.statusLabel && next) {
      this.statusLabel.textContent = 'Modo + Tapa y Texto: haz clic sobre el texto fijo que quieres reemplazar';
    }
  }

  sampleColorAtClientPoint(clientX, clientY, ringSample = false) {
    if (!this.canvas || !this.stageContainer) return null;
    const lower = this.canvas.lowerCanvasEl;
    if (!lower) return null;
    const stageRect = this.stageContainer.getBoundingClientRect();
    const canvasRect = lower.getBoundingClientRect();
    if (!canvasRect.width || !canvasRect.height) return null;
    const normX = Math.max(0, Math.min(1, (clientX - canvasRect.left) / canvasRect.width));
    const normY = Math.max(0, Math.min(1, (clientY - canvasRect.top) / canvasRect.height));
    const canvasX = Math.min(CANVAS_W - 1, Math.max(0, Math.round(normX * CANVAS_W)));
    const canvasY = Math.min(CANVAS_H - 1, Math.max(0, Math.round(normY * CANVAS_H)));
    const px = Math.min(lower.width - 1, Math.max(0, Math.round(normX * lower.width)));
    const py = Math.min(lower.height - 1, Math.max(0, Math.round(normY * lower.height)));

    try {
      const ctx = lower.getContext('2d', { willReadFrequently: true });
      let r = 0;
      let g = 0;
      let b = 0;

      if (ringSample) {
        const scaleDpr = Math.max(1, lower.width / CANVAS_W);
        const points = [[px, py]];
        for (const baseR of [24, 38]) {
          const radius = Math.round(baseR * scaleDpr);
          for (let k = 0; k < 12; k++) {
            const ang = (k / 12) * Math.PI * 2;
            const sx = Math.min(lower.width - 1, Math.max(0, Math.round(px + Math.cos(ang) * radius)));
            const sy = Math.min(lower.height - 1, Math.max(0, Math.round(py + Math.sin(ang) * radius)));
            points.push([sx, sy]);
          }
        }
        const buckets = new Map();
        for (const [sx, sy] of points) {
          const d = ctx.getImageData(sx, sy, 1, 1).data;
          const key = `${d[0] >> 4},${d[1] >> 4},${d[2] >> 4}`;
          const entry = buckets.get(key) || { count: 0, sr: 0, sg: 0, sb: 0 };
          entry.count += 1;
          entry.sr += d[0];
          entry.sg += d[1];
          entry.sb += d[2];
          buckets.set(key, entry);
        }
        let best = null;
        for (const entry of buckets.values()) {
          if (!best || entry.count > best.count) best = entry;
        }
        r = Math.round(best.sr / best.count);
        g = Math.round(best.sg / best.count);
        b = Math.round(best.sb / best.count);
      } else {
        const data = ctx.getImageData(px, py, 1, 1).data;
        r = data[0];
        g = data[1];
        b = data[2];
      }

      const hex = `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
      return {
        hex,
        r,
        g,
        b,
        canvasX,
        canvasY,
        localX: Math.round(clientX - stageRect.left),
        localY: Math.round(clientY - stageRect.top)
      };
    } catch {
      return null;
    }
  }

  placeCoverPatchAndText(sample) {
    if (!this.canvas || !sample) return;
    const lum = 0.299 * (sample.r || 0) + 0.587 * (sample.g || 0) + 0.114 * (sample.b || 0);
    const textColor = lum > 145 ? '#0F172A' : '#FFFFFF';
    const boxW = 460;
    const boxH = 88;
    const boxLeft = Math.max(0, Math.min(CANVAS_W - boxW, Math.round((sample.canvasX ?? CANVAS_W / 2) - boxW / 2)));
    const boxTop = Math.max(0, Math.min(CANVAS_H - boxH, Math.round((sample.canvasY ?? CANVAS_H / 2) - boxH / 2)));

    const coverRect = new fabric.Rect({
      ...SELECTION_STYLE,
      originX: 'left',
      originY: 'top',
      left: boxLeft,
      top: boxTop,
      width: boxW,
      height: boxH,
      rx: 8,
      ry: 8,
      fill: sample.hex,
      stroke: 'transparent',
      strokeWidth: 0
    });
    coverRect._imaMeta = { kind: 'shape', shapType: 'roundRect', name: 'Tapa de fondo' };

    const tb = new fabric.Textbox('Texto corregido', {
      ...SELECTION_STYLE,
      originX: 'left',
      originY: 'top',
      left: boxLeft + 14,
      top: boxTop + 14,
      width: boxW - 28,
      fontSize: 48,
      fontFamily: 'Segoe UI',
      fontWeight: 'bold',
      fill: textColor,
      textAlign: 'center',
      backgroundColor: '',
      lineHeight: 1.2,
      splitByGrapheme: false
    });
    tb._imaMeta = { kind: 'textbox', name: 'Texto corregido' };
    this.applyInteractiveObjectBehavior(tb);

    this._historyPaused = true;
    this.canvas.add(coverRect);
    this.canvas.add(tb);
    this._historyPaused = false;
    this.pushHistory();

    this.enterTextboxInlineEdit(tb, null, true);
    if (this.statusLabel) {
      this.statusLabel.textContent = `Tapa (${sample.hex}) y texto listos: escribe ahora y ajusta la tapa si es necesario.`;
    }
  }

  bindEvents() {
    if (!this.modalEl) return;

    this.btnClose?.addEventListener('click', () => this.close());
    this.btnCancel?.addEventListener('click', () => this.close());
    this.backdropEl?.addEventListener('click', () => this.close());

    // Navegación y duplicación de diapositivas dentro del editor
    this.btnSlidePrev?.addEventListener('click', () => this.requestNavigateSlide(this.slideIndex - 1));
    this.btnSlideNext?.addEventListener('click', () => this.requestNavigateSlide(this.slideIndex + 1));
    this.btnDuplicateSlide?.addEventListener('click', () => this.duplicateCurrentSlide());
    this.btnDirtySaveGo?.addEventListener('click', async () => {
      const target = this._pendingNavIndex;
      this.hideDirtyBanner();
      const savedOk = await this.save({ closeAfterSave: false });
      if (savedOk && target !== null && this.preaching) {
        this.onSlideActivated(target);
        await this.open(this.preaching, target);
      }
    });
    this.btnDirtyDiscardGo?.addEventListener('click', () => {
      const target = this._pendingNavIndex;
      this.hideDirtyBanner();
      if (target !== null && this.preaching) {
        this.onSlideActivated(target);
        this.open(this.preaching, target);
      }
    });
    this.btnDirtyStay?.addEventListener('click', () => this.hideDirtyBanner());

    const modalBody = this.modalEl.querySelector('.slide-editor-body');
    modalBody?.addEventListener('scroll', () => this.canvas?.calcOffset(), { passive: true });

    // Cuentagotas y "+ Tapa y Texto" en lienzo
    this.btnEyedropper?.addEventListener('click', () => this.toggleEyedropper());
    this.btnCoverAndText?.addEventListener('click', () => this.toggleCoverPatchMode());
    this.stageContainer?.addEventListener('mousemove', (e) => {
      if ((!this._eyedropperActive && !this._coverPatchActive) || !this.eyedropperBadge) return;
      const sample = this.sampleColorAtClientPoint(e.clientX, e.clientY, this._coverPatchActive);
      if (!sample) return;
      this.eyedropperBadge.style.display = 'inline-flex';
      this.eyedropperBadge.style.left = `${sample.localX}px`;
      this.eyedropperBadge.style.top = `${sample.localY}px`;
      if (this.eyedropperDot) this.eyedropperDot.style.backgroundColor = sample.hex;
      if (this.eyedropperHex) {
        this.eyedropperHex.textContent = this._coverPatchActive ? `Fondo ${sample.hex}` : sample.hex;
      }
    });
    this.stageContainer?.addEventListener('mouseleave', () => {
      if (this.eyedropperBadge) this.eyedropperBadge.style.display = 'none';
    });
    this.stageContainer?.addEventListener('mousedown', (e) => {
      if (!this._eyedropperActive && !this._coverPatchActive) return;
      e.preventDefault();
      e.stopPropagation();
      const wasCoverMode = this._coverPatchActive;
      const sample = this.sampleColorAtClientPoint(e.clientX, e.clientY, wasCoverMode);
      if (wasCoverMode) {
        this.toggleCoverPatchMode(false);
        this.placeCoverPatchAndText(sample);
        return;
      }
      this.toggleEyedropper(false);
      if (!sample) return;
      this._lastPickedColor = sample.hex;
      if (this.inputTextColor) this.inputTextColor.value = sample.hex;
      if (this.inputFillColor) this.inputFillColor.value = sample.hex;
      if (this.inputSlideBgColor) this.inputSlideBgColor.value = sample.hex;
      if (this.labelTextHex) this.labelTextHex.textContent = sample.hex;
      if (this.statusLabel) {
        this.statusLabel.textContent = `Color muestreado: ${sample.hex} (listo para formas, texto o fondo)`;
      }
    }, true);

    window.addEventListener('keydown', (e) => {
      if (!this.isOpen()) return;
      const activeObj = this.canvas?.getActiveObject();
      const isEditingTextOnCanvas = Boolean(activeObj && activeObj.isEditing);
      const isFormFocused = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

      if (e.key === 'Escape') {
        e.preventDefault();
        if (this._coverPatchActive) {
          this.toggleCoverPatchMode(false);
        } else if (this._eyedropperActive) {
          this.toggleEyedropper(false);
        } else if (isEditingTextOnCanvas) {
          activeObj.exitEditing();
          this.canvas.requestRenderAll();
          this.syncInspector();
        } else {
          this.close();
        }
        return;
      }

      if (isEditingTextOnCanvas || isFormFocused) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        this.duplicateSelected();
        return;
      }

      if (!activeObj) return;

      const step = e.shiftKey ? 24 : 6;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        activeObj.set('left', (activeObj.left || 0) - step);
        activeObj.setCoords();
        this.canvas.requestRenderAll();
        this.pushHistory();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        activeObj.set('left', (activeObj.left || 0) + step);
        activeObj.setCoords();
        this.canvas.requestRenderAll();
        this.pushHistory();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeObj.set('top', (activeObj.top || 0) - step);
        activeObj.setCoords();
        this.canvas.requestRenderAll();
        this.pushHistory();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeObj.set('top', (activeObj.top || 0) + step);
        activeObj.setCoords();
        this.canvas.requestRenderAll();
        this.pushHistory();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        this.deleteSelected();
      }
    });

    // Herramientas de inserción
    this.btnAddText?.addEventListener('click', () => this.addTextboxObject());
    this.shapeButtons.forEach((btn) => {
      btn.addEventListener('click', () => this.addShapeObject(btn.dataset.shape || 'rect'));
    });
    this.btnAddImage?.addEventListener('click', () => this.addImageFromPicker());
    this.btnUndo?.addEventListener('click', () => this.undo());
    this.btnRedo?.addEventListener('click', () => this.redo());

    // LibreOffice Impress directo (MPL 2.0)
    this.btnOpenImpress?.addEventListener('click', () => this.openInImpress());
    this.btnSyncImpress?.addEventListener('click', () => this.syncFromImpress());

    // Propiedades de texto (soporta edición global y combinación de colores/estilos por fragmento)
    const preserveSelectionOnMouseDown = (el) => {
      el?.addEventListener('mousedown', (e) => {
        this.captureTextFragmentSelection('auto');
        if (el.tagName === 'BUTTON') {
          e.preventDefault();
        }
      });
    };
    this.textPropsGroup?.querySelectorAll('button, .editor-color-swatch, input[type="color"], select, input[type="range"]').forEach((ctrl) => {
      preserveSelectionOnMouseDown(ctrl);
    });

    this.btnClearTextFragment?.addEventListener('click', () => {
      this.clearTextFragmentSelection();
    });

    const syncTextareaSelection = () => {
      this.captureTextFragmentSelection('textarea');
      this.syncInspector();
    };
    this.inputObjText?.addEventListener('mouseup', syncTextareaSelection);
    this.inputObjText?.addEventListener('keyup', syncTextareaSelection);
    this.inputObjText?.addEventListener('select', syncTextareaSelection);

    this.inputObjText?.addEventListener('input', () => {
      const obj = this.canvas?.getActiveObject();
      if (!this.isTextbox(obj)) return;
      if (obj.isEditing && typeof obj.exitEditing === 'function') {
        obj.exitEditing();
      }
      const nextVal = this.inputObjText.value;
      // Conservar color por línea si se alarga o edita una línea ya estilizada (ej. línea amarilla)
      if (obj.styles && typeof obj.styles === 'object') {
        const nextLines = String(nextVal || '').split('\n');
        const cleaned = {};
        nextLines.forEach((lineStr, lIdx) => {
          const prevLine = obj.styles[lIdx] || obj.styles[String(lIdx)];
          if (!prevLine) return;
          const prevKeys = Object.keys(prevLine).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
          const fallbackStyle = prevKeys.length ? prevLine[prevKeys[prevKeys.length - 1]] : null;
          const newLine = {};
          for (let c = 0; c < lineStr.length; c++) {
            const src = prevLine[c] || fallbackStyle;
            if (src && Object.keys(src).length > 0) {
              newLine[c] = { ...src };
            }
          }
          if (Object.keys(newLine).length > 0) cleaned[lIdx] = newLine;
        });
        obj.styles = cleaned;
      }
      obj.set('text', nextVal);
      this._savedFragmentSelection = null;
      if (typeof obj.initDimensions === 'function') obj.initDimensions();
      obj.setCoords();
      this.canvas.requestRenderAll();
      this.renderLayerList();
    });
    this.inputObjText?.addEventListener('change', () => this.pushHistory());

    this.selectFontFamily?.addEventListener('change', () => {
      this.applyTextFormat({ fontFamily: this.selectFontFamily.value });
    });

    const applyFontSizePx = (rawVal, record = true) => {
      const val = Math.max(12, Math.min(420, Math.round(Number(rawVal) || 54)));
      if (this.rangeFontSize) this.rangeFontSize.value = String(Math.max(14, Math.min(320, val)));
      if (this.inputFontSizeNum) this.inputFontSizeNum.value = String(val);
      if (this.labelFontSize) this.labelFontSize.textContent = `${val}px`;
      this.applyTextFormat({ fontSize: val }, record);
    };

    const stepFontSize = (direction) => {
      const eff = this.getEffectiveTextSelectionOrObjectStyle();
      if (!eff) return;
      const cur = Number(eff.fontSize || 54);
      const step = cur < 40 ? 4 : (cur < 120 ? 8 : 16);
      applyFontSizePx(cur + (direction > 0 ? step : -step), true);
    };

    this.btnFontDec?.addEventListener('click', () => stepFontSize(-1));
    this.btnFontInc?.addEventListener('click', () => stepFontSize(1));
    this.rangeFontSize?.addEventListener('input', () => applyFontSizePx(this.rangeFontSize.value, false));
    this.rangeFontSize?.addEventListener('change', () => applyFontSizePx(this.rangeFontSize.value, true));
    this.inputFontSizeNum?.addEventListener('change', () => applyFontSizePx(this.inputFontSizeNum.value, true));

    const onTextColorChange = () => {
      const hex = String(this.inputTextColor.value || '#FFFFFF').toUpperCase();
      if (this.labelTextHex) this.labelTextHex.textContent = hex;
      this.applyTextFormat({ fill: hex });
      this.syncSwatchHighlights(hex);
    };
    this.inputTextColor?.addEventListener('input', onTextColorChange);
    this.inputTextColor?.addEventListener('change', onTextColorChange);

    this.btnBold?.addEventListener('click', () => {
      const style = this.getEffectiveTextSelectionOrObjectStyle();
      if (!style) return;
      const isBold = style.fontWeight === 'bold' || style.fontWeight === '700' || Number(style.fontWeight) >= 600;
      this.applyTextFormat({ fontWeight: isBold ? 'normal' : 'bold' });
    });

    this.btnItalic?.addEventListener('click', () => {
      const style = this.getEffectiveTextSelectionOrObjectStyle();
      if (!style) return;
      this.applyTextFormat({ fontStyle: style.fontStyle === 'italic' ? 'normal' : 'italic' });
    });

    this.btnUnderline?.addEventListener('click', () => {
      const style = this.getEffectiveTextSelectionOrObjectStyle();
      if (!style) return;
      this.applyTextFormat({ underline: !style.underline });
    });

    this.btnShadow?.addEventListener('click', () => {
      const obj = this.canvas?.getActiveObject();
      if (!obj) return;
      const nextShadow = obj.shadow ? null : new fabric.Shadow({ color: 'rgba(0,0,0,0.82)', blur: 10, offsetX: 0, offsetY: 3 });
      this.applyPropsToActive({ shadow: nextShadow });
    });

    this.alignButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.applyPropsToActive({ textAlign: btn.dataset.align || 'left' });
      });
    });

    const onTextBgChange = () => {
      this.applyPropsToActive({ backgroundColor: this.inputTextBoxBg.value });
    };
    this.inputTextBoxBg?.addEventListener('input', onTextBgChange);
    this.inputTextBoxBg?.addEventListener('change', onTextBgChange);
    this.btnClearTextBoxBg?.addEventListener('click', () => {
      this.applyPropsToActive({ backgroundColor: '' });
    });

    // Propiedades de forma
    const onShapeFillChange = () => this.applyPropsToActive({ fill: this.inputFillColor.value });
    this.inputFillColor?.addEventListener('input', onShapeFillChange);
    this.inputFillColor?.addEventListener('change', onShapeFillChange);
    this.btnClearShapeFill?.addEventListener('click', () => this.applyPropsToActive({ fill: 'transparent' }));

    const onStrokeColorChange = () => {
      const w = Number(this.inputStrokeWidth?.value) || 2;
      this.applyPropsToActive({ stroke: this.inputStrokeColor.value, strokeWidth: w });
    };
    this.inputStrokeColor?.addEventListener('input', onStrokeColorChange);
    this.inputStrokeColor?.addEventListener('change', onStrokeColorChange);
    this.inputStrokeWidth?.addEventListener('input', () => {
      const w = Math.max(0, Number(this.inputStrokeWidth.value) || 0);
      this.applyPropsToActive({ strokeWidth: w });
    });

    // Comunes: opacidad, rotación, posición, z-order
    this.rangeOpacity?.addEventListener('input', () => {
      const pct = Number(this.rangeOpacity.value) || 100;
      if (this.labelOpacity) this.labelOpacity.textContent = `${pct}%`;
      this.applyPropsToActive({ opacity: Math.max(0.05, Math.min(1, pct / 100)) }, false);
    });
    this.rangeOpacity?.addEventListener('change', () => this.pushHistory());

    this.rangeAngle?.addEventListener('input', () => {
      const deg = Number(this.rangeAngle.value) || 0;
      if (this.labelAngle) this.labelAngle.textContent = `${deg}°`;
      const obj = this.canvas?.getActiveObject();
      if (obj) {
        obj.rotate(deg);
        obj.setCoords();
        this.canvas.requestRenderAll();
      }
    });
    this.rangeAngle?.addEventListener('change', () => this.pushHistory());

    this.posButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const obj = this.canvas?.getActiveObject();
        if (!obj) return;
        const center = obj.getCenterPoint();
        if (btn.dataset.pos === 'center-h') {
          obj.setPositionByOrigin(new fabric.Point(CANVAS_W / 2, center.y), 'center', 'center');
        } else if (btn.dataset.pos === 'center-v') {
          obj.setPositionByOrigin(new fabric.Point(center.x, CANVAS_H / 2), 'center', 'center');
        }
        obj.setCoords();
        this.canvas.requestRenderAll();
        this.pushHistory();
      });
    });

    this.btnStepUp?.addEventListener('click', () => {
      const obj = this.canvas?.getActiveObject();
      if (!obj || typeof this.canvas.bringObjectForward !== 'function') return;
      this.canvas.bringObjectForward(obj);
      this.canvas.requestRenderAll();
      this.pushHistory();
      this.renderLayerList();
    });

    this.btnStepDown?.addEventListener('click', () => {
      const obj = this.canvas?.getActiveObject();
      if (!obj || typeof this.canvas.sendObjectBackwards !== 'function') return;
      this.canvas.sendObjectBackwards(obj);
      this.canvas.requestRenderAll();
      this.pushHistory();
      this.renderLayerList();
    });

    this.btnBringFront?.addEventListener('click', () => {
      const obj = this.canvas?.getActiveObject();
      if (!obj) return;
      this.canvas.bringObjectToFront(obj);
      this.canvas.requestRenderAll();
      this.pushHistory();
      this.renderLayerList();
    });

    this.btnSendBack?.addEventListener('click', () => {
      const obj = this.canvas?.getActiveObject();
      if (!obj) return;
      this.canvas.sendObjectToBack(obj);
      this.canvas.requestRenderAll();
      this.pushHistory();
      this.renderLayerList();
    });

    this.btnDuplicateObj?.addEventListener('click', () => this.duplicateSelected());
    this.btnDeleteObj?.addEventListener('click', () => this.deleteSelected());

    // Fondo de diapositiva y swatches rápidos
    const onSlideBgColor = () => {
      this.setSlideBackgroundColor(this.inputSlideBgColor.value);
    };
    this.inputSlideBgColor?.addEventListener('input', onSlideBgColor);
    this.inputSlideBgColor?.addEventListener('change', onSlideBgColor);

    this.btnSetSlideBgImg?.addEventListener('click', () => this.setSlideBackgroundFromPicker());
    this.btnClearSlideBg?.addEventListener('click', () => {
      if (!this.canvas) return;
      this.canvas.backgroundImage = null;
      this.canvas.requestRenderAll();
      this.pushHistory();
    });

    this.swatchButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = String(btn.dataset.color || '#FFFFFF').toUpperCase();
        const target = btn.dataset.target || 'text';
        if (target === 'slideBg') {
          if (this.inputSlideBgColor) this.inputSlideBgColor.value = hex;
          this.setSlideBackgroundColor(hex);
        } else {
          if (this.inputTextColor) this.inputTextColor.value = hex;
          if (this.labelTextHex) this.labelTextHex.textContent = hex;
          this.applyTextFormat({ fill: hex });
          this.syncSwatchHighlights(hex);
        }
      });
    });

    this.btnRestore?.addEventListener('click', () => this.restoreOriginal());
    this.btnSave?.addEventListener('click', () => this.save({ closeAfterSave: true }));
  }

  async open(preaching, slideIndex) {
    if (!this.modalEl || !preaching || !Array.isArray(preaching.slides)) return;
    const total = preaching.slides.length;
    const safeIdx = Math.max(0, Math.min(total - 1, Number(slideIndex) || 0));
    const slide = preaching.slides[safeIdx];
    if (!slide) return;

    this.preaching = preaching;
    this.slideIndex = safeIdx;
    this.slide = slide;
    this._undoStack = [];
    this._redoStack = [];
    this._cleanSnapshot = null;
    this.hideDirtyBanner();
    this.toggleEyedropper(false);
    this.toggleCoverPatchMode(false);
    this.updateHistoryButtons();

    if (this.titleLabel) {
      this.titleLabel.textContent = `Diapositiva #${safeIdx + 1} de ${preaching.slide_count || total}`;
    }
    if (this.btnSlidePrev) this.btnSlidePrev.disabled = safeIdx <= 0;
    if (this.btnSlideNext) this.btnSlideNext.disabled = safeIdx >= total - 1;

    if (this.inputSlideTitle) this.inputSlideTitle.value = slide.slide_title || slide.title || '';
    if (this.inputSlideText) this.inputSlideText.value = slide.slide_text || slide.text || '';
    if (this.inputSlideNotes) this.inputSlideNotes.value = slide.notes || '';
    this._cleanMetaSnapshot = this.getMetaSnapshot();

    this.modalEl.style.display = 'flex';
    this.syncCanvasViewportSize();

    // Pedir escena real PowerPoint (pptxtojson) o imagen al backend
    let sceneRes = null;
    if (window.bibleAPI?.preaching?.getEditorScene) {
      sceneRes = await window.bibleAPI.preaching.getEditorScene(preaching.id, safeIdx);
    }

    this.sceneMeta = {
      mode: sceneRes?.mode || 'image-scene',
      hasPptxFile: Boolean(sceneRes?.hasPptxFile),
      hasLibreOffice: Boolean(sceneRes?.hasLibreOffice),
      themeColors: sceneRes?.scene?.themeColors || []
    };

    if (this.chkExportPptx) {
      this.chkExportPptx.checked = Boolean(this.sceneMeta.hasPptxFile);
    }
    if (this.btnSyncImpress) {
      this.btnSyncImpress.style.display = 'none';
    }

    await this.loadSceneIntoCanvas(sceneRes?.scene, sceneRes?.baseImageUrl || slide.base_image_url || slide.image_url);
    const canvasObjs = this.canvas?.getObjects() || [];
    const firstTextbox = canvasObjs.find(o => this.isTextbox(o));
    if (firstTextbox && this.canvas) {
      this.canvas.setActiveObject(firstTextbox);
      this.canvas.requestRenderAll();
    }

    if (this.statusLabel) {
      const hasAnyTextbox = Boolean(firstTextbox);
      if (!hasAnyTextbox && (this.canvas?.backgroundImage || canvasObjs.some(o => o.type === 'image'))) {
        this.statusLabel.textContent = 'Imagen fija (sin texto nativo): usa "+ Tapa y Texto" o "+ Texto"';
      } else if (this.sceneMeta.mode === 'pptx-scene' || this.sceneMeta.mode === 'fabric-saved') {
        this.statusLabel.textContent = 'Doble clic sobre cualquier texto para editarlo directo o usa la derecha';
      } else {
        this.statusLabel.textContent = 'Fondo editable + objetos PowerPoint libres';
      }
    }

    this.syncCanvasViewportSize();
    const inspCol = this.modalEl.querySelector('.slide-editor-inspector-col');
    if (inspCol) inspCol.scrollTop = 0;
    requestAnimationFrame(() => this.syncCanvasViewportSize());
    this.renderThemePalette();
    this.renderLayerList();
    this.syncInspector();
    this.pushHistory(true);
    this._cleanSnapshot = this._undoStack[0] || null;
  }

  close() {
    if (!this.modalEl) return;
    this.hideDirtyBanner();
    this.toggleEyedropper(false);
    this.toggleCoverPatchMode(false);
    this.hideSnapGuides();
    this._savedFragmentSelection = null;
    const act = this.canvas?.getActiveObject();
    if (act?.isEditing && typeof act.exitEditing === 'function') {
      act.exitEditing();
    }
    this.canvas?.discardActiveObject();
    this.modalEl.style.display = 'none';
  }

  async handleExternalSync(updatedPres) {
    if (!this.isOpen() || !updatedPres || this.preaching?.id !== updatedPres.id) return;
    this.preaching = updatedPres;
    const total = updatedPres.slides?.length || 1;
    const safeIdx = Math.max(0, Math.min(total - 1, this.slideIndex));
    await this.open(updatedPres, safeIdx);
    if (this.statusLabel) {
      this.statusLabel.textContent = 'Sincronizado automáticamente desde LibreOffice Impress';
    }
  }

  async loadSceneIntoCanvas(scene, fallbackBgUrl) {
    if (!this.canvas) return;
    this._historyPaused = true;
    try {
      this._savedFragmentSelection = null;
      const activeObj = this.canvas.getActiveObject();
      if (activeObj?.isEditing && typeof activeObj.exitEditing === 'function') {
        activeObj.exitEditing();
      }
      this.canvas.discardActiveObject();
      this.canvas.clear();
      this.canvas.backgroundColor = '#0F172A';
      this.canvas.backgroundImage = null;

      // 1. Si ya tenemos JSON completo de Fabric guardado, restaurar exactamente todos sus objetos
      if (scene?.fabricJson && typeof scene.fabricJson === 'object') {
        await this.canvas.loadFromJSON(scene.fabricJson);
        this.canvas.getObjects().forEach((o) => {
          this.applyInteractiveObjectBehavior(o);
        });
        if (typeof this.canvas.backgroundColor === 'string' && this.inputSlideBgColor) {
          this.inputSlideBgColor.value = this.canvas.backgroundColor.startsWith('#') ? this.canvas.backgroundColor : '#0F172A';
        }
        this.canvas.requestRenderAll();
        return;
      }

      // 2. Aplicar fondo extraído desde PowerPoint o imagen base de diapositiva
      const fill = scene?.fill;
      if (fill?.type === 'color' && fill.color) {
        this.canvas.backgroundColor = fill.color;
        if (this.inputSlideBgColor) this.inputSlideBgColor.value = fill.color;
      } else if (fill?.type === 'gradient' && Array.isArray(fill.colors) && fill.colors.length >= 2) {
        const bgGrad = this.buildFabricGradient(fill, CANVAS_W, CANVAS_H);
        if (bgGrad) this.canvas.backgroundColor = bgGrad;
        if (this.inputSlideBgColor) this.inputSlideBgColor.value = fill.colors[0].color || '#0F172A';
      } else if (fill?.type === 'image' && fill.src) {
        await this.applyBackgroundImageUrl(fill.src, fill.opacity ?? 1);
      } else if ((fill?.type === 'image-ref' && fill.url) || fallbackBgUrl) {
        await this.applyBackgroundImageUrl(fill?.url || fallbackBgUrl, 1);
      }

      // 3. Cargar cada objeto real de PowerPoint (tablas, formas, imágenes y cuadros de texto)
      const objects = Array.isArray(scene?.objects) ? scene.objects : [];
      for (const desc of objects) {
        const fabricObj = await this.createFabricObjectFromDescriptor(desc);
        if (fabricObj) {
          this.canvas.add(fabricObj);
        }
      }

      this.canvas.requestRenderAll();
    } finally {
      this._historyPaused = false;
    }
  }

  async applyBackgroundImageUrl(url, opacity = 1) {
    if (!url || !this.canvas) return;
    try {
      const sep = url.startsWith('data:') ? '' : (url.includes('?') ? '&' : '?') + 'v=' + Date.now();
      const img = await fabric.FabricImage.fromURL(url + sep, { crossOrigin: 'anonymous' });
      const iw = img.width || CANVAS_W;
      const ih = img.height || CANVAS_H;
      const scale = Math.min(CANVAS_W / iw, CANVAS_H / ih);
      img.set({
        originX: 'left',
        originY: 'top',
        left: (CANVAS_W - iw * scale) / 2,
        top: (CANVAS_H - ih * scale) / 2,
        scaleX: scale,
        scaleY: scale,
        opacity: Number(opacity ?? 1),
        selectable: false,
        evented: false
      });
      this.canvas.backgroundImage = img;
      this.canvas.requestRenderAll();
    } catch (err) {
      console.warn('[SlideEditor] No se pudo cargar imagen de fondo:', err.message);
    }
  }

  async createFabricObjectFromDescriptor(desc) {
    if (!desc) return null;
    const common = {
      ...SELECTION_STYLE,
      originX: 'left',
      originY: 'top',
      left: Number(desc.left || 0),
      top: Number(desc.top || 0),
      angle: Number(desc.angle || 0),
      flipX: Boolean(desc.flipX),
      flipY: Boolean(desc.flipY),
      opacity: desc.opacity !== undefined ? Number(desc.opacity) : 1
    };

    if (desc.kind === 'image' && desc.src) {
      try {
        const img = await fabric.FabricImage.fromURL(desc.src, { crossOrigin: 'anonymous' });
        const iw = img.width || desc.width || 300;
        const ih = img.height || desc.height || 300;
        img.set({
          ...common,
          scaleX: (desc.width || iw) / iw,
          scaleY: (desc.height || ih) / ih,
          stroke: desc.borderColor || undefined,
          strokeWidth: desc.borderWidth || 0
        });
        img._imaMeta = { kind: 'image', name: desc.name || 'Imagen' };
        return img;
      } catch {
        return null;
      }
    }

    if (desc.kind === 'shape') {
      const w = Math.max(4, Number(desc.width || 220));
      const h = Math.max(4, Number(desc.height || 120));

      let fill = 'transparent';
      if (desc.fill?.type === 'gradient' && desc.fill.colors?.length >= 2) {
        fill = this.buildFabricGradient(desc.fill, w, h) || desc.fill.colors[0].color;
      } else if (desc.fill?.type === 'color' && desc.fill.color) {
        fill = desc.fill.color;
      }

      const stroke = desc.borderColor || (desc.strokeOnly || desc.shapType === 'line' ? '#FFFFFF' : undefined);
      const strokeWidth = desc.borderWidth || (desc.strokeOnly || desc.shapType === 'line' ? 3 : 0);
      const strokeDashArray = desc.borderDash === 'dotted' ? [4, 8] : (desc.borderDash === 'dashed' ? [18, 10] : null);

      let shape;
      if (desc.shapType === 'ellipse' || desc.shapType === 'circle') {
        shape = new fabric.Ellipse({ ...common, rx: w / 2, ry: h / 2, fill, stroke, strokeWidth, strokeDashArray });
      } else if (desc.shapType === 'triangle') {
        shape = new fabric.Triangle({ ...common, width: w, height: h, fill, stroke, strokeWidth, strokeDashArray });
      } else if (desc.path && desc.shapType !== 'rect' && desc.shapType !== 'roundRect') {
        const isLine = desc.shapType === 'line';
        shape = new fabric.Path(desc.path, {
          ...common,
          fill: isLine ? 'transparent' : fill,
          stroke,
          strokeWidth: isLine ? Math.max(3, strokeWidth) : strokeWidth,
          strokeDashArray
        });
        const vbW = desc.pathViewBox?.width || shape.width || w;
        const vbH = desc.pathViewBox?.height || shape.height || h;
        shape.set({
          scaleX: vbW > 0 ? (desc.rawWidth ?? w) / vbW : 1,
          scaleY: vbH > 0 ? (desc.rawHeight ?? h) / vbH : 1
        });
      } else if (desc.shapType === 'line') {
        const rw = desc.rawWidth ?? w;
        const rh = desc.rawHeight ?? 0;
        shape = new fabric.Line([0, 0, rw, rh], {
          ...common,
          fill: undefined,
          stroke: stroke || '#FFFFFF',
          strokeWidth: Math.max(4, strokeWidth),
          strokeDashArray
        });
      } else {
        const radius = desc.shapType === 'roundRect' ? Math.min(28, Math.round(Math.min(w, h) * 0.14)) : 0;
        shape = new fabric.Rect({ ...common, width: w, height: h, rx: radius, ry: radius, fill, stroke, strokeWidth, strokeDashArray });
      }
      shape._imaMeta = {
        kind: 'shape',
        shapType: desc.shapType || 'rect',
        name: desc.name || 'Forma',
        borderDash: desc.borderDash || 'solid'
      };
      this.applyInteractiveObjectBehavior(shape);
      return shape;
    }

    if (desc.kind === 'textbox') {
      let shadow = null;
      if (desc.shadow && typeof desc.shadow === 'object') {
        const hex = String(desc.shadow.color || '#000000').replace('#', '');
        const r = parseInt(hex.slice(0, 2) || '00', 16) || 0;
        const g = parseInt(hex.slice(2, 4) || '00', 16) || 0;
        const b = parseInt(hex.slice(4, 6) || '00', 16) || 0;
        const alpha = desc.shadow.opacity !== undefined ? Number(desc.shadow.opacity) : 0.7;
        shadow = new fabric.Shadow({
          color: `rgba(${r},${g},${b},${alpha})`,
          blur: Number(desc.shadow.blur ?? 8),
          offsetX: Number(desc.shadow.offsetX ?? 0),
          offsetY: Number(desc.shadow.offsetY ?? 3)
        });
      }

      const tb = new fabric.Textbox(String(desc.text || 'Texto'), {
        ...common,
        width: Math.max(80, Number(desc.width || 900)),
        fontSize: Math.max(12, Number(desc.fontSize || 54)),
        fontFamily: desc.fontFamily || 'Segoe UI',
        fontWeight: desc.fontWeight || 'normal',
        fontStyle: desc.fontStyle || 'normal',
        underline: Boolean(desc.underline),
        fill: desc.color || '#FFFFFF',
        textAlign: desc.textAlign || 'left',
        backgroundColor: (desc.backgroundColor && desc.backgroundColor !== 'transparent') ? desc.backgroundColor : '',
        lineHeight: Number(desc.lineHeight || 1.12),
        ...(shadow ? { shadow } : {}),
        splitByGrapheme: false
      });
      if (desc.stylesByChar && typeof desc.stylesByChar === 'object') {
        tb.styles = desc.stylesByChar;
      }
      tb._imaMeta = { kind: 'textbox', name: desc.name || 'Texto' };
      this.applyInteractiveObjectBehavior(tb);
      return tb;
    }

    return null;
  }

  addTextboxObject(overrides = {}) {
    if (!this.canvas) return null;
    const tb = new fabric.Textbox(overrides.text || 'Nuevo cuadro de texto', {
      ...SELECTION_STYLE,
      originX: 'left',
      originY: 'top',
      left: overrides.left ?? 360,
      top: overrides.top ?? 460,
      width: overrides.width ?? 1200,
      fontSize: overrides.fontSize ?? 64,
      fontFamily: overrides.fontFamily || 'Segoe UI',
      fontWeight: overrides.fontWeight || 'bold',
      fill: overrides.color || '#FFFFFF',
      textAlign: overrides.textAlign || 'center',
      backgroundColor: '',
      shadow: new fabric.Shadow({ color: 'rgba(0,0,0,0.75)', blur: 10, offsetX: 0, offsetY: 3 }),
      lineHeight: 1.2
    });
    tb._imaMeta = { kind: 'textbox', name: 'Cuadro de texto' };
    this.applyInteractiveObjectBehavior(tb);
    this.canvas.add(tb);
    if (overrides.skipAutoEdit) {
      this.canvas.setActiveObject(tb);
      this.canvas.requestRenderAll();
      this.syncInspector();
    } else {
      this.enterTextboxInlineEdit(tb, null, true);
    }
    return tb;
  }

  addShapeObject(shapeType = 'rect') {
    if (!this.canvas) return null;
    const defaultFill = this._lastPickedColor || '#2563EB';
    const defaultStroke = this._lastPickedColor ? 'transparent' : '#FFFFFF';
    const defaultStrokeWidth = this._lastPickedColor ? 0 : 4;
    const common = {
      ...SELECTION_STYLE,
      originX: 'left',
      originY: 'top',
      left: 710,
      top: 390,
      fill: defaultFill,
      stroke: defaultStroke,
      strokeWidth: defaultStrokeWidth
    };

    let obj;
    if (shapeType === 'ellipse') {
      obj = new fabric.Ellipse({ ...common, rx: 180, ry: 180 });
    } else if (shapeType === 'triangle') {
      obj = new fabric.Triangle({ ...common, width: 360, height: 320 });
    } else if (shapeType === 'line') {
      obj = new fabric.Line([0, 0, 560, 0], {
        ...common,
        left: 680,
        top: 540,
        fill: undefined,
        stroke: this._lastPickedColor || '#FFFFFF',
        strokeWidth: 8
      });
    } else if (shapeType === 'roundRect') {
      obj = new fabric.Rect({ ...common, width: 500, height: 280, rx: 28, ry: 28 });
    } else {
      obj = new fabric.Rect({ ...common, width: 500, height: 280 });
    }

    obj._imaMeta = { kind: 'shape', shapType: shapeType, name: `Forma (${shapeType})` };
    this.applyInteractiveObjectBehavior(obj);
    this.canvas.add(obj);
    this.canvas.setActiveObject(obj);
    this.canvas.requestRenderAll();
    this.syncInspector();
    return obj;
  }

  async addImageFromPicker() {
    if (!this.canvas || !window.bibleAPI?.preaching?.pickEditorImage) return null;
    const res = await window.bibleAPI.preaching.pickEditorImage();
    if (!res?.dataUrl) return null;

    const img = await fabric.FabricImage.fromURL(res.dataUrl, { crossOrigin: 'anonymous' });
    const iw = img.width || 600;
    const ih = img.height || 400;
    const maxDim = 760;
    const scale = Math.min(1, maxDim / Math.max(iw, ih));
    img.set({
      ...SELECTION_STYLE,
      originX: 'left',
      originY: 'top',
      left: Math.round((CANVAS_W - iw * scale) / 2),
      top: Math.round((CANVAS_H - ih * scale) / 2),
      scaleX: scale,
      scaleY: scale
    });
    img._imaMeta = { kind: 'image', name: res.filename || 'Imagen' };
    this.canvas.add(img);
    this.canvas.setActiveObject(img);
    this.canvas.requestRenderAll();
    this.syncInspector();
    return img;
  }

  async setSlideBackgroundFromPicker() {
    if (!this.canvas || !window.bibleAPI?.preaching?.pickEditorImage) return;
    const res = await window.bibleAPI.preaching.pickEditorImage();
    if (!res?.dataUrl) return;
    await this.applyBackgroundImageUrl(res.dataUrl, 1);
    this.pushHistory();
  }

  setSlideBackgroundColor(hex) {
    if (!this.canvas) return;
    // Al elegir color sólido explícito, retirar cualquier imagen de fondo previa para que el color sea 100% visible
    this.canvas.backgroundImage = null;
    this.canvas.backgroundColor = hex;
    this.canvas.requestRenderAll();
    this.pushHistory();
  }

  hasMixedStyles(obj) {
    if (!this.isTextbox(obj) || !obj.styles || typeof obj.styles !== 'object') return false;
    return Object.values(obj.styles).some((line) => {
      if (!line || typeof line !== 'object') return false;
      return Object.values(line).some(st => st && Object.keys(st).length > 0);
    });
  }

  captureTextFragmentSelection(source = 'auto') {
    const obj = this.canvas?.getActiveObject();
    if (!this.isTextbox(obj)) {
      this._savedFragmentSelection = null;
      return null;
    }
    const len = String(obj.text || '').length;

    if ((source === 'canvas' || source === 'auto') && obj.isEditing && typeof obj.selectionStart === 'number' && typeof obj.selectionEnd === 'number') {
      if (obj.selectionStart < obj.selectionEnd) {
        this._savedFragmentSelection = {
          obj,
          start: Math.max(0, Math.min(len, obj.selectionStart)),
          end: Math.max(0, Math.min(len, obj.selectionEnd)),
          source: 'canvas'
        };
        return this._savedFragmentSelection;
      }
      if (source === 'canvas') {
        this._savedFragmentSelection = null;
        return null;
      }
    }

    if ((source === 'textarea' || (source === 'auto' && document.activeElement === this.inputObjText)) && this.inputObjText && (obj.text || '') === this.inputObjText.value) {
      const s = Number(this.inputObjText.selectionStart ?? 0);
      const e = Number(this.inputObjText.selectionEnd ?? 0);
      if (s < e) {
        this._savedFragmentSelection = {
          obj,
          start: Math.max(0, Math.min(len, s)),
          end: Math.max(0, Math.min(len, e)),
          source: 'textarea'
        };
        return this._savedFragmentSelection;
      }
      if (source === 'textarea') {
        this._savedFragmentSelection = null;
        return null;
      }
    }

    return this._savedFragmentSelection;
  }

  getActiveTextFragmentRange(obj = null) {
    const target = obj || this.canvas?.getActiveObject();
    if (!this.isTextbox(target)) return null;
    const len = String(target.text || '').length;

    if (target.isEditing && typeof target.selectionStart === 'number' && typeof target.selectionEnd === 'number' && target.selectionStart < target.selectionEnd) {
      return {
        start: Math.max(0, Math.min(len, target.selectionStart)),
        end: Math.max(0, Math.min(len, target.selectionEnd)),
        source: 'canvas'
      };
    }

    if (this.inputObjText && document.activeElement === this.inputObjText && (target.text || '') === this.inputObjText.value) {
      const s = Number(this.inputObjText.selectionStart ?? 0);
      const e = Number(this.inputObjText.selectionEnd ?? 0);
      if (s < e) {
        return {
          start: Math.max(0, Math.min(len, s)),
          end: Math.max(0, Math.min(len, e)),
          source: 'textarea'
        };
      }
    }

    if (this._savedFragmentSelection && this._savedFragmentSelection.obj === target) {
      const s = Math.max(0, Math.min(len, Number(this._savedFragmentSelection.start) || 0));
      const e = Math.max(0, Math.min(len, Number(this._savedFragmentSelection.end) || 0));
      if (s < e) {
        return { start: s, end: e, source: this._savedFragmentSelection.source || 'saved' };
      }
    }
    return null;
  }

  clearTextFragmentSelection() {
    this._savedFragmentSelection = null;
    const obj = this.canvas?.getActiveObject();
    if (obj?.isEditing && typeof obj.selectionStart === 'number') {
      obj.selectionEnd = obj.selectionStart;
      this.canvas.requestRenderAll();
    }
    if (this.inputObjText && document.activeElement === this.inputObjText) {
      const end = this.inputObjText.selectionEnd ?? 0;
      this.inputObjText.setSelectionRange(end, end);
    }
    this.syncInspector();
  }

  getEffectiveTextSelectionOrObjectStyle() {
    const obj = this.canvas?.getActiveObject();
    if (!this.isTextbox(obj)) return null;
    const frag = this.getActiveTextFragmentRange(obj);
    if (frag) {
      const selStyles = typeof obj.getSelectionStyles === 'function' ? obj.getSelectionStyles(frag.start, frag.end, true) : [];
      const first = selStyles[0] || {};
      return {
        fontFamily: first.fontFamily ?? obj.fontFamily ?? 'Segoe UI',
        fontSize: first.fontSize ?? Math.round((obj.fontSize || 54) * (obj.scaleY || 1)),
        fontWeight: first.fontWeight ?? obj.fontWeight ?? 'normal',
        fontStyle: first.fontStyle ?? obj.fontStyle ?? 'normal',
        underline: first.underline !== undefined ? first.underline : Boolean(obj.underline),
        fill: first.fill ?? (typeof obj.fill === 'string' ? obj.fill : '#FFFFFF')
      };
    }
    return {
      fontFamily: obj.fontFamily || 'Segoe UI',
      fontSize: Math.round((obj.fontSize || 54) * (obj.scaleY || 1)),
      fontWeight: obj.fontWeight || 'normal',
      fontStyle: obj.fontStyle || 'normal',
      underline: Boolean(obj.underline),
      fill: typeof obj.fill === 'string' ? obj.fill : '#FFFFFF'
    };
  }

  applyTextFormat(styleProps = {}, recordHistory = true) {
    const obj = this.canvas?.getActiveObject();
    if (!this.isTextbox(obj)) return;

    // 1. Si hay fragmento seleccionado (inline en lienzo o en el cuadro de texto derecho), aplicar SOLO a esas letras
    const frag = this.getActiveTextFragmentRange(obj);
    if (frag && typeof obj.setSelectionStyles === 'function') {
      obj.setSelectionStyles(styleProps, frag.start, frag.end);
      obj.dirty = true;
      if (typeof obj.initDimensions === 'function') obj.initDimensions();
      obj.setCoords();
      this.canvas.requestRenderAll();
      if (recordHistory) this.pushHistory();
      this.syncInspector();
      return;
    }

    // 2. Edición global del cuadro: limpiar overrides previos por carácter para esas claves para que siempre responda
    if (obj.styles) {
      const propKeys = Object.keys(styleProps);
      for (const lineKey of Object.keys(obj.styles)) {
        const lineObj = obj.styles[lineKey];
        if (!lineObj) continue;
        for (const charKey of Object.keys(lineObj)) {
          for (const k of propKeys) {
            if (lineObj[charKey]?.[k] !== undefined) {
              delete lineObj[charKey][k];
            }
          }
          if (Object.keys(lineObj[charKey]).length === 0) {
            delete lineObj[charKey];
          }
        }
        if (Object.keys(lineObj).length === 0) {
          delete obj.styles[lineKey];
        }
      }
    }

    if (styleProps.fontSize !== undefined) {
      obj.set({ ...styleProps, scaleX: 1, scaleY: 1 });
    } else {
      obj.set(styleProps);
    }
    if (typeof obj.initDimensions === 'function') obj.initDimensions();
    obj.setCoords();
    this.canvas.requestRenderAll();
    if (recordHistory) this.pushHistory();
    this.syncInspector();
  }

  applyPropsToActive(props = {}, recordHistory = true) {
    const obj = this.canvas?.getActiveObject();
    if (!obj) return;
    obj.set(props);
    this.applyInteractiveObjectBehavior(obj);
    this.canvas.requestRenderAll();
    if (recordHistory) this.pushHistory();
    this.syncInspector();
  }

  async duplicateSelected() {
    const obj = this.canvas?.getActiveObject();
    if (!obj) return;
    const clone = await obj.clone(['_imaMeta']);
    clone.set({
      ...SELECTION_STYLE,
      left: (obj.left || 0) + 40,
      top: (obj.top || 0) + 40
    });
    clone._imaMeta = obj._imaMeta ? { ...obj._imaMeta } : undefined;
    this.applyInteractiveObjectBehavior(clone);
    this.canvas.add(clone);
    this.canvas.setActiveObject(clone);
    this.canvas.requestRenderAll();
  }

  deleteSelected() {
    if (!this.canvas) return;
    const active = this.canvas.getActiveObjects();
    if (!active.length) return;
    this._historyPaused = true;
    active.forEach(o => this.canvas.remove(o));
    this.canvas.discardActiveObject();
    this._historyPaused = false;
    this.canvas.requestRenderAll();
    this.pushHistory();
    this.renderLayerList();
    this.syncInspector();
  }

  pushHistory(reset = false) {
    if (!this.canvas || this._historyPaused) return;
    const snapshot = JSON.stringify(this.canvas.toJSON(['_imaMeta']));
    if (reset) {
      this._undoStack = [snapshot];
      this._redoStack = [];
    } else if (this._undoStack[this._undoStack.length - 1] !== snapshot) {
      this._undoStack.push(snapshot);
      if (this._undoStack.length > 35) this._undoStack.shift();
      this._redoStack = [];
    }
    this.updateHistoryButtons();
  }

  async undo() {
    if (this._undoStack.length <= 1 || !this.canvas) return;
    const current = this._undoStack.pop();
    this._redoStack.push(current);
    const prev = this._undoStack[this._undoStack.length - 1];
    this._historyPaused = true;
    await this.canvas.loadFromJSON(JSON.parse(prev));
    this.canvas.getObjects().forEach(o => {
      this.applyInteractiveObjectBehavior(o);
    });
    this.canvas.requestRenderAll();
    this._historyPaused = false;
    this.updateHistoryButtons();
    this.renderLayerList();
    this.syncInspector();
  }

  async redo() {
    if (!this._redoStack.length || !this.canvas) return;
    const next = this._redoStack.pop();
    this._undoStack.push(next);
    this._historyPaused = true;
    await this.canvas.loadFromJSON(JSON.parse(next));
    const objs = this.canvas.getObjects();
    objs.forEach(o => {
      this.applyInteractiveObjectBehavior(o);
    });
    if (objs.length > 0) {
      this.canvas.setActiveObject(objs[objs.length - 1]);
    }
    this.canvas.requestRenderAll();
    this._historyPaused = false;
    this.updateHistoryButtons();
    this.renderLayerList();
    this.syncInspector();
  }

  updateHistoryButtons() {
    if (this.btnUndo) this.btnUndo.disabled = this._undoStack.length <= 1;
    if (this.btnRedo) this.btnRedo.disabled = this._redoStack.length === 0;
  }

  renderThemePalette() {
    if (!this.themeColorsWrap || !this.themeColorsRow) return;
    this.themeColorsRow.innerHTML = '';
    const colors = Array.isArray(this.sceneMeta?.themeColors) ? this.sceneMeta.themeColors.filter(Boolean) : [];
    if (!colors.length) {
      this.themeColorsWrap.style.display = 'none';
      return;
    }
    this.themeColorsWrap.style.display = 'flex';
    colors.forEach((hex) => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'editor-color-swatch';
      sw.style.background = hex;
      sw.title = `${hex} — Clic: fondo de diapositiva | Alt+clic: color del objeto`;
      sw.addEventListener('click', (e) => {
        if (e.altKey) {
          const obj = this.canvas?.getActiveObject();
          if (this.isTextbox(obj)) this.applyTextFormat({ fill: hex });
          else if (this.isShapeObj(obj)) this.applyPropsToActive({ fill: hex });
        } else {
          if (this.inputSlideBgColor) this.inputSlideBgColor.value = hex;
          this.setSlideBackgroundColor(hex);
        }
      });
      this.themeColorsRow.appendChild(sw);
    });
  }

  renderLayerList() {
    if (!this.layerListContainer || !this.canvas) return;
    this.layerListContainer.innerHTML = '';
    const objs = this.canvas.getObjects();
    const active = this.canvas.getActiveObject();
    const hasTextbox = objs.some(o => this.isTextbox(o));
    const hasBackgroundImage = Boolean(this.canvas.backgroundImage) || objs.some(o => o.type === 'image');

    if (!hasTextbox && hasBackgroundImage) {
      const notice = document.createElement('div');
      notice.className = 'editor-flat-image-notice';
      notice.innerHTML = '<strong>Diapositiva guardada como imagen fija:</strong> este archivo (ej. Canva o PDF) no contiene cuadros de texto editables. Usa <strong>+ Tapa y Texto</strong> para cubrir un texto existente con el color exacto del fondo y escribir encima, o <strong>+ Texto</strong> para agregar texto nuevo.';
      this.layerListContainer.appendChild(notice);
    }

    if (!objs.length) {
      if (!hasBackgroundImage) {
        const empty = document.createElement('div');
        empty.className = 'editor-layers-empty';
        empty.textContent = 'Diapositiva sin objetos sueltos encima. Usa "+ Texto", "Formas", "+ Imagen" o "+ Tapa y Texto" arriba.';
        this.layerListContainer.appendChild(empty);
      }
      return;
    }

    objs.forEach((obj, idx) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `editor-layer-pill ${obj === active ? 'active' : ''}`;
      let label = obj._imaMeta?.name || `Objeto ${idx + 1}`;
      if (String(obj.type || '').toLowerCase() === 'image' && (!obj._imaMeta?.name || /^Objeto\s+\d+$/i.test(obj._imaMeta.name))) {
        const w = obj.getScaledWidth ? obj.getScaledWidth() : (obj.width || 0);
        const h = obj.getScaledHeight ? obj.getScaledHeight() : (obj.height || 0);
        label = (w >= 1880 && h >= 1040) ? 'Imagen de fondo' : `Imagen ${idx + 1}`;
      } else if (/^Shape\s+(\d+)$/i.test(label)) {
        const num = Number(label.replace(/[^0-9]/g, '')) || idx;
        label = `Forma ${num + 1}`;
      }
      if (this.isTextbox(obj)) {
        const snippet = (obj.text || 'Texto').replace(/\s+/g, ' ').trim().slice(0, 22);
        label = `T: ${snippet}`;
        chip.title = 'Clic para seleccionar | Doble clic para editar el texto directamente';
      }
      chip.textContent = label;
      chip.addEventListener('click', () => {
        this.canvas.setActiveObject(obj);
        this.canvas.requestRenderAll();
        this.syncInspector();
        this.renderLayerList();
      });
      if (this.isTextbox(obj)) {
        chip.addEventListener('dblclick', () => {
          this.enterTextboxInlineEdit(obj, null, true);
        });
      }
      this.layerListContainer.appendChild(chip);
    });
  }

  syncSwatchHighlights(activeHex) {
    const target = String(activeHex || '').toUpperCase();
    this.swatchButtons.forEach((btn) => {
      if ((btn.dataset.target || 'text') === 'text') {
        btn.classList.toggle('active', String(btn.dataset.color || '').toUpperCase() === target);
      }
    });
  }

  syncInspector() {
    if (!this.canvas) return;
    const obj = this.canvas.getActiveObject();

    if (!obj) {
      if (this.objectPropsCard) this.objectPropsCard.style.display = 'none';
      if (this.overlayEmptyHint) this.overlayEmptyHint.style.display = 'block';
      return;
    }

    if (this.objectPropsCard) this.objectPropsCard.style.display = 'flex';
    if (this.overlayEmptyHint) this.overlayEmptyHint.style.display = 'none';

    const isText = this.isTextbox(obj);
    const isShape = this.isShapeObj(obj);

    if (this.textPropsGroup) this.textPropsGroup.style.display = isText ? 'flex' : 'none';
    if (this.shapePropsGroup) this.shapePropsGroup.style.display = isShape ? 'flex' : 'none';

    if (isText) {
      if (this.inputObjText && document.activeElement !== this.inputObjText) {
        this.inputObjText.value = obj.text || '';
      }
      const eff = this.getEffectiveTextSelectionOrObjectStyle();
      if (this.selectFontFamily && eff) {
        const fam = String(eff.fontFamily || 'Segoe UI').split(',')[0].replace(/['"]/g, '').trim();
        const opt = Array.from(this.selectFontFamily.options).find(o => o.value.toLowerCase() === fam.toLowerCase());
        if (opt) this.selectFontFamily.value = opt.value;
      }
      const effSize = eff ? eff.fontSize : Math.round((obj.fontSize || 54) * (obj.scaleY || 1));
      if (this.rangeFontSize) this.rangeFontSize.value = String(Math.max(14, Math.min(320, effSize)));
      if (this.inputFontSizeNum && document.activeElement !== this.inputFontSizeNum) {
        this.inputFontSizeNum.value = String(Math.max(12, Math.min(420, effSize)));
      }
      if (this.labelFontSize) this.labelFontSize.textContent = `${effSize}px`;

      const hexColor = typeof eff?.fill === 'string' && eff.fill.startsWith('#') ? eff.fill.toUpperCase() : '#FFFFFF';
      if (this.inputTextColor) this.inputTextColor.value = hexColor;
      if (this.labelTextHex) this.labelTextHex.textContent = hexColor;
      this.syncSwatchHighlights(hexColor);

      const isBold = eff && (eff.fontWeight === 'bold' || eff.fontWeight === '700' || Number(eff.fontWeight) >= 600);
      this.btnBold?.classList.toggle('active', Boolean(isBold));
      this.btnItalic?.classList.toggle('active', eff?.fontStyle === 'italic');
      this.btnUnderline?.classList.toggle('active', Boolean(eff?.underline));
      this.btnShadow?.classList.toggle('active', Boolean(obj.shadow));
      this.alignButtons.forEach((btn) => {
        btn.classList.toggle('active', (btn.dataset.align || 'left') === (obj.textAlign || 'left'));
      });
      if (this.inputTextBoxBg) {
        const bgVal = typeof obj.backgroundColor === 'string' && obj.backgroundColor.startsWith('#')
          ? obj.backgroundColor
          : '#0F172A';
        this.inputTextBoxBg.value = bgVal;
      }

      if (this.fragmentStatusEl && this.fragmentStatusText) {
        const frag = this.getActiveTextFragmentRange(obj);
        if (frag) {
          const slice = (obj.text || '').slice(frag.start, frag.end).replace(/\s+/g, ' ').trim();
          const preview = slice.length > 20 ? `${slice.slice(0, 20)}…` : slice;
          this.fragmentStatusEl.classList.add('is-fragment');
          this.fragmentStatusEl.classList.remove('is-mixed');
          this.fragmentStatusText.textContent = `Pintando solo selección: "${preview}" (${frag.end - frag.start} car.)`;
          if (this.btnClearTextFragment) this.btnClearTextFragment.style.display = 'inline-flex';
        } else if (this.hasMixedStyles(obj)) {
          this.fragmentStatusEl.classList.add('is-mixed');
          this.fragmentStatusEl.classList.remove('is-fragment');
          this.fragmentStatusText.textContent = 'Varios colores activos: selecciona letras arriba o en la imagen para pintar por partes.';
          if (this.btnClearTextFragment) this.btnClearTextFragment.style.display = 'none';
        } else {
          this.fragmentStatusEl.classList.remove('is-fragment', 'is-mixed');
          this.fragmentStatusText.textContent = 'Consejo: selecciona algunas letras arriba o doble clic en la imagen para combinar colores.';
          if (this.btnClearTextFragment) this.btnClearTextFragment.style.display = 'none';
        }
      }
    }

    if (isShape) {
      const hasGradientFill = Boolean(obj.fill && typeof obj.fill === 'object' && Array.isArray(obj.fill.colorStops));
      const fillHex = hasGradientFill
        ? (obj.fill.colorStops[0]?.color || '#2563EB')
        : (typeof obj.fill === 'string' && obj.fill.startsWith('#') ? obj.fill : '#2563EB');
      const strokeHex = typeof obj.stroke === 'string' && obj.stroke.startsWith('#') ? obj.stroke : '#FFFFFF';
      if (this.inputFillColor) this.inputFillColor.value = fillHex;
      this.btnClearShapeFill?.classList.toggle('active', obj.fill === 'transparent' || !obj.fill);
      if (this.inputStrokeColor) this.inputStrokeColor.value = strokeHex;
      if (this.inputStrokeWidth) this.inputStrokeWidth.value = String(Math.round(obj.strokeWidth || 0));
    }

    const opPct = Math.round((obj.opacity !== undefined ? obj.opacity : 1) * 100);
    if (this.rangeOpacity) this.rangeOpacity.value = String(opPct);
    if (this.labelOpacity) this.labelOpacity.textContent = `${opPct}%`;

    const deg = Math.round(obj.angle || 0);
    if (this.rangeAngle) this.rangeAngle.value = String(Math.max(-180, Math.min(180, deg)));
    if (this.labelAngle) this.labelAngle.textContent = `${deg}°`;
  }

  serializeSceneForBackend() {
    if (!this.canvas) return null;
    const objects = this.canvas.getObjects().map((obj) => {
      const left = Math.round(obj.left || 0);
      const top = Math.round(obj.top || 0);
      const width = Math.round(obj.getScaledWidth ? obj.getScaledWidth() : (obj.width || 120));
      const height = Math.round(obj.getScaledHeight ? obj.getScaledHeight() : (obj.height || 60));
      const angle = Math.round(obj.angle || 0);
      const opacity = obj.opacity !== undefined ? Number(obj.opacity.toFixed(2)) : 1;

      if (this.isTextbox(obj)) {
        return {
          kind: 'textbox',
          left,
          top,
          width,
          height,
          angle,
          opacity,
          text: obj.text || '',
          fontSize: Math.round((obj.fontSize || 54) * (obj.scaleY || 1)),
          fontFamily: obj.fontFamily || 'Segoe UI',
          fontWeight: obj.fontWeight || 'normal',
          fontStyle: obj.fontStyle || 'normal',
          underline: Boolean(obj.underline),
          lineHeight: Number(obj.lineHeight || 1.12),
          color: typeof obj.fill === 'string' ? obj.fill : '#FFFFFF',
          textAlign: obj.textAlign || 'left',
          backgroundColor: obj.backgroundColor || 'transparent',
          stylesByChar: this.hasMixedStyles(obj) ? JSON.parse(JSON.stringify(obj.styles)) : null
        };
      }

      if (String(obj.type || '').toLowerCase() === 'image') {
        const src = typeof obj.getSrc === 'function' ? obj.getSrc() : (obj._element?.src || '');
        return {
          kind: 'image',
          left,
          top,
          width,
          height,
          angle,
          flipX: Boolean(obj.flipX),
          flipY: Boolean(obj.flipY),
          opacity,
          src: src.startsWith('data:') ? src : undefined
        };
      }

      let fill = null;
      if (obj.fill && typeof obj.fill === 'object' && Array.isArray(obj.fill.colorStops)) {
        fill = {
          type: 'gradient',
          colors: obj.fill.colorStops.map(s => ({ pos: s.offset, color: s.color }))
        };
      } else if (typeof obj.fill === 'string' && obj.fill.startsWith('#')) {
        fill = { type: 'color', color: obj.fill };
      }

      return {
        kind: 'shape',
        shapType: obj._imaMeta?.shapType || String(obj.type || 'rect').toLowerCase(),
        left,
        top,
        width,
        height,
        angle,
        flipX: Boolean(obj.flipX),
        flipY: Boolean(obj.flipY),
        opacity,
        fill,
        borderColor: typeof obj.stroke === 'string' && obj.stroke.startsWith('#') ? obj.stroke : null,
        borderWidth: Number(obj.strokeWidth || 0),
        borderDash: obj._imaMeta?.borderDash || 'solid'
      };
    });

    const bgColor = this.canvas.backgroundColor;
    let fill;
    const bgImg = this.canvas.backgroundImage;
    const bgImgSrc = bgImg && typeof bgImg.getSrc === 'function' ? bgImg.getSrc() : '';
    if (bgImgSrc.startsWith('data:')) {
      fill = { type: 'image', src: bgImgSrc };
    } else if (bgColor && typeof bgColor === 'object' && Array.isArray(bgColor.colorStops)) {
      fill = {
        type: 'gradient',
        colors: bgColor.colorStops.map(s => ({ pos: s.offset, color: s.color }))
      };
    } else {
      fill = { type: 'color', color: typeof bgColor === 'string' ? bgColor : '#0F172A' };
    }

    return {
      engine: 'fabric-v1',
      width: CANVAS_W,
      height: CANVAS_H,
      themeColors: this.sceneMeta?.themeColors || [],
      fill,
      hasBgImage: Boolean(bgImg),
      objects,
      fabricJson: this.canvas.toJSON(['_imaMeta'])
    };
  }

  renderCompositePngBase64() {
    if (!this.canvas) return null;
    this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    return this.canvas.toDataURL({
      format: 'png',
      multiplier: 1
    });
  }

  async openInImpress() {
    if (!this.preaching || !window.bibleAPI?.preaching?.openInImpress) return;
    try {
      if (this.statusLabel) this.statusLabel.textContent = 'Abriendo en LibreOffice Impress...';
      await window.bibleAPI.preaching.openInImpress(this.preaching.id);
      if (this.btnSyncImpress) this.btnSyncImpress.style.display = 'inline-flex';
      if (this.statusLabel) {
        this.statusLabel.textContent = 'Abierto en LibreOffice Impress — guarda con Ctrl+S para sincronizar';
      }
    } catch (err) {
      alert(err.message || 'No se pudo iniciar LibreOffice Impress.');
      if (this.statusLabel) this.statusLabel.textContent = 'LibreOffice Impress no disponible en este equipo';
    }
  }

  async syncFromImpress() {
    if (!this.preaching || !window.bibleAPI?.preaching?.syncFromImpress) return;
    try {
      if (this.btnSyncImpress) this.btnSyncImpress.disabled = true;
      const updated = await window.bibleAPI.preaching.syncFromImpress(this.preaching.id);
      if (updated) {
        this.preaching = updated;
        this.onExternalSync(updated);
        const safeIdx = Math.min(this.slideIndex, Math.max(0, (updated.slides?.length || 1) - 1));
        await this.open(updated, safeIdx);
      }
    } catch (err) {
      alert(`No se pudo sincronizar desde Impress: ${err.message}`);
    } finally {
      if (this.btnSyncImpress) this.btnSyncImpress.disabled = false;
    }
  }

  async save({ closeAfterSave = true } = {}) {
    if (this.isSaving || !this.preaching || !window.bibleAPI?.preaching?.updateSlide) return false;
    this.isSaving = true;
    if (this.btnSave) {
      this.btnSave.disabled = true;
      this.btnSave.textContent = 'Guardando...';
    }

    try {
      const activeObj = this.canvas?.getActiveObject();
      if (activeObj?.isEditing) {
        activeObj.exitEditing();
      }
      if (activeObj && this.isTextbox(activeObj)) {
        this.normalizeTextboxScale(activeObj);
      }

      const sceneData = this.serializeSceneForBackend();
      const compositePngBase64 = this.renderCompositePngBase64();

      // Sincronizar título/texto para Fondo del Culto si hay cuadros de texto
      const textBoxes = (sceneData?.objects || []).filter(o => o.kind === 'textbox' && o.text?.trim());
      const autoTitle = this.inputSlideTitle?.value.trim() || (textBoxes[0]?.text?.split('\n')[0]?.trim()) || this.slide.slide_title;
      const autoText = this.inputSlideText?.value || textBoxes.slice(1).map(t => t.text).join('\n') || this.slide.slide_text;

      const result = await window.bibleAPI.preaching.updateSlide({
        preachingId: this.preaching.id,
        slideIndex: this.slideIndex,
        slideTitle: autoTitle,
        slideText: autoText,
        notes: this.inputSlideNotes ? this.inputSlideNotes.value : this.slide.notes,
        sceneData,
        compositePngBase64,
        exportToPptx: Boolean(this.chkExportPptx?.checked)
      });

      if (result?.presentation) {
        this.preaching = result.presentation;
      }
      this._cleanSnapshot = this._undoStack[this._undoStack.length - 1] || this._cleanSnapshot;
      this._cleanMetaSnapshot = this.getMetaSnapshot();

      this.onSaved(result);
      if (closeAfterSave) {
        this.close();
      }
      return true;
    } catch (err) {
      console.error('[SlideEditor] Error al guardar cambios de diapositiva:', err);
      alert(`No se pudo guardar la diapositiva: ${err.message}`);
      return false;
    } finally {
      this.isSaving = false;
      if (this.btnSave) {
        this.btnSave.disabled = false;
        this.btnSave.textContent = 'Guardar Cambios';
      }
    }
  }

  async restoreOriginal() {
    if (this.isSaving || !this.preaching || !window.bibleAPI?.preaching?.restoreSlide) return;
    this.isSaving = true;
    if (this.btnRestore) this.btnRestore.disabled = true;

    try {
      const result = await window.bibleAPI.preaching.restoreSlide(this.preaching.id, this.slideIndex);
      this.close();
      this.onSaved(result);
    } catch (err) {
      console.error('[SlideEditor] Error al restaurar diapositiva original:', err);
      alert(`No se pudo restaurar la diapositiva: ${err.message}`);
    } finally {
      this.isSaving = false;
      if (this.btnRestore) this.btnRestore.disabled = false;
    }
  }

  async duplicateCurrentSlide() {
    if (this.isSaving || !this.preaching || !window.bibleAPI?.preaching?.duplicateSlide) return;
    this.hideDirtyBanner();
    if (this.btnDuplicateSlide) this.btnDuplicateSlide.disabled = true;

    try {
      if (this.isDirty()) {
        const savedOk = await this.save({ closeAfterSave: false });
        if (!savedOk) return;
      }

      const res = await window.bibleAPI.preaching.duplicateSlide(this.preaching.id, this.slideIndex);
      if (res?.presentation) {
        this.preaching = res.presentation;
        this.onSlideDuplicated(res);
        this.onSlideActivated(res.slideIndex);
        await this.open(res.presentation, res.slideIndex);
        if (this.statusLabel) {
          this.statusLabel.textContent = `Diapositiva duplicada (#${res.slideIndex + 1}): ya puedes editarla libremente`;
        }
      }
    } catch (err) {
      console.error('[SlideEditor] Error al duplicar diapositiva:', err);
      alert(`No se pudo duplicar la diapositiva: ${err.message}`);
    } finally {
      if (this.btnDuplicateSlide) this.btnDuplicateSlide.disabled = false;
    }
  }
}
