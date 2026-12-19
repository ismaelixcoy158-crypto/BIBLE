import { ProjectionToolbarController } from '../../../shared/js/projection-toolbar.js';
import { PreachingSlideEditorModal } from './slide-editor.js';

/**
 * BIBLE — PreachingController
 * Controlador para la proyección de sermones, navegación de diapositivas y alternancia con Biblia.
 * Soporta fidelidad gráfica al 100% de la presentación original y modo alternativo con fondo del culto.
 */
export class PreachingController {
  constructor() {
    this.presentations = [];
    this.currentPreaching = null;
    this.activeSlideIndex = 0;
    this.projectedSlideIndex = null;
    this.isProjecting = false;
    this.currentRenderMode = 'original'; // 'original' | 'church_bg'
    this.slideTransition = this.readSavedTransition();

    // Elementos DOM principales
    this.listContainer = document.getElementById('presentationsListContainer');
    this.slidesContainer = document.getElementById('deckSlidesContainer');
    this.titleHeading = document.getElementById('currentPreachingTitle');
    this.metaLabel = document.getElementById('currentPreachingMeta');
    this.slideIndicator = document.getElementById('slideIndicatorBadge');
    this.preachingCountHeader = document.getElementById('preachingCountHeader');

    // Buscador de sermones
    this.inputSearch = document.getElementById('inputPreachingSearch');
    this.btnClearSearch = document.getElementById('btnClearPreachingSearch');

    // Botones de navegación y acción
    this.btnPrev = document.getElementById('btnPrevSlide');
    this.btnNext = document.getElementById('btnNextSlide');
    this.btnProject = document.getElementById('btnProjectSlideDirect');
    this.btnEditSlide = document.getElementById('btnEditSlide');
    this.btnDuplicateSlide = document.getElementById('btnDuplicateSlide');
    this.btnResume = document.getElementById('btnResumePreaching');
    this.btnImport = document.getElementById('btnImportPresentation');
    this.btnDelete = document.getElementById('btnDeletePreaching');
    this.btnSwitchBible = document.getElementById('btnSwitchToBible');

    // Selector de modo de fondo (Original vs Fondo del Culto) y animación entre diapositivas
    this.btnModeOriginal = document.getElementById('btnModeOriginal');
    this.btnModeChurchBg = document.getElementById('btnModeChurchBg');
    this.selectTransition = document.getElementById('selectPreachingTransition');

    // Elementos de la Barra Inferior Estandarizada
    this.liveStatusBadge = document.getElementById('liveStatusBadgePreaching');
    this.liveStatusRef = document.getElementById('liveStatusPreachingRef');
    this.btnBottomPrev = document.getElementById('btnBottomPrevPreaching');
    this.btnBottomNext = document.getElementById('btnBottomNextPreaching');
    this.btnBottomProject = document.getElementById('btnBottomProjectPreaching');

    // Modal LibreOffice
    this.libreOfficeModal = document.getElementById('libreOfficeModal');
    this.libreOfficeModalBackdrop = document.getElementById('libreOfficeModalBackdrop');
    this.btnCloseLibreOffice = document.getElementById('btnCloseLibreOfficeModal');
    this.btnCancelLibreOffice = document.getElementById('btnCancelLibreOfficeModal');
    this.btnDownloadLibreOffice = document.getElementById('btnDownloadLibreOffice');

    this.slideEditorModal = new PreachingSlideEditorModal({
      onSaved: (result) => this.handleSlideEdited(result),
      onExternalSync: (updated) => this.handlePresentationSynced(updated),
      onSlideDuplicated: (result) => this.handleSlideDuplicated(result),
      onSlideActivated: (idx) => {
        this.selectSlide(idx);
      }
    });

    this.init();
  }

  async init() {
    this.bindEvents();

    // Inicializar componente reutilizable de Barra de Emisión y Fondo (POO)
    this.toolbar = new ProjectionToolbarController({
      container: document.querySelector('.preaching-bottom-bar'),
      module: 'preaching',
      onPrev: () => this.prev(),
      onNext: () => this.next(),
      onProject: () => this.projectCurrentSlide(),
      onUppercaseChange: async () => {
        if (this.isProjecting) {
          await this.projectCurrentSlide();
        }
      },
      onBackgroundChange: async () => {
        if (this.isProjecting) {
          await this.projectCurrentSlide();
        }
      },
      onTextColorChange: async () => {
        if (this.isProjecting) {
          await this.projectCurrentSlide();
        }
      },
      onTransitionChange: (transition) => {
        this.slideTransition = transition || 'fade';
        this.previewTransitionInGrid(this.slideTransition);
      }
    });
    await this.toolbar.init();
    this.bgPicker = this.toolbar.bgPicker;
    this.slideTransition = this.toolbar?.slideTransition || this.slideTransition || 'fade';

    await Promise.all([
      this.loadSavedTransition(),
      this.loadPresentations()
    ]);
  }

  readSavedTransition() {
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
        const saved = localStorage.getItem('preaching_slide_transition');
        if (saved) return saved;
      }
    } catch {}
    return 'fade';
  }

  async loadSavedTransition() {
    let chosen = this.readSavedTransition();
    try {
      if (typeof window.bibleAPI?.preaching?.getTransition === 'function') {
        const ipcVal = await window.bibleAPI.preaching.getTransition();
        if (ipcVal) chosen = ipcVal;
      }
    } catch (err) {
      console.warn('[PreachingController] No se pudo consultar transición guardada:', err);
    }
    this.slideTransition = chosen || 'fade';
    if (this.selectTransition) {
      this.selectTransition.value = this.slideTransition;
    }
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
        localStorage.setItem('preaching_slide_transition', this.slideTransition);
      }
    } catch {}
    return this.slideTransition;
  }

  previewTransitionInGrid(transition) {
    const activeCard = this.slidesContainer?.querySelector?.('.deck-slide-card.active');
    if (!activeCard || !activeCard.classList) return;
    const classes = [
      'preview-anim-fade', 'preview-anim-slide', 'preview-anim-zoom',
      'preview-anim-push-up', 'preview-anim-wipe', 'preview-anim-blur', 'preview-anim-flip'
    ];
    activeCard.classList.remove(...classes);
    if (!transition || transition === 'none') return;
    void activeCard.offsetWidth;
    activeCard.classList.add(`preview-anim-${transition}`);
  }

  async updateSlideTransition(newTransition) {
    let normalized = String(newTransition || 'fade').trim() || 'fade';
    try {
      if (typeof window.bibleAPI?.preaching?.setTransition === 'function') {
        normalized = await window.bibleAPI.preaching.setTransition(normalized);
      }
    } catch (err) {
      console.warn('[PreachingController] Error guardando animación:', err);
    }
    this.slideTransition = normalized || 'fade';
    if (this.selectTransition) {
      this.selectTransition.value = this.slideTransition;
    }
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
        localStorage.setItem('preaching_slide_transition', this.slideTransition);
      }
    } catch {}
    this.previewTransitionInGrid(this.slideTransition);
    return this.slideTransition;
  }

  async loadPresentations() {
    try {
      this.presentations = await window.bibleAPI.preaching.getAll();
      this.renderList();
      if (this.presentations.length > 0) {
        // Seleccionar la primera presentación y restaurar su última diapositiva memorizada
        const defaultPres = this.presentations[0];
        await this.selectPresentation(defaultPres.id, defaultPres.last_slide_index || 0);
      }
    } catch (err) {
      console.error('[PreachingController] Error al cargar presentaciones:', err);
    }
  }

  renderList(filteredItems = null) {
    const items = filteredItems || this.presentations;
    this.listContainer.innerHTML = '';

    if (this.preachingCountHeader) {
      this.preachingCountHeader.textContent = `Biblioteca de Sermones (${this.presentations.length})`;
    }

    if (!items.length) {
      this.listContainer.innerHTML = `
        <div style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
          <svg class="icon" style="width: 32px; height: 32px; margin-bottom: 8px; opacity: 0.5;" viewBox="0 0 24 24"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5z"/><path d="M6 6h10M6 10h10"/></svg>
          <div style="font-weight: 600; color: var(--text-primary);">No hay sermones disponibles</div>
          <div style="margin-top: 6px; font-size: 11px;">Haz clic en <strong>"Importar Presentación"</strong> para cargar un archivo PDF o PowerPoint con todas sus diapositivas e imágenes.</div>
        </div>
      `;
      return;
    }

    items.forEach(p => {
      const card = document.createElement('div');
      card.className = `presentation-item-card ${this.currentPreaching && this.currentPreaching.id === p.id ? 'active' : ''}`;
      card.dataset.id = p.id;
      
      const speakerInfo = p.preacher ? `<span style="color: var(--text-secondary); font-size: 10.5px; font-weight: 600;">• ${p.preacher}</span>` : '';
      const bibleInfo = p.bible_passage ? `<span style="color: var(--accent-primary); font-size: 10.5px; font-weight: 700;">(${p.bible_passage})</span>` : '';

      card.innerHTML = `
        <div class="presentation-card-header">
          <span class="presentation-card-title">${p.title}</span>
          <span class="format-badge ${p.file_type}">${p.file_type.toUpperCase()}</span>
        </div>
        <div style="font-size: 11px; color: var(--text-secondary); margin-top: 3px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
          <span>${p.slide_count} diapositivas</span>
          ${speakerInfo}
          ${bibleInfo}
        </div>
      `;

      card.addEventListener('click', () => this.selectPresentation(p.id, p.last_slide_index || 0));
      this.listContainer.appendChild(card);
    });
  }

  filterPresentations(queryText) {
    const q = (queryText || '').toLowerCase().trim();
    if (this.btnClearSearch) {
      this.btnClearSearch.style.display = q ? 'block' : 'none';
    }

    if (!q) {
      this.renderList();
      return;
    }

    const filtered = this.presentations.filter(p => {
      const title = (p.title || '').toLowerCase();
      const preacher = (p.preacher || '').toLowerCase();
      const bible = (p.bible_passage || '').toLowerCase();
      return title.includes(q) || preacher.includes(q) || bible.includes(q);
    });

    this.renderList(filtered);
  }

  async selectPresentation(id, targetSlideIndex = 0) {
    try {
      const detailed = await window.bibleAPI.preaching.getById(id);
      if (!detailed) return;

      this.currentPreaching = detailed;
      this.activeSlideIndex = Math.min(targetSlideIndex, Math.max(detailed.slides.length - 1, 0));
      this.currentRenderMode = detailed.render_mode || 'original';
      this.updateRenderModeButtons();

      // Actualizar tarjeta activa en lista
      const cards = this.listContainer.querySelectorAll('.presentation-item-card');
      cards.forEach(c => {
        if (parseInt(c.dataset.id, 10) === id) c.classList.add('active');
        else c.classList.remove('active');
      });

      this.titleHeading.textContent = detailed.title;
      const speakerTxt = detailed.preacher ? ` • Predicador: ${detailed.preacher}` : '';
      const bibleTxt = detailed.bible_passage ? ` • Pasaje: ${detailed.bible_passage}` : '';
      this.metaLabel.textContent = `${detailed.slide_count} Diapositivas (${detailed.file_type.toUpperCase()})${speakerTxt}${bibleTxt}`;

      this.renderSlides(detailed.slides || []);
      this.updateIndicator();
    } catch (err) {
      console.error('[PreachingController] Error al seleccionar presentación:', err);
    }
  }

  updateRenderModeButtons() {
    if (this.btnModeOriginal && this.btnModeChurchBg) {
      const isOriginal = this.currentRenderMode === 'original';
      this.btnModeOriginal.classList.toggle('active', isOriginal);
      this.btnModeChurchBg.classList.toggle('active', !isOriginal);
    }
  }

  async switchRenderMode(newMode) {
    if (!this.currentPreaching) return;
    this.currentRenderMode = newMode;
    this.updateRenderModeButtons();

    await window.bibleAPI.preaching.updateRenderMode(this.currentPreaching.id, newMode);

    if (this.isProjecting) {
      await this.projectCurrentSlide();
    }
  }

  renderSlides(slides) {
    this.slidesContainer.innerHTML = '';
    if (!slides.length) {
      this.slidesContainer.innerHTML = `
        <div style="padding: 24px; color: var(--text-muted); text-align: center;">
          Esta presentación no contiene diapositivas procesables.
        </div>
      `;
      return;
    }

    slides.forEach((slide, index) => {
      const card = document.createElement('div');
      card.className = `deck-slide-card ${index === this.activeSlideIndex ? 'active' : ''}`;
      card.dataset.slideIndex = index;

      const slideTitle = slide.slide_title || slide.title || `Diapositiva ${index + 1}`;
      const slideSnippet = slide.slide_text || slide.text || slide.notes || '';
      const escAttr = (val) => String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const editedBadgeHtml = slide.isEdited
        ? '<span class="slide-edited-badge" title="Diapositiva editada en vivo">Editada</span>'
        : '';
      const editBtnHtml = `
        <button type="button" class="slide-duplicate-btn" data-duplicate-slide="${index}" title="Duplicar esta diapositiva">
          <svg class="icon icon-xs" viewBox="0 0 24 24" style="width:13px;height:13px;stroke:currentColor;fill:none;stroke-width:2;">
            <rect width="14" height="14" x="8" y="8" rx="2" />
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
          </svg>
        </button>
        <button type="button" class="slide-edit-btn" data-edit-slide="${index}" title="Editar texto o agregar capa en esta diapositiva">
          <svg class="icon icon-xs" viewBox="0 0 24 24" style="width:13px;height:13px;stroke:currentColor;fill:none;stroke-width:2;">
            <path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        </button>`;

      if (slide.image_url) {
        const bustSrc = `${slide.image_url}${slide.image_url.includes('?') ? '&' : '?'}t=${slide.isEdited ? Date.now() : '1'}`;
        // DIAPOSITIVA CON IMAGEN REAL FIEL AL PREDICADOR (PDF / PPTX / IMÁGENES)
        card.innerHTML = `
          <div class="slide-num-chip">#${index + 1}</div>
          ${editBtnHtml}
          ${editedBadgeHtml}
          <img class="deck-slide-img" src="${escAttr(bustSrc)}" alt="${escAttr(slideTitle)}" loading="lazy">
        `;
      } else {
        // DIAPOSITIVA DE TEXTO / BOSQUEJO
        card.innerHTML = `
          <div class="slide-num-chip">#${index + 1}</div>
          ${editBtnHtml}
          ${editedBadgeHtml}
          <div class="slide-text-preview">
            <span class="slide-preview-title"></span>
            <span class="slide-preview-snippet"></span>
          </div>
        `;
        card.querySelector('.slide-preview-title').textContent = slideTitle;
        card.querySelector('.slide-preview-snippet').textContent = slideSnippet;
      }

      card.title = `${slideTitle}\n${slideSnippet}`;

      const cardDuplicateBtn = card.querySelector('.slide-duplicate-btn');
      cardDuplicateBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.duplicateSlide(index);
      });

      const cardEditBtn = card.querySelector('.slide-edit-btn');
      cardEditBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openSlideEditor(index);
      });

      card.addEventListener('click', () => {
        const wasProjecting = this.isProjecting;
        this.selectSlide(index);
        if (!wasProjecting) {
          this.projectCurrentSlide();
        }
      });

      this.slidesContainer.appendChild(card);
    });
  }

  selectSlide(index) {
    if (!this.currentPreaching || !this.currentPreaching.slides) return;
    if (index < 0 || index >= this.currentPreaching.slides.length) return;

    this.activeSlideIndex = index;

    const cards = this.slidesContainer.querySelectorAll('.deck-slide-card');
    cards.forEach((card, idx) => {
      if (idx === index) {
        card.classList.add('active');
        card.scrollIntoView({ behavior: 'auto', block: 'nearest' });
      } else {
        card.classList.remove('active');
      }
    });

    this.updateIndicator();

    if (this.isProjecting) {
      this.projectCurrentSlide();
    }
  }

  updateIndicator() {
    if (!this.currentPreaching || !this.currentPreaching.slides) {
      this.slideIndicator.textContent = '—';
      return;
    }
    this.slideIndicator.textContent = `Diapositiva ${this.activeSlideIndex + 1} de ${this.currentPreaching.slides.length}`;
  }

  next() {
    if (!this.currentPreaching || !this.currentPreaching.slides) return;
    if (this.activeSlideIndex < this.currentPreaching.slides.length - 1) {
      this.selectSlide(this.activeSlideIndex + 1);
    }
  }

  prev() {
    if (!this.currentPreaching || !this.currentPreaching.slides) return;
    if (this.activeSlideIndex > 0) {
      this.selectSlide(this.activeSlideIndex - 1);
    }
  }

  async projectCurrentSlide() {
    if (!this.currentPreaching) return;

    await window.bibleAPI.preaching.projectSlide(
      this.currentPreaching.id,
      this.activeSlideIndex,
      this.currentRenderMode,
      this.toolbar?.slideTransition || this.slideTransition || 'fade'
    );

    this.isProjecting = true;
    this.projectedSlideIndex = this.activeSlideIndex;

    // Actualizar indicador EN AIRE en la barra inferior
    const modeLabel = this.currentRenderMode === 'original' ? 'Original' : 'Fondo Culto';
    if (this.liveStatusRef) {
      this.liveStatusRef.textContent = `${this.currentPreaching.title} [D${this.activeSlideIndex + 1}/${this.currentPreaching.slide_count}] (${modeLabel})`;
    }
    if (this.liveStatusBadge) {
      this.liveStatusBadge.classList.add('live');
    }

    this.highlightProjectedSlideCard(this.projectedSlideIndex);
  }

  highlightProjectedSlideCard(projectedIdx) {
    const cards = this.slidesContainer.querySelectorAll('.deck-slide-card');
    cards.forEach((card, idx) => {
      if (idx === projectedIdx) card.classList.add('projected');
      else card.classList.remove('projected');
    });
  }

  async resume() {
    if (!this.currentPreaching) return;
    await window.bibleAPI.preaching.resume();
    this.isProjecting = true;
    this.selectSlide(this.activeSlideIndex);
  }

  showLibreOfficeModal() {
    if (this.libreOfficeModal) {
      this.libreOfficeModal.style.display = 'flex';
    }
  }

  hideLibreOfficeModal() {
    if (this.libreOfficeModal) {
      this.libreOfficeModal.style.display = 'none';
    }
  }

  async importFile() {
    try {
      if (this.btnImport) {
        this.btnImport.textContent = 'Procesando presentación...';
        this.btnImport.disabled = true;
      }

      const imported = await window.bibleAPI.preaching.importFile();
      if (imported) {
        await this.loadPresentations();
        await this.selectPresentation(imported.id, 0);
      }
    } catch (err) {
      const msg = err?.message || String(err);
      alert(`Error al procesar presentación: ${msg}`);
    } finally {
      if (this.btnImport) {
        this.btnImport.innerHTML = `
          <svg class="icon icon-sm" viewBox="0 0 24 24">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/>
            <line x1="12" x2="12" y1="3" y2="15"/>
          </svg>
          <span>Importar Presentación (Imágenes / PDF / PPTX)</span>
        `;
        this.btnImport.disabled = false;
      }
    }
  }

  async deleteCurrent() {
    if (!this.currentPreaching) return;
    if (!confirm(`¿Eliminar la presentación "${this.currentPreaching.title}"?`)) return;

    try {
      await window.bibleAPI.preaching.delete(this.currentPreaching.id);
      await this.loadPresentations();
    } catch (err) {
      alert(err.message);
    }
  }

  bindEvents() {
    this.btnPrev?.addEventListener('click', () => this.prev());
    this.btnNext?.addEventListener('click', () => this.next());
    this.btnProject?.addEventListener('click', () => this.projectCurrentSlide());
    this.btnResume?.addEventListener('click', () => this.resume());
    this.btnImport?.addEventListener('click', () => this.importFile());
    this.btnDelete?.addEventListener('click', () => this.deleteCurrent());

    // Modal LibreOffice
    this.btnCloseLibreOffice?.addEventListener('click', () => this.hideLibreOfficeModal());
    this.btnCancelLibreOffice?.addEventListener('click', () => this.hideLibreOfficeModal());
    this.libreOfficeModalBackdrop?.addEventListener('click', () => this.hideLibreOfficeModal());
    this.btnDownloadLibreOffice?.addEventListener('click', async () => {
      this.hideLibreOfficeModal();
      if (window.bibleAPI?.system?.openExternal) {
        await window.bibleAPI.system.openExternal('https://www.libreoffice.org/download/download-libreoffice/');
      } else if (window.bibleAPI?.preaching?.openLibreOfficeDownload) {
        await window.bibleAPI.preaching.openLibreOfficeDownload();
      }
    });

    // Barra inferior gestionada por ProjectionToolbarController (onPrev, onNext, onProject)

    // Buscador
    this.inputSearch?.addEventListener('input', () => {
      this.filterPresentations(this.inputSearch.value);
    });

    this.btnClearSearch?.addEventListener('click', () => {
      if (this.inputSearch) this.inputSearch.value = '';
      this.filterPresentations('');
      this.inputSearch?.focus();
    });

    // Alternancia de modo: Original vs Fondo del Culto (selector de animación gestionado por ProjectionToolbarController)
    this.btnModeOriginal?.addEventListener('click', () => this.switchRenderMode('original'));
    this.btnModeChurchBg?.addEventListener('click', () => this.switchRenderMode('church_bg'));

    // Botón de alternancia rápida a la Biblia
    this.btnSwitchBible?.addEventListener('click', () => {
      const bibleBtn = document.querySelector('.nav-item[data-module="bible"]');
      if (bibleBtn) bibleBtn.click();
    });

    // Navegación por teclado
    window.addEventListener('keydown', (e) => {
      if (this.slideEditorModal?.isOpen()) return;
      const activeNav = document.querySelector('.nav-item.active');
      if (activeNav && activeNav.dataset.module !== 'preaching') return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ') {
        e.preventDefault();
        this.next();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        this.prev();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.projectCurrentSlide();
      }
    });

    this.btnEditSlide?.addEventListener('click', () => {
      this.openSlideEditor(this.activeSlideIndex);
    });

    this.btnDuplicateSlide?.addEventListener('click', () => {
      this.duplicateSlide(this.activeSlideIndex);
    });

    // Control Remoto Móvil (Atril / Púlpito)
    window.addEventListener('remote-control:action', (e) => {
      if (e.detail?.action === 'next') {
        this.next();
      } else if (e.detail?.action === 'prev') {
        this.prev();
      }
    });

    if (window.bibleAPI?.preaching?.onPresentationSynced) {
      window.bibleAPI.preaching.onPresentationSynced((updated) => {
        this.handlePresentationSynced(updated);
        this.slideEditorModal?.handleExternalSync(updated);
      });
    }
  }

  handlePresentationSynced(updatedPres) {
    if (!updatedPres || this.currentPreaching?.id !== updatedPres.id) return;
    this.currentPreaching = updatedPres;
    const total = updatedPres.slides?.length || 0;
    this.activeSlideIndex = Math.max(0, Math.min(total - 1, this.activeSlideIndex));
    this.renderSlides(updatedPres.slides || []);
    this.updateIndicator();
    if (this.isProjecting && typeof this.projectedSlideIndex === 'number') {
      this.projectedSlideIndex = Math.max(0, Math.min(total - 1, this.projectedSlideIndex));
      this.highlightProjectedSlideCard(this.projectedSlideIndex);
      const cards = this.slidesContainer.querySelectorAll('.deck-slide-card');
      cards.forEach((card, idx) => card.classList.toggle('active', idx === this.activeSlideIndex));
    }
  }

  openSlideEditor(slideIndex = this.activeSlideIndex) {
    if (!this.currentPreaching) return;
    const total = this.currentPreaching.slides?.length || 0;
    const targetIdx = Math.max(0, Math.min(total - 1, Number(slideIndex) || 0));
    if (!this.isProjecting) {
      this.selectSlide(targetIdx);
    }
    this.slideEditorModal?.open(this.currentPreaching, targetIdx);
  }

  handleSlideEdited(result) {
    if (!result?.presentation) return;
    const editedIndex = result.slide?.slide_index ?? this.activeSlideIndex;
    this.currentPreaching = result.presentation;
    if (!this.isProjecting) {
      this.activeSlideIndex = editedIndex;
    }
    this.renderSlides(this.currentPreaching.slides || []);
    this.updateIndicator();
    if (this.isProjecting && typeof this.projectedSlideIndex === 'number') {
      this.highlightProjectedSlideCard(this.projectedSlideIndex);
      const cards = this.slidesContainer.querySelectorAll('.deck-slide-card');
      cards.forEach((card, idx) => card.classList.toggle('active', idx === this.activeSlideIndex));
    }
  }

  handleSlideDuplicated(result) {
    if (!result?.presentation) return;
    const updated = result.presentation;
    const targetIdx = Math.max(0, Math.min((updated.slides?.length || 1) - 1, Number(result.slideIndex ?? this.activeSlideIndex)));
    this.currentPreaching = updated;
    const pIdx = this.presentations.findIndex(p => p.id === updated.id);
    if (pIdx >= 0) {
      this.presentations[pIdx] = { ...this.presentations[pIdx], slide_count: updated.slide_count || updated.slides?.length || 0 };
      this.renderList();
    }
    const speakerTxt = updated.preacher ? ` • Predicador: ${updated.preacher}` : '';
    const bibleTxt = updated.bible_passage ? ` • Pasaje: ${updated.bible_passage}` : '';
    if (this.metaLabel) {
      this.metaLabel.textContent = `${updated.slide_count || updated.slides?.length || 0} Diapositivas (${String(updated.file_type || 'pptx').toUpperCase()})${speakerTxt}${bibleTxt}`;
    }
    this.activeSlideIndex = targetIdx;
    this.renderSlides(updated.slides || []);
    this.updateIndicator();
    if (this.isProjecting && typeof this.projectedSlideIndex === 'number') {
      this.highlightProjectedSlideCard(this.projectedSlideIndex);
    }
  }

  async duplicateSlide(slideIndex = this.activeSlideIndex) {
    if (!this.currentPreaching || !window.bibleAPI?.preaching?.duplicateSlide) return;
    try {
      if (this.btnDuplicateSlide) this.btnDuplicateSlide.disabled = true;
      const res = await window.bibleAPI.preaching.duplicateSlide(this.currentPreaching.id, slideIndex);
      if (res?.presentation) {
        this.handleSlideDuplicated(res);
        this.selectSlide(res.slideIndex);
      }
    } catch (err) {
      alert(`No se pudo duplicar la diapositiva: ${err.message}`);
    } finally {
      if (this.btnDuplicateSlide) this.btnDuplicateSlide.disabled = false;
    }
  }
}
