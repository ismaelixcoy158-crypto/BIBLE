import { ProjectionToolbarController } from '../../../shared/js/projection-toolbar.js';
import { BackgroundPickerController } from '../../../shared/js/background-picker.js';

/**
 * BIBLE — ChorusesController
 * Controlador para la búsqueda en Modo Espontáneo, administración de letras y partición de diapositivas.
 * Integra la barra inferior estandarizada con selector de fondo global, color de letra y mayúsculas.
 */
export class ChorusesController {
  constructor() {
    this.choruses = [];
    this.currentChorus = null;
    this.selectedSlideIndex = 0;
    this.isCurrentlyProjecting = false;
    this.editingChorusId = null;

    // Elementos DOM principales
    this.searchInput = document.getElementById('inputChorusFilter') || document.getElementById('spontaneousSearchInput');
    this.btnClearSearch = document.getElementById('btnClearChorusFilter');
    this.chorusCountHeader = document.getElementById('chorusCountHeader');
    this.chorusesList = document.getElementById('chorusesListContainer');
    this.detailTitle = document.getElementById('detailChorusTitle');
    this.detailCategory = document.getElementById('detailChorusCategory');
    this.slidesContainer = document.getElementById('slidesGridContainer');

    // HUD Flotante de Búsqueda Rápida (Idéntico a Cita Rápida de la Biblia)
    this.hudElement = document.getElementById('chorusFloatingQuickCite');
    this.hudRawBuffer = document.getElementById('chorusHudRawBuffer');
    this.hudMatchTitle = document.getElementById('chorusHudMatchTitle');
    this.quickBuffer = '';
    this.lastMatchChorus = null;
    this.searchDebounceTimer = null;
    this.autoOnlineSearchTimer = null;
    this.pickSearchDebounceTimer = null;
    this.pickOnlineSearchTimer = null;
    this.searchRequestSeq = 0;
    this.searchResultsItems = [];
    this.activeSearchIndex = 0;
    this.activeSearchQuery = '';
    this.lastLocalSearchResults = [];
    this.pendingOnlineSearch = null;
    this.completedOnlineQuery = null;
    this.lastOnlineResultsCache = null;
    this.pickSearchSeq = 0;
    this.pickLastQuery = null;
    this.pickLastLocalList = [];
    this.pendingPickOnlineSearch = null;
    this.pickCompletedOnlineQuery = null;
    this.chorusesLoaded = false;
    this.renderListSeq = 0;
    this.renderRafId = null;
    this.editingChorusCategoryId = 1;

    this.btnProjectSlide = document.getElementById('btnProjectActiveSlide');
    this.btnOpenModal = document.getElementById('btnOpenNewChorusModal');
    this.btnEdit = document.getElementById('btnEditCurrentChorus');
    this.btnDelete = document.getElementById('btnDeleteCurrentChorus');
    this.btnToggleFavoriteCurrent = document.getElementById('btnToggleFavoriteCurrentChorus');
    this.labelFavoriteCurrent = document.getElementById('labelFavoriteCurrentChorus');
    this.favoritesCountPill = document.getElementById('favoritesCountPill');
    this.favoriteChoruses = [];
    this.favoritesLoaded = false;

    // Elementos de la Barra Inferior Estandarizada
    this.liveStatusBadge = document.getElementById('liveStatusBadgeChoruses');
    this.liveStatusRef = document.getElementById('liveStatusChorusRef');
    this.checkUppercase = document.getElementById('checkChorusUppercase');
    this.selectChorusRefPosition = document.getElementById('selectChorusRefPosition');
    this.btnBottomPrev = document.getElementById('btnPrevChorusSlide');
    this.btnBottomNext = document.getElementById('btnNextChorusSlide');
    this.btnBottomProject = document.getElementById('btnProjectChorusSlideBottom');
    this.btnShortcuts = document.getElementById('btnOpenChorusShortcutsModal');
    this.shortcutsModal = document.getElementById('chorusShortcutsModal');

    // Modal de Creación / Edición
    this.modal = document.getElementById('chorusEditorModal');
    this.modalTitle = document.getElementById('modalChorusTitle');
    this.inputTitle = document.getElementById('editChorusTitleInput');
    this.selectCategory = document.getElementById('editChorusCategorySelect');
    this.textareaLyrics = document.getElementById('editChorusLyricsTextarea');
    this.btnSave = document.getElementById('btnSaveChorus');
    this.btnCloseModal = document.getElementById('btnCloseChorusModal');
    this.btnCancelModal = document.getElementById('btnCancelEditChorus');

    // Elementos de Repertorios / Listas de Culto del Día
    this.btnAddToRepertoire = document.getElementById('btnAddToRepertoire');
    this.btnRemoveFromActivePlaylist = document.getElementById('btnRemoveFromActivePlaylist');
    this.repertoireControlBar = document.getElementById('repertoireControlBar');
    this.selectCurrentPlaylist = document.getElementById('selectCurrentPlaylist');
    this.btnOpenNewPlaylistModal = document.getElementById('btnOpenNewPlaylistModal');
    this.btnEditCurrentPlaylist = document.getElementById('btnEditCurrentPlaylist');
    this.btnDeleteCurrentPlaylist = document.getElementById('btnDeleteCurrentPlaylist');
    this.btnOpenPickChorusModal = document.getElementById('btnOpenPickChorusModal');

    // Modal Crear / Editar Repertorio / Día
    this.modalNewPlaylist = document.getElementById('newPlaylistModal');
    this.modalNewPlaylistTitle = document.getElementById('modalNewPlaylistTitle');
    this.inputNewPlaylistName = document.getElementById('inputNewPlaylistName');
    this.inputNewPlaylistDate = document.getElementById('inputNewPlaylistDate');
    this.btnSaveNewPlaylist = document.getElementById('btnSaveNewPlaylist');
    this.btnSaveNewPlaylistText = document.getElementById('btnSaveNewPlaylistText');
    this.btnCloseNewPlaylistModal = document.getElementById('btnCloseNewPlaylistModal');
    this.btnCancelNewPlaylist = document.getElementById('btnCancelNewPlaylist');
    this.editingPlaylistId = null;

    // Modal Agregar a Repertorio
    this.modalAddToPlaylist = document.getElementById('addToPlaylistModal');
    this.addToPlaylistChorusTitle = document.getElementById('addToPlaylistChorusTitle');
    this.selectTargetPlaylist = document.getElementById('selectTargetPlaylist');
    this.btnConfirmAddToPlaylist = document.getElementById('btnConfirmAddToPlaylist');
    this.btnCloseAddToPlaylistModal = document.getElementById('btnCloseAddToPlaylistModal');
    this.btnCancelAddToPlaylist = document.getElementById('btnCancelAddToPlaylist');

    // Modal Buscar y Añadir Cantos
    this.modalPickChorus = document.getElementById('pickChorusModal');
    this.inputPickChorusSearch = document.getElementById('inputPickChorusSearch');
    this.btnClearPickChorusSearch = document.getElementById('btnClearPickChorusSearch');
    this.pickChorusListContainer = document.getElementById('pickChorusListContainer');
    this.pickChorusSubtitle = document.getElementById('pickChorusSubtitle');
    this.pickChorusStatusText = document.getElementById('pickChorusStatusText');
    this.btnDeletePlaylistFromPick = document.getElementById('btnDeletePlaylistFromPick');
    this.btnClosePickChorusModal = document.getElementById('btnClosePickChorusModal');
    this.btnClosePickChorusDone = document.getElementById('btnClosePickChorusDone');

    // Búsqueda automática en Internet (directa dentro de la lista, sin banners ni clics previos)
    this.hudEnterPill = document.getElementById('hudEnterPill');
    this.btnAlwaysShowOnline = document.getElementById('btnAlwaysShowOnline');
    this.alwaysShowOnline = this.readAlwaysShowOnlinePreference();
    this.syncAlwaysShowOnlineButton();
    this.isOnlineSearching = false;

    // Estado de Repertorio
    this.playlists = [];
    this.activePlaylistId = null;
    this.playlistItems = [];

    // Contenedor de Pestañas Dinámicas
    this.categoryTabsContainer = document.getElementById('categoryFilterTabs');
    this.currentCategoryFilter = '';

    this.init();
  }

  async init() {
    this.bindEvents();

    // Inicializar componente reutilizable de Barra de Emisión y Fondo (POO estilo Java)
    this.toolbar = new ProjectionToolbarController({
      container: document.querySelector('.choruses-bottom-bar'),
      module: 'choruses',
      onPrev: () => this.prevSlide(),
      onNext: () => this.nextSlide(),
      onProject: () => this.projectSelectedSlide(),
      onRefPositionChange: async () => {
        if (this.isCurrentlyProjecting) {
          await this.projectSelectedSlide();
        }
      },
      onUppercaseChange: () => {
        if (this.isCurrentlyProjecting) {
          this.projectSelectedSlide();
        }
      },
      onBackgroundChange: async () => {
        if (this.isCurrentlyProjecting) {
          await this.projectSelectedSlide();
        }
      },
      onTextColorChange: async () => {
        if (this.isCurrentlyProjecting) {
          await this.projectSelectedSlide();
        }
      }
    });
    this.loadCategories();
    await Promise.all([
      this.toolbar.init(),
      this.loadChoruses()
    ]);
    this.bgPicker = this.toolbar.bgPicker;
    this.initSplitter();
  }

  cancelPendingListRender() {
    this.renderListSeq += 1;
    if (this.renderRafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.renderRafId);
    }
    this.renderRafId = null;
  }

  initSplitter() {
    const colChoruses = document.getElementById('colChoruses');
    const splitter = document.getElementById('splitterChorusesDetail');
    if (!colChoruses || !splitter) return;

    try {
      const savedWidth = localStorage.getItem('choruses_col_width');
      if (savedWidth) {
        const w = parseInt(savedWidth, 10);
        if (w >= 240 && w <= 650) {
          colChoruses.style.width = `${w}px`;
        }
      }
    } catch {}

    let isDragging = false;
    let startX = 0;
    let startWidth = 0;

    splitter.addEventListener('mousedown', (e) => {
      isDragging = true;
      startX = e.clientX;
      startWidth = colChoruses.getBoundingClientRect().width;
      splitter.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const delta = e.clientX - startX;
      let newWidth = startWidth + delta;
      if (newWidth < 250) newWidth = 250;
      if (newWidth > 650) newWidth = 650;
      colChoruses.style.width = `${newWidth}px`;
    });

    window.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false;
        splitter.classList.remove('dragging');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        try {
          localStorage.setItem('choruses_col_width', Math.round(colChoruses.getBoundingClientRect().width));
        } catch {}
      }
    });

    splitter.addEventListener('dblclick', () => {
      colChoruses.style.width = '360px';
      try {
        localStorage.setItem('choruses_col_width', '360');
      } catch {}
    });
  }

  showHUD() {
    if (this.hudElement) this.hudElement.style.display = 'block';
  }

  hideHUD() {
    this.quickBuffer = '';
    this.lastMatchChorus = null;
    if (this.hudElement) this.hudElement.style.display = 'none';
    if (this.hudRawBuffer) this.hudRawBuffer.textContent = '—';
    if (this.hudMatchTitle) this.hudMatchTitle.textContent = '—';
  }

  syncSearchControlsUI(query) {
    const clean = (query || '').trim();
    if (this.btnClearSearch) {
      this.btnClearSearch.style.display = clean ? 'flex' : 'none';
    }
    if (this.hudEnterPill) {
      this.hudEnterPill.style.display = clean.length >= 2 ? 'none' : 'inline-flex';
    }
  }

  /**
   * Normaliza un título para evitar duplicar coritos locales con los encontrados en Internet
   */
  normalizeTitleKey(title) {
    return String(title || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Icono SVG estándar de corazón reutilizable para tarjetas y vista de detalle
   */
  getHeartSvgMarkup(extraClass = 'icon-heart') {
    return `<svg class="icon icon-xs ${extraClass}" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>`;
  }

  applyFavoriteButtonVisual(btn, isFavorite) {
    if (!btn) return;
    const active = Boolean(isFavorite);
    btn.classList?.toggle?.('is-favorite', active);
    if (btn.dataset) btn.dataset.favorite = active ? '1' : '0';
    btn.title = active ? 'Quitar de Coros Favoritos' : 'Guardar en Coros Favoritos';
    btn.setAttribute?.('aria-pressed', active ? 'true' : 'false');
  }

  buildCardFavoriteButton(chorusItem, { onOnlinePersisted = null } = {}) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-chorus-favorite';
    if (chorusItem?.id && btn.dataset) {
      btn.dataset.chorusId = String(chorusItem.id);
    }
    btn.innerHTML = this.getHeartSvgMarkup();
    this.applyFavoriteButtonVisual(btn, Boolean(chorusItem?.is_favorite));

    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await this.toggleFavoriteForItem(chorusItem, btn, { onOnlinePersisted });
    });
    return btn;
  }

  updateFavoriteCountPill(explicitCount = null) {
    let count = 0;
    if (typeof explicitCount === 'number' && !Number.isNaN(explicitCount)) {
      count = Math.max(0, explicitCount);
    } else if (this.favoritesLoaded && Array.isArray(this.favoriteChoruses)) {
      count = this.favoriteChoruses.length;
    } else if (Array.isArray(this.choruses)) {
      count = this.choruses.filter((c) => Boolean(c?.is_favorite)).length;
    }

    const pill = this.favoritesCountPill || this.categoryTabsContainer?.querySelector?.('#favoritesCountPill');
    if (pill) {
      pill.textContent = String(count);
      if (pill.style) {
        pill.style.display = count > 0 ? 'inline-flex' : 'none';
      }
    }
  }

  syncDetailFavoriteButton() {
    if (!this.btnToggleFavoriteCurrent) return;
    const isFav = Boolean(this.currentChorus?.is_favorite);
    this.btnToggleFavoriteCurrent.disabled = !this.currentChorus;
    this.applyFavoriteButtonVisual(this.btnToggleFavoriteCurrent, isFav);
    if (this.labelFavoriteCurrent) {
      this.labelFavoriteCurrent.textContent = 'Favorito';
    }
  }

  syncFavoriteFlagAcrossCaches(chorusId, isFav, savedRecord = null) {
    const numericId = parseInt(chorusId, 10);
    if (!Number.isInteger(numericId) || numericId <= 0) return;
    const flag = isFav ? 1 : 0;

    const patchList = (list) => {
      if (!Array.isArray(list)) return null;
      const found = list.find((c) => c && parseInt(c.id, 10) === numericId);
      if (found) found.is_favorite = flag;
      return found || null;
    };

    const fromAll = patchList(this.choruses);
    patchList(this.playlistItems);
    patchList(this.searchResultsItems);
    patchList(this.lastLocalSearchResults);

    if (this.currentChorus && parseInt(this.currentChorus.id, 10) === numericId) {
      this.currentChorus.is_favorite = flag;
    }

    if (Array.isArray(this.favoriteChoruses)) {
      if (flag === 1) {
        const alreadyFav = this.favoriteChoruses.some((c) => parseInt(c.id, 10) === numericId);
        if (!alreadyFav) {
          const itemToAdd = savedRecord || fromAll || (this.currentChorus?.id === numericId ? { ...this.currentChorus } : null);
          if (itemToAdd) {
            this.favoriteChoruses.push({ ...itemToAdd, is_favorite: 1 });
            this.favoriteChoruses.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'es', { sensitivity: 'base' }));
          }
        } else {
          patchList(this.favoriteChoruses);
        }
      } else {
        this.favoriteChoruses = this.favoriteChoruses.filter((c) => parseInt(c.id, 10) !== numericId);
      }
    }

    const listCards = this.chorusesList?.querySelectorAll?.('.chorus-item-card') || [];
    listCards.forEach((card) => {
      if (parseInt(card.dataset?.id, 10) === numericId) {
        const favBtn = card.querySelector?.('.btn-chorus-favorite');
        if (favBtn) this.applyFavoriteButtonVisual(favBtn, Boolean(flag));
      }
    });

    this.updateFavoriteCountPill();
  }

  /**
   * Guarda o quita un coro (local o recién hallado en Internet) de Coros Favoritos.
   */
  async toggleFavoriteForItem(item, sourceBtn = null, { onOnlinePersisted = null } = {}) {
    const target = item || this.currentChorus;
    if (!target) return null;

    try {
      let updated = null;

      if (!target.id) {
        const fullTitle = target.artist && !String(target.title || '').includes(`(${target.artist})`)
          ? `${target.title} (${target.artist})`
          : target.title;
        const fallbackLyrics = (
          target.lyrics ||
          (Array.isArray(target.slides) ? target.slides.join('\n\n') : '') ||
          fullTitle ||
          ''
        ).trim();

        const saved = await window.bibleAPI.choruses.create({
          title: fullTitle,
          lyrics: fallbackLyrics,
          category_id: 1,
          is_favorite: 1,
          returnExisting: true
        });
        if (!saved?.id) {
          throw new Error('No se pudo guardar el canto en la biblioteca.');
        }

        const isFav = saved.is_favorite !== undefined ? Boolean(saved.is_favorite) : true;
        updated = isFav
          ? { ...saved, is_favorite: 1 }
          : await window.bibleAPI.choruses.setFavorite(saved.id, true);

        target.id = updated.id;
        target.isOnline = false;
        target.is_favorite = 1;
        this.chorusesLoaded = false;

        if (this.currentChorus === target || (!this.currentChorus?.id && this.normalizeTitleKey(this.currentChorus?.title) === this.normalizeTitleKey(fullTitle))) {
          this.currentChorus = {
            ...updated,
            is_favorite: 1,
            slides: target.slides?.length ? target.slides : (updated.slides || [])
          };
          if (this.detailCategory && this.currentCategoryFilter !== 'playlist') {
            this.detailCategory.textContent = this.currentCategoryFilter === 'favorites' ? 'Favorito' : 'Coro';
          }
        }

        if (sourceBtn) {
          if (sourceBtn.dataset) sourceBtn.dataset.chorusId = String(updated.id);
          this.applyFavoriteButtonVisual(sourceBtn, true);
        }
        if (typeof onOnlinePersisted === 'function') {
          onOnlinePersisted(updated);
        }
        this.syncFavoriteFlagAcrossCaches(updated.id, true, updated);
        this.syncDetailFavoriteButton();
        return updated;
      }

      if (typeof window.bibleAPI?.choruses?.toggleFavorite === 'function') {
        updated = await window.bibleAPI.choruses.toggleFavorite(target.id);
      } else if (typeof window.bibleAPI?.choruses?.setFavorite === 'function') {
        updated = await window.bibleAPI.choruses.setFavorite(target.id, !target.is_favorite);
      }

      const isFav = updated ? Boolean(updated.is_favorite) : !target.is_favorite;
      target.is_favorite = isFav ? 1 : 0;

      if (sourceBtn) {
        this.applyFavoriteButtonVisual(sourceBtn, isFav);
      }
      this.syncFavoriteFlagAcrossCaches(target.id, isFav, updated || target);
      this.syncDetailFavoriteButton();

      if (this.currentCategoryFilter === 'favorites') {
        const activeQuery = (this.activeSearchQuery || '').trim();
        if (activeQuery) {
          await this.executeChorusSearch(activeQuery, ++this.searchRequestSeq);
        } else {
          await this.loadFavoriteChoruses({ preserveSelection: this.currentChorus?.id !== target.id || isFav });
        }
      }

      return updated || { ...target, is_favorite: isFav ? 1 : 0 };
    } catch (err) {
      console.error('[ChorusesController] Error al actualizar favorito:', err);
      alert('Error al actualizar favorito: ' + err.message);
      return null;
    }
  }

  /**
   * Crea una tarjeta interactiva reutilizable para resultados encontrados en Internet
   */
  buildOnlineChorusCardElement(chorusItem, { isRepMode = false } = {}) {
    const card = document.createElement('div');
    card.className = 'chorus-item-card online-item-card';

    card.innerHTML = `
      <div class="chorus-card-header">
        <div style="display: flex; align-items: center; min-width: 0; gap: 6px; flex: 1;">
          <span class="chorus-card-title">${chorusItem.title}</span>
          <span class="search-internet-badge"><svg class="icon icon-xs" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg> ${chorusItem.artist || 'Internet'}</span>
        </div>
        <div class="chorus-card-actions" style="display: flex; align-items: center; gap: 4px; flex-shrink: 0;">
          <button class="btn btn-sm btn-primary btn-save-online" style="font-size: 10px; padding: 2px 7px; flex-shrink: 0;">
            ${isRepMode ? '+ Añadir y Guardar' : 'Guardar'}
          </button>
        </div>
      </div>
      <div class="chorus-card-snippet">${chorusItem.match_snippet || ''}</div>
    `;

    const btnSave = card.querySelector('.btn-save-online');
    const markOnlineCardSaved = () => {
      if (btnSave) {
        btnSave.textContent = 'Guardado';
        btnSave.disabled = true;
        btnSave.classList?.remove?.('btn-primary');
        btnSave.classList?.add?.('btn-secondary');
      }
      card.classList?.add?.('picked');
    };

    const actionsWrap = card.querySelector('.chorus-card-actions') || card.querySelector('.chorus-card-header');
    const favBtn = this.buildCardFavoriteButton(chorusItem, {
      onOnlinePersisted: () => markOnlineCardSaved()
    });
    if (actionsWrap && btnSave && actionsWrap === card.querySelector('.chorus-card-actions')) {
      actionsWrap.insertBefore(favBtn, btnSave);
    } else {
      actionsWrap?.appendChild?.(favBtn);
    }

    const doSave = async () => {
      if (!btnSave || btnSave.disabled) return;
      try {
        btnSave.textContent = 'Guardando...';
        btnSave.disabled = true;

        const saved = await window.bibleAPI.choruses.create({
          title: chorusItem.artist ? `${chorusItem.title} (${chorusItem.artist})` : chorusItem.title,
          lyrics: chorusItem.lyrics,
          category_id: 1,
          returnExisting: true
        });
        this.chorusesLoaded = false;
        chorusItem.id = saved.id;
        chorusItem.is_favorite = saved.is_favorite ? 1 : 0;
        this.applyFavoriteButtonVisual(favBtn, Boolean(saved.is_favorite));
        if (favBtn.dataset) favBtn.dataset.chorusId = String(saved.id);

        if (isRepMode && this.activePlaylistId) {
          await window.bibleAPI.choruses.addToPlaylist(this.activePlaylistId, saved.id);
          this.playlistItems = await window.bibleAPI.choruses.getPlaylistItems(this.activePlaylistId);
          btnSave.textContent = `En culto (#${this.playlistItems.length})`;
        } else {
          btnSave.textContent = 'Guardado';
        }

        btnSave.classList.remove('btn-primary');
        btnSave.classList.add('btn-secondary');
        card.classList.add('picked');

        await this.selectChorus(saved.id);
      } catch (err) {
        btnSave.disabled = false;
        btnSave.textContent = isRepMode ? '+ Añadir y Guardar' : 'Guardar';
        alert('Error al guardar canto: ' + err.message);
      }
    };

    btnSave?.addEventListener('click', (e) => {
      e.stopPropagation();
      doSave();
    });

    card._chorusItem = chorusItem;
    card.addEventListener('click', () => {
      this.selectOnlineChorus(chorusItem);
    });

    return card;
  }

  escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  normalizeSearchText(text) {
    return String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  extractMeaningfulQueryTokens(query) {
    const rawTokens = this.normalizeSearchText(query).split(' ').filter(Boolean);
    const stop = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'y', 'o', 'a', 'en', 'al']);
    const meaningful = rawTokens.filter((w) => w.length >= 2 && !stop.has(w));
    if (meaningful.length > 0) return meaningful;
    const len2 = rawTokens.filter((w) => w.length >= 2);
    return len2.length > 0 ? len2 : rawTokens;
  }

  /**
   * Determina si la biblioteca local contiene al menos una coincidencia sólida
   * por nombre/título o dentro de una misma línea de letra, evitando que
   * coincidencias dispersas oculten o retrasen la búsqueda directa en Internet.
   */
  hasStrongLocalMatch(query, localResults) {
    const tokens = this.extractMeaningfulQueryTokens(query);
    const normPhrase = this.normalizeSearchText(query);
    if (!tokens.length || !Array.isArray(localResults) || localResults.length === 0) {
      return false;
    }

    const matchesTokens = (text) => {
      const words = this.normalizeSearchText(text).split(' ').filter(Boolean);
      if (!words.length) return false;
      return tokens.every((tk) => (
        words.some((hw) => hw === tk || (tk.length >= 3 && hw.startsWith(tk)))
      ));
    };

    const candidates = localResults.slice(0, 8);
    return candidates.some((c) => {
      const normTitle = this.normalizeSearchText(c?.title || '');
      if (normTitle && ((normPhrase.length >= 3 && normTitle.includes(normPhrase)) || matchesTokens(normTitle))) {
        return true;
      }

      const rawLines = String(c?.lyrics || '').split(/\n+/).filter(Boolean);
      return rawLines.some((line) => {
        const lineNorm = this.normalizeSearchText(line);
        if (!lineNorm) return false;
        if (normPhrase.length >= 5 && lineNorm.includes(normPhrase)) return true;
        return matchesTokens(lineNorm);
      });
    });
  }

  /**
   * Selecciona un resultado de búsqueda (local o en Internet) para vista previa / proyección inmediata
   */
  async activateChorusSearchItem(item) {
    if (!item) return false;
    if (item.isOnline) {
      this.selectOnlineChorus(item);
      return true;
    }
    if (item.id) {
      await this.selectChorus(item.id);
      return true;
    }
    return false;
  }

  /**
   * Actualiza visualmente el buffer al instante (0ms) y agenda la búsqueda con debounce
   * para evitar trabas o respuestas desordenadas al escribir rápido.
   */
  scheduleChorusSearch(delayMs = 45, { showFloatingHud = true } = {}) {
    clearTimeout(this.searchDebounceTimer);
    clearTimeout(this.autoOnlineSearchTimer);
    this.autoOnlineSearchTimer = null;
    this.isOnlineSearching = false;

    const raw = (this.quickBuffer || '').trim();
    if (this.activeSearchQuery !== raw) {
      this.completedOnlineQuery = null;
      this.pendingOnlineSearch = null;
    }

    if (this.hudRawBuffer) {
      this.hudRawBuffer.textContent = raw || '—';
    }
    if (this.searchInput && this.searchInput.value !== this.quickBuffer) {
      this.searchInput.value = this.quickBuffer || '';
    }
    this.syncSearchControlsUI(raw);

    if (!raw) {
      this.searchRequestSeq += 1;
      this.resetChorusSearchView({ preserveSelection: true });
      return;
    }

    if (showFloatingHud) {
      this.showHUD();
    }

    const reqId = ++this.searchRequestSeq;
    this.searchDebounceTimer = setTimeout(() => {
      this.executeChorusSearch(raw, reqId);
    }, delayMs);
  }

  async executeChorusSearch(rawQuery, reqId = ++this.searchRequestSeq, { immediateOnline = false, awaitStrongLocalOnline = false } = {}) {
    clearTimeout(this.searchDebounceTimer);
    clearTimeout(this.autoOnlineSearchTimer);
    this.autoOnlineSearchTimer = null;

    const clean = (rawQuery || '').trim();
    if (!clean) {
      await this.resetChorusSearchView({ preserveSelection: true });
      return;
    }

    const isPlaylistTab = this.currentCategoryFilter === 'playlist';
    const isFavoritesTab = this.currentCategoryFilter === 'favorites';
    const limit = isPlaylistTab ? 40 : (isFavoritesTab ? 80 : 50);
    const localResults = isFavoritesTab
      ? await window.bibleAPI.choruses.searchSpontaneous(clean, limit, { favoritesOnly: true })
      : await window.bibleAPI.choruses.searchSpontaneous(clean, limit);

    if (reqId !== this.searchRequestSeq || this.isOnlineSearching) {
      return;
    }

    const localList = Array.isArray(localResults) ? localResults : [];
    const strongLocal = this.hasStrongLocalMatch(clean, localList);
    this.activeSearchQuery = clean;
    this.lastLocalSearchResults = localList;
    this.searchResultsItems = [...localList];
    this.activeSearchIndex = 0;
    this.lastMatchChorus = this.searchResultsItems[0] || null;

    const wantsOnlineCheck = !isFavoritesTab && clean.length >= 3 && typeof window.bibleAPI?.choruses?.searchOnline === 'function';
    const onlineGate = wantsOnlineCheck
      ? await this.checkOnlineChristianEligibility(clean)
      : { allowed: false, reason: 'short_or_favorites' };
    if (reqId !== this.searchRequestSeq || this.isOnlineSearching) {
      return;
    }

    const alwaysOnline = this.alwaysShowOnline !== false;
    const allowViaLocalMatch = localList.length > 0 &&
      alwaysOnline &&
      onlineGate.reason !== 'secular_blocked' &&
      onlineGate.reason !== 'secular_genre_without_christian_context';
    const gatePassed = Boolean(onlineGate.allowed) || allowViaLocalMatch;
    const canSearchOnline = wantsOnlineCheck && gatePassed && (alwaysOnline || localList.length === 0);
    const blockedNonChristian = wantsOnlineCheck && !gatePassed;
    const prevOnline = canSearchOnline ? this.lastOnlineResultsCache : null;
    if (blockedNonChristian || !canSearchOnline) {
      if (blockedNonChristian) this.lastOnlineResultsCache = null;
    }
    const canKeepPrevWebVisible = Boolean(
      canSearchOnline &&
      prevOnline?.list?.length > 0 &&
      prevOnline.query &&
      (clean.startsWith(prevOnline.query) || prevOnline.query.startsWith(clean))
    );

    if (isPlaylistTab && localList.length > 0) {
      this.renderPlaylistSearchResults(localList);
      if (canKeepPrevWebVisible) {
        this.renderOnlineSectionInMainList(prevOnline.list, clean, localList, isPlaylistTab, {
          prioritizeOnline: prevOnline.query === clean && !strongLocal,
          isProvisional: prevOnline.query !== clean
        });
      }
    } else if (isFavoritesTab) {
      this.renderChorusesList(localList, { favoritesMode: true, query: clean });
      if (this.chorusCountHeader) {
        this.chorusCountHeader.textContent = `Favoritos (${localList.length})`;
      }
      if (localList.length > 0) {
        this.updateSearchKeyboardSelection(0);
      }
    } else if (localList.length > 0) {
      this.renderChorusesList(localList);
      if (this.chorusCountHeader) {
        this.chorusCountHeader.textContent = `Coros (${localList.length})`;
      }
      this.updateSearchKeyboardSelection(0);
      if (canKeepPrevWebVisible) {
        this.renderOnlineSectionInMainList(prevOnline.list, clean, localList, isPlaylistTab, {
          prioritizeOnline: prevOnline.query === clean && !strongLocal,
          isProvisional: prevOnline.query !== clean
        });
      }
    } else if (canSearchOnline) {
      if (canKeepPrevWebVisible && prevOnline.query === clean) {
        this.renderOnlineSectionInMainList(prevOnline.list, clean, localList, isPlaylistTab, { prioritizeOnline: false });
        this.completedOnlineQuery = clean;
      } else if (canKeepPrevWebVisible) {
        if ((this.chorusesList?.querySelectorAll?.('.online-item-card') || []).length === 0) {
          this.renderOnlineSectionInMainList(prevOnline.list, clean, localList, isPlaylistTab, { prioritizeOnline: false, isProvisional: true });
        }
        const existingStatus = this.chorusesList?.querySelectorAll?.('.online-loading-status')?.[0] || this.chorusesList?.querySelector?.('.online-loading-status');
        if (existingStatus) {
          existingStatus.textContent = `Actualizando opciones para "${clean}"...`;
        } else if (this.chorusesList) {
          const updatingBar = document.createElement('div');
          updatingBar.className = 'online-loading-status';
          updatingBar.style.cssText = 'padding: 6px 10px; font-size: 11px; color: var(--accent-primary); text-align: center; background: rgba(37,99,235,0.06); border-bottom: 1px solid var(--border-default);';
          updatingBar.textContent = `Actualizando opciones para "${clean}"...`;
          if (this.chorusesList.prepend) {
            this.chorusesList.prepend(updatingBar);
          } else {
            this.chorusesList.appendChild(updatingBar);
          }
        }
        if (this.chorusCountHeader) {
          this.chorusCountHeader.textContent = `Internet (${prevOnline.list.length})...`;
        }
      } else {
        this.cancelPendingListRender();
        if (this.chorusesList) {
          this.chorusesList.innerHTML = `
            <div class="online-loading-status" style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
              <div style="font-weight: 600; color: var(--text-primary); margin-bottom: 4px;">Buscando "${this.escapeHtml(clean)}" en Internet...</div>
              <div style="font-size: 11px;">Buscando por título, fragmento o fonética...</div>
            </div>
          `;
        }
        if (this.chorusCountHeader) {
          this.chorusCountHeader.textContent = 'Buscando web...';
        }
      }
    } else if (isPlaylistTab) {
      this.renderPlaylistSearchResults([]);
    } else if (blockedNonChristian) {
      this.cancelPendingListRender();
      if (this.chorusesList) {
        this.chorusesList.innerHTML = `
          <div class="online-nonchristian-notice" style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
            <div style="font-weight: 600; color: var(--text-primary); margin-bottom: 4px;">Búsqueda enfocada solo en música cristiana</div>
            <div style="font-size: 12px;">No se consultó Internet para "<strong>${this.escapeHtml(clean)}</strong>". Escribe el título, ministerio o fragmento de un coro, himno o alabanza cristiana.</div>
          </div>
        `;
      }
      if (this.chorusCountHeader) {
        this.chorusCountHeader.textContent = 'Coros (0)';
      }
    } else {
      this.renderChorusesList([]);
      if (this.chorusCountHeader) {
        this.chorusCountHeader.textContent = 'Coros (0)';
      }
    }

    if (this.hudMatchTitle) {
      this.hudMatchTitle.textContent = this.lastMatchChorus
        ? this.lastMatchChorus.title
        : (canSearchOnline ? 'Buscando en Internet...' : (blockedNonChristian ? 'Solo música cristiana' : 'Sin coincidencias'));
    }

    // Búsqueda automática y directa en Internet mientras escribe (sin requerir botones)
    if (canSearchOnline && !(this.lastOnlineResultsCache?.query === clean && !immediateOnline)) {
      if (immediateOnline && (!strongLocal || awaitStrongLocalOnline)) {
        await this.fetchAndAppendOnlineResults(clean, reqId, localList, isPlaylistTab, { prioritizeOnline: !strongLocal });
      } else {
        const onlineDelay = localList.length === 0 ? 85 : (strongLocal ? 175 : 95);
        this.autoOnlineSearchTimer = setTimeout(() => {
          this.autoOnlineSearchTimer = null;
          this.fetchAndAppendOnlineResults(clean, reqId, localList, isPlaylistTab, {
            prioritizeOnline: !strongLocal
          });
        }, onlineDelay);
      }
    }
  }

  readAlwaysShowOnlinePreference() {
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
        return localStorage.getItem('ima_choruses_always_online') !== 'false';
      }
    } catch {
      // Fallback seguro si no existe almacenamiento local
    }
    return true;
  }

  syncAlwaysShowOnlineButton() {
    if (!this.btnAlwaysShowOnline) return;
    const isActive = this.alwaysShowOnline !== false;
    this.btnAlwaysShowOnline.classList?.toggle?.('active', isActive);
    this.btnAlwaysShowOnline.setAttribute?.('aria-pressed', isActive ? 'true' : 'false');
    this.btnAlwaysShowOnline.title = isActive
      ? 'Mostrando siempre alabanzas en español de Internet junto a tus referencias locales'
      : 'Mostrar Internet solo cuando no haya coincidencias locales (clic para activar siempre)';
  }

  async setAlwaysShowOnline(enabled) {
    const next = Boolean(enabled);
    this.alwaysShowOnline = next;
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
        localStorage.setItem('ima_choruses_always_online', next ? 'true' : 'false');
      }
    } catch {
      // Ignorar si almacenamiento no está disponible
    }
    this.syncAlwaysShowOnlineButton();

    const activeQ = (this.searchInput?.value || this.activeSearchQuery || '').trim();
    if (activeQ.length >= 3) {
      clearTimeout(this.autoOnlineSearchTimer);
      this.autoOnlineSearchTimer = null;
      await this.executeChorusSearch(activeQ, ++this.searchRequestSeq, { immediateOnline: next, awaitStrongLocalOnline: next });
    }
  }

  async checkOnlineChristianEligibility(clean) {
    if (typeof window.bibleAPI?.choruses?.isChristianQuery !== 'function') {
      return { allowed: true, reason: 'fallback' };
    }
    try {
      const res = await window.bibleAPI.choruses.isChristianQuery(clean);
      return res && typeof res === 'object' ? res : { allowed: Boolean(res), reason: 'ipc' };
    } catch {
      return { allowed: true, reason: 'fallback' };
    }
  }

  renderOnlineSectionInMainList(onlineList, query, localList = [], isPlaylistTab = false, { prioritizeOnline = false, isProvisional = false } = {}) {
    if (!this.chorusesList) return;

    this.chorusesList.querySelectorAll?.('.online-loading-status')?.forEach?.((el) => el.remove?.());
    this.chorusesList.querySelectorAll?.('.online-results-header')?.forEach?.((el) => el.remove?.());
    this.chorusesList.querySelectorAll?.('.online-section-divider')?.forEach?.((el) => el.remove?.());
    this.chorusesList.querySelectorAll?.('.local-section-header')?.forEach?.((el) => el.remove?.());
    if (localList.length > 0) {
      this.chorusesList.querySelectorAll?.('.online-item-card')?.forEach?.((el) => el.remove?.());
    } else {
      this.cancelPendingListRender();
      this.chorusesList.innerHTML = '';
    }

    const localCardNodes = localList.length > 0
      ? Array.from(this.chorusesList.querySelectorAll?.('.chorus-item-card') || [])
      : [];

    const infoHeader = document.createElement('div');
    infoHeader.className = 'online-results-header';
    infoHeader.style.cssText = 'padding: 6px 10px; font-size: 11px; color: var(--text-muted); border-bottom: 1px solid var(--border-default); display: flex; justify-content: space-between; align-items: center; background: rgba(37,99,235,0.08); margin-top: 4px;';
    infoHeader.innerHTML = `
      <span style="color: var(--accent-primary); font-weight: 600; display: inline-flex; align-items: center; gap: 4px;">
        <svg class="icon icon-xs" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
        <span>Encontrados en Internet (español):</span>
      </span>
      <span style="font-weight: 700; color: var(--text-primary);">${onlineList.length} cantos</span>
    `;

    const isRepMode = isPlaylistTab && Boolean(this.activePlaylistId);
    const onlineCardNodes = onlineList.map((c) => this.buildOnlineChorusCardElement(c, { isRepMode }));

    const buildLocalDivider = (labelText, count) => {
      const divider = document.createElement('div');
      divider.className = 'local-section-header online-section-divider';
      divider.style.cssText = 'padding: 6px 10px; font-size: 11px; color: var(--text-muted); border-bottom: 1px solid var(--border-default); display: flex; justify-content: space-between; align-items: center; background: var(--bg-primary);';
      divider.innerHTML = `
        <span style="font-weight: 600; color: var(--text-secondary);">${labelText}</span>
        <span style="font-weight: 600;">${count}</span>
      `;
      return divider;
    };

    const insertOnlineFirst = localList.length > 0 && prioritizeOnline && localCardNodes.length > 0;
    const insertAfterTopLocal = localList.length > 3 && !prioritizeOnline && (this.alwaysShowOnline !== false) && localCardNodes.length > 3;

    let orderedItems = [];
    let onlineStartIndex = localList.length;

    if (insertOnlineFirst) {
      localCardNodes.forEach((node) => node.remove?.());
      this.chorusesList.appendChild(infoHeader);
      onlineCardNodes.forEach((card) => this.chorusesList.appendChild(card));
      this.chorusesList.appendChild(buildLocalDivider('Referencias locales relacionadas:', `${localList.length} locales`));
      localCardNodes.forEach((node) => this.chorusesList.appendChild(node));
      orderedItems = [...onlineList, ...localList];
      onlineStartIndex = 0;
    } else if (insertAfterTopLocal) {
      localCardNodes.forEach((node) => node.remove?.());
      const topLocalNodes = localCardNodes.slice(0, 3);
      const remainingLocalNodes = localCardNodes.slice(3);
      topLocalNodes.forEach((node) => this.chorusesList.appendChild(node));
      this.chorusesList.appendChild(infoHeader);
      onlineCardNodes.forEach((card) => this.chorusesList.appendChild(card));
      this.chorusesList.appendChild(buildLocalDivider('Más referencias locales:', `${remainingLocalNodes.length} locales`));
      remainingLocalNodes.forEach((node) => this.chorusesList.appendChild(node));
      orderedItems = [...localList.slice(0, 3), ...onlineList, ...localList.slice(3)];
      onlineStartIndex = 3;
    } else {
      this.chorusesList.appendChild(infoHeader);
      onlineCardNodes.forEach((card) => this.chorusesList.appendChild(card));
      orderedItems = [...localList, ...onlineList];
      onlineStartIndex = localList.length;
    }

    this.searchResultsItems = orderedItems;
    if (this.chorusCountHeader && !isPlaylistTab) {
      this.chorusCountHeader.textContent = localList.length > 0
        ? `Coros (${localList.length} + ${onlineList.length} web)`
        : `Internet (${onlineList.length})`;
    }

    if (!isProvisional && (localList.length === 0 || prioritizeOnline)) {
      this.updateSearchKeyboardSelection(onlineStartIndex);
      this.selectOnlineChorus(onlineList[0]);
    } else if (!isProvisional && localList.length > 0) {
      const safeIdx = Math.min(this.activeSearchIndex || 0, Math.max(0, this.searchResultsItems.length - 1));
      this.updateSearchKeyboardSelection(safeIdx);
    }
  }

  async fetchAndAppendOnlineResults(query, reqId, localList, isPlaylistTab, { prioritizeOnline = false } = {}) {
    if (reqId !== this.searchRequestSeq || this.isOnlineSearching || !this.chorusesList) {
      return [];
    }

    const run = (async () => {
      let statusFooter = null;
      if (localList.length > 0) {
        this.chorusesList.querySelector?.('.online-loading-status')?.remove?.();
        statusFooter = document.createElement('div');
        statusFooter.className = 'online-loading-status';
        statusFooter.style.cssText = 'padding: 6px 10px; font-size: 11px; color: var(--accent-primary); text-align: center; background: rgba(37,99,235,0.06); border-bottom: 1px solid var(--border-default);';
        statusFooter.textContent = `Buscando alabanzas en español en Internet para "${query}"...`;
        if (typeof this.chorusesList.prepend === 'function') {
          this.chorusesList.prepend(statusFooter);
        } else {
          this.chorusesList.appendChild(statusFooter);
        }
      }

      try {
        const onlineRaw = await window.bibleAPI.choruses.searchOnline(query);
        if (reqId !== this.searchRequestSeq || this.isOnlineSearching) return [];

        statusFooter?.remove?.();
        this.chorusesList.querySelector?.('.online-loading-status')?.remove?.();

        const localTitleKeys = new Set(localList.map((c) => this.normalizeTitleKey(c.title)));
        const onlineList = (Array.isArray(onlineRaw) ? onlineRaw : [])
          .filter((c) => c && c.title && !localTitleKeys.has(this.normalizeTitleKey(c.title)))
          .map((c) => ({ ...c, isOnline: true }));

        this.completedOnlineQuery = query;

        if (onlineList.length === 0) {
          this.lastOnlineResultsCache = null;
          if (localList.length === 0) {
            this.cancelPendingListRender();
            this.chorusesList.innerHTML = `
              <div style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
                No se encontraron coros locales ni en Internet para "<strong>${this.escapeHtml(query)}</strong>".
              </div>
            `;
            if (this.chorusCountHeader) {
              this.chorusCountHeader.textContent = 'Coros (0)';
            }
            if (this.hudMatchTitle) {
              this.hudMatchTitle.textContent = 'Sin coincidencias';
            }
          }
          return [];
        }

        this.lastOnlineResultsCache = { query, list: onlineList };
        this.renderOnlineSectionInMainList(onlineList, query, localList, isPlaylistTab, { prioritizeOnline });
        return onlineList;
      } catch {
        statusFooter?.remove?.();
        if (reqId === this.searchRequestSeq) {
          this.completedOnlineQuery = query;
          if (localList.length === 0) {
            this.renderChorusesList([]);
          }
        }
        return [];
      } finally {
        if (this.pendingOnlineSearch?.reqId === reqId) {
          this.pendingOnlineSearch = null;
        }
      }
    })();

    this.pendingOnlineSearch = { query, reqId, promise: run };
    return run;
  }

  /**
   * Garantiza al pulsar Enter que cualquier búsqueda local o en Internet pendiente/en curso termine de cargarse.
   */
  async ensureMainSearchReadyForEnter(rawQuery) {
    const clean = (rawQuery || '').trim();
    clearTimeout(this.searchDebounceTimer);
    if (!clean) return { executedOnlineNow: false };

    const wantsOnlineCheck = this.currentCategoryFilter !== 'favorites' &&
      clean.length >= 3 &&
      typeof window.bibleAPI?.choruses?.searchOnline === 'function';
    const onlineGate = wantsOnlineCheck ? await this.checkOnlineChristianEligibility(clean) : { allowed: false, reason: 'short_or_favorites' };
    const cachedLocalList = this.lastLocalSearchResults || [];
    const alwaysOnline = this.alwaysShowOnline !== false;
    const allowViaLocalMatch = cachedLocalList.length > 0 &&
      alwaysOnline &&
      onlineGate.reason !== 'secular_blocked' &&
      onlineGate.reason !== 'secular_genre_without_christian_context';
    const canSearchOnline = wantsOnlineCheck &&
      (Boolean(onlineGate.allowed) || allowViaLocalMatch) &&
      (alwaysOnline || cachedLocalList.length === 0);

    if (
      this.pendingOnlineSearch &&
      this.pendingOnlineSearch.query === clean &&
      this.pendingOnlineSearch.reqId === this.searchRequestSeq
    ) {
      const wasCompleted = this.completedOnlineQuery === clean;
      await this.pendingOnlineSearch.promise;
      return { executedOnlineNow: !wasCompleted && this.completedOnlineQuery === clean };
    }

    const needsRun = this.activeSearchQuery !== clean || (
      this.searchResultsItems.length === 0 && this.completedOnlineQuery !== clean
    );

    if (needsRun) {
      clearTimeout(this.autoOnlineSearchTimer);
      this.autoOnlineSearchTimer = null;
      this.quickBuffer = this.searchInput ? this.searchInput.value : clean;
      await this.executeChorusSearch(clean, ++this.searchRequestSeq, { immediateOnline: true });
      const fetchedOnline = canSearchOnline && this.completedOnlineQuery === clean &&
        this.searchResultsItems.some((item) => item?.isOnline);
      return { executedOnlineNow: fetchedOnline };
    }

    const strongLocal = this.hasStrongLocalMatch(clean, this.lastLocalSearchResults || []);
    if (canSearchOnline && this.completedOnlineQuery !== clean && (!strongLocal || this.searchResultsItems.length === 0)) {
      clearTimeout(this.autoOnlineSearchTimer);
      this.autoOnlineSearchTimer = null;
      const isPlaylistTab = this.currentCategoryFilter === 'playlist';
      const localList = this.lastLocalSearchResults || [];
      const fetched = await this.fetchAndAppendOnlineResults(clean, this.searchRequestSeq, localList, isPlaylistTab, {
        prioritizeOnline: !strongLocal
      });
      return { executedOnlineNow: Array.isArray(fetched) && fetched.length > 0 };
    }

    return { executedOnlineNow: false };
  }

  /**
   * Unifica el comportamiento de Enter para el buscador lateral y el HUD flotante:
   * - Si la búsqueda en Internet aún no se había mostrado para esta consulta, primero la carga y muestra resultados sin borrarlos.
   * - Si los resultados ya están visibles (o el corito es local exacto), activa/proyecta y conserva los resultados web en pantalla.
   */
  async handleSearchEnterAction(rawQuery, { fromHud = false } = {}) {
    const clean = (rawQuery || '').trim();
    if (!clean) return false;

    const { executedOnlineNow } = await this.ensureMainSearchReadyForEnter(clean);
    const selectedMatch = this.searchResultsItems[this.activeSearchIndex] || this.searchResultsItems[0] || this.lastMatchChorus;

    if (selectedMatch) {
      await this.activateChorusSearchItem(selectedMatch);

      if (executedOnlineNow && selectedMatch.isOnline && !fromHud) {
        if (this.hudMatchTitle) {
          this.hudMatchTitle.textContent = `${selectedMatch.title} (Enter para proyectar)`;
        }
        return true;
      }

      await this.projectSelectedSlide();
      if (selectedMatch.isOnline) {
        this.hideHUD();
      } else {
        await this.resetChorusSearchView({ preserveSelection: true });
      }
      if (!fromHud) {
        this.searchInput?.blur();
      }
      return true;
    }

    const fallbackCard = this.chorusesList?.querySelector('.chorus-item-card');
    const fallbackId = fallbackCard ? parseInt(fallbackCard.dataset.id, 10) : null;
    if (fallbackId) {
      await this.selectChorus(fallbackId);
      await this.projectSelectedSlide();
      await this.resetChorusSearchView({ preserveSelection: true });
      if (!fromHud) {
        this.searchInput?.blur();
      }
      return true;
    }

    return false;
  }

  updateSearchKeyboardSelection(targetIdx = 0) {
    if (!this.chorusesList) return;
    const cards = Array.from(this.chorusesList.querySelectorAll('.chorus-item-card'));
    const totalCount = cards.length > 0 ? cards.length : this.searchResultsItems.length;
    if (totalCount === 0) {
      this.activeSearchIndex = 0;
      this.lastMatchChorus = null;
      if (this.hudMatchTitle) this.hudMatchTitle.textContent = 'Sin coincidencias';
      return;
    }

    const clamped = Math.max(0, Math.min(targetIdx, totalCount - 1));
    this.activeSearchIndex = clamped;
    cards.forEach((card, idx) => {
      card.classList.toggle('keyboard-selected', idx === clamped);
    });
    const activeCard = cards[clamped];
    activeCard?.scrollIntoView?.({ behavior: 'auto', block: 'nearest' });

    const matched = this.searchResultsItems[clamped];
    if (matched) {
      this.lastMatchChorus = matched;
      if (matched.isOnline) {
        this.selectOnlineChorus(matched);
      } else if (this.currentChorus?.isOnline && matched.id) {
        this.selectChorus(matched.id);
      }
      if (this.hudMatchTitle) {
        this.hudMatchTitle.textContent = matched.title;
      }
    }
  }

  /**
   * Borrado inteligente de búsqueda en Coritos sin ir al ratón:
   * - 'char' (Backspace): borra la última letra
   * - 'word' (Ctrl+Backspace / Alt+Backspace): borra la última palabra
   * - 'all' (Delete / Supr / Esc): limpia toda la búsqueda y restaura la lista
   */
  async smartDeleteChorusSearch(mode = 'char') {
    const isHudVisible = Boolean(this.hudElement && this.hudElement.style.display !== 'none');
    const currentInputVal = this.searchInput ? (this.searchInput.value || '') : '';
    const activeQuery = this.quickBuffer || currentInputVal;

    if (!isHudVisible && !activeQuery) {
      return false;
    }

    if (mode === 'all') {
      await this.resetChorusSearchView({ preserveSelection: true });
      return true;
    }

    const nextText = mode === 'word'
      ? activeQuery.replace(/\s*\S+\s*$/, '')
      : activeQuery.slice(0, -1);

    this.quickBuffer = nextText;
    if (this.searchInput) {
      this.searchInput.value = nextText;
    }

    if (!nextText.trim()) {
      await this.resetChorusSearchView({ preserveSelection: true });
      return true;
    }

    this.scheduleChorusSearch(65, { showFloatingHud: isHudVisible });
    return true;
  }

  async reloadActiveTabList({ preserveSelection = true, forceRefresh = false } = {}) {
    if (this.currentCategoryFilter === 'playlist') {
      await this.loadPlaylistItems(this.activePlaylistId, { preserveSelection });
    } else if (this.currentCategoryFilter === 'favorites') {
      await this.loadFavoriteChoruses({ preserveSelection, forceRefresh });
    } else {
      await this.loadChoruses(null, { preserveSelection, forceRefresh });
    }
  }

  async resetChorusSearchView({ preserveSelection = true } = {}) {
    clearTimeout(this.searchDebounceTimer);
    clearTimeout(this.autoOnlineSearchTimer);
    this.autoOnlineSearchTimer = null;
    this.searchRequestSeq += 1;
    this.isOnlineSearching = false;
    this.activeSearchQuery = '';
    this.lastLocalSearchResults = [];
    this.pendingOnlineSearch = null;
    this.completedOnlineQuery = null;
    this.lastOnlineResultsCache = null;
    this.hideHUD();
    this.searchResultsItems = [];
    this.activeSearchIndex = 0;

    if (this.searchInput) this.searchInput.value = '';
    this.syncSearchControlsUI('');

    await this.reloadActiveTabList({ preserveSelection });
  }

  async updateHUD() {
    const raw = (this.quickBuffer || '').trim();
    if (!raw) {
      await this.resetChorusSearchView({ preserveSelection: true });
      return;
    }
    this.showHUD();
    if (this.hudRawBuffer) {
      this.hudRawBuffer.textContent = raw;
    }
    if (this.searchInput) {
      this.searchInput.value = this.quickBuffer;
    }
    this.syncSearchControlsUI(raw);
    await this.executeChorusSearch(raw, ++this.searchRequestSeq);
  }

  /**
   * Configura las 3 pestañas principales del módulo: Coros, Favoritos y Repertorio.
   */
  loadCategories() {
    if (!this.categoryTabsContainer) return;

    this.categoryTabsContainer.innerHTML = '';

    // Pestaña principal "Coros" (biblioteca completa unificada)
    const btnAll = document.createElement('button');
    btnAll.id = 'tabCatAll';
    btnAll.className = `category-tab-btn tab-btn ${(this.currentCategoryFilter !== 'playlist' && this.currentCategoryFilter !== 'favorites') ? 'active' : ''}`;
    btnAll.dataset.cat = '';
    btnAll.innerHTML = `
      <svg class="icon icon-xs" viewBox="0 0 24 24">
        <path d="M9 18V5l12-2v13"/>
        <circle cx="6" cy="18" r="3"/>
        <circle cx="18" cy="16" r="3"/>
      </svg>
      <span>Coros</span>
    `;
    this.categoryTabsContainer.appendChild(btnAll);

    // Pestaña "Favoritos" (coros guardados con el corazón)
    const btnFavorites = document.createElement('button');
    btnFavorites.id = 'tabCatFavorites';
    btnFavorites.className = `category-tab-btn tab-btn ${this.currentCategoryFilter === 'favorites' ? 'active' : ''}`;
    btnFavorites.dataset.cat = 'favorites';
    btnFavorites.title = 'Coros guardados como favoritos';
    btnFavorites.innerHTML = `
      ${this.getHeartSvgMarkup('icon-heart-tab')}
      <span>Favoritos</span>
      <span id="favoritesCountPill" class="tab-count-pill" style="display: none;">0</span>
    `;
    this.categoryTabsContainer.appendChild(btnFavorites);
    this.favoritesCountPill = btnFavorites.querySelector('#favoritesCountPill');

    // Pestaña "Repertorio" (listas / repositorios de culto)
    const btnPlaylist = document.createElement('button');
    btnPlaylist.id = 'tabCatPlaylists';
    btnPlaylist.className = `category-tab-btn tab-btn ${this.currentCategoryFilter === 'playlist' ? 'active' : ''}`;
    btnPlaylist.dataset.cat = 'playlist';
    btnPlaylist.innerHTML = `
      <svg class="icon icon-xs" viewBox="0 0 24 24">
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>
        <rect width="8" height="4" x="8" y="2" rx="1" ry="1"/>
      </svg>
      <span>Repertorio</span>
    `;
    this.categoryTabsContainer.appendChild(btnPlaylist);

    const tabBtns = this.categoryTabsContainer.querySelectorAll('.category-tab-btn');
    tabBtns.forEach(btn => {
      btn.addEventListener('click', async () => {
        await this.switchChorusCategoryTab(btn.dataset.cat || '');
      });
    });
  }

  async switchChorusCategoryTab(cat = '') {
    this.currentCategoryFilter = cat;
    const tabBtns = this.categoryTabsContainer?.querySelectorAll('.category-tab-btn') || [];
    tabBtns.forEach((b) => b.classList.toggle('active', (b.dataset?.cat || '') === cat));

    if (this.searchInput) {
      this.searchInput.placeholder = cat === 'favorites'
        ? 'Buscar en tus coros favoritos... (Supr / Esc limpia)'
        : 'Buscar corito por título o letra... (Supr / Esc limpia)';
    }

    clearTimeout(this.searchDebounceTimer);
    clearTimeout(this.autoOnlineSearchTimer);
    this.autoOnlineSearchTimer = null;
    this.searchRequestSeq += 1;
    this.isOnlineSearching = false;
    this.quickBuffer = '';
    this.activeSearchQuery = '';
    this.lastLocalSearchResults = [];
    this.pendingOnlineSearch = null;
    this.completedOnlineQuery = null;
    this.lastOnlineResultsCache = null;
    this.searchResultsItems = [];
    this.activeSearchIndex = 0;
    this.hideHUD();
    if (this.searchInput) this.searchInput.value = '';
    this.syncSearchControlsUI('');

    if (cat === 'playlist') {
      await this.loadPlaylists();
    } else if (cat === 'favorites') {
      await this.loadFavoriteChoruses({ preserveSelection: false, forceRefresh: true });
    } else {
      await this.loadChoruses(null);
    }
  }

  async loadChoruses(categoryId = null, { preserveSelection = false, forceRefresh = false } = {}) {
    try {
      if (this.repertoireControlBar) {
        this.repertoireControlBar.style.display = 'none';
      }
      if (forceRefresh || categoryId || !this.chorusesLoaded || !Array.isArray(this.choruses) || this.choruses.length === 0) {
        this.choruses = await window.bibleAPI.choruses.getAll(categoryId);
        this.chorusesLoaded = !categoryId;
      }
      this.renderChorusesList(this.choruses);
      if (this.chorusCountHeader) {
        this.chorusCountHeader.textContent = `Coros (${this.choruses.length})`;
      }
      this.updateFavoriteCountPill();
      if (this.choruses.length > 0 && (!preserveSelection || !this.currentChorus)) {
        await this.selectChorus(this.choruses[0].id);
      }
      this.syncRepertoireContextButtons();
      this.syncDetailFavoriteButton();
    } catch (err) {
      console.error('[ChorusesController] Error al cargar coros:', err);
    }
  }

  async loadFavoriteChoruses({ preserveSelection = false, forceRefresh = true } = {}) {
    try {
      if (this.repertoireControlBar) {
        this.repertoireControlBar.style.display = 'none';
      }
      if (forceRefresh || !this.favoritesLoaded) {
        if (typeof window.bibleAPI?.choruses?.getFavorites === 'function') {
          this.favoriteChoruses = await window.bibleAPI.choruses.getFavorites();
        } else {
          this.favoriteChoruses = (this.choruses || []).filter((c) => Boolean(c?.is_favorite));
        }
        this.favoritesLoaded = true;
      }
      const list = Array.isArray(this.favoriteChoruses) ? this.favoriteChoruses : [];
      this.renderChorusesList(list, { favoritesMode: true });
      if (this.chorusCountHeader) {
        this.chorusCountHeader.textContent = `Favoritos (${list.length})`;
      }
      this.updateFavoriteCountPill(list.length);
      if (list.length > 0 && (!preserveSelection || !this.currentChorus || !list.some((c) => c.id === this.currentChorus.id))) {
        await this.selectChorus(list[0].id);
      }
      this.syncRepertoireContextButtons();
      this.syncDetailFavoriteButton();
    } catch (err) {
      console.error('[ChorusesController] Error al cargar coros favoritos:', err);
    }
  }

  syncRepertoireContextButtons() {
    if (!this.btnRemoveFromActivePlaylist) return;
    const isInActivePlaylist = Boolean(
      this.currentCategoryFilter === 'playlist' &&
      this.activePlaylistId &&
      this.currentChorus?.id &&
      (this.playlistItems || []).some((it) => it.id === this.currentChorus.id)
    );
    this.btnRemoveFromActivePlaylist.style.display = isInActivePlaylist ? 'inline-flex' : 'none';
  }

  // ==========================================================================
  // REPERTORIO / LISTAS DE CULTO DEL DÍA
  // ==========================================================================

  async loadPlaylists() {
    try {
      if (this.repertoireControlBar) {
        this.repertoireControlBar.style.display = 'flex';
      }
      this.playlists = await window.bibleAPI.choruses.getPlaylists();
      this.populatePlaylistSelect();

      if (this.playlists.length > 0) {
        if (!this.activePlaylistId || !this.playlists.some(p => p.id === this.activePlaylistId)) {
          this.activePlaylistId = this.playlists[0].id;
        }
        if (this.selectCurrentPlaylist) {
          this.selectCurrentPlaylist.value = String(this.activePlaylistId);
        }
        await this.loadPlaylistItems(this.activePlaylistId);
      } else {
        this.activePlaylistId = null;
        this.playlistItems = [];
        if (this.chorusCountHeader) {
          this.chorusCountHeader.textContent = 'Repertorio (0)';
        }
        this.renderPlaylistItems([]);
        this.syncRepertoireContextButtons();
      }
    } catch (err) {
      console.error('[ChorusesController] Error al cargar repertorios:', err);
    }
  }

  populatePlaylistSelect() {
    if (!this.selectCurrentPlaylist) return;
    this.selectCurrentPlaylist.innerHTML = '';
    if (!this.playlists || this.playlists.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Sin repertorios creados';
      this.selectCurrentPlaylist.appendChild(opt);
      return;
    }

    this.playlists.forEach(p => {
      const opt = document.createElement('option');
      opt.value = String(p.id);
      const dateStr = p.service_date ? ` (${p.service_date})` : '';
      opt.textContent = `${p.name}${dateStr} [${p.total_items || 0} cantos]`;
      this.selectCurrentPlaylist.appendChild(opt);
    });
  }

  async loadPlaylistItems(playlistId, { preserveSelection = false } = {}) {
    if (!playlistId) {
      this.renderPlaylistItems([]);
      return;
    }
    try {
      this.playlistItems = await window.bibleAPI.choruses.getPlaylistItems(playlistId);
      const activePl = this.playlists.find(p => p.id === playlistId);
      if (this.chorusCountHeader) {
        this.chorusCountHeader.textContent = `${activePl ? activePl.name : 'Repertorio'} (${this.playlistItems.length})`;
      }
      this.renderPlaylistItems(this.playlistItems);

      if (this.playlistItems.length > 0 && (!preserveSelection || !this.currentChorus)) {
        await this.selectChorus(this.playlistItems[0].id);
      }
      this.syncRepertoireContextButtons();
    } catch (err) {
      console.error('[ChorusesController] Error al cargar cantos del repertorio:', err);
    }
  }

  async removeChorusFromActivePlaylist(chorusId, title = '', { confirmRemoval = true } = {}) {
    if (!this.activePlaylistId || !chorusId) return false;
    if (confirmRemoval && !confirm(`¿Quitar "${title || 'este coro'}" de este repertorio?`)) {
      return false;
    }

    await window.bibleAPI.choruses.removeFromPlaylist(this.activePlaylistId, chorusId);
    this.playlists = await window.bibleAPI.choruses.getPlaylists();
    this.populatePlaylistSelect();
    if (this.selectCurrentPlaylist) {
      this.selectCurrentPlaylist.value = String(this.activePlaylistId);
    }
    const removedCurrent = this.currentChorus?.id === chorusId;
    await this.loadPlaylistItems(this.activePlaylistId, { preserveSelection: !removedCurrent });
    this.syncRepertoireContextButtons();
    return true;
  }

  renderPlaylistItems(items) {
    this.cancelPendingListRender();
    this.chorusesList.innerHTML = '';
    if (!items || !items.length) {
      this.chorusesList.innerHTML = `
        <div style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px; line-height: 1.6;">
          <svg class="icon" style="width: 32px; height: 32px; margin-bottom: 8px; opacity: 0.5;" viewBox="0 0 24 24"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg>
          <div style="font-weight: 600; color: #FFFFFF; margin-bottom: 4px;">Este repertorio está vacío</div>
          <p style="margin: 0 0 12px 0;">Añade los cantos que se entonarán en este culto o día especial.</p>
          <button id="btnEmptyAddSongs" class="btn btn-sm btn-primary" style="margin: 0 auto;">
            + Añadir Cantos a este Día
          </button>
        </div>
      `;
      const btnEmpty = document.getElementById('btnEmptyAddSongs');
      btnEmpty?.addEventListener('click', () => this.openPickChorusModal());
      return;
    }

    items.forEach((item, index) => {
      const card = document.createElement('div');
      card.className = `chorus-item-card ${this.currentChorus && this.currentChorus.id === item.id ? 'active' : ''}`;
      card.dataset.id = item.id;

      const previewText = (item.lyrics || '').split('\n')[0] || '';

      card.innerHTML = `
        <div class="chorus-card-header">
          <div style="display: flex; align-items: center; min-width: 0; gap: 4px;">
            <span class="repertoire-item-pos">#${index + 1}</span>
            <span class="chorus-card-title">${item.title}</span>
          </div>
          <div style="display: flex; align-items: center; gap: 2px; margin-left: auto;" class="repertoire-card-actions">
            <button class="btn-reorder-repertoire btn-reorder-up" title="Mover hacia arriba" ${index === 0 ? 'disabled' : ''}>
              <svg class="icon icon-xs" viewBox="0 0 24 24"><path d="m18 15-6-6-6 6"/></svg>
            </button>
            <button class="btn-reorder-repertoire btn-reorder-down" title="Mover hacia abajo" ${index === items.length - 1 ? 'disabled' : ''}>
              <svg class="icon icon-xs" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
            </button>
            <button class="btn-remove-repertoire" title="Quitar este canto de este culto">
              <svg class="icon icon-xs" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
        </div>
        <div class="chorus-card-snippet">${previewText}</div>
      `;

      const repActions = card.querySelector('.repertoire-card-actions');
      const favBtn = this.buildCardFavoriteButton(item);
      const btnUp = card.querySelector('.btn-reorder-up');
      if (repActions && btnUp) {
        repActions.insertBefore(favBtn, btnUp);
      } else {
        repActions?.appendChild?.(favBtn);
      }
      btnUp?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (index > 0) {
          await window.bibleAPI.choruses.reorderPlaylistItem(this.activePlaylistId, item.id, 'up');
          await this.loadPlaylistItems(this.activePlaylistId);
        }
      });

      const btnDown = card.querySelector('.btn-reorder-down');
      btnDown?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (index < items.length - 1) {
          await window.bibleAPI.choruses.reorderPlaylistItem(this.activePlaylistId, item.id, 'down');
          await this.loadPlaylistItems(this.activePlaylistId);
        }
      });

      const btnRemove = card.querySelector('.btn-remove-repertoire');
      btnRemove?.addEventListener('click', async (e) => {
        e.stopPropagation();
        await this.removeChorusFromActivePlaylist(item.id, item.title);
      });

      card.addEventListener('click', () => this.selectChorus(item.id));
      this.chorusesList.appendChild(card);
    });
  }

  getTodayDateStr() {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  getNextDayOfWeek(targetDayOfWeek) {
    const now = new Date();
    const currentDay = now.getDay();
    let diff = targetDayOfWeek - currentDay;
    if (diff < 0) {
      diff += 7;
    }
    const targetDate = new Date(now);
    targetDate.setDate(now.getDate() + diff);
    const y = targetDate.getFullYear();
    const m = String(targetDate.getMonth() + 1).padStart(2, '0');
    const d = String(targetDate.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  getAutoDayName(dateString, presetSuffix = '') {
    if (!dateString) return 'Culto del Día';
    const parts = dateString.split('-');
    if (parts.length !== 3) return 'Culto del Día';
    const [year, month, day] = parts.map(Number);
    const dateObj = new Date(year, month - 1, day);
    const dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const diaSemana = dias[dateObj.getDay()] || 'Culto';
    const mesNombre = meses[dateObj.getMonth()] || '';

    if (presetSuffix) {
      return `Culto ${diaSemana} ${presetSuffix} (${day} ${mesNombre})`;
    }
    return `Culto ${diaSemana} ${day} ${mesNombre}`;
  }

  applyDayPreset(presetKey) {
    let dateStr = this.getTodayDateStr();
    let suffix = '';

    if (presetKey === 'today') {
      dateStr = this.getTodayDateStr();
      suffix = '';
    } else if (presetKey === 'sunday-morning') {
      dateStr = this.getNextDayOfWeek(0);
      suffix = 'Mañana';
    } else if (presetKey === 'sunday-evening') {
      dateStr = this.getNextDayOfWeek(0);
      suffix = 'Noche';
    } else if (presetKey === 'tuesday') {
      dateStr = this.getNextDayOfWeek(2);
      suffix = 'de Oración';
    } else if (presetKey === 'thursday') {
      dateStr = this.getNextDayOfWeek(4);
      suffix = 'de Doctrina';
    } else if (presetKey === 'vigil') {
      dateStr = this.getTodayDateStr();
      const parts = dateStr.split('-').map(Number);
      const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
      if (this.inputNewPlaylistDate) this.inputNewPlaylistDate.value = dateStr;
      if (this.inputNewPlaylistName) this.inputNewPlaylistName.value = `Vigilia de Poder (${parts[2]} ${meses[parts[1] - 1]})`;
      return;
    }

    if (this.inputNewPlaylistDate) {
      this.inputNewPlaylistDate.value = dateStr;
    }
    if (this.inputNewPlaylistName) {
      this.inputNewPlaylistName.value = this.getAutoDayName(dateStr, suffix);
    }
  }

  openNewPlaylistModal() {
    this.editingPlaylistId = null;
    if (this.modalNewPlaylistTitle) {
      this.modalNewPlaylistTitle.textContent = 'Crear Día de Culto';
    }
    if (this.btnSaveNewPlaylistText) {
      this.btnSaveNewPlaylistText.textContent = 'Crear Día y Elegir Cantos';
    }

    // Activar chip de Hoy por defecto
    const chips = document.querySelectorAll('.btn-day-chip');
    chips.forEach(c => c.classList.remove('active'));
    const todayChip = document.querySelector('.btn-day-chip[data-preset="today"]');
    if (todayChip) todayChip.classList.add('active');

    this.applyDayPreset('today');

    if (this.modalNewPlaylist) {
      this.modalNewPlaylist.style.display = 'flex';
      this.inputNewPlaylistDate?.focus();
    }
  }

  openEditPlaylistModal() {
    if (!this.activePlaylistId) {
      alert('Por favor selecciona primero un repertorio para editar');
      return;
    }
    const currentPl = this.playlists.find(p => p.id === this.activePlaylistId);
    if (!currentPl) return;

    this.editingPlaylistId = currentPl.id;
    if (this.modalNewPlaylistTitle) {
      this.modalNewPlaylistTitle.textContent = `Editar: ${currentPl.name}`;
    }
    if (this.btnSaveNewPlaylistText) {
      this.btnSaveNewPlaylistText.textContent = 'Guardar Cambios';
    }
    if (this.inputNewPlaylistName) {
      this.inputNewPlaylistName.value = currentPl.name || '';
    }
    if (this.inputNewPlaylistDate) {
      this.inputNewPlaylistDate.value = currentPl.service_date || '';
    }
    // Desactivar chips al editar manualmente
    const chips = document.querySelectorAll('.btn-day-chip');
    chips.forEach(c => c.classList.remove('active'));

    if (this.modalNewPlaylist) {
      this.modalNewPlaylist.style.display = 'flex';
      this.inputNewPlaylistName?.focus();
    }
  }

  closeNewPlaylistModal() {
    if (this.modalNewPlaylist) {
      this.modalNewPlaylist.style.display = 'none';
    }
    this.editingPlaylistId = null;
  }

  async saveNewPlaylistFromModal() {
    const serviceDate = this.inputNewPlaylistDate?.value.trim() || this.getTodayDateStr();
    let name = this.inputNewPlaylistName?.value.trim();

    if (!name) {
      name = this.getAutoDayName(serviceDate);
    }

    try {
      if (this.editingPlaylistId) {
        await window.bibleAPI.choruses.updatePlaylist(this.editingPlaylistId, { name, serviceDate });
        const savedId = this.editingPlaylistId;
        this.closeNewPlaylistModal();
        this.activePlaylistId = savedId;
        await this.loadPlaylists();
        if (this.selectCurrentPlaylist) {
          this.selectCurrentPlaylist.value = String(savedId);
        }
        await this.loadPlaylistItems(savedId);
      } else {
        const created = await window.bibleAPI.choruses.createPlaylist({ name, serviceDate });
        this.closeNewPlaylistModal();
        this.activePlaylistId = created.id;
        this.playlistItems = [];

        // Conmutar interfaz a la pestaña Repertorio
        this.currentCategoryFilter = 'playlist';
        const tabBtns = this.categoryTabsContainer?.querySelectorAll('.category-tab-btn');
        tabBtns?.forEach(b => b.classList.toggle('active', b.dataset.cat === 'playlist'));
        if (this.searchInput) {
          this.searchInput.placeholder = 'Buscar corito por título o letra... (Supr / Esc limpia)';
        }
        if (this.repertoireControlBar) {
          this.repertoireControlBar.style.display = 'flex';
        }

        await this.loadPlaylists();
        if (this.selectCurrentPlaylist) {
          this.selectCurrentPlaylist.value = String(this.activePlaylistId);
        }
        await this.loadPlaylistItems(this.activePlaylistId);

        // Abrir de inmediato el selector de cantos para este día creado
        this.openPickChorusModal();
      }
    } catch (err) {
      alert('Error al guardar repertorio: ' + err.message);
    }
  }

  async deleteCurrentPlaylist({ closePickModal = false } = {}) {
    if (!this.activePlaylistId) {
      alert('No hay ningún repertorio seleccionado');
      return;
    }
    const currentPl = this.playlists.find(p => p.id === this.activePlaylistId);
    const plName = currentPl ? currentPl.name : 'este repertorio';
    if (!confirm(`¿Eliminar el repertorio completo "${plName}"?\n\nLos coros seguirán guardados en tu biblioteca.`)) return;

    try {
      await window.bibleAPI.choruses.deletePlaylist(this.activePlaylistId);
      this.activePlaylistId = null;
      this.playlistItems = [];

      if (closePickModal) {
        clearTimeout(this.pickSearchDebounceTimer);
        clearTimeout(this.pickOnlineSearchTimer);
        this.pickOnlineSearchTimer = null;
        this.pendingPickOnlineSearch = null;
        this.pickSearchSeq += 1;
        if (this.modalPickChorus) {
          this.modalPickChorus.style.display = 'none';
        }
      }

      await this.loadPlaylists();
      this.syncRepertoireContextButtons();
    } catch (err) {
      alert('Error al eliminar repertorio: ' + err.message);
    }
  }

  /**
   * Garantiza que el coro actual exista guardado en SQLite (si proviene de Internet con id=null, lo guarda primero)
   * para poder asociarlo a cualquier repertorio o edición sin errores de clave foránea.
   */
  async ensureCurrentChorusPersisted() {
    if (!this.currentChorus) return null;
    if (this.currentChorus.id) return this.currentChorus.id;

    const targetKey = this.normalizeTitleKey(this.currentChorus.title);
    let saved = null;

    if (Array.isArray(this.choruses)) {
      saved = this.choruses.find((c) => this.normalizeTitleKey(c.title) === targetKey) || null;
    }

    if (!saved && typeof window.bibleAPI?.choruses?.getAll === 'function' && !this.chorusesLoaded) {
      try {
        const allRows = await window.bibleAPI.choruses.getAll(null);
        if (Array.isArray(allRows)) {
          this.choruses = allRows;
          this.chorusesLoaded = true;
          saved = allRows.find((c) => this.normalizeTitleKey(c.title) === targetKey) || null;
        }
      } catch {}
    }

    if (!saved) {
      const fallbackLyrics = (
        this.currentChorus.lyrics ||
        (Array.isArray(this.currentChorus.slides) ? this.currentChorus.slides.join('\n\n') : '') ||
        this.currentChorus.title ||
        ''
      ).trim();

      saved = await window.bibleAPI.choruses.create({
        title: this.currentChorus.title,
        lyrics: fallbackLyrics,
        category_id: 1,
        returnExisting: true
      });
      this.chorusesLoaded = false;
    }

    if (!saved?.id) {
      throw new Error('No se pudo guardar el canto antes de añadirlo al repertorio.');
    }

    this.currentChorus = {
      ...saved,
      slides: this.currentChorus.slides?.length ? this.currentChorus.slides : (saved.slides || [])
    };

    if (this.detailCategory && this.currentCategoryFilter !== 'playlist') {
      this.detailCategory.textContent = this.currentCategoryFilter === 'favorites' ? 'Favorito' : 'Coro';
    }
    this.syncDetailFavoriteButton();

    // Sincronizar tarjeta web visible en la lista para evitar duplicados o estados desactualizados
    const cards = Array.from(this.chorusesList?.querySelectorAll?.('.online-item-card') || []);
    cards.forEach((card) => {
      const cardItem = card._chorusItem;
      const cardTitle = cardItem ? (cardItem.artist ? `${cardItem.title} (${cardItem.artist})` : cardItem.title) : '';
      if (cardTitle && this.normalizeTitleKey(cardTitle) === targetKey) {
        const btnSave = card.querySelector?.('.btn-save-online');
        if (btnSave) {
          btnSave.textContent = 'Guardado';
          btnSave.disabled = true;
          btnSave.classList?.remove?.('btn-primary');
          btnSave.classList?.add?.('btn-secondary');
        }
        card.classList?.add?.('picked');
      }
    });

    if (Array.isArray(this.searchResultsItems)) {
      const idx = this.searchResultsItems.findIndex((item) => {
        if (!item?.isOnline) return false;
        const itemTitle = item.artist ? `${item.title} (${item.artist})` : item.title;
        return this.normalizeTitleKey(itemTitle) === targetKey;
      });
      if (idx >= 0) {
        this.searchResultsItems[idx] = { ...saved, isOnline: false };
      }
    }

    return saved.id;
  }

  async addCurrentChorusToPlaylistAndSync(playlistId) {
    const chorusId = await this.ensureCurrentChorusPersisted();
    await window.bibleAPI.choruses.addToPlaylist(playlistId, chorusId);
    this.playlists = await window.bibleAPI.choruses.getPlaylists();
    this.populatePlaylistSelect();
    if (this.selectCurrentPlaylist && this.activePlaylistId === playlistId) {
      this.selectCurrentPlaylist.value = String(this.activePlaylistId);
    }
    if (this.currentCategoryFilter === 'playlist' && this.activePlaylistId === playlistId) {
      await this.loadPlaylistItems(this.activePlaylistId);
    }
    return this.playlists?.find((p) => p.id === playlistId) || null;
  }

  async openAddToPlaylistModal() {
    if (!this.currentChorus) {
      // Si no hay corito seleccionado, abrir directamente el buscador para encontrar cantos por nombre o letra
      this.openPickChorusModal();
      return;
    }

    // Si ya hay un repertorio activo, guardar si viene de Internet y agregarlo directamente con 1 clic
    if (this.activePlaylistId) {
      try {
        const activePl = await this.addCurrentChorusToPlaylistAndSync(this.activePlaylistId);
        alert(`"${this.currentChorus.title}" añadido al repertorio: ${activePl ? activePl.name : 'Culto'}`);
        return;
      } catch (err) {
        alert('Error al agregar al repertorio: ' + err.message);
        return;
      }
    }

    if (this.addToPlaylistChorusTitle) {
      this.addToPlaylistChorusTitle.textContent = this.currentChorus.title;
    }

    // Asegurarse de tener las listas cargadas; si no existe ninguna aún, crear automáticamente el repertorio del día
    this.playlists = await window.bibleAPI.choruses.getPlaylists();
    if ((!this.playlists || this.playlists.length === 0) && typeof window.bibleAPI?.choruses?.createPlaylist === 'function') {
      try {
        const todayStr = this.getTodayDateStr();
        const createdPl = await window.bibleAPI.choruses.createPlaylist({
          name: this.getAutoDayName(todayStr),
          serviceDate: todayStr
        });
        if (createdPl?.id) {
          this.activePlaylistId = createdPl.id;
          const activePl = await this.addCurrentChorusToPlaylistAndSync(this.activePlaylistId);
          alert(`"${this.currentChorus.title}" añadido al repertorio: ${activePl ? activePl.name : createdPl.name}`);
          return;
        }
      } catch (err) {
        alert('Error al agregar al repertorio: ' + err.message);
        return;
      }
    }

    if (this.selectTargetPlaylist) {
      this.selectTargetPlaylist.innerHTML = '';
      if (!this.playlists || this.playlists.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'Sin repertorios. Crea uno primero con "+ Día".';
        this.selectTargetPlaylist.appendChild(opt);
      } else {
        this.playlists.forEach(p => {
          const opt = document.createElement('option');
          opt.value = String(p.id);
          const dateStr = p.service_date ? ` (${p.service_date})` : '';
          opt.textContent = `${p.name}${dateStr} [${p.total_items || 0} cantos]`;
          if (p.id === this.activePlaylistId) opt.selected = true;
          this.selectTargetPlaylist.appendChild(opt);
        });
      }
    }

    if (this.modalAddToPlaylist) {
      this.modalAddToPlaylist.style.display = 'flex';
    }
  }

  closeAddToPlaylistModal() {
    if (this.modalAddToPlaylist) {
      this.modalAddToPlaylist.style.display = 'none';
    }
  }

  async confirmAddToPlaylist() {
    if (!this.currentChorus || !this.selectTargetPlaylist) return;
    const playlistId = parseInt(this.selectTargetPlaylist.value, 10);
    if (!playlistId) {
      alert('Por favor selecciona un repertorio válido');
      return;
    }

    try {
      const targetPl = await this.addCurrentChorusToPlaylistAndSync(playlistId);
      this.closeAddToPlaylistModal();
      alert(`"${this.currentChorus.title}" agregado a: ${targetPl ? targetPl.name : 'Repertorio'}`);
    } catch (err) {
      alert('Error al agregar al repertorio: ' + err.message);
    }
  }

  updatePickModalSubtitle() {
    const count = (this.playlistItems || []).length;
    const activePl = this.playlists?.find(p => p.id === this.activePlaylistId);
    const plName = activePl ? activePl.name : 'Culto';
    if (this.pickChorusSubtitle) {
      this.pickChorusSubtitle.textContent = `${plName} • ${count} ${count === 1 ? 'canto en lista' : 'cantos en lista'}`;
    }
    if (this.pickChorusStatusText) {
      this.pickChorusStatusText.textContent = count > 0 
        ? `${count} cantos agregados a este culto. Escribe para buscar más o pulsa "Listo".`
        : 'Haz clic en cualquier corito para agregarlo al culto';
    }
  }

  openPickChorusModal() {
    if (!this.activePlaylistId) {
      if (this.playlists && this.playlists.length > 0) {
        this.activePlaylistId = this.playlists[0].id;
        if (this.selectCurrentPlaylist) {
          this.selectCurrentPlaylist.value = String(this.activePlaylistId);
        }
      } else {
        this.openNewPlaylistModal();
        return;
      }
    }

    const activePl = this.playlists.find(p => p.id === this.activePlaylistId);
    const pickTitleEl = document.querySelector('#pickChorusModal .modal-title');
    if (pickTitleEl && activePl) {
      pickTitleEl.textContent = `Añadir Cantos a: ${activePl.name}`;
    }
    this.updatePickModalSubtitle();

    if (this.modalPickChorus) {
      this.modalPickChorus.style.display = 'flex';
      if (this.inputPickChorusSearch) {
        this.inputPickChorusSearch.value = '';
        if (this.btnClearPickChorusSearch) {
          this.btnClearPickChorusSearch.style.display = 'none';
        }
        setTimeout(() => {
          this.inputPickChorusSearch?.focus();
          this.inputPickChorusSearch?.select();
        }, 50);
      }
      this.searchAndRenderPickChoruses('');
    }
  }

  async closePickChorusModal() {
    clearTimeout(this.pickSearchDebounceTimer);
    clearTimeout(this.pickOnlineSearchTimer);
    this.pickOnlineSearchTimer = null;
    this.pendingPickOnlineSearch = null;
    this.pickCompletedOnlineQuery = null;
    this.pickLastQuery = null;
    this.pickLastLocalList = [];
    this.pickSearchSeq += 1;
    if (this.modalPickChorus) {
      this.modalPickChorus.style.display = 'none';
    }
    // Asegurar que la vista principal siempre muestre el repertorio del culto
    this.currentCategoryFilter = 'playlist';
    const tabBtns = this.categoryTabsContainer?.querySelectorAll('.category-tab-btn');
    tabBtns?.forEach(b => b.classList.toggle('active', b.dataset.cat === 'playlist'));
    if (this.searchInput) {
      this.searchInput.placeholder = 'Buscar corito por título o letra... (Supr / Esc limpia)';
    }
    if (this.repertoireControlBar) {
      this.repertoireControlBar.style.display = 'flex';
    }

    this.playlists = await window.bibleAPI.choruses.getPlaylists();
    this.populatePlaylistSelect();
    if (this.selectCurrentPlaylist && this.activePlaylistId) {
      this.selectCurrentPlaylist.value = String(this.activePlaylistId);
    }
    if (this.activePlaylistId) {
      await this.loadPlaylistItems(this.activePlaylistId);
    }
  }

  refreshPickModalBadges() {
    if (!this.pickChorusListContainer) return;
    const items = Array.from(this.pickChorusListContainer.querySelectorAll?.('.pick-chorus-item') || []);
    items.forEach((el) => {
      const chId = parseInt(el.dataset?.chorusId, 10);
      if (!chId) return;
      const idx = (this.playlistItems || []).findIndex((it) => it.id === chId);
      const btn = el.querySelector?.('.btn-add-pick, .btn-remove-pick') || el.querySelector?.('.btn-remove-pick');
      if (idx >= 0) {
        el.classList?.add?.('picked');
        if (btn) {
          btn.className = 'btn btn-sm btn-danger-soft btn-remove-pick';
          btn.textContent = `En lista (#${idx + 1}) · Quitar`;
          btn.disabled = false;
        }
      } else {
        el.classList?.remove?.('picked');
        if (btn) {
          btn.className = 'btn btn-sm btn-primary btn-add-pick';
          btn.textContent = '+ Añadir';
          btn.disabled = false;
        }
      }
    });
  }

  /**
   * Conecta cualquier tarjeta de #pickChorusModal (local o web) con acción reversible de añadir y quitar del repertorio.
   */
  attachPickItemToggle({ itemEl, btn, initialChorusId = null, isOnline = false, resolveChorusId }) {
    let resolvedChorusId = initialChorusId;
    let isBusy = false;

    const getPlaylistPos = () => (
      resolvedChorusId
        ? (this.playlistItems || []).findIndex((it) => it.id === resolvedChorusId)
        : -1
    );

    const renderButtonState = () => {
      const idx = getPlaylistPos();
      const inList = idx >= 0;
      if (resolvedChorusId) {
        itemEl.dataset.chorusId = String(resolvedChorusId);
      }
      if (inList) {
        itemEl.classList?.add?.('picked');
        if (btn) {
          btn.className = 'btn btn-sm btn-danger-soft btn-remove-pick';
          btn.textContent = `En lista (#${idx + 1}) · Quitar`;
          btn.disabled = false;
        }
      } else {
        itemEl.classList?.remove?.('picked');
        if (btn) {
          btn.className = 'btn btn-sm btn-primary btn-add-pick';
          btn.textContent = isOnline && !resolvedChorusId ? '+ Añadir y Guardar' : '+ Añadir';
          btn.disabled = false;
        }
      }
    };

    const toggleItem = async () => {
      if (isBusy) return;
      isBusy = true;
      try {
        const currentlyInList = getPlaylistPos() >= 0;
        if (currentlyInList && this.activePlaylistId && resolvedChorusId) {
          if (btn) {
            btn.textContent = 'Quitando...';
            btn.disabled = true;
          }
          await window.bibleAPI.choruses.removeFromPlaylist(this.activePlaylistId, resolvedChorusId);
          this.playlistItems = await window.bibleAPI.choruses.getPlaylistItems(this.activePlaylistId);
          renderButtonState();
        } else {
          if (btn) {
            btn.textContent = isOnline && !resolvedChorusId ? 'Guardando...' : 'Añadiendo...';
            btn.disabled = true;
          }
          if (!resolvedChorusId) {
            resolvedChorusId = await resolveChorusId();
          }
          if (this.activePlaylistId && resolvedChorusId) {
            await window.bibleAPI.choruses.addToPlaylist(this.activePlaylistId, resolvedChorusId);
            this.playlistItems = await window.bibleAPI.choruses.getPlaylistItems(this.activePlaylistId);
          }
          renderButtonState();
        }

        this.updatePickModalSubtitle();
        this.refreshPickModalBadges();
        this.playlists = await window.bibleAPI.choruses.getPlaylists();
        this.populatePlaylistSelect();
        if (this.selectCurrentPlaylist && this.activePlaylistId) {
          this.selectCurrentPlaylist.value = String(this.activePlaylistId);
        }
      } catch (err) {
        renderButtonState();
        alert('Error al actualizar repertorio: ' + err.message);
      } finally {
        isBusy = false;
      }
    };

    renderButtonState();
    btn?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleItem();
    });
    itemEl.addEventListener('click', toggleItem);
  }

  buildPickOnlineItemElement(c) {
    const itemEl = document.createElement('div');
    itemEl.className = 'pick-chorus-item online-item-card';

    itemEl.innerHTML = `
      <div class="pick-chorus-info" style="flex: 1; min-width: 0;">
        <div style="display: flex; align-items: center; gap: 6px;">
          <span class="pick-chorus-title">${c.title}</span>
          <span class="search-internet-badge"><svg class="icon icon-xs" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg> ${c.artist || 'Internet'}</span>
        </div>
        <span class="pick-chorus-preview">${c.match_snippet || ''}</span>
      </div>
      <button class="btn btn-sm btn-primary btn-add-pick" style="flex-shrink: 0;">
        + Añadir y Guardar
      </button>
    `;

    const btnAdd = itemEl.querySelector('.btn-add-pick');
    this.attachPickItemToggle({
      itemEl,
      btn: btnAdd,
      isOnline: true,
      resolveChorusId: async () => {
        const saved = await window.bibleAPI.choruses.create({
          title: c.artist ? `${c.title} (${c.artist})` : c.title,
          lyrics: c.lyrics,
          category_id: 1,
          returnExisting: true
        });
        this.chorusesLoaded = false;
        return saved.id;
      }
    });
    return itemEl;
  }

  async searchAndRenderPickChoruses(queryText, pickReqId = ++this.pickSearchSeq, { immediateOnline = false } = {}) {
    if (!this.pickChorusListContainer) return;
    clearTimeout(this.pickOnlineSearchTimer);
    this.pickOnlineSearchTimer = null;
    this.isPickOnlineSearching = false;
    try {
      const q = (queryText || '').trim();
      if (this.pickLastQuery !== q) {
        this.pickCompletedOnlineQuery = null;
        this.pendingPickOnlineSearch = null;
      }
      if (this.btnClearPickChorusSearch) {
        this.btnClearPickChorusSearch.style.display = q ? 'block' : 'none';
      }

      const results = await window.bibleAPI.choruses.searchSpontaneous(q, 50);
      if (pickReqId !== this.pickSearchSeq || this.isPickOnlineSearching) return;

      const localList = Array.isArray(results) ? results : [];
      this.pickLastQuery = q;
      this.pickLastLocalList = localList;
      const strongLocal = this.hasStrongLocalMatch(q, localList);

      const wantsPickOnline = q.length >= 3 && typeof window.bibleAPI?.choruses?.searchOnline === 'function';
      const pickOnlineGate = wantsPickOnline
        ? await this.checkOnlineChristianEligibility(q)
        : { allowed: false, reason: 'short' };
      if (pickReqId !== this.pickSearchSeq || this.isPickOnlineSearching) return;

      const alwaysOnline = this.alwaysShowOnline !== false;
      const allowPickViaLocal = localList.length > 0 &&
        alwaysOnline &&
        pickOnlineGate.reason !== 'secular_blocked' &&
        pickOnlineGate.reason !== 'secular_genre_without_christian_context';
      const pickGatePassed = Boolean(pickOnlineGate.allowed) || allowPickViaLocal;
      const canPickOnline = wantsPickOnline && pickGatePassed && (alwaysOnline || localList.length === 0);
      const pickBlockedNonChristian = wantsPickOnline && !pickGatePassed;

      this.pickChorusListContainer.innerHTML = '';

      if (localList.length === 0) {
        if (canPickOnline) {
          this.pickChorusListContainer.innerHTML = `
            <div class="online-loading-status" style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
              <div style="font-weight: 600; color: var(--text-primary); margin-bottom: 4px;">Buscando "${this.escapeHtml(q)}" en Internet...</div>
              <div style="font-size: 11px;">Consultando alabanzas, himnos y coros cristianos automáticamente...</div>
            </div>
          `;
        } else if (pickBlockedNonChristian) {
          this.pickChorusListContainer.innerHTML = `
            <div class="online-nonchristian-notice" style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
              <div style="font-weight: 600; color: var(--text-primary); margin-bottom: 4px;">Búsqueda web exclusiva para música cristiana</div>
              <div style="font-size: 11px;">No se consultó Internet para "<strong>${this.escapeHtml(q)}</strong>". Escribe un coro, himno o alabanza cristiana.</div>
            </div>
          `;
        } else {
          this.pickChorusListContainer.innerHTML = `
            <div style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
              No se encontraron coritos locales${q ? ` con "<strong>${this.escapeHtml(q)}</strong>"` : ''}.
            </div>
          `;
        }
      } else {
        localList.forEach(c => {
          const itemEl = document.createElement('div');
          const existingIndex = (this.playlistItems || []).findIndex(it => it.id === c.id);
          const isAlreadyAdded = existingIndex >= 0;
          itemEl.className = `pick-chorus-item ${isAlreadyAdded ? 'picked' : ''}`;
          itemEl.dataset.chorusId = String(c.id);

          const previewText = (c.lyrics || '').split('\n')[0] || '';

          itemEl.innerHTML = `
            <div class="pick-chorus-info" style="flex: 1; min-width: 0;">
              <span class="pick-chorus-title">${c.title}</span>
              <span class="pick-chorus-preview">${c.match_snippet || previewText}</span>
            </div>
            <button class="btn btn-sm ${isAlreadyAdded ? 'btn-danger-soft btn-remove-pick' : 'btn-primary btn-add-pick'}" style="flex-shrink: 0;">
              ${isAlreadyAdded ? `En lista (#${existingIndex + 1}) · Quitar` : '+ Añadir'}
            </button>
          `;

          const btnAdd = itemEl.querySelector('.btn-add-pick, .btn-remove-pick') || itemEl.querySelector('.btn-add-pick');
          this.attachPickItemToggle({
            itemEl,
            btn: btnAdd,
            initialChorusId: c.id,
            isOnline: false,
            resolveChorusId: async () => c.id
          });

          this.pickChorusListContainer.appendChild(itemEl);
        });
      }

      if (canPickOnline) {
        if (immediateOnline && !strongLocal) {
          await this.appendPickModalOnlineResults(q, pickReqId, localList);
        } else {
          const delayMs = localList.length === 0 ? 85 : (strongLocal ? 175 : 95);
          this.pickOnlineSearchTimer = setTimeout(() => {
            this.pickOnlineSearchTimer = null;
            this.appendPickModalOnlineResults(q, pickReqId, localList);
          }, delayMs);
        }
      }
    } catch (err) {
      console.error('[ChorusesController] Error al buscar en selector de cantos:', err);
    }
  }

  async appendPickModalOnlineResults(q, pickReqId, localList) {
    if (pickReqId !== this.pickSearchSeq || !this.pickChorusListContainer) return [];

    const run = (async () => {
      let statusFooter = null;
      if (localList.length > 0) {
        this.pickChorusListContainer.querySelector?.('.online-loading-status')?.remove?.();
        statusFooter = document.createElement('div');
        statusFooter.className = 'online-loading-status';
        statusFooter.style.cssText = 'padding: 6px 10px; font-size: 11px; color: var(--accent-primary); text-align: center; background: rgba(37,99,235,0.06); border-bottom: 1px solid var(--border-default);';
        statusFooter.textContent = `Buscando alabanzas en español para "${q}"...`;
        if (typeof this.pickChorusListContainer.prepend === 'function') {
          this.pickChorusListContainer.prepend(statusFooter);
        } else {
          this.pickChorusListContainer.appendChild(statusFooter);
        }
      }

      try {
        const onlineRaw = await window.bibleAPI.choruses.searchOnline(q);
        if (pickReqId !== this.pickSearchSeq) return [];

        statusFooter?.remove?.();
        this.pickChorusListContainer.querySelector?.('.online-loading-status')?.remove?.();

        const localTitleKeys = new Set(localList.map((c) => this.normalizeTitleKey(c.title)));
        const onlineList = (Array.isArray(onlineRaw) ? onlineRaw : [])
          .filter((c) => c && c.title && !localTitleKeys.has(this.normalizeTitleKey(c.title)));

        this.pickCompletedOnlineQuery = q;

        if (onlineList.length === 0) {
          if (localList.length === 0) {
            this.pickChorusListContainer.innerHTML = `
              <div style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
                <div style="font-weight: 600; color: var(--text-primary);">No se encontraron cantos para "${this.escapeHtml(q)}".</div>
                <div style="margin-top: 4px; font-size: 11px;">Verifica la ortografía o intenta con otra frase.</div>
              </div>
            `;
          }
          return [];
        }

        if (localList.length === 0) {
          this.pickChorusListContainer.innerHTML = '';
        } else {
          this.pickChorusListContainer.querySelectorAll?.('.online-results-header')?.forEach?.((el) => el.remove?.());
          this.pickChorusListContainer.querySelectorAll?.('.online-section-divider')?.forEach?.((el) => el.remove?.());
          this.pickChorusListContainer.querySelectorAll?.('.online-item-card')?.forEach?.((el) => el.remove?.());
        }

        const infoHeader = document.createElement('div');
        infoHeader.className = 'online-results-header';
        infoHeader.style.cssText = 'padding: 6px 10px; font-size: 11px; color: var(--text-muted); border-bottom: 1px solid var(--border-default); display: flex; justify-content: space-between; align-items: center; background: rgba(37,99,235,0.08); border-radius: 4px; margin: 4px 0;';
        infoHeader.innerHTML = `
          <span style="color: var(--accent-primary); font-weight: 600; display: inline-flex; align-items: center; gap: 4px;">
            <svg class="icon icon-xs" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
            <span>Encontrados en Internet (español):</span>
          </span>
          <span style="font-weight: 700; color: var(--text-primary);">${onlineList.length} cantos</span>
        `;

        const strongLocal = this.hasStrongLocalMatch(q, localList);
        const existingLocalItems = localList.length > 0
          ? Array.from(this.pickChorusListContainer.querySelectorAll?.('.pick-chorus-item') || [])
          : [];
        const onlineItemNodes = onlineList.map((c) => this.buildPickOnlineItemElement(c));

        if (localList.length > 0 && !strongLocal && existingLocalItems.length > 0) {
          existingLocalItems.forEach((n) => n.remove?.());
          this.pickChorusListContainer.appendChild(infoHeader);
          onlineItemNodes.forEach((n) => this.pickChorusListContainer.appendChild(n));
          existingLocalItems.forEach((n) => this.pickChorusListContainer.appendChild(n));
        } else if (localList.length > 3 && strongLocal && (this.alwaysShowOnline !== false) && existingLocalItems.length > 3) {
          existingLocalItems.forEach((n) => n.remove?.());
          existingLocalItems.slice(0, 3).forEach((n) => this.pickChorusListContainer.appendChild(n));
          this.pickChorusListContainer.appendChild(infoHeader);
          onlineItemNodes.forEach((n) => this.pickChorusListContainer.appendChild(n));
          existingLocalItems.slice(3).forEach((n) => this.pickChorusListContainer.appendChild(n));
        } else {
          this.pickChorusListContainer.appendChild(infoHeader);
          onlineItemNodes.forEach((n) => this.pickChorusListContainer.appendChild(n));
        }
        return onlineList;
      } catch {
        statusFooter?.remove?.();
        if (pickReqId === this.pickSearchSeq) {
          this.pickCompletedOnlineQuery = q;
          if (localList.length === 0) {
            this.pickChorusListContainer.innerHTML = `
              <div style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
                No se encontraron cantos locales ni en Internet para "${this.escapeHtml(q)}".
              </div>
            `;
          }
        }
        return [];
      } finally {
        if (this.pendingPickOnlineSearch?.reqId === pickReqId) {
          this.pendingPickOnlineSearch = null;
        }
      }
    })();

    this.pendingPickOnlineSearch = { query: q, reqId: pickReqId, promise: run };
    return run;
  }

  /**
   * Completa cualquier búsqueda pendiente en el modal de Repertorio cuando el usuario pulsa Enter.
   */
  async handlePickModalEnterAction() {
    const q = (this.inputPickChorusSearch?.value || '').trim();
    clearTimeout(this.pickSearchDebounceTimer);
    if (!q) {
      const firstBtn = this.pickChorusListContainer?.querySelector('.btn-add-pick:not(:disabled)');
      firstBtn?.click();
      return false;
    }

    const wantsPickOnline = q.length >= 3 && typeof window.bibleAPI?.choruses?.searchOnline === 'function';
    const pickGate = wantsPickOnline ? await this.checkOnlineChristianEligibility(q) : { allowed: false };
    const canSearchOnline = wantsPickOnline && Boolean(pickGate.allowed);
    let fetchedOnlineNow = false;

    if (
      this.pendingPickOnlineSearch &&
      this.pendingPickOnlineSearch.query === q &&
      this.pendingPickOnlineSearch.reqId === this.pickSearchSeq
    ) {
      const wasDone = this.pickCompletedOnlineQuery === q;
      const online = await this.pendingPickOnlineSearch.promise;
      fetchedOnlineNow = !wasDone && Array.isArray(online) && online.length > 0;
    } else if (this.pickLastQuery !== q) {
      clearTimeout(this.pickOnlineSearchTimer);
      this.pickOnlineSearchTimer = null;
      await this.searchAndRenderPickChoruses(q, ++this.pickSearchSeq, { immediateOnline: true });
      fetchedOnlineNow = canSearchOnline && this.pickCompletedOnlineQuery === q &&
        Boolean(this.pickChorusListContainer?.querySelector('.online-item-card'));
    } else if (canSearchOnline && this.pickCompletedOnlineQuery !== q) {
      const strongLocal = this.hasStrongLocalMatch(q, this.pickLastLocalList || []);
      if (!strongLocal || (this.pickLastLocalList || []).length === 0) {
        clearTimeout(this.pickOnlineSearchTimer);
        this.pickOnlineSearchTimer = null;
        const online = await this.appendPickModalOnlineResults(q, this.pickSearchSeq, this.pickLastLocalList || []);
        fetchedOnlineNow = Array.isArray(online) && online.length > 0;
      }
    }

    if (fetchedOnlineNow) {
      if (this.pickChorusListContainer) {
        this.pickChorusListContainer.scrollTop = 0;
      }
      return true;
    }

    const firstOnlineBtn = this.pickChorusListContainer?.querySelector('.online-item-card .btn-add-pick:not(:disabled)');
    const firstBtn = (
      !this.hasStrongLocalMatch(q, this.pickLastLocalList || []) && firstOnlineBtn
    ) || this.pickChorusListContainer?.querySelector('.btn-add-pick:not(:disabled)');

    if (firstBtn) {
      firstBtn.click();
      return true;
    }
    return false;
  }

  async executePickModalOnlineSearch(queryText) {
    const q = (queryText || '').trim();
    if (!q || !this.pickChorusListContainer) return;

    this.isPickOnlineSearching = true;

    if (this.pickModalInternetPrompt) {
      this.pickModalInternetPrompt.style.display = 'none';
    }

    this.pickChorusListContainer.innerHTML = `
      <div style="padding: 30px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
        <svg class="icon" style="width: 32px; height: 32px; margin-bottom: 8px; opacity: 0.5;" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
        <div style="font-weight: 600; color: #FFFFFF; margin-bottom: 4px;">Buscando "${q}" en Internet...</div>
        <div style="font-size: 11px;">Consultando base de datos de alabanzas y letras cristianas...</div>
      </div>
    `;

    try {
      const onlineResults = await window.bibleAPI.choruses.searchOnline(q);
      this.pickChorusListContainer.innerHTML = '';

      if (!onlineResults || onlineResults.length === 0) {
        this.pickChorusListContainer.innerHTML = `
          <div style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
            <svg class="icon" style="width: 28px; height: 28px; margin-bottom: 6px; opacity: 0.5;" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
            <div style="font-weight: 600; color: var(--text-primary);">No se encontraron cantos en internet para "${q}".</div>
            <div style="margin-top: 4px; font-size: 11px;">Verifica la ortografía o intenta con otra palabra clave.</div>
          </div>
        `;
        return;
      }

      const infoHeader = document.createElement('div');
      infoHeader.style.cssText = 'padding: 6px 10px; font-size: 11px; color: var(--text-muted); border-bottom: 1px solid var(--border-default); display: flex; justify-content: space-between; align-items: center; background: rgba(37,99,235,0.08); border-radius: 4px; margin-bottom: 6px;';
      infoHeader.innerHTML = `
        <span style="color: var(--accent-primary); font-weight: 600; display: inline-flex; align-items: center; gap: 4px;">
          <svg class="icon icon-xs" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
          <span>Encontrados en Internet (Se guardarán en biblioteca):</span>
        </span>
        <span style="font-weight: 700; color: var(--text-primary);">${onlineResults.length} cantos</span>
      `;
      this.pickChorusListContainer.appendChild(infoHeader);

      onlineResults.forEach(c => {
        const itemEl = document.createElement('div');
        itemEl.className = 'pick-chorus-item';

        itemEl.innerHTML = `
          <div class="pick-chorus-info" style="flex: 1; min-width: 0;">
            <div style="display: flex; align-items: center; gap: 6px;">
              <span class="pick-chorus-title">${c.title}</span>
              <span class="search-internet-badge"><svg class="icon icon-xs" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg> ${c.artist || 'Internet'}</span>
            </div>
            <span class="pick-chorus-preview">${c.match_snippet}</span>
          </div>
          <button class="btn btn-sm btn-primary btn-add-pick" style="flex-shrink: 0;">
            + Añadir y Guardar
          </button>
        `;

        const btnAdd = itemEl.querySelector('.btn-add-pick');

        const doAddOnline = async () => {
          if (btnAdd.disabled) return;
          try {
            btnAdd.textContent = 'Guardando...';
            btnAdd.disabled = true;

            const saved = await window.bibleAPI.choruses.create({
              title: c.artist ? `${c.title} (${c.artist})` : c.title,
              lyrics: c.lyrics,
              category_id: 2
            });

            if (this.activePlaylistId) {
              await window.bibleAPI.choruses.addToPlaylist(this.activePlaylistId, saved.id);
              this.playlistItems = await window.bibleAPI.choruses.getPlaylistItems(this.activePlaylistId);
              btnAdd.textContent = `Guardado (#${this.playlistItems.length})`;
            } else {
              btnAdd.textContent = 'Guardado en Biblioteca';
            }

            btnAdd.classList.remove('btn-primary');
            btnAdd.classList.add('btn-secondary');
            itemEl.classList.add('picked');
            this.updatePickModalSubtitle();

            this.playlists = await window.bibleAPI.choruses.getPlaylists();
            this.populatePlaylistSelect();
          } catch (err) {
            btnAdd.disabled = false;
            btnAdd.textContent = '+ Añadir y Guardar';
            alert('Error al guardar canto de internet: ' + err.message);
          }
        };

        btnAdd.addEventListener('click', (e) => {
          e.stopPropagation();
          doAddOnline();
        });
        itemEl.addEventListener('click', doAddOnline);

        this.pickChorusListContainer.appendChild(itemEl);
      });
    } catch (err) {
      console.error('[ChorusesController] Error al buscar cantos en internet:', err);
      this.pickChorusListContainer.innerHTML = `
        <div style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
          Error al consultar internet: ${err.message}. Verifica tu conexión de red.
        </div>
      `;
    }
  }

  async executeInternetSearch(queryText) {
    const q = (queryText || '').trim();
    if (!q || !this.chorusesList) return;

    this.isOnlineSearching = true;
    const reqId = ++this.searchRequestSeq;

    this.chorusesList.innerHTML = `
      <div style="padding: 30px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
        <svg class="icon" style="width: 32px; height: 32px; margin-bottom: 8px; opacity: 0.5;" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
        <div style="font-weight: 600; color: var(--text-primary); margin-bottom: 4px;">Buscando "${q}" en Internet...</div>
        <div style="font-size: 11px;">Consultando base de datos de alabanzas y letras cristianas...</div>
      </div>
    `;

    try {
      const onlineResults = await window.bibleAPI.choruses.searchOnline(q);
      if (reqId !== this.searchRequestSeq) return;
      this.chorusesList.innerHTML = '';

      if (!onlineResults || onlineResults.length === 0) {
        this.chorusesList.innerHTML = `
          <div style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
            <svg class="icon" style="width: 28px; height: 28px; margin-bottom: 6px; opacity: 0.5;" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
            <div style="font-weight: 600; color: var(--text-primary);">No se encontraron cantos en internet para "${q}".</div>
            <div style="margin-top: 4px; font-size: 11px;">Intenta con otra palabra o revisa tu conexión a internet.</div>
          </div>
        `;
        return;
      }

      const infoHeader = document.createElement('div');
      infoHeader.style.cssText = 'padding: 6px 10px; font-size: 11px; color: var(--text-muted); border-bottom: 1px solid var(--border-default); display: flex; justify-content: space-between; align-items: center; background: rgba(37,99,235,0.08);';
      infoHeader.innerHTML = `
        <span style="color: var(--accent-primary); font-weight: 600; display: inline-flex; align-items: center; gap: 4px;">
          <svg class="icon icon-xs" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
          <span>Encontrados en Internet:</span>
        </span>
        <span style="font-weight: 700; color: var(--text-primary);">${onlineResults.length} cantos</span>
      `;
      this.chorusesList.appendChild(infoHeader);

      const isRepMode = this.currentCategoryFilter === 'playlist' && Boolean(this.activePlaylistId);
      const tagged = onlineResults.map((c) => ({ ...c, isOnline: true }));
      tagged.forEach((c) => {
        this.chorusesList.appendChild(this.buildOnlineChorusCardElement(c, { isRepMode }));
      });
      this.searchResultsItems = tagged;
      if (tagged.length > 0) {
        this.updateSearchKeyboardSelection(0);
        this.selectOnlineChorus(tagged[0]);
      }
    } catch (err) {
      console.error('[ChorusesController] Error al buscar en internet:', err);
      this.chorusesList.innerHTML = `
        <div style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
          Error al consultar internet: ${this.escapeHtml(err.message)}. Verifica tu conexión.
        </div>
      `;
    } finally {
      this.isOnlineSearching = false;
    }
  }

  selectOnlineChorus(item) {
    this.currentChorus = {
      id: null,
      title: item.artist ? `${item.title} (${item.artist})` : item.title,
      lyrics: item.lyrics,
      slides: item.slides || [],
      isOnline: true,
      artist: item.artist
    };
    this.selectedSlideIndex = 0;

    const cards = this.chorusesList?.querySelectorAll('.chorus-item-card') || [];
    cards.forEach((card) => {
      card.classList.toggle('active', card._chorusItem === item);
    });

    this.detailTitle.textContent = this.currentChorus.title;
    this.detailCategory.textContent = item.artist ? item.artist : 'Internet';

    this.renderSlides(item.slides || []);
    this.syncRepertoireContextButtons();
    this.syncDetailFavoriteButton();
  }

  renderPlaylistSearchResults(results) {
    this.cancelPendingListRender();
    this.chorusesList.innerHTML = '';
    if (!results || !results.length) {
      this.chorusesList.innerHTML = `
        <div style="padding: 24px 16px; color: var(--text-muted); text-align: center; font-size: 13px;">
          No se encontraron coros por título o letra.
        </div>
      `;
      return;
    }

    const currentPl = this.playlists.find(p => p.id === this.activePlaylistId);
    const existingIds = new Set(this.playlistItems.map(item => item.id));

    const infoHeader = document.createElement('div');
    infoHeader.className = 'local-section-header';
    infoHeader.style.cssText = 'padding: 6px 10px; font-size: 11px; color: var(--text-muted); border-bottom: 1px solid var(--border-default); display: flex; justify-content: space-between; align-items: center; background: rgba(37,99,235,0.06);';
    infoHeader.innerHTML = `
      <span>Resultados para añadir a: <strong style="color: var(--text-primary);">${currentPl ? currentPl.name : 'Culto'}</strong></span>
      <span style="font-weight: 700; color: var(--accent-primary);">${results.length} cantos</span>
    `;
    this.chorusesList.appendChild(infoHeader);

    results.forEach(c => {
      const card = document.createElement('div');
      card.className = `chorus-item-card ${this.currentChorus && this.currentChorus.id === c.id ? 'active' : ''}`;
      card.dataset.id = c.id;

      const previewText = (c.lyrics || '').split('\n')[0] || '';
      const isAlreadyAdded = existingIds.has(c.id);

      card.innerHTML = `
        <div class="chorus-card-header">
          <div style="display: flex; align-items: center; min-width: 0; gap: 6px; flex: 1;">
            <span class="chorus-card-title">${c.title}</span>
          </div>
          <div class="playlist-search-card-actions" style="display: flex; align-items: center; gap: 4px; flex-shrink: 0;">
            <button class="btn btn-sm ${isAlreadyAdded ? 'btn-danger-soft' : 'btn-primary'} btn-quick-add-rep" style="font-size: 10px; padding: 2px 7px; flex-shrink: 0;">
              ${isAlreadyAdded ? 'Quitar' : '+ Añadir'}
            </button>
          </div>
        </div>
        <div class="chorus-card-snippet">${c.match_snippet || previewText}</div>
      `;

      const btnAdd = card.querySelector('.btn-quick-add-rep');
      const repSearchActions = card.querySelector('.playlist-search-card-actions');
      if (repSearchActions) {
        repSearchActions.insertBefore(this.buildCardFavoriteButton(c), btnAdd);
      }
      let addedNow = isAlreadyAdded;
      btnAdd?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (addedNow) {
          await window.bibleAPI.choruses.removeFromPlaylist(this.activePlaylistId, c.id);
          existingIds.delete(c.id);
          addedNow = false;
          btnAdd.textContent = '+ Añadir';
          btnAdd.classList.remove('btn-danger-soft');
          btnAdd.classList.add('btn-primary');
        } else {
          await window.bibleAPI.choruses.addToPlaylist(this.activePlaylistId, c.id);
          existingIds.add(c.id);
          addedNow = true;
          btnAdd.textContent = 'En culto · Quitar';
          btnAdd.classList.remove('btn-primary');
          btnAdd.classList.add('btn-danger-soft');
        }

        this.playlistItems = await window.bibleAPI.choruses.getPlaylistItems(this.activePlaylistId);
        this.playlists = await window.bibleAPI.choruses.getPlaylists();
        this.populatePlaylistSelect();
        if (this.selectCurrentPlaylist) {
          this.selectCurrentPlaylist.value = String(this.activePlaylistId);
        }
        if (this.chorusCountHeader) {
          const activePl = this.playlists.find(p => p.id === this.activePlaylistId);
          this.chorusCountHeader.textContent = `${activePl ? activePl.name : 'Repertorio'} (${this.playlistItems.length})`;
        }
        this.syncRepertoireContextButtons();
      });

      card.addEventListener('click', () => this.selectChorus(c.id));
      this.chorusesList.appendChild(card);
    });
  }

  buildLocalChorusCardElement(c) {
    const card = document.createElement('div');
    card.className = `chorus-item-card ${this.currentChorus && this.currentChorus.id === c.id ? 'active' : ''}`;
    card.dataset.id = c.id;

    const previewText = c.match_snippet || (c.lyrics || '').split('\n')[0] || '';
    card.innerHTML = `
      <div class="chorus-card-header">
        <span class="chorus-card-title">${c.title}</span>
      </div>
      <div class="chorus-card-snippet">${previewText}</div>
    `;

    const header = card.querySelector('.chorus-card-header');
    header?.appendChild?.(this.buildCardFavoriteButton(c));

    card.addEventListener('click', () => this.selectChorus(c.id));
    return card;
  }

  renderChorusesList(list, { favoritesMode = false, query = '' } = {}) {
    this.cancelPendingListRender();
    const renderSeq = this.renderListSeq;
    this.chorusesList.innerHTML = '';

    if (!list || !list.length) {
      if (favoritesMode && !query) {
        this.chorusesList.innerHTML = `
          <div class="favorites-empty-state" style="padding: 28px 16px; color: var(--text-muted); text-align: center; font-size: 13px; line-height: 1.6;">
            <svg class="icon" style="width: 30px; height: 30px; margin-bottom: 8px; color: #F43F5E; opacity: 0.85;" viewBox="0 0 24 24"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
            <div style="font-weight: 700; color: var(--text-primary); margin-bottom: 4px;">Aún no tienes coros favoritos</div>
            <p style="margin: 0 0 12px 0; font-size: 12px;">Toca el corazón ♥ en cualquier coro al buscar para guardarlo y encontrarlo rápido aquí.</p>
            <button id="btnGoToAllChoruses" class="btn btn-sm btn-primary" style="margin: 0 auto;">Explorar Coros</button>
          </div>
        `;
        const goBtn = this.chorusesList.querySelector?.('#btnGoToAllChoruses') || document.getElementById('btnGoToAllChoruses');
        goBtn?.addEventListener?.('click', () => this.switchChorusCategoryTab(''));
      } else {
        const emptyMsg = favoritesMode && query
          ? `No se encontraron coros favoritos para "<strong>${this.escapeHtml(query)}</strong>".`
          : 'No se encontraron coros coincidentes.';
        this.chorusesList.innerHTML = `
          <div style="padding: 20px; color: var(--text-muted); text-align: center; font-size: 13px;">
            ${emptyMsg}
          </div>
        `;
      }
      return;
    }

    const appendSlice = (start, end) => {
      const target = typeof document.createDocumentFragment === 'function'
        ? document.createDocumentFragment()
        : this.chorusesList;
      for (let i = start; i < end && i < list.length; i += 1) {
        target.appendChild(this.buildLocalChorusCardElement(list[i]));
      }
      if (target !== this.chorusesList) {
        this.chorusesList.appendChild(target);
      }
    };

    const canChunk = typeof requestAnimationFrame === 'function' && list.length > 60;
    const initialEnd = canChunk ? 60 : list.length;
    appendSlice(0, initialEnd);

    if (canChunk) {
      let cursor = initialEnd;
      const step = () => {
        if (renderSeq !== this.renderListSeq) return;
        const nextEnd = Math.min(cursor + 140, list.length);
        appendSlice(cursor, nextEnd);
        cursor = nextEnd;
        if (cursor < list.length) {
          this.renderRafId = requestAnimationFrame(step);
        } else {
          this.renderRafId = null;
        }
      };
      this.renderRafId = requestAnimationFrame(step);
    }
  }

  async selectChorus(chorusId) {
    try {
      const detailed = await window.bibleAPI.choruses.getById(chorusId);
      if (!detailed) return;

      this.currentChorus = detailed;
      this.selectedSlideIndex = 0;

      // Actualizar tarjeta activa en lista
      const cards = this.chorusesList.querySelectorAll('.chorus-item-card');
      cards.forEach(card => {
        if (parseInt(card.dataset.id, 10) === chorusId) card.classList.add('active');
        else card.classList.remove('active');
      });

      this.detailTitle.textContent = detailed.title;
      if (this.detailCategory) {
        this.detailCategory.textContent = this.currentCategoryFilter === 'playlist'
          ? 'Repertorio'
          : (this.currentCategoryFilter === 'favorites' ? 'Favorito' : 'Coro');
      }

      this.renderSlides(detailed.slides || []);
      this.syncRepertoireContextButtons();
      this.syncDetailFavoriteButton();
    } catch (err) {
      console.error('[ChorusesController] Error al seleccionar corito:', err);
    }
  }

  renderSlides(slides) {
    this.slidesContainer.innerHTML = '';
    if (!slides.length) {
      this.slidesContainer.innerHTML = `
        <div style="padding: 20px; color: var(--text-muted); text-align: center;">
          Este corito no contiene diapositivas válidas.
        </div>
      `;
      return;
    }

    slides.forEach((slideText, index) => {
      const slideCard = document.createElement('div');
      slideCard.className = `slide-card ${index === this.selectedSlideIndex ? 'active' : ''}`;
      slideCard.dataset.slideIndex = index;
      slideCard.innerHTML = `
        <div class="slide-num-badge">Diapositiva ${index + 1} de ${slides.length}</div>
        <div class="slide-body-text">${slideText}</div>
        <div style="font-size: 10px; color: var(--text-muted); text-align: right;">${slideText.split('\n').length} líneas</div>
      `;

      slideCard.addEventListener('click', () => {
        const wasProjecting = this.isCurrentlyProjecting;
        this.selectSlideByIndex(index);
        if (!wasProjecting) {
          this.projectSelectedSlide();
        }
      });

      this.slidesContainer.appendChild(slideCard);
    });
  }

  selectSlideByIndex(index) {
    if (!this.currentChorus || !this.currentChorus.slides) return;
    if (index < 0 || index >= this.currentChorus.slides.length) return;

    this.selectedSlideIndex = index;

    const cards = this.slidesContainer.querySelectorAll('.slide-card');
    cards.forEach((card, idx) => {
      if (idx === index) {
        card.classList.add('active');
        card.scrollIntoView({ behavior: 'auto', block: 'nearest' });
      } else {
        card.classList.remove('active');
      }
    });

    if (this.isCurrentlyProjecting) {
      this.projectSelectedSlide();
    }
  }

  nextSlide() {
    if (!this.currentChorus || !this.currentChorus.slides) return;
    if (this.selectedSlideIndex < this.currentChorus.slides.length - 1) {
      this.selectSlideByIndex(this.selectedSlideIndex + 1);
    }
  }

  prevSlide() {
    if (!this.currentChorus || !this.currentChorus.slides) return;
    if (this.selectedSlideIndex > 0) {
      this.selectSlideByIndex(this.selectedSlideIndex - 1);
    }
  }

  async projectSelectedSlide() {
    if (!this.currentChorus || !this.currentChorus.slides) return;
    let slideText = this.currentChorus.slides[this.selectedSlideIndex];
    if (!slideText) return;

    if (this.checkUppercase && this.checkUppercase.checked) {
      slideText = slideText.toUpperCase();
    }

    const payload = {
      title: this.currentChorus.title,
      slideText,
      chorusId: this.currentChorus.id || null,
      slideIndex: this.selectedSlideIndex,
      slideTransition: this.toolbar?.slideTransition || 'fade',
      refPosition: this.selectChorusRefPosition ? this.selectChorusRefPosition.value : 'top',
      background: this.bgPicker ? this.bgPicker.currentBackground : null,
      textColor: this.bgPicker ? this.bgPicker.textColor : 'white'
    };

    await window.bibleAPI.choruses.projectSlide(payload);

    this.isCurrentlyProjecting = true;

    // Actualizar indicador EN AIRE en la barra inferior
    if (this.liveStatusRef) {
      this.liveStatusRef.textContent = `${this.currentChorus.title} (D${this.selectedSlideIndex + 1})`;
    }
    if (this.liveStatusBadge) {
      this.liveStatusBadge.classList.add('live');
    }

    // Resaltar diapositiva en emisión
    const cards = this.slidesContainer.querySelectorAll('.slide-card');
    cards.forEach((card, idx) => {
      if (idx === this.selectedSlideIndex) card.classList.add('projected');
      else card.classList.remove('projected');
    });
  }

  // --- MODAL DE GESTIÓN (CREAR / EDITAR) ---

  openCreateModal() {
    this.editingChorusId = null;
    this.editingChorusCategoryId = 1;
    this.modalTitle.textContent = 'Registrar Nuevo Coro';
    this.inputTitle.value = '';
    this.textareaLyrics.value = '';
    if (this.selectCategory) {
      this.selectCategory.value = '1';
    }
    this.modal.style.display = 'flex';
    this.inputTitle.focus();
  }

  openEditModal() {
    if (!this.currentChorus) return;
    this.editingChorusId = this.currentChorus.id;
    this.editingChorusCategoryId = this.currentChorus.category_id || 1;
    this.modalTitle.textContent = `Editar: ${this.currentChorus.title}`;
    this.inputTitle.value = this.currentChorus.title;
    this.textareaLyrics.value = this.currentChorus.lyrics;
    if (this.selectCategory) {
      this.selectCategory.value = String(this.editingChorusCategoryId);
    }
    this.modal.style.display = 'flex';
    this.inputTitle.focus();
  }

  closeModal() {
    this.modal.style.display = 'none';
    this.editingChorusId = null;
  }

  async saveChorusFromModal() {
    const title = this.inputTitle.value.trim();
    const lyrics = this.textareaLyrics.value.trim();
    const categoryId = parseInt(this.selectCategory?.value || String(this.editingChorusCategoryId || 1), 10) || 1;

    if (!title || !lyrics) {
      alert('Por favor ingresa un título y la letra del coro.');
      return;
    }

    try {
      let savedItem = null;
      if (this.editingChorusId) {
        savedItem = await window.bibleAPI.choruses.update(this.editingChorusId, {
          title,
          lyrics,
          category_id: categoryId
        });
      } else {
        savedItem = await window.bibleAPI.choruses.create({
          title,
          lyrics,
          category_id: categoryId,
          returnExisting: Boolean(this.currentChorus?.isOnline)
        });
      }
      this.chorusesLoaded = false;
      this.favoritesLoaded = false;
      this.closeModal();
      await this.reloadActiveTabList({ preserveSelection: Boolean(savedItem?.id), forceRefresh: true });
      if (savedItem?.id) {
        await this.selectChorus(savedItem.id);
      }
    } catch (err) {
      alert(err.message);
    }
  }

  async deleteCurrentChorus() {
    if (!this.currentChorus) return;
    if (!this.currentChorus.id) {
      alert('Este canto de Internet aún no está guardado en tu biblioteca.');
      return;
    }
    if (!confirm(`¿Eliminar definitivamente el coro "${this.currentChorus.title}"?`)) return;

    try {
      await window.bibleAPI.choruses.delete(this.currentChorus.id);
      this.chorusesLoaded = false;
      this.favoritesLoaded = false;
      this.currentChorus = null;
      await this.reloadActiveTabList({ preserveSelection: false, forceRefresh: true });
    } catch (err) {
      alert(err.message);
    }
  }

  bindEvents() {
    // 1. Modo Espontáneo: Búsqueda reactiva fluida (Local + Internet directo sin botones)
    this.searchInput?.addEventListener('input', () => {
      this.quickBuffer = this.searchInput.value;
      this.scheduleChorusSearch(45, { showFloatingHud: false });
    });

    this.btnClearSearch?.addEventListener('click', async () => {
      await this.resetChorusSearchView({ preserveSelection: true });
      this.searchInput?.focus();
    });

    this.btnAlwaysShowOnline?.addEventListener('click', async () => {
      await this.setAlwaysShowOnline(!(this.alwaysShowOnline !== false));
      this.searchInput?.focus();
    });

    // 2. Modo Espontáneo en buscador: Flechas, Delete/Supr inteligente, Esc y Enter para proyectar
    this.searchInput?.addEventListener('keydown', async (e) => {
      if (e.key === 'Delete') {
        const val = this.searchInput.value || '';
        const atEndNoSel = (
          this.searchInput.selectionStart === val.length &&
          this.searchInput.selectionEnd === val.length
        );
        if ((e.ctrlKey || atEndNoSel) && val.length > 0) {
          e.preventDefault();
          await this.smartDeleteChorusSearch('all');
          return;
        }
      }

      if (e.key === 'Escape') {
        if (this.searchInput.value) {
          e.preventDefault();
          await this.smartDeleteChorusSearch('all');
        } else {
          this.searchInput.blur();
        }
        return;
      }

      if (e.key === 'ArrowDown' && this.searchResultsItems.length > 0) {
        e.preventDefault();
        const nextIdx = (this.activeSearchIndex + 1) % this.searchResultsItems.length;
        this.updateSearchKeyboardSelection(nextIdx);
        return;
      }

      if (e.key === 'ArrowUp' && this.searchResultsItems.length > 0) {
        e.preventDefault();
        const prevIdx = this.activeSearchIndex <= 0
          ? this.searchResultsItems.length - 1
          : this.activeSearchIndex - 1;
        this.updateSearchKeyboardSelection(prevIdx);
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        await this.handleSearchEnterAction(this.searchInput.value || '', { fromHud: false });
      }
    });

    // 3. Proyectar diapositiva activa (botón superior; botones inferiores los gestiona ProjectionToolbarController)
    this.btnProjectSlide?.addEventListener('click', () => this.projectSelectedSlide());

    // 5. Cambio de mayúsculas
    this.checkUppercase?.addEventListener('change', async () => {
      if (this.isCurrentlyProjecting) {
        await this.projectSelectedSlide();
      }
    });

    // 6. Modal CRUD de Coritos y Botón Favorito en Detalle
    this.btnToggleFavoriteCurrent?.addEventListener('click', () => {
      this.toggleFavoriteForItem(this.currentChorus, this.btnToggleFavoriteCurrent);
    });
    this.btnOpenModal?.addEventListener('click', () => this.openCreateModal());
    this.btnEdit?.addEventListener('click', () => this.openEditModal());
    this.btnDelete?.addEventListener('click', () => this.deleteCurrentChorus());
    this.btnCloseModal?.addEventListener('click', () => this.closeModal());
    this.btnCancelModal?.addEventListener('click', () => this.closeModal());
    this.btnSave?.addEventListener('click', () => this.saveChorusFromModal());

    // 7. Repertorios / Listas de Culto del Día
    this.selectCurrentPlaylist?.addEventListener('change', async () => {
      const val = parseInt(this.selectCurrentPlaylist.value, 10);
      if (val) {
        this.activePlaylistId = val;
        await this.loadPlaylistItems(this.activePlaylistId);
      }
    });

    this.btnOpenNewPlaylistModal?.addEventListener('click', () => this.openNewPlaylistModal());
    this.btnEditCurrentPlaylist?.addEventListener('click', () => this.openEditPlaylistModal());
    this.btnCloseNewPlaylistModal?.addEventListener('click', () => this.closeNewPlaylistModal());
    this.btnCancelNewPlaylist?.addEventListener('click', () => this.closeNewPlaylistModal());
    this.btnSaveNewPlaylist?.addEventListener('click', () => this.saveNewPlaylistFromModal());
    this.btnDeleteCurrentPlaylist?.addEventListener('click', () => this.deleteCurrentPlaylist());

    // Actualización automática del nombre al cambiar la fecha del culto
    this.inputNewPlaylistDate?.addEventListener('change', () => {
      if (!this.editingPlaylistId && this.inputNewPlaylistDate?.value) {
        document.querySelectorAll('.btn-day-chip').forEach(c => c.classList.remove('active'));
        if (this.inputNewPlaylistName) {
          this.inputNewPlaylistName.value = this.getAutoDayName(this.inputNewPlaylistDate.value);
        }
      }
    });

    // Chips de selección rápida de día
    document.querySelectorAll('.btn-day-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.btn-day-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const preset = chip.dataset.preset;
        if (preset) this.applyDayPreset(preset);
      });
    });

    // Crear al pulsar Enter dentro de los inputs del modal
    const onEnterSubmitPlaylist = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.saveNewPlaylistFromModal();
      }
    };
    this.inputNewPlaylistDate?.addEventListener('keydown', onEnterSubmitPlaylist);
    this.inputNewPlaylistName?.addEventListener('keydown', onEnterSubmitPlaylist);

    this.btnAddToRepertoire?.addEventListener('click', () => this.openAddToPlaylistModal());
    this.btnRemoveFromActivePlaylist?.addEventListener('click', () => {
      if (this.currentChorus?.id) {
        this.removeChorusFromActivePlaylist(this.currentChorus.id, this.currentChorus.title);
      }
    });
    this.btnCloseAddToPlaylistModal?.addEventListener('click', () => this.closeAddToPlaylistModal());
    this.btnCancelAddToPlaylist?.addEventListener('click', () => this.closeAddToPlaylistModal());
    this.btnConfirmAddToPlaylist?.addEventListener('click', () => this.confirmAddToPlaylist());

    this.btnOpenPickChorusModal?.addEventListener('click', () => this.openPickChorusModal());
    this.btnDeletePlaylistFromPick?.addEventListener('click', () => this.deleteCurrentPlaylist({ closePickModal: true }));
    this.btnClosePickChorusModal?.addEventListener('click', () => this.closePickChorusModal());
    this.btnClosePickChorusDone?.addEventListener('click', () => this.closePickChorusModal());

    this.inputPickChorusSearch?.addEventListener('input', () => {
      if (this.pickSearchDebounceTimer) clearTimeout(this.pickSearchDebounceTimer);
      clearTimeout(this.pickOnlineSearchTimer);
      this.pickOnlineSearchTimer = null;
      const val = this.inputPickChorusSearch.value.trim();
      const pickReqId = ++this.pickSearchSeq;
      this.pickSearchDebounceTimer = setTimeout(() => {
        this.searchAndRenderPickChoruses(val, pickReqId);
      }, 40);
    });

    this.btnClearPickChorusSearch?.addEventListener('click', () => {
      if (this.inputPickChorusSearch) {
        this.inputPickChorusSearch.value = '';
        this.inputPickChorusSearch.focus();
        this.searchAndRenderPickChoruses('');
      }
    });

    this.inputPickChorusSearch?.addEventListener('keydown', async (e) => {
      if (e.key === 'Delete') {
        const val = this.inputPickChorusSearch.value || '';
        const atEnd = (
          this.inputPickChorusSearch.selectionStart === val.length &&
          this.inputPickChorusSearch.selectionEnd === val.length
        );
        if ((e.ctrlKey || atEnd) && val.length > 0) {
          e.preventDefault();
          this.inputPickChorusSearch.value = '';
          this.searchAndRenderPickChoruses('');
          return;
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        await this.handlePickModalEnterAction();
      } else if (e.key === 'Escape') {
        if (this.inputPickChorusSearch.value) {
          e.preventDefault();
          this.inputPickChorusSearch.value = '';
          this.searchAndRenderPickChoruses('');
        } else {
          this.closePickChorusModal();
        }
      }
    });

    // Mantener foco en el buscador del selector al hacer clic en el diálogo
    document.querySelector('#pickChorusModal .modal-card')?.addEventListener('click', (e) => {
      if (!['BUTTON', 'INPUT', 'TEXTAREA'].includes(e.target.tagName) && !e.target.closest('.pick-chorus-item')) {
        this.inputPickChorusSearch?.focus();
      }
    });

    // 7. Modal de Atajos de Teclado
    const shortcutsModal = document.getElementById('chorusShortcutsModal');
    const btnOpenShortcuts = document.getElementById('btnOpenChorusShortcutsModal');
    const btnCloseShortcuts = document.getElementById('btnCloseChorusShortcutsModal');
    const btnGotItShortcuts = document.getElementById('btnGotItChorusShortcuts');
    const backdropShortcuts = document.getElementById('backdropChorusShortcuts');

    const openShortcuts = () => { if (shortcutsModal) shortcutsModal.style.display = 'flex'; };
    const closeShortcuts = () => { if (shortcutsModal) shortcutsModal.style.display = 'none'; };

    btnOpenShortcuts?.addEventListener('click', openShortcuts);
    btnCloseShortcuts?.addEventListener('click', closeShortcuts);
    btnGotItShortcuts?.addEventListener('click', closeShortcuts);
    backdropShortcuts?.addEventListener('click', closeShortcuts);

    // 8. Navegación por teclado y búsqueda libre estilo Biblia (HUD Flotante)
    window.addEventListener('keydown', async (e) => {
      // Verificar si el módulo activo en el Shell es 'choruses'.
      const activeNav = document.querySelector('.nav-item.active');
      if (activeNav && activeNav.dataset.module !== 'choruses') {
        return;
      }

      // Si algún modal está abierto, NO interceptar ninguna tecla para atajos globales
      const isAnyModalOpen = Array.from(document.querySelectorAll('.modal-overlay'))
        .some(m => m.style.display === 'flex' || m.style.display === 'block');
      if (isAnyModalOpen) {
        if (e.key === 'Escape') {
          if (this.modalPickChorus && this.modalPickChorus.style.display === 'flex') {
            this.closePickChorusModal();
          } else if (this.modalNewPlaylist && this.modalNewPlaylist.style.display === 'flex') {
            this.closeNewPlaylistModal();
          } else if (this.modal && this.modal.style.display === 'flex') {
            this.closeModal();
          } else if (this.modalAddToPlaylist && this.modalAddToPlaylist.style.display === 'flex') {
            this.closeAddToPlaylistModal();
          }
        }
        return;
      }

      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      // Ctrl+Backspace / Alt+Backspace: Borrar última palabra escrita sin ir al ratón
      if ((e.ctrlKey || e.altKey) && !e.metaKey && e.key === 'Backspace') {
        if (await this.smartDeleteChorusSearch('word')) {
          e.preventDefault();
          return;
        }
      }

      // Tecla Delete / Supr (o Ctrl+Delete): Limpiar inmediatamente toda la búsqueda o el HUD
      if (!e.metaKey && !e.shiftKey && e.key === 'Delete') {
        if (await this.smartDeleteChorusSearch('all')) {
          e.preventDefault();
          return;
        }
      }

      const isHudVisible = Boolean(this.hudElement && this.hudElement.style.display !== 'none');

      // Teclado libre: Escribir, navegar con flechas y borrar rápido sin usar el ratón
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (isHudVisible && this.searchResultsItems.length > 0) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            const nextIdx = (this.activeSearchIndex + 1) % this.searchResultsItems.length;
            this.updateSearchKeyboardSelection(nextIdx);
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            const prevIdx = this.activeSearchIndex <= 0
              ? this.searchResultsItems.length - 1
              : this.activeSearchIndex - 1;
            this.updateSearchKeyboardSelection(prevIdx);
            return;
          }
        }

        if (e.key === 'Backspace') {
          if (await this.smartDeleteChorusSearch('char')) {
            e.preventDefault();
            return;
          }
        } else if (e.key === 'Escape') {
          if (await this.smartDeleteChorusSearch('all')) {
            e.preventDefault();
            return;
          }
        } else if (e.key === 'Enter') {
          if (isHudVisible || this.quickBuffer) {
            e.preventDefault();
            clearTimeout(this.searchDebounceTimer);
            await this.handleSearchEnterAction(this.quickBuffer || '', { fromHud: true });
            return;
          }
        } else if (e.key.length === 1 && !e.repeat) {
          if (/^[a-zA-Z0-9áéíóúÁÉÍÓÚüÜñÑ ]$/.test(e.key)) {
            e.preventDefault();
            this.quickBuffer = (this.quickBuffer || '') + e.key;
            this.scheduleChorusSearch(45, { showFloatingHud: true });
            return;
          }
        }
      }

      if (e.key === 'Escape') {
        if (shortcutsModal && shortcutsModal.style.display === 'flex') {
          closeShortcuts();
          return;
        }
        if (this.modal && this.modal.style.display === 'flex') {
          this.closeModal();
          return;
        }
      }

      if (e.key === '?') {
        e.preventDefault();
        openShortcuts();
        return;
      }

      if (e.altKey && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        if (this.checkUppercase) {
          this.checkUppercase.checked = !this.checkUppercase.checked;
          if (this.isCurrentlyProjecting) {
            this.projectSelectedSlide();
          }
        }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        this.nextSlide();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        this.prevSlide();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.projectSelectedSlide();
      }
    });

    // Control Remoto Móvil (Wi-Fi)
    window.addEventListener('remote-control:action', (e) => {
      if (e.detail?.action === 'next') {
        this.nextSlide();
      } else if (e.detail?.action === 'prev') {
        this.prevSlide();
      }
    });
  }
}
