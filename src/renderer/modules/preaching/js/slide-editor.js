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

    // Controles de capas sobre imagen
    this.btnAddText = document.getElementById('btnEditorAddText');
    this.btnAddPatch = document.getElementById('btnEditorAddPatch');
    this.layerListContainer = document.getElementById('editorLayersList');
    this.overlayPropsCard = document.getElementById('editorOverlayPropsCard');
    this.overlayEmptyHint = document.getElementById('editorOverlayEmptyHint');

    this.inputOverlayText = document.getElementById('inputOverlayText');
    this.selectOverlayBgMode = document.getElementById('selectOverlayBgMode');
    this.inputOverlayBgColor = document.getElementById('inputOverlayBgColor');
    this.btnEyedropper = document.getElementById('btnEditorEyedropper');
    this.inputOverlayFontFamily = document.getElementById('selectOverlayFontFamily');
    this.inputOverlayFontSize = document.getElementById('rangeOverlayFontSize');
    this.labelFontSizeVal = document.getElementById('labelEditorFontSize');
    this.inputOverlayTextColor = document.getElementById('inputOverlayTextColor');
    this.btnToggleBold = document.getElementById('btnEditorBold');
    this.btnToggleItalic = document.getElementById('btnEditorItalic');
    this.btnToggleShadow = document.getElementById('btnEditorShadow');
    this.btnDeleteOverlay = document.getElementById('btnEditorDeleteOverlay');
    this.alignButtons = Array.from(document.querySelectorAll('.editor-align-btn'));
    this.swatchButtons = Array.from(document.querySelectorAll('.editor-color-swatch'));

    // Sección PPTX y metadatos / notas
    this.pptxShapesSection = document.getElementById('editorPptxShapesSection');
    this.pptxShapesList = document.getElementById('editorPptxShapesList');
    this.inputSlideTitle = document.getElementById('inputEditorSlideTitle');
    this.inputSlideText = document.getElementById('inputEditorSlideText');
    this.inputSlideNotes = document.getElementById('inputEditorSlideNotes');

    this._dragState = null;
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
        if (this.isEyedropperActive) {
          this.setEyedropperActive(false);
        } else {
          this.close();
        }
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

    this.stageContainer?.addEventListener('click', (e) => {
      if (this.isEyedropperActive) {
        this.pickColorFromStageEvent(e);
        return;
      }
      if (e.target === this.stageContainer || e.target === this.stageBgImg || e.target === this.stageOverlaysLayer) {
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

    this.inputOverlayBgColor?.addEventListener('input', () => {
      const ov = this.getSelectedOverlay();
      const patch = { bgColor: this.inputOverlayBgColor.value };
      if (ov && ov.bgMode === 'transparent') {
        patch.bgMode = 'solid';
        patch.bgOpacity = 100;
      }
      this.updateActiveOverlay(patch);
    });

    this.inputOverlayFontFamily?.addEventListener('change', () => {
      this.updateActiveOverlay({ fontFamily: this.inputOverlayFontFamily.value });
    });

    this.inputOverlayFontSize?.addEventListener('input', () => {
      const size = Number(this.inputOverlayFontSize.value) || 48;
      if (this.labelFontSizeVal) this.labelFontSizeVal.textContent = `${size}px`;
      this.updateActiveOverlay({ fontSize: size });
    });

    this.inputOverlayTextColor?.addEventListener('input', () => {
      this.updateActiveOverlay({ textColor: this.inputOverlayTextColor.value });
    });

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
    this.renderStageOverlays();
  }

  close() {
    if (!this.modalEl) return;
    this._dragState = null;
    this.setEyedropperActive(false);
    this.modalEl.style.display = 'none';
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
    if (this.stageContainer) {
      this.stageContainer.classList.toggle('eyedropper-active', this.isEyedropperActive);
    }
    if (this.btnEyedropper) {
      this.btnEyedropper.classList.toggle('active', this.isEyedropperActive);
    }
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
      btnCover.className = 'btn btn-xs btn-secondary';
      btnCover.textContent = 'Parchear en imagen';
      btnCover.title = 'Coloca un parche del color de fondo con este texto sobre la diapositiva';
      btnCover.addEventListener('click', () => {
        const xPct = Number.isFinite(Number(shape.xPct)) ? Math.max(2, Math.min(85, Number(shape.xPct))) : 12;
        const yPct = Number.isFinite(Number(shape.yPct)) ? Math.max(2, Math.min(85, Number(shape.yPct))) : 25;
        const wPct = Number.isFinite(Number(shape.wPct)) ? Math.max(18, Math.min(94, Number(shape.wPct))) : 76;
        const sampleX = Math.max(0.5, xPct - 0.5);
        const sampleY = Math.max(0.5, yPct - 0.5);
        const probe = this.sampleColorAtPercent(sampleX, sampleY);

        this.addOverlay({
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
    if (this.inputOverlayBgColor) this.inputOverlayBgColor.value = ov.bgColor || '#0F172A';
    if (this.inputOverlayFontFamily) this.inputOverlayFontFamily.value = ov.fontFamily || 'sans';
    if (this.inputOverlayFontSize) this.inputOverlayFontSize.value = String(ov.fontSize || 48);
    if (this.labelFontSizeVal) this.labelFontSizeVal.textContent = `${ov.fontSize || 48}px`;
    if (this.inputOverlayTextColor) this.inputOverlayTextColor.value = ov.textColor || '#FFFFFF';

    this.btnToggleBold?.classList.toggle('active', ov.fontWeight === '700');
    this.btnToggleItalic?.classList.toggle('active', ov.fontStyle === 'italic');
    this.btnToggleShadow?.classList.toggle('active', ov.shadow !== false);
    this.alignButtons.forEach(btn => {
      btn.classList.toggle('active', (btn.dataset.align || 'center') === (ov.align || 'center'));
    });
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
      const box = document.createElement('div');
      box.className = `editor-stage-overlay ${ov.id === this.selectedOverlayId ? 'selected' : ''}`;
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
      box.appendChild(content);

      const resizeHandle = document.createElement('div');
      resizeHandle.className = 'editor-overlay-resize-handle';
      resizeHandle.title = 'Arrastra para ajustar ancho';
      box.appendChild(resizeHandle);

      box.addEventListener('pointerdown', (e) => {
        if (this.isEyedropperActive) return;
        e.stopPropagation();
        this.selectedOverlayId = ov.id;
        this.renderLayerList();
        this.syncOverlayInspector();
        Array.from(this.stageOverlaysLayer.children).forEach((el) => {
          el.classList.toggle('selected', el.dataset.overlayId === ov.id);
        });

        const mode = e.target === resizeHandle ? 'resize' : 'move';
        this._dragState = {
          mode,
          overlayId: ov.id,
          startX: e.clientX,
          startY: e.clientY,
          origXPct: ov.xPct,
          origYPct: ov.yPct,
          origWPct: ov.wPct
        };
      });

      box.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        this.selectedOverlayId = ov.id;
        this.syncOverlayInspector();
        this.inputOverlayText?.focus();
      });

      this.stageOverlaysLayer.appendChild(box);
    });
  }

  handlePointerMove(e) {
    if (!this._dragState || !this.stageContainer) return;
    const rect = this.stageContainer.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const ov = this.overlays.find(o => o.id === this._dragState.overlayId);
    if (!ov) return;

    const dxPct = ((e.clientX - this._dragState.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - this._dragState.startY) / rect.height) * 100;

    if (this._dragState.mode === 'move') {
      ov.xPct = Number(Math.max(0, Math.min(95, this._dragState.origXPct + dxPct)).toFixed(2));
      ov.yPct = Number(Math.max(0, Math.min(95, this._dragState.origYPct + dyPct)).toFixed(2));
    } else {
      ov.wPct = Number(Math.max(10, Math.min(100 - ov.xPct, this._dragState.origWPct + dxPct)).toFixed(2));
    }

    this.renderStageOverlays();
  }

  handlePointerUp() {
    this._dragState = null;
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

