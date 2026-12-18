/**
 * BIBLE / IMA — PreachingSlideEditorModal
 * Editor visual WYSIWYG (16:9 / 1920x1080) para corregir texto o agregar capas de texto y parches
 * directamente sobre diapositivas de PowerPoint (.pptx), PDF o imágenes dentro de Predicación.
 */
export class PreachingSlideEditorModal {
  constructor({ onSaved } = {}) {
    this.onSaved = typeof onSaved === 'function' ? onSaved : () => {};
    this.preaching = null;
    this.slideIndex = 0;
    this.slide = null;
    this.overlays = [];
    this.selectedOverlayId = null;
    this.pptShapes = [];
    this.initialPptShapeTexts = [];
    this.isEyedropperActive = false;
    this.isSaving = false;
    this.baseImageLoaded = false;

    this.stageCanvas = document.createElement('canvas');
    this.stageCanvas.width = 1920;
    this.stageCanvas.height = 1080;
    this.stageCtx = this.stageCanvas.getContext('2d', { willReadFrequently: true });

    this.modalEl = document.getElementById('slideEditorModal');
    this.backdropEl = document.getElementById('slideEditorBackdrop');
    this.btnClose = document.getElementById('btnCloseSlideEditor');
    this.btnCancel = document.getElementById('btnCancelSlideEditor');
    this.btnSave = document.getElementById('btnSaveSlideEditor');
    this.btnRestore = document.getElementById('btnRestoreSlideOriginal');
    this.titleLabel = document.getElementById('slideEditorTitleBadge');
    this.statusLabel = document.getElementById('slideEditorStatusText');

    // Escenario 16:9 y vista previa
    this.stageContainer = document.getElementById('editorStageContainer');
    this.stageBgImg = document.getElementById('editorStageBgImg');
    this.stageOverlaysLayer = document.getElementById('editorStageOverlays');
    this.guideVertical = document.getElementById('editorGuideVertical');
    this.guideHorizontal = document.getElementById('editorGuideHorizontal');
    this.eyedropperBadge = document.getElementById('editorEyedropperBadge');
    this.eyedropperDot = document.getElementById('editorEyedropperDot');
    this.eyedropperHex = document.getElementById('editorEyedropperHex');

    // Controles de capas sobre imagen
    this.btnAddText = document.getElementById('btnEditorAddText');
    this.btnAddPatch = document.getElementById('btnEditorAddPatch');
    this.layerListContainer = document.getElementById('editorLayersList');
    this.overlayPropsCard = document.getElementById('editorOverlayPropsCard');
    this.overlayEmptyHint = document.getElementById('editorOverlayEmptyHint');

    this.inputOverlayText = document.getElementById('inputOverlayText');
    this.selectOverlayBgMode = document.getElementById('selectOverlayBgMode');
    this.inputOverlayBgColor = document.getElementById('inputOverlayBgColor');
    this.labelBgHex = document.getElementById('labelEditorBgHex');
    this.rangeBgOpacity = document.getElementById('rangeOverlayBgOpacity');
    this.labelBgOpacity = document.getElementById('labelEditorBgOpacity');
    this.rangePadding = document.getElementById('rangeOverlayPadding');
    this.labelPadding = document.getElementById('labelEditorPadding');
    this.rangeRadius = document.getElementById('rangeOverlayRadius');
    this.labelRadius = document.getElementById('labelEditorRadius');
    this.btnEyedropper = document.getElementById('btnEditorEyedropper');
    this.inputOverlayFontFamily = document.getElementById('selectOverlayFontFamily');
    this.inputOverlayFontSize = document.getElementById('rangeOverlayFontSize');
    this.labelFontSizeVal = document.getElementById('labelEditorFontSize');
    this.inputOverlayTextColor = document.getElementById('inputOverlayTextColor');
    this.labelTextHex = document.getElementById('labelEditorTextHex');
    this.slidePaletteWrap = document.getElementById('editorSlidePaletteWrap');
    this.slidePaletteRow = document.getElementById('editorSlidePaletteRow');
    this.btnToggleBold = document.getElementById('btnEditorBold');
    this.btnToggleItalic = document.getElementById('btnEditorItalic');
    this.btnToggleShadow = document.getElementById('btnEditorShadow');
    this.btnDuplicateOverlay = document.getElementById('btnEditorDuplicate');
    this.btnBringFront = document.getElementById('btnEditorBringFront');
    this.btnDeleteOverlay = document.getElementById('btnEditorDeleteOverlay');
    this.alignButtons = Array.from(document.querySelectorAll('.editor-align-btn'));
    this.swatchButtons = Array.from(document.querySelectorAll('.editor-color-swatch'));
    this.inputPosX = document.getElementById('inputOverlayPosX');
    this.inputPosY = document.getElementById('inputOverlayPosY');
    this.inputWidth = document.getElementById('inputOverlayWidth');
    this.posButtons = Array.from(document.querySelectorAll('.editor-pos-btn'));

    // Sección PPTX y metadatos / notas
    this.pptxShapesSection = document.getElementById('editorPptxShapesSection');
    this.pptxShapesList = document.getElementById('editorPptxShapesList');
    this.btnConvertAllPptx = document.getElementById('btnEditorConvertAllPptx');
    this.inputSlideTitle = document.getElementById('inputEditorSlideTitle');
    this.inputSlideText = document.getElementById('inputEditorSlideText');
    this.inputSlideNotes = document.getElementById('inputEditorSlideNotes');

    this._dragState = null;
    this._editingOverlayId = null;
    this._suppressNextStageClick = false;
    this._stageResizeObserver = null;
    this.bindEvents();
  }

  isOpen() {
    return Boolean(this.modalEl && this.modalEl.style.display !== 'none');
  }

  bindEvents() {
    if (!this.modalEl) return;

    this.btnClose?.addEventListener('click', () => this.close());
    this.btnCancel?.addEventListener('click', () => this.close());
    this.backdropEl?.addEventListener('click', () => this.close());

    window.addEventListener('keydown', (e) => {
      if (!this.isOpen()) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (this._editingOverlayId) {
          this.exitInlineEdit();
        } else if (this.isEyedropperActive) {
          this.setEyedropperActive(false);
        } else {
          this.close();
        }
        return;
      }

      // Si está escribiendo dentro de un cuadro o input, no interferir con atajos del lienzo
      if (this._editingOverlayId || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        return;
      }

      const ov = this.getSelectedOverlay();
      if (!ov) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        this.duplicateSelectedOverlay();
        return;
      }

      const step = e.shiftKey ? 2 : 0.5;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.updateActiveOverlay({ xPct: Number(Math.max(0, ov.xPct - step).toFixed(2)) });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.updateActiveOverlay({ xPct: Number(Math.min(95, ov.xPct + step).toFixed(2)) });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.updateActiveOverlay({ yPct: Number(Math.max(0, ov.yPct - step).toFixed(2)) });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.updateActiveOverlay({ yPct: Number(Math.min(95, ov.yPct + step).toFixed(2)) });
      } else if (e.key === 'Delete') {
        e.preventDefault();
        this.btnDeleteOverlay?.click();
      }
    });

    if (typeof ResizeObserver !== 'undefined' && this.stageContainer) {
      this._stageResizeObserver = new ResizeObserver(() => {
        if (this.isOpen()) this.renderStageOverlays();
      });
      this._stageResizeObserver.observe(this.stageContainer);
    }

    this.btnAddText?.addEventListener('click', () => this.addOverlay({ bgMode: 'transparent' }));
    this.btnAddPatch?.addEventListener('click', () => this.addOverlay({ bgMode: 'solid' }));

    this.btnEyedropper?.addEventListener('click', () => {
      this.setEyedropperActive(!this.isEyedropperActive);
    });

    this.stageContainer?.addEventListener('pointermove', (e) => {
      if (!this.isEyedropperActive || !this.eyedropperBadge) return;
      const rect = this.stageContainer.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const relX = e.clientX - rect.left;
      const relY = e.clientY - rect.top;
      const sampled = this.sampleColorAtPercent((relX / rect.width) * 100, (relY / rect.height) * 100);
      this.eyedropperBadge.style.display = 'inline-flex';
      this.eyedropperBadge.style.left = `${Math.max(0, Math.min(rect.width - 96, relX))}px`;
      this.eyedropperBadge.style.top = `${Math.max(0, Math.min(rect.height - 34, relY))}px`;
      if (this.eyedropperDot) this.eyedropperDot.style.backgroundColor = sampled.hex;
      if (this.eyedropperHex) this.eyedropperHex.textContent = sampled.hex;
    });

    this.stageContainer?.addEventListener('pointerleave', () => {
      if (this.eyedropperBadge) this.eyedropperBadge.style.display = 'none';
    });

    this.stageContainer?.addEventListener('click', (e) => {
      if (this._suppressNextStageClick) {
        this._suppressNextStageClick = false;
        return;
      }
      if (this.isEyedropperActive) {
        this.pickColorFromStageEvent(e);
        return;
      }
      if (e.target === this.stageContainer || e.target === this.stageBgImg || e.target === this.stageOverlaysLayer) {
        this._editingOverlayId = null;
        this.selectedOverlayId = null;
        this.syncOverlayInspector();
        this.renderStageOverlays();
      }
    });

    this.inputOverlayText?.addEventListener('input', () => {
      this.updateActiveOverlay({ text: this.inputOverlayText.value });
    });

    this.selectOverlayBgMode?.addEventListener('change', () => {
      const bgMode = this.selectOverlayBgMode.value;
      const patch = { bgMode };
      if (bgMode === 'solid') patch.bgOpacity = 100;
      else if (bgMode === 'pill') patch.bgOpacity = 84;
      else patch.bgOpacity = 0;
      this.updateActiveOverlay(patch);
    });

    const handleBgColorPick = () => {
      const ov = this.getSelectedOverlay();
      const val = String(this.inputOverlayBgColor.value || '#0F172A').toUpperCase();
      const patch = { bgColor: val };
      if (ov && ov.bgMode === 'transparent') {
        patch.bgMode = 'solid';
        patch.bgOpacity = 100;
      }
      this.updateActiveOverlay(patch);
    };
    this.inputOverlayBgColor?.addEventListener('input', handleBgColorPick);
    this.inputOverlayBgColor?.addEventListener('change', handleBgColorPick);

    this.rangeBgOpacity?.addEventListener('input', () => {
      const ov = this.getSelectedOverlay();
      const op = Number(this.rangeBgOpacity.value);
      if (this.labelBgOpacity) this.labelBgOpacity.textContent = `${op}%`;
      const patch = { bgOpacity: op };
      if (op > 0 && ov && ov.bgMode === 'transparent') {
        patch.bgMode = op < 98 ? 'pill' : 'solid';
      } else if (op === 0 && ov) {
        patch.bgMode = 'transparent';
      }
      this.updateActiveOverlay(patch);
    });

    this.rangePadding?.addEventListener('input', () => {
      const val = Number(this.rangePadding.value) || 18;
      if (this.labelPadding) this.labelPadding.textContent = `${val}px`;
      this.updateActiveOverlay({ padding: val });
    });

    this.rangeRadius?.addEventListener('input', () => {
      const val = Number(this.rangeRadius.value) || 0;
      if (this.labelRadius) this.labelRadius.textContent = `${val}px`;
      this.updateActiveOverlay({ borderRadius: val });
    });

    this.inputOverlayFontFamily?.addEventListener('change', () => {
      this.updateActiveOverlay({ fontFamily: this.inputOverlayFontFamily.value });
    });

    this.inputOverlayFontSize?.addEventListener('input', () => {
      const size = Number(this.inputOverlayFontSize.value) || 48;
      if (this.labelFontSizeVal) this.labelFontSizeVal.textContent = `${size}px`;
      this.updateActiveOverlay({ fontSize: size });
    });

    const handleTextColorPick = () => {
      const val = String(this.inputOverlayTextColor.value || '#FFFFFF').toUpperCase();
      this.updateActiveOverlay({ textColor: val });
    };
    this.inputOverlayTextColor?.addEventListener('input', handleTextColorPick);
    this.inputOverlayTextColor?.addEventListener('change', handleTextColorPick);

    this.swatchButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const color = btn.dataset.color;
        if (!color) return;
        if (this.inputOverlayTextColor) this.inputOverlayTextColor.value = color;
        this.updateActiveOverlay({ textColor: color });
      });
    });

    this.btnToggleBold?.addEventListener('click', () => {
      const ov = this.getSelectedOverlay();
      if (!ov) return;
      this.updateActiveOverlay({ fontWeight: ov.fontWeight === '700' ? '500' : '700' });
    });

    this.btnToggleItalic?.addEventListener('click', () => {
      const ov = this.getSelectedOverlay();
      if (!ov) return;
      this.updateActiveOverlay({ fontStyle: ov.fontStyle === 'italic' ? 'normal' : 'italic' });
    });

    this.btnToggleShadow?.addEventListener('click', () => {
      const ov = this.getSelectedOverlay();
      if (!ov) return;
      this.updateActiveOverlay({ shadow: !ov.shadow });
    });

    this.alignButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const align = btn.dataset.align || 'center';
        this.updateActiveOverlay({ align });
      });
    });

    this.inputPosX?.addEventListener('input', () => {
      const ov = this.getSelectedOverlay();
      if (!ov) return;
      const val = Number(this.inputPosX.value);
      if (Number.isFinite(val)) {
        this.updateActiveOverlay({ xPct: Number(Math.max(0, Math.min(95, val)).toFixed(2)) });
      }
    });

    this.inputPosY?.addEventListener('input', () => {
      const ov = this.getSelectedOverlay();
      if (!ov) return;
      const val = Number(this.inputPosY.value);
      if (Number.isFinite(val)) {
        this.updateActiveOverlay({ yPct: Number(Math.max(0, Math.min(95, val)).toFixed(2)) });
      }
    });

    this.inputWidth?.addEventListener('input', () => {
      const ov = this.getSelectedOverlay();
      if (!ov) return;
      const val = Number(this.inputWidth.value);
      if (Number.isFinite(val)) {
        this.updateActiveOverlay({ wPct: Number(Math.max(10, Math.min(100 - ov.xPct, val)).toFixed(2)) });
      }
    });

    this.posButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.applyQuickPosition(btn.dataset.pos);
      });
    });

    this.btnDuplicateOverlay?.addEventListener('click', () => this.duplicateSelectedOverlay());
    this.btnBringFront?.addEventListener('click', () => this.bringSelectedToFront());
    this.btnConvertAllPptx?.addEventListener('click', () => {
      this.pptShapes.forEach((shape) => this.convertPptxShapeToOverlay(shape));
    });

    this.btnDeleteOverlay?.addEventListener('click', () => {
      if (!this.selectedOverlayId) return;
      this.overlays = this.overlays.filter(o => o.id !== this.selectedOverlayId);
      this.selectedOverlayId = this.overlays[0]?.id || null;
      this.renderLayerList();
      this.renderStageOverlays();
      this.syncOverlayInspector();
    });

    this.btnRestore?.addEventListener('click', () => this.restoreOriginal());
    this.btnSave?.addEventListener('click', () => this.save());

    window.addEventListener('pointermove', (e) => this.handlePointerMove(e));
    window.addEventListener('pointerup', () => this.handlePointerUp());
  }

  async open(preaching, slideIndex) {
    if (!this.modalEl || !preaching || !Array.isArray(preaching.slides)) return;
    const slide = preaching.slides[slideIndex];
    if (!slide) return;

    this.preaching = preaching;
    this.slideIndex = slideIndex;
    this.slide = slide;
    this.isEyedropperActive = false;
    this.setEyedropperActive(false);

    // Clonar capas de texto existentes sin mutar el objeto en memoria hasta guardar
    this.overlays = (Array.isArray(slide.overlays) ? slide.overlays : []).map((o, i) => ({
      id: o.id || `ov_${Date.now()}_${i}`,
      text: o.text ?? '',
      xPct: Number.isFinite(Number(o.xPct)) ? Number(o.xPct) : 14,
      yPct: Number.isFinite(Number(o.yPct)) ? Number(o.yPct) : 38,
      wPct: Number.isFinite(Number(o.wPct)) ? Number(o.wPct) : 72,
      fontSize: Number.isFinite(Number(o.fontSize)) ? Number(o.fontSize) : 54,
      fontFamily: o.fontFamily || 'sans',
      fontWeight: o.fontWeight || '700',
      fontStyle: o.fontStyle || 'normal',
      align: o.align || 'center',
      textColor: o.textColor || '#FFFFFF',
      shadow: o.shadow !== false,
      bgMode: o.bgMode || 'transparent',
      bgColor: o.bgColor || '#0F172A',
      bgOpacity: Number.isFinite(Number(o.bgOpacity)) ? Number(o.bgOpacity) : (o.bgMode === 'solid' ? 100 : o.bgMode === 'pill' ? 84 : 0),
      padding: Number.isFinite(Number(o.padding)) ? Number(o.padding) : 18,
      borderRadius: Number.isFinite(Number(o.borderRadius)) ? Number(o.borderRadius) : 12
    }));

    this.selectedOverlayId = this.overlays[0]?.id || null;
    this.pptShapes = (Array.isArray(slide.pptShapes) ? slide.pptShapes : []).map(s => ({ ...s }));
    this.initialPptShapeTexts = this.pptShapes.map(s => s.text || '');

    if (this.titleLabel) {
      this.titleLabel.textContent = `Diapositiva #${slideIndex + 1} de ${preaching.slide_count || preaching.slides.length}`;
    }
    if (this.statusLabel) {
      this.statusLabel.textContent = slide.isEdited
        ? 'Editada (el original sigue respaldado)'
        : 'Diseño original intacto';
    }

    if (this.inputSlideTitle) this.inputSlideTitle.value = slide.slide_title || slide.title || '';
    if (this.inputSlideText) this.inputSlideText.value = slide.slide_text || slide.text || '';
    if (this.inputSlideNotes) this.inputSlideNotes.value = slide.notes || '';

    this.renderPptxShapesEditor();
    this.renderLayerList();
    this.syncOverlayInspector();

    this.modalEl.style.display = 'flex';

    // Cargar siempre la imagen base original sin editar para permitir edición limpia y muestreo exacto de color
    const baseSrc = slide.base_image_url || slide.image_url || '';
    await this.loadBaseImageIntoCanvas(baseSrc);
    this.renderSlidePalette();
    this.renderStageOverlays();
  }

  close() {
    if (!this.modalEl) return;
    this._dragState = null;
    this._editingOverlayId = null;
    this._suppressNextStageClick = false;
    this.hideSnapGuides();
    this.setEyedropperActive(false);
    this.modalEl.style.display = 'none';
  }

  hideSnapGuides() {
    if (this.guideVertical) this.guideVertical.style.display = 'none';
    if (this.guideHorizontal) this.guideHorizontal.style.display = 'none';
  }

  applyQuickPosition(posKey) {
    const ov = this.getSelectedOverlay();
    if (!ov) return;

    const stageRect = this.stageContainer?.getBoundingClientRect();
    const boxEl = this.stageOverlaysLayer?.querySelector(`[data-overlay-id="${ov.id}"]`);
    const boxRect = boxEl?.getBoundingClientRect();
    const boxHPct = (stageRect?.height && boxRect?.height)
      ? (boxRect.height / stageRect.height) * 100
      : 14;

    if (posKey === 'left') {
      this.updateActiveOverlay({ xPct: 4 });
    } else if (posKey === 'center-h') {
      this.updateActiveOverlay({ xPct: Number(Math.max(0, 50 - (ov.wPct || 68) / 2).toFixed(2)) });
    } else if (posKey === 'right') {
      this.updateActiveOverlay({ xPct: Number(Math.max(0, 96 - (ov.wPct || 68)).toFixed(2)) });
    } else if (posKey === 'top') {
      this.updateActiveOverlay({ yPct: 6 });
    } else if (posKey === 'center-v') {
      this.updateActiveOverlay({ yPct: Number(Math.max(0, Math.min(92, 50 - boxHPct / 2)).toFixed(2)) });
    } else if (posKey === 'bottom') {
      this.updateActiveOverlay({ yPct: Number(Math.max(6, Math.min(92, 94 - boxHPct)).toFixed(2)) });
    }
  }

  exitInlineEdit() {
    if (!this._editingOverlayId) return;
    this._editingOverlayId = null;
    this.renderStageOverlays();
    this.renderLayerList();
    this.syncOverlayInspector();
  }

  async loadBaseImageIntoCanvas(imageUrl) {
    this.baseImageLoaded = false;
    const ctx = this.stageCtx;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 1920, 1080);

    if (!imageUrl) {
      if (this.stageBgImg) this.stageBgImg.removeAttribute('src');
      return;
    }

    const bustUrl = `${imageUrl}${imageUrl.includes('?') ? '&' : '?'}v=${Date.now()}`;
    if (this.stageBgImg) {
      this.stageBgImg.src = bustUrl;
    }

    await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const iw = img.naturalWidth || 1920;
        const ih = img.naturalHeight || 1080;
        const scale = Math.min(1920 / iw, 1080 / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        const dx = (1920 - dw) / 2;
        const dy = (1080 - dh) / 2;
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, 1920, 1080);
        ctx.drawImage(img, dx, dy, dw, dh);
        this.baseImageLoaded = true;
        resolve();
      };
      img.onerror = () => resolve();
      img.src = bustUrl;
    });
  }

  sampleColorAtPercent(xPct, yPct) {
    const px = Math.max(0, Math.min(1919, Math.round((xPct / 100) * 1920)));
    const py = Math.max(0, Math.min(1079, Math.round((yPct / 100) * 1080)));
    try {
      const data = this.stageCtx.getImageData(px, py, 1, 1).data;
      const toHex = (v) => Number(v).toString(16).padStart(2, '0').toUpperCase();
      const hex = `#${toHex(data[0])}${toHex(data[1])}${toHex(data[2])}`;
      const luminance = 0.299 * data[0] + 0.587 * data[1] + 0.114 * data[2];
      return { hex, isLight: luminance > 145 };
    } catch {
      return { hex: '#0F172A', isLight: false };
    }
  }

  setEyedropperActive(active) {
    this.isEyedropperActive = Boolean(active);
    if (!this.isEyedropperActive && this.eyedropperBadge) {
      this.eyedropperBadge.style.display = 'none';
    }
    if (this.stageContainer) {
      this.stageContainer.classList.toggle('eyedropper-active', this.isEyedropperActive);
    }
    if (this.btnEyedropper) {
      this.btnEyedropper.classList.toggle('active', this.isEyedropperActive);
    }
  }

  extractSlidePaletteColors(maxColors = 6) {
    if (!this.baseImageLoaded) return [];
    const counts = new Map();
    try {
      const cols = 16;
      const rows = 9;
      for (let r = 1; r < rows; r++) {
        for (let c = 1; c < cols; c++) {
          const px = Math.round((c / cols) * 1919);
          const py = Math.round((r / rows) * 1079);
          const d = this.stageCtx.getImageData(px, py, 1, 1).data;
          // Cuantizar levemente para agrupar gradientes cercanos
          const qr = Math.min(255, Math.round(d[0] / 8) * 8);
          const qg = Math.min(255, Math.round(d[1] / 8) * 8);
          const qb = Math.min(255, Math.round(d[2] / 8) * 8);
          const toHex = (v) => v.toString(16).padStart(2, '0').toUpperCase();
          const hex = `#${toHex(qr)}${toHex(qg)}${toHex(qb)}`;
          counts.set(hex, (counts.get(hex) || 0) + 1);
        }
      }
      return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, maxColors)
        .map(([hex]) => hex);
    } catch {
      return [];
    }
  }

  renderSlidePalette() {
    if (!this.slidePaletteWrap || !this.slidePaletteRow) return;
    this.slidePaletteRow.innerHTML = '';
    const colors = this.extractSlidePaletteColors(6);
    if (!colors.length) {
      this.slidePaletteWrap.style.display = 'none';
      return;
    }

    this.slidePaletteWrap.style.display = 'flex';
    colors.forEach((hex) => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'editor-color-swatch';
      sw.style.background = hex;
      sw.title = `${hex} — Clic: usar como fondo/parche | Alt+Clic: color de letra`;
      sw.addEventListener('click', (e) => {
        if (e.altKey) {
          if (this.inputOverlayTextColor) this.inputOverlayTextColor.value = hex;
          this.updateActiveOverlay({ textColor: hex });
        } else {
          this.updateActiveOverlay({ bgColor: hex, bgMode: 'solid', bgOpacity: 100 });
        }
      });
      this.slidePaletteRow.appendChild(sw);
    });
  }

  pickColorFromStageEvent(e) {
    if (!this.stageContainer) return;
    const rect = this.stageContainer.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    const sampled = this.sampleColorAtPercent(xPct, yPct);

    let ov = this.getSelectedOverlay();
    if (!ov) {
      this.addOverlay({
        bgMode: 'solid',
        bgColor: sampled.hex,
        textColor: sampled.isLight ? '#0F172A' : '#FFFFFF'
      });
    } else {
      const patch = {
        bgMode: 'solid',
        bgOpacity: 100,
        bgColor: sampled.hex
      };
      if (sampled.isLight && (ov.textColor || '').toUpperCase() === '#FFFFFF') {
        patch.textColor = '#0F172A';
      } else if (!sampled.isLight && (ov.textColor || '').toUpperCase() === '#0F172A') {
        patch.textColor = '#FFFFFF';
      }
      this.updateActiveOverlay(patch);
    }

    this.setEyedropperActive(false);
  }

  getSelectedOverlay() {
    return this.overlays.find(o => o.id === this.selectedOverlayId) || null;
  }

  addOverlay(overrides = {}) {
    const idx = this.overlays.length;
    const isPatch = overrides.bgMode === 'solid';
    let autoBgColor = overrides.bgColor || '#0F172A';
    let autoTextColor = overrides.textColor || '#FFFFFF';

    if (isPatch && !overrides.bgColor) {
      const probe = this.sampleColorAtPercent(
        Number.isFinite(overrides.xPct) ? Math.max(1, overrides.xPct) : 50,
        Number.isFinite(overrides.yPct) ? Math.max(1, overrides.yPct) : 50
      );
      autoBgColor = probe.hex;
      autoTextColor = probe.isLight ? '#0F172A' : '#FFFFFF';
    }

    const lastOverlay = this.overlays[this.overlays.length - 1];
    const defaultY = lastOverlay ? Math.min(78, (Number(lastOverlay.yPct) || 34) + 20) : 34;

    const newOverlay = {
      id: `ov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: overrides.text ?? (isPatch ? 'Texto corregido' : 'Nuevo texto en pantalla'),
      xPct: Number.isFinite(overrides.xPct) ? overrides.xPct : 16,
      yPct: Number.isFinite(overrides.yPct) ? overrides.yPct : defaultY,
      wPct: Number.isFinite(overrides.wPct) ? overrides.wPct : 68,
      fontSize: overrides.fontSize || 52,
      fontFamily: overrides.fontFamily || 'sans',
      fontWeight: overrides.fontWeight || '700',
      fontStyle: overrides.fontStyle || 'normal',
      align: overrides.align || 'center',
      textColor: autoTextColor,
      shadow: overrides.shadow !== undefined ? overrides.shadow : !isPatch,
      bgMode: overrides.bgMode || 'transparent',
      bgColor: autoBgColor,
      bgOpacity: isPatch ? 100 : (overrides.bgMode === 'pill' ? 84 : 0),
      padding: Number.isFinite(overrides.padding) ? overrides.padding : 18,
      borderRadius: Number.isFinite(overrides.borderRadius) ? overrides.borderRadius : (isPatch ? 8 : 12)
    };

    this.overlays.push(newOverlay);
    this.selectedOverlayId = newOverlay.id;
    this.renderLayerList();
    this.renderStageOverlays();
    this.syncOverlayInspector();
    this.inputOverlayText?.focus();
    this.inputOverlayText?.select();
    return newOverlay;
  }

  updateActiveOverlay(patch = {}) {
    const ov = this.getSelectedOverlay();
    if (!ov) return;
    Object.assign(ov, patch);
    this.renderStageOverlays();
    this.renderLayerList();
    this.syncOverlayInspector();
  }

  convertPptxShapeToOverlay(shape) {
    if (!shape) return;
    const xPct = Number.isFinite(Number(shape.xPct)) ? Math.max(2, Math.min(85, Number(shape.xPct))) : 12;
    const yPct = Number.isFinite(Number(shape.yPct)) ? Math.max(2, Math.min(85, Number(shape.yPct))) : 25;
    const wPct = Number.isFinite(Number(shape.wPct)) ? Math.max(18, Math.min(94, Number(shape.wPct))) : 76;
    const sampleX = Math.max(0.5, xPct - 0.5);
    const sampleY = Math.max(0.5, yPct - 0.5);
    const probe = this.sampleColorAtPercent(sampleX, sampleY);

    return this.addOverlay({
      text: shape.text || '',
      xPct,
      yPct,
      wPct,
      fontSize: shape.isTitle ? 58 : 44,
      align: shape.isTitle ? 'center' : 'left',
      bgMode: 'solid',
      bgColor: probe.hex,
      textColor: shape.fontColor || (probe.isLight ? '#0F172A' : '#FFFFFF')
    });
  }

  duplicateSelectedOverlay() {
    const ov = this.getSelectedOverlay();
    if (!ov) return null;
    const copy = {
      ...ov,
      id: `ov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      xPct: Number(Math.min(88, (Number(ov.xPct) || 16) + 3).toFixed(2)),
      yPct: Number(Math.min(88, (Number(ov.yPct) || 34) + 5).toFixed(2))
    };
    this.overlays.push(copy);
    this.selectedOverlayId = copy.id;
    this.renderLayerList();
    this.renderStageOverlays();
    this.syncOverlayInspector();
    return copy;
  }

  bringSelectedToFront() {
    const idx = this.overlays.findIndex(o => o.id === this.selectedOverlayId);
    if (idx < 0 || idx === this.overlays.length - 1) return;
    const [moved] = this.overlays.splice(idx, 1);
    this.overlays.push(moved);
    this.renderLayerList();
    this.renderStageOverlays();
  }

  renderPptxShapesEditor() {
    if (!this.pptxShapesSection || !this.pptxShapesList) return;
    this.pptxShapesList.innerHTML = '';

    if (!this.pptShapes.length) {
      this.pptxShapesSection.style.display = 'none';
      return;
    }

    this.pptxShapesSection.style.display = 'flex';

    this.pptShapes.forEach((shape, idx) => {
      const card = document.createElement('div');
      card.className = 'editor-pptx-shape-card';

      const header = document.createElement('div');
      header.className = 'editor-pptx-shape-head';

      const label = document.createElement('span');
      label.className = 'editor-pptx-shape-label';
      label.textContent = shape.isTitle ? `Título PPT (#${shape.shapeIndex + 1})` : `${shape.name || `Texto #${shape.shapeIndex + 1}`}`;

      const btnCover = document.createElement('button');
      btnCover.type = 'button';
      btnCover.className = 'btn btn-xs btn-primary';
      btnCover.textContent = 'Editar en lienzo (Canva)';
      btnCover.title = 'Coloca un parche del color de fondo con este texto sobre la diapositiva para moverlo, cambiar color o tipografía';
      btnCover.addEventListener('click', () => {
        this.convertPptxShapeToOverlay(this.pptShapes[idx] || shape);
      });

      header.appendChild(label);
      header.appendChild(btnCover);

      const textarea = document.createElement('textarea');
      textarea.className = 'form-input editor-pptx-textarea';
      textarea.rows = Math.min(4, Math.max(2, (shape.text || '').split('\n').length));
      textarea.value = shape.text || '';
      textarea.addEventListener('input', () => {
        this.pptShapes[idx].text = textarea.value;
        // Sincronizar también título/texto del modo Fondo del Culto cuando el operador corrige la forma principal
        if (shape.isTitle && this.inputSlideTitle) {
          this.inputSlideTitle.value = textarea.value.replace(/\n+/g, ' ').trim();
        }
      });

      card.appendChild(header);
      card.appendChild(textarea);
      this.pptxShapesList.appendChild(card);
    });
  }

  renderLayerList() {
    if (!this.layerListContainer) return;
    this.layerListContainer.innerHTML = '';

    if (!this.overlays.length) {
      const empty = document.createElement('div');
      empty.className = 'editor-layers-empty';
      empty.textContent = 'Sin capas adicionales. Usa "+ Agregar Texto" o "+ Parche + Texto" para escribir o tapar errores sobre la imagen.';
      this.layerListContainer.appendChild(empty);
      return;
    }

    this.overlays.forEach((ov, idx) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `editor-layer-pill ${ov.id === this.selectedOverlayId ? 'active' : ''}`;
      const preview = (ov.text || 'Capa vacía').replace(/\s+/g, ' ').trim().slice(0, 26);
      chip.textContent = `${ov.bgMode === 'solid' ? 'Parche' : 'Texto'} ${idx + 1}: ${preview}`;
      chip.addEventListener('click', () => {
        this.selectedOverlayId = ov.id;
        this.renderLayerList();
        this.renderStageOverlays();
        this.syncOverlayInspector();
      });
      this.layerListContainer.appendChild(chip);
    });
  }

  syncOverlayInspector() {
    const ov = this.getSelectedOverlay();
    if (!ov) {
      if (this.overlayPropsCard) this.overlayPropsCard.style.display = 'none';
      if (this.overlayEmptyHint) this.overlayEmptyHint.style.display = 'block';
      return;
    }

    if (this.overlayPropsCard) this.overlayPropsCard.style.display = 'flex';
    if (this.overlayEmptyHint) this.overlayEmptyHint.style.display = 'none';

    if (this.inputOverlayText && this.inputOverlayText.value !== ov.text) {
      this.inputOverlayText.value = ov.text;
    }
    if (this.selectOverlayBgMode) this.selectOverlayBgMode.value = ov.bgMode || 'transparent';
    const bgHex = String(ov.bgColor || '#0F172A').toUpperCase();
    if (this.inputOverlayBgColor) this.inputOverlayBgColor.value = bgHex;
    if (this.labelBgHex) this.labelBgHex.textContent = bgHex;

    const bgOp = Number.isFinite(Number(ov.bgOpacity)) ? Number(ov.bgOpacity) : (ov.bgMode === 'solid' ? 100 : ov.bgMode === 'pill' ? 84 : 0);
    if (this.rangeBgOpacity) this.rangeBgOpacity.value = String(bgOp);
    if (this.labelBgOpacity) this.labelBgOpacity.textContent = `${bgOp}%`;

    const pad = Number.isFinite(Number(ov.padding)) ? Number(ov.padding) : 18;
    if (this.rangePadding) this.rangePadding.value = String(pad);
    if (this.labelPadding) this.labelPadding.textContent = `${pad}px`;

    const rad = Number.isFinite(Number(ov.borderRadius)) ? Number(ov.borderRadius) : 12;
    if (this.rangeRadius) this.rangeRadius.value = String(rad);
    if (this.labelRadius) this.labelRadius.textContent = `${rad}px`;

    if (this.inputOverlayFontFamily) this.inputOverlayFontFamily.value = ov.fontFamily || 'sans';
    if (this.inputOverlayFontSize) this.inputOverlayFontSize.value = String(ov.fontSize || 48);
    if (this.labelFontSizeVal) this.labelFontSizeVal.textContent = `${ov.fontSize || 48}px`;

    const txtHex = String(ov.textColor || '#FFFFFF').toUpperCase();
    if (this.inputOverlayTextColor) this.inputOverlayTextColor.value = txtHex;
    if (this.labelTextHex) this.labelTextHex.textContent = txtHex;
    this.swatchButtons.forEach((btn) => {
      btn.classList.toggle('active', String(btn.dataset.color || '').toUpperCase() === txtHex);
    });

    this.btnToggleBold?.classList.toggle('active', ov.fontWeight === '700');
    this.btnToggleItalic?.classList.toggle('active', ov.fontStyle === 'italic');
    this.btnToggleShadow?.classList.toggle('active', ov.shadow !== false);
    this.alignButtons.forEach(btn => {
      btn.classList.toggle('active', (btn.dataset.align || 'center') === (ov.align || 'center'));
    });

    if (this.inputPosX && document.activeElement !== this.inputPosX) {
      this.inputPosX.value = String(Number(ov.xPct ?? 16).toFixed(1));
    }
    if (this.inputPosY && document.activeElement !== this.inputPosY) {
      this.inputPosY.value = String(Number(ov.yPct ?? 34).toFixed(1));
    }
    if (this.inputWidth && document.activeElement !== this.inputWidth) {
      this.inputWidth.value = String(Number(ov.wPct ?? 68).toFixed(1));
    }
  }

  static getCssFontFamily(key) {
    if (key === 'serif') return "Georgia, 'Times New Roman', serif";
    if (key === 'impact') return "'Arial Black', Impact, 'Segoe UI', sans-serif";
    return "'Segoe UI', Roboto, -apple-system, BlinkMacSystemFont, sans-serif";
  }

  static hexToRgba(hex, opacityPct = 100) {
    const clean = String(hex || '#000000').replace('#', '');
    if (clean.length !== 6) return `rgba(0,0,0,${Math.max(0, Math.min(1, opacityPct / 100))})`;
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    const alpha = Math.max(0, Math.min(1, opacityPct / 100));
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  renderStageOverlays() {
    if (!this.stageOverlaysLayer || !this.stageContainer) return;
    this.stageOverlaysLayer.innerHTML = '';

    const stageWidth = this.stageContainer.clientWidth || 720;
    const scale = stageWidth / 1920;

    this.overlays.forEach((ov) => {
      const isEditingThis = this._editingOverlayId === ov.id;
      const box = document.createElement('div');
      box.className = `editor-stage-overlay ${ov.id === this.selectedOverlayId ? 'selected' : ''} ${isEditingThis ? 'editing' : ''}`.trim();
      box.dataset.overlayId = ov.id;
      box.style.left = `${ov.xPct}%`;
      box.style.top = `${ov.yPct}%`;
      box.style.width = `${ov.wPct}%`;
      box.style.padding = `${(ov.padding || 18) * scale}px`;
      box.style.borderRadius = `${(ov.borderRadius || 12) * scale}px`;
      box.style.fontFamily = PreachingSlideEditorModal.getCssFontFamily(ov.fontFamily);
      box.style.fontSize = `${Math.max(8, (ov.fontSize || 48) * scale)}px`;
      box.style.fontWeight = ov.fontWeight || '700';
      box.style.fontStyle = ov.fontStyle || 'normal';
      box.style.textAlign = ov.align || 'center';
      box.style.color = ov.textColor || '#FFFFFF';
      box.style.lineHeight = '1.24';
      box.style.textShadow = ov.shadow !== false
        ? `0 ${Math.max(1, 3 * scale)}px ${Math.max(2, 10 * scale)}px rgba(0,0,0,0.85)`
        : 'none';

      if (ov.bgMode === 'solid' || ov.bgMode === 'pill') {
        const op = Number.isFinite(Number(ov.bgOpacity)) ? Number(ov.bgOpacity) : (ov.bgMode === 'solid' ? 100 : 84);
        box.style.backgroundColor = PreachingSlideEditorModal.hexToRgba(ov.bgColor || '#0F172A', op);
      } else {
        box.style.backgroundColor = 'transparent';
      }

      const content = document.createElement('div');
      content.className = 'editor-stage-overlay-text';
      content.textContent = ov.text || '';
      if (isEditingThis) {
        content.contentEditable = 'true';
        content.spellcheck = false;
      }
      box.appendChild(content);

      const handles = [
        { cls: 'editor-handle-nw', mode: 'nw', title: 'Escalar texto y cuadro' },
        { cls: 'editor-handle-ne', mode: 'ne', title: 'Escalar texto y cuadro' },
        { cls: 'editor-handle-sw', mode: 'sw', title: 'Escalar texto y cuadro' },
        { cls: 'editor-handle-se', mode: 'se', title: 'Escalar texto y cuadro' },
        { cls: 'editor-handle-w', mode: 'w', title: 'Ajustar ancho izquierdo' },
        { cls: 'editor-handle-e', mode: 'e', title: 'Ajustar ancho derecho' }
      ];
      handles.forEach((h) => {
        const handleEl = document.createElement('div');
        handleEl.className = `editor-handle ${h.cls}`;
        handleEl.dataset.resizeMode = h.mode;
        handleEl.title = h.title;
        box.appendChild(handleEl);
      });

      if (isEditingThis) {
        content.addEventListener('input', () => {
          const rawText = content.innerText.replace(/\r/g, '');
          ov.text = rawText;
          if (this.inputOverlayText && this.inputOverlayText.value !== rawText) {
            this.inputOverlayText.value = rawText;
          }
          this.renderLayerList();
        });
        content.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            this.exitInlineEdit();
            return;
          }
          e.stopPropagation();
        });
        content.addEventListener('pointerdown', (e) => e.stopPropagation());
      }

      box.addEventListener('pointerdown', (e) => {
        if (this.isEyedropperActive) return;
        e.stopPropagation();

        if (this._editingOverlayId === ov.id) {
          return;
        }
        if (this._editingOverlayId && this._editingOverlayId !== ov.id) {
          this._editingOverlayId = null;
        }

        const handleMode = e.target?.dataset?.resizeMode || null;
        this.selectedOverlayId = ov.id;
        this.renderLayerList();
        this.syncOverlayInspector();
        Array.from(this.stageOverlaysLayer.children).forEach((el) => {
          el.classList.toggle('selected', el.dataset.overlayId === ov.id);
          el.classList.remove('editing');
        });

        this._dragState = {
          mode: handleMode || 'move',
          overlayId: ov.id,
          boxEl: box,
          startX: e.clientX,
          startY: e.clientY,
          moved: false,
          origXPct: ov.xPct,
          origYPct: ov.yPct,
          origWPct: ov.wPct,
          origFontSize: ov.fontSize || 48
        };
      });

      box.addEventListener('dblclick', (e) => {
        if (this.isEyedropperActive) return;
        e.stopPropagation();
        this._dragState = null;
        this.selectedOverlayId = ov.id;
        this._editingOverlayId = ov.id;
        this.syncOverlayInspector();
        this.renderStageOverlays();
        const editable = this.stageOverlaysLayer.querySelector(`[data-overlay-id="${ov.id}"] .editor-stage-overlay-text`);
        if (editable) {
          editable.focus();
          try {
            const range = document.createRange();
            range.selectNodeContents(editable);
            range.collapse(false);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
          } catch {}
        }
      });

      this.stageOverlaysLayer.appendChild(box);
    });
  }

  handlePointerMove(e) {
    if (!this._dragState || !this.stageContainer) return;
    const rect = this.stageContainer.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const st = this._dragState;
    const ov = this.overlays.find(o => o.id === st.overlayId);
    if (!ov || !st.boxEl) return;

    const dxPx = e.clientX - st.startX;
    const dyPx = e.clientY - st.startY;
    if (Math.abs(dxPx) > 2 || Math.abs(dyPx) > 2) {
      st.moved = true;
    }

    const dxPct = (dxPx / rect.width) * 100;
    const dyPct = (dyPx / rect.height) * 100;
    const scale = rect.width / 1920;

    if (st.mode === 'move') {
      let nextX = Math.max(0, Math.min(96 - Math.min(40, ov.wPct), st.origXPct + dxPct));
      let nextY = Math.max(0, Math.min(95, st.origYPct + dyPct));

      // Guías magnéticas de centrado horizontal y vertical estilo Canva (±1.2%)
      const boxRect = st.boxEl.getBoundingClientRect();
      const boxHPct = (boxRect.height / rect.height) * 100;
      const centerX = nextX + ov.wPct / 2;
      const centerY = nextY + boxHPct / 2;

      if (Math.abs(centerX - 50) <= 1.2) {
        nextX = Math.max(0, 50 - ov.wPct / 2);
        if (this.guideVertical) this.guideVertical.style.display = 'block';
      } else if (this.guideVertical) {
        this.guideVertical.style.display = 'none';
      }

      if (Math.abs(centerY - 50) <= 1.2) {
        nextY = Math.max(0, 50 - boxHPct / 2);
        if (this.guideHorizontal) this.guideHorizontal.style.display = 'block';
      } else if (this.guideHorizontal) {
        this.guideHorizontal.style.display = 'none';
      }

      ov.xPct = Number(nextX.toFixed(2));
      ov.yPct = Number(nextY.toFixed(2));
      st.boxEl.style.left = `${ov.xPct}%`;
      st.boxEl.style.top = `${ov.yPct}%`;
    } else if (st.mode === 'e') {
      ov.wPct = Number(Math.max(10, Math.min(100 - ov.xPct, st.origWPct + dxPct)).toFixed(2));
      st.boxEl.style.width = `${ov.wPct}%`;
    } else if (st.mode === 'w') {
      const rightEdge = st.origXPct + st.origWPct;
      const nextX = Math.max(0, Math.min(rightEdge - 10, st.origXPct + dxPct));
      ov.xPct = Number(nextX.toFixed(2));
      ov.wPct = Number((rightEdge - nextX).toFixed(2));
      st.boxEl.style.left = `${ov.xPct}%`;
      st.boxEl.style.width = `${ov.wPct}%`;
    } else {
      // Esquinas: escalar ancho y tamaño de letra proporcionalmente como Canva
      let nextW = st.origWPct;
      let nextX = st.origXPct;
      if (st.mode === 'se' || st.mode === 'ne') {
        nextW = Math.max(12, Math.min(100 - st.origXPct, st.origWPct + dxPct));
      } else {
        const rightEdge = st.origXPct + st.origWPct;
        nextX = Math.max(0, Math.min(rightEdge - 12, st.origXPct + dxPct));
        nextW = rightEdge - nextX;
      }
      const ratio = nextW / Math.max(10, st.origWPct);
      const scaledFont = Math.round(Math.max(18, Math.min(160, st.origFontSize * ratio)));
      ov.xPct = Number(nextX.toFixed(2));
      ov.wPct = Number(nextW.toFixed(2));
      ov.fontSize = scaledFont;

      st.boxEl.style.left = `${ov.xPct}%`;
      st.boxEl.style.width = `${ov.wPct}%`;
      st.boxEl.style.fontSize = `${Math.max(8, scaledFont * scale)}px`;
      if (this.inputOverlayFontSize) this.inputOverlayFontSize.value = String(Math.min(130, Math.max(22, scaledFont)));
      if (this.labelFontSizeVal) this.labelFontSizeVal.textContent = `${scaledFont}px`;
    }

    if (this.inputPosX) this.inputPosX.value = String(Number(ov.xPct).toFixed(1));
    if (this.inputPosY) this.inputPosY.value = String(Number(ov.yPct).toFixed(1));
    if (this.inputWidth) this.inputWidth.value = String(Number(ov.wPct).toFixed(1));
  }

  handlePointerUp() {
    if (this._dragState?.moved) {
      this._suppressNextStageClick = true;
      this.renderLayerList();
      this.syncOverlayInspector();
    }
    this._dragState = null;
    this.hideSnapGuides();
  }

  wrapTextLines(ctx, text, maxWidth) {
    const rawParagraphs = String(text ?? '').split(/\r?\n/);
    const result = [];

    for (const para of rawParagraphs) {
      if (!para) {
        result.push('');
        continue;
      }
      const words = para.split(' ');
      let current = '';
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
          current = candidate;
        } else if (current) {
          result.push(current);
          current = word;
        } else {
          // Palabra más ancha que la caja: cortar caracteres sin desbordar
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              result.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
      result.push(current);
    }

    return result.length ? result : [''];
  }

  renderCompositePngBase64() {
    const outCanvas = document.createElement('canvas');
    outCanvas.width = 1920;
    outCanvas.height = 1080;
    const ctx = outCanvas.getContext('2d');

    // Copiar fondo base 1920x1080
    ctx.drawImage(this.stageCanvas, 0, 0, 1920, 1080);

    for (const ov of this.overlays) {
      const boxX = (ov.xPct / 100) * 1920;
      const boxY = (ov.yPct / 100) * 1080;
      const boxW = Math.max(80, (ov.wPct / 100) * 1920);
      const pad = Number(ov.padding ?? 18);
      const fontSize = Number(ov.fontSize || 48);
      const lineHeight = fontSize * 1.24;
      const fontSpec = `${ov.fontStyle === 'italic' ? 'italic ' : ''}${ov.fontWeight === '700' ? '700 ' : '500 '}${fontSize}px ${PreachingSlideEditorModal.getCssFontFamily(ov.fontFamily)}`;

      ctx.save();
      ctx.font = fontSpec;
      const innerMaxW = Math.max(40, boxW - pad * 2);
      const lines = this.wrapTextLines(ctx, ov.text || '', innerMaxW);
      const boxH = lines.length * lineHeight + pad * 2;
      const radius = Number(ov.borderRadius ?? 12);

      if (ov.bgMode === 'solid' || ov.bgMode === 'pill') {
        const op = Number.isFinite(Number(ov.bgOpacity)) ? Number(ov.bgOpacity) : (ov.bgMode === 'solid' ? 100 : 84);
        ctx.fillStyle = PreachingSlideEditorModal.hexToRgba(ov.bgColor || '#0F172A', op);
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(boxX, boxY, boxW, boxH, radius);
        } else {
          ctx.rect(boxX, boxY, boxW, boxH);
        }
        ctx.fill();
      }

      ctx.font = fontSpec;
      ctx.fillStyle = ov.textColor || '#FFFFFF';
      ctx.textBaseline = 'top';
      ctx.textAlign = ov.align || 'center';

      if (ov.shadow !== false) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 3;
      }

      const drawX = ov.align === 'left'
        ? boxX + pad
        : ov.align === 'right'
          ? boxX + boxW - pad
          : boxX + boxW / 2;

      lines.forEach((line, i) => {
        ctx.fillText(line, drawX, boxY + pad + i * lineHeight);
      });

      ctx.restore();
    }

    return outCanvas.toDataURL('image/png');
  }

  async save() {
    if (this.isSaving || !this.preaching || !window.bibleAPI?.preaching?.updateSlide) return;
    this.isSaving = true;
    if (this.btnSave) {
      this.btnSave.disabled = true;
      this.btnSave.textContent = 'Guardando...';
    }

    try {
      const pptChanged = this.pptShapes.some((s, idx) => (s.text || '') !== (this.initialPptShapeTexts[idx] || ''));
      const compositePngBase64 = this.overlays.length > 0 ? this.renderCompositePngBase64() : null;

      const result = await window.bibleAPI.preaching.updateSlide({
        preachingId: this.preaching.id,
        slideIndex: this.slideIndex,
        slideTitle: this.inputSlideTitle ? this.inputSlideTitle.value.trim() : this.slide.slide_title,
        slideText: this.inputSlideText ? this.inputSlideText.value : this.slide.slide_text,
        notes: this.inputSlideNotes ? this.inputSlideNotes.value : this.slide.notes,
        overlays: this.overlays,
        pptShapes: this.pptShapes,
        patchPptx: pptChanged,
        compositePngBase64
      });

      this.close();
      this.onSaved(result);
    } catch (err) {
      console.error('[SlideEditor] Error al guardar cambios de diapositiva:', err);
      alert(`No se pudo guardar la diapositiva: ${err.message}`);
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
}

