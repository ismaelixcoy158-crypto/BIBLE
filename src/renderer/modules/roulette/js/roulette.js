import { drawRouletteWheel, WHEEL_COLOR_PALETTE } from '../../../shared/js/wheel-renderer.js';

const ROULETTE_PREFS_KEY = 'ima_roulette_display_prefs';

function clampScale(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

/**
 * BIBLE — RouletteController
 * Motor de física de giro, renderizado en Canvas, edición/eliminación y sincronización de ruleta.
 */
export class RouletteController {
  constructor() {
    this.lists = [];
    this.currentList = null;
    this.items = [];
    this.currentRotation = 0; // en radianes
    this.isSpinning = false;
    this.isProjected = false;
    this.lastWinningItem = null;
    this.lastWinnerInfo = null;
    this.editingItemId = null;
    this.pendingConfirmAction = null;
    this.toastTimer = null;

    this.displayPrefs = this.loadDisplayPrefs();

    // Web Audio para efectos de sonido (100% offline)
    this.audioCtx = null;

    // Elementos DOM Principales
    this.stageCard = document.getElementById('rouletteStageCard');
    this.canvas = document.getElementById('rouletteCanvas');
    this.ctx = this.canvas.getContext('2d');
    this.selectList = document.getElementById('selectRouletteList');
    this.itemsListContainer = document.getElementById('rouletteItemsList');
    this.inputNewItem = document.getElementById('inputNewItemLabel');
    this.btnAddItem = document.getElementById('btnAddItem');
    this.btnProject = document.getElementById('btnProjectRoulette');
    this.txtBtnProject = document.getElementById('txtBtnProject');
    this.rouletteTallyChip = document.getElementById('rouletteTallyChip');
    this.txtTallyStatus = document.getElementById('txtTallyStatus');
    this.toastEl = document.getElementById('rouletteToast');

    // Controles de Escala
    this.btnWheelSizeDown = document.getElementById('btnWheelSizeDown');
    this.btnWheelSizeUp = document.getElementById('btnWheelSizeUp');
    this.valWheelSize = document.getElementById('valWheelSize');
    this.btnSliceFontDown = document.getElementById('btnSliceFontDown');
    this.btnSliceFontUp = document.getElementById('btnSliceFontUp');
    this.valSliceFont = document.getElementById('valSliceFont');
    this.btnWinnerFontDown = document.getElementById('btnWinnerFontDown');
    this.btnWinnerFontUp = document.getElementById('btnWinnerFontUp');
    this.valWinnerFont = document.getElementById('valWinnerFont');
    this.btnResetDisplayScale = document.getElementById('btnResetDisplayScale');

    // Botones de Listas y Elementos
    this.btnCreateList = document.getElementById('btnCreateNewList');
    this.btnRenameList = document.getElementById('btnRenameCurrentList');
    this.btnDeleteList = document.getElementById('btnDeleteCurrentList');
    this.btnOpenBatchAdd = document.getElementById('btnOpenBatchAdd');
    this.btnShuffleItems = document.getElementById('btnShuffleItems');
    this.btnClearAllItems = document.getElementById('btnClearAllItems');
    this.counterLabel = document.getElementById('itemsCounterLabel');

    // Opciones
    this.chkAutoRemoveWinner = document.getElementById('chkAutoRemoveWinner');
    this.chkSoundEffects = document.getElementById('chkSoundEffects');

    // Botones de Giro
    this.btnSpinMaster = document.getElementById('btnSpinRouletteMaster');
    this.btnCenterHub = document.getElementById('btnCenterHub');

    // Banner de Ganador
    this.winnerBanner = document.getElementById('winnerBanner');
    this.winnerLabelText = document.getElementById('winnerLabelText');
    this.btnSpinAgain = document.getElementById('btnSpinAgain');
    this.btnRemoveWinnerFromList = document.getElementById('btnRemoveWinnerFromList');
    this.btnCloseWinnerBanner = document.getElementById('btnCloseWinnerBanner');

    // Modales
    this.modalNewList = document.getElementById('modalNewList');
    this.inputNewListName = document.getElementById('inputNewListName');
    this.inputNewListInitialItems = document.getElementById('inputNewListInitialItems');
    this.btnCloseModalNewList = document.getElementById('btnCloseModalNewList');
    this.btnCancelModalNewList = document.getElementById('btnCancelModalNewList');
    this.btnConfirmCreateList = document.getElementById('btnConfirmCreateList');

    this.modalBatchAdd = document.getElementById('modalBatchAdd');
    this.textareaBatchItems = document.getElementById('textareaBatchItems');
    this.btnCloseModalBatch = document.getElementById('btnCloseModalBatch');
    this.btnCancelModalBatch = document.getElementById('btnCancelModalBatch');
    this.btnConfirmBatchAdd = document.getElementById('btnConfirmBatchAdd');

    this.modalRenameList = document.getElementById('modalRenameList');
    this.inputRenameListName = document.getElementById('inputRenameListName');
    this.btnCloseModalRenameList = document.getElementById('btnCloseModalRenameList');
    this.btnCancelModalRenameList = document.getElementById('btnCancelModalRenameList');
    this.btnConfirmRenameList = document.getElementById('btnConfirmRenameList');

    this.modalEditItem = document.getElementById('modalEditItem');
    this.inputEditItemLabel = document.getElementById('inputEditItemLabel');
    this.inputEditItemColor = document.getElementById('inputEditItemColor');
    this.editItemColorSwatches = document.getElementById('editItemColorSwatches');
    this.btnCloseModalEditItem = document.getElementById('btnCloseModalEditItem');
    this.btnCancelModalEditItem = document.getElementById('btnCancelModalEditItem');
    this.btnConfirmEditItem = document.getElementById('btnConfirmEditItem');

    this.modalConfirmAction = document.getElementById('modalConfirmAction');
    this.confirmActionTitle = document.getElementById('confirmActionTitle');
    this.confirmActionMessage = document.getElementById('confirmActionMessage');
    this.btnCloseModalConfirm = document.getElementById('btnCloseModalConfirm');
    this.btnCancelModalConfirm = document.getElementById('btnCancelModalConfirm');
    this.btnConfirmActionSubmit = document.getElementById('btnConfirmActionSubmit');

    this.init();
  }

  loadDisplayPrefs() {
    const defaults = { wheelScale: 100, sliceFontScale: 100, winnerFontScale: 100 };
    try {
      const saved = JSON.parse(localStorage.getItem(ROULETTE_PREFS_KEY) || 'null');
      if (!saved || typeof saved !== 'object') return defaults;
      return {
        wheelScale: clampScale(saved.wheelScale, 70, 135, 100),
        sliceFontScale: clampScale(saved.sliceFontScale, 70, 180, 100),
        winnerFontScale: clampScale(saved.winnerFontScale, 75, 180, 100)
      };
    } catch (_) {
      return defaults;
    }
  }

  saveDisplayPrefs() {
    try {
      localStorage.setItem(ROULETTE_PREFS_KEY, JSON.stringify(this.displayPrefs));
    } catch (_) {}
  }

  getScalePayload() {
    return {
      wheelScale: this.displayPrefs.wheelScale,
      sliceFontScale: this.displayPrefs.sliceFontScale,
      winnerFontScale: this.displayPrefs.winnerFontScale
    };
  }

  applyDisplayPrefs(syncTv = false) {
    if (this.stageCard) {
      this.stageCard.style.setProperty('--wheel-scale', String(this.displayPrefs.wheelScale / 100));
      this.stageCard.style.setProperty('--winner-font-scale', String(this.displayPrefs.winnerFontScale / 100));
    }
    if (this.valWheelSize) this.valWheelSize.textContent = `${this.displayPrefs.wheelScale}%`;
    if (this.valSliceFont) this.valSliceFont.textContent = `${this.displayPrefs.sliceFontScale}%`;
    if (this.valWinnerFont) this.valWinnerFont.textContent = `${this.displayPrefs.winnerFontScale}%`;

    this.saveDisplayPrefs();
    this.drawWheel();

    if (syncTv && this.isProjected) {
      this.syncProjectionState();
    }
  }

  adjustScale(key, delta, min, max) {
    const next = clampScale((this.displayPrefs[key] || 100) + delta, min, max, 100);
    if (next === this.displayPrefs[key]) return;
    this.displayPrefs[key] = next;
    this.applyDisplayPrefs(true);
  }

  resetDisplayScale() {
    this.displayPrefs = { wheelScale: 100, sliceFontScale: 100, winnerFontScale: 100 };
    this.applyDisplayPrefs(true);
    this.showToast('Tamaños de ruleta restablecidos al 100%.');
  }

  showToast(message, isError = false) {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.className = `roulette-toast${isError ? ' error' : ''}`;
    this.toastEl.style.display = 'block';
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      if (this.toastEl) this.toastEl.style.display = 'none';
    }, 3200);
  }

  renderColorSwatches(selectedColor) {
    if (!this.editItemColorSwatches) return;
    this.editItemColorSwatches.innerHTML = '';
    const activeHex = (selectedColor || '#2563EB').toLowerCase();

    WHEEL_COLOR_PALETTE.forEach(hex => {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = `color-swatch-btn${hex.toLowerCase() === activeHex ? ' active' : ''}`;
      swatch.style.backgroundColor = hex;
      swatch.title = hex;
      swatch.addEventListener('click', () => {
        this.inputEditItemColor.value = hex;
        this.renderColorSwatches(hex);
      });
      this.editItemColorSwatches.appendChild(swatch);
    });
  }

  async init() {
    this.bindEvents();
    this.applyDisplayPrefs(false);
    await this.loadLists();
    await this.checkProjectionStatus();
  }

  getAudioContext() {
    if (!this.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.audioCtx = new AudioCtx();
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  playTickSound() {
    if (!this.chkSoundEffects || !this.chkSoundEffects.checked) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(620, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.035);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.035);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.035);
    } catch (_) {}
  }

  playFanfareSound() {
    if (!this.chkSoundEffects || !this.chkSoundEffects.checked) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startTime = ctx.currentTime + (idx * 0.12);
        const duration = (idx === notes.length - 1) ? 0.9 : 0.22;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(0.25, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + duration);
      });
    } catch (_) {}
  }

  async checkProjectionStatus() {
    try {
      const state = await window.bibleAPI.projection.getState();
      if (state && state.activeContent && state.activeContent.module === 'roulette') {
        this.setProjectedState(true);
      } else {
        this.setProjectedState(false);
      }
    } catch (_) {
      this.setProjectedState(false);
    }
  }

  setProjectedState(projected) {
    this.isProjected = projected;
    if (this.rouletteTallyChip) {
      if (projected) {
        this.rouletteTallyChip.className = 'roulette-tally-chip projected';
        this.txtTallyStatus.textContent = 'En Pantalla (Transmitiendo)';
        this.txtBtnProject.textContent = 'Actualizar Pantalla';
      } else {
        this.rouletteTallyChip.className = 'roulette-tally-chip not-projected';
        this.txtTallyStatus.textContent = 'Ruleta en Espera (No proyectada)';
        this.txtBtnProject.textContent = 'Proyectar en Pantalla';
      }
    }
  }

  async loadLists() {
    try {
      this.lists = await window.bibleAPI.roulette.getLists();
      this.renderListOptions();
      if (this.lists.length > 0) {
        const targetId = this.currentList ? this.currentList.id : this.lists[0].id;
        const exists = this.lists.some(l => l.id === targetId);
        await this.selectListById(exists ? targetId : this.lists[0].id);
      } else {
        this.currentList = null;
        this.items = [];
        this.lastWinningItem = null;
        this.lastWinnerInfo = null;
        if (this.winnerBanner) this.winnerBanner.style.display = 'none';
        this.renderItemsList();
        this.drawWheel();
        this.updateControlsAvailability();
        if (this.isProjected) {
          await window.bibleAPI.roulette.projectWheel({
            listName: 'Sin listas activas',
            items: [],
            ...this.getScalePayload()
          });
        }
      }
    } catch (err) {
      console.error('[RouletteController] Error al cargar listas:', err);
    }
  }

  updateControlsAvailability() {
    const hasList = Boolean(this.currentList);
    const hasItems = this.items.length > 0;
    if (this.btnRenameList) this.btnRenameList.disabled = !hasList;
    if (this.btnDeleteList) this.btnDeleteList.disabled = !hasList;
    if (this.btnOpenBatchAdd) this.btnOpenBatchAdd.disabled = !hasList;
    if (this.btnAddItem) this.btnAddItem.disabled = !hasList;
    if (this.inputNewItem) this.inputNewItem.disabled = !hasList;
    if (this.btnClearAllItems) this.btnClearAllItems.disabled = !hasList || !hasItems;
    if (this.btnShuffleItems) this.btnShuffleItems.disabled = this.items.length < 2;
    if (this.btnSpinMaster) this.btnSpinMaster.disabled = this.items.length < 2;
  }

  renderListOptions() {
    this.selectList.innerHTML = '';
    if (!this.lists.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No hay listas (crea una nueva)';
      this.selectList.appendChild(opt);
      return;
    }
    this.lists.forEach(l => {
      const opt = document.createElement('option');
      opt.value = l.id;
      opt.textContent = `${l.name} (${l.item_count} valores)`;
      this.selectList.appendChild(opt);
    });
  }

  async selectListById(id) {
    if (!id) return;
    try {
      const detailed = await window.bibleAPI.roulette.getListById(id);
      if (!detailed) return;

      const listChanged = !this.currentList || this.currentList.id !== detailed.id;
      this.currentList = detailed;
      this.items = detailed.items || [];
      this.selectList.value = id;

      if (listChanged) {
        this.lastWinningItem = null;
        this.lastWinnerInfo = null;
        this.winnerBanner.style.display = 'none';
      }

      this.renderItemsList();
      this.drawWheel();
      this.updateControlsAvailability();

      if (this.isProjected) {
        this.syncProjectionState();
      }
    } catch (err) {
      console.error('[RouletteController] Error al seleccionar lista:', err);
    }
  }

  renderItemsList() {
    this.itemsListContainer.innerHTML = '';
    this.counterLabel.textContent = `${this.items.length} ${this.items.length === 1 ? 'valor' : 'valores'}`;

    if (!this.items.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'padding: 16px 8px; color: var(--text-muted); text-align: center; font-size: 12px;';
      empty.textContent = this.currentList
        ? 'Esta lista no tiene valores todavía. Agrega uno arriba o pega varios de golpe.'
        : 'Crea una nueva lista para comenzar a usar la ruleta.';
      this.itemsListContainer.appendChild(empty);
      return;
    }

    this.items.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'roulette-item-row';

      const info = document.createElement('div');
      info.className = 'roulette-item-info';
      info.title = `Haz clic para editar "${item.label}"`;
      info.addEventListener('click', () => this.openModalEditItem(item));

      const dot = document.createElement('span');
      dot.className = 'item-color-dot';
      dot.style.backgroundColor = item.color || '#3B82F6';

      const labelWrap = document.createElement('span');
      labelWrap.className = 'roulette-item-label';

      const numBadge = document.createElement('strong');
      numBadge.style.cssText = 'color: var(--text-muted); font-size: 10px; margin-right: 4px;';
      numBadge.textContent = `#${index + 1}`;

      const textNode = document.createTextNode(` ${item.label}`);
      labelWrap.append(numBadge, textNode);
      info.append(dot, labelWrap);

      const actions = document.createElement('div');
      actions.className = 'roulette-item-actions';

      const btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'btn btn-icon-sm btn-edit-item';
      btnEdit.title = 'Editar valor o color';
      btnEdit.innerHTML = '<svg class="icon icon-xs" viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
      btnEdit.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openModalEditItem(item);
      });

      const btnDelete = document.createElement('button');
      btnDelete.type = 'button';
      btnDelete.className = 'btn btn-icon-sm btn-danger-hover btn-delete-item';
      btnDelete.title = 'Eliminar este valor';
      btnDelete.innerHTML = '<svg class="icon icon-xs" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>';
      btnDelete.addEventListener('click', async (e) => {
        e.stopPropagation();
        await this.deleteSingleItem(item.id);
      });

      actions.append(btnEdit, btnDelete);
      row.append(info, actions);
      this.itemsListContainer.appendChild(row);
    });
  }

  async deleteSingleItem(itemId) {
    if (!this.currentList) return;
    try {
      await window.bibleAPI.roulette.removeItem(itemId);
      if (this.lastWinningItem && this.lastWinningItem.id === itemId) {
        this.lastWinningItem = null;
        this.lastWinnerInfo = null;
        this.winnerBanner.style.display = 'none';
      }
      await this.selectListById(this.currentList.id);
      await this.refreshListsMetadata();
    } catch (err) {
      this.showToast(`No se pudo eliminar: ${err.message}`, true);
    }
  }

  async refreshListsMetadata() {
    try {
      this.lists = await window.bibleAPI.roulette.getLists();
      const selectedId = this.currentList ? this.currentList.id : '';
      this.renderListOptions();
      if (selectedId) this.selectList.value = selectedId;
    } catch (_) {}
  }

  drawWheel() {
    drawRouletteWheel(this.ctx, this.canvas.width, this.canvas.height, {
      items: this.items,
      rotation: this.currentRotation,
      sliceFontScale: this.displayPrefs.sliceFontScale,
      emptyMessage: this.currentList ? 'Agrega valores para activar la ruleta' : 'Crea una lista para comenzar'
    });
  }

  async syncProjectionState() {
    if (!this.currentList || this.isSpinning) return;
    if (this.winnerBanner && this.winnerBanner.style.display === 'flex' && this.lastWinnerInfo) {
      try {
        await window.bibleAPI.roulette.projectWinner({
          ...this.lastWinnerInfo,
          items: this.items,
          ...this.getScalePayload()
        });
      } catch (err) {
        console.error('[RouletteController] Error sincronizando ganador:', err);
      }
      return;
    }
    await this.projectWheel();
  }

  async projectWheel() {
    if (!this.currentList) return;
    try {
      await window.bibleAPI.roulette.projectWheel({
        listName: this.currentList.name,
        items: this.items,
        ...this.getScalePayload()
      });
      this.setProjectedState(true);
    } catch (err) {
      console.error('[RouletteController] Error al proyectar ruleta:', err);
    }
  }

  spin() {
    if (this.isSpinning) return;
    if (this.items.length < 2) {
      this.showToast('Agrega al menos 2 valores a la lista para girar la ruleta.', true);
      return;
    }

    this.isSpinning = true;
    this.lastWinnerInfo = null;
    this.winnerBanner.style.display = 'none';
    this.setProjectedState(true);

    const numSlices = this.items.length;
    const sliceAngle = (Math.PI * 2) / numSlices;

    // Selección aleatoria del elemento ganador
    const winningIndex = Math.floor(Math.random() * numSlices);
    const winningItem = this.items[winningIndex];
    this.lastWinningItem = winningItem;

    // Vueltas completas y ángulo final
    const fullSpins = 6;
    const targetSectorCenter = winningIndex * sliceAngle + sliceAngle / 2;
    const targetAngle = (Math.PI * 1.5) - targetSectorCenter + (fullSpins * Math.PI * 2);

    const startRotation = this.currentRotation % (Math.PI * 2);
    const totalRotationToCover = targetAngle - startRotation;
    const duration = 4800; // 4.8 segundos
    const startTime = performance.now();
    let lastTickSector = -1;

    // Notificar al servicio de proyección para que la pantalla pública gire en sincronía exacta
    window.bibleAPI.roulette.projectSpin({
      items: this.items,
      winningIndex,
      winnerLabel: winningItem.label,
      listName: this.currentList ? this.currentList.name : 'Ruleta Dinámica',
      durationMs: duration,
      ...this.getScalePayload()
    });

    const animate = (currentTime) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);

      // Desaceleración suave (Cubic Ease Out)
      const easeOut = 1 - Math.pow(1 - progress, 3);
      this.currentRotation = startRotation + totalRotationToCover * easeOut;

      // Sonido de clic según el sector
      const currentAngleUnderPointer = (Math.PI * 1.5 - (this.currentRotation % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const currentSector = Math.floor(currentAngleUnderPointer / sliceAngle);
      if (currentSector !== lastTickSector) {
        lastTickSector = currentSector;
        this.playTickSound();
      }

      this.drawWheel();

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        this.isSpinning = false;
        this.currentRotation = this.currentRotation % (Math.PI * 2);
        this.drawWheel();
        this.announceWinner(winningItem, winningIndex);
      }
    };

    requestAnimationFrame(animate);
  }

  announceWinner(item, winningIndex) {
    this.lastWinnerInfo = {
      winnerLabel: item.label,
      color: item.color,
      winningIndex
    };
    this.winnerBanner.style.display = 'flex';
    this.winnerLabelText.textContent = item.label;
    this.winnerBanner.style.borderColor = item.color || 'var(--accent-gold)';

    this.playFanfareSound();

    window.bibleAPI.roulette.projectWinner({
      winnerLabel: item.label,
      color: item.color,
      items: this.items,
      winningIndex,
      ...this.getScalePayload()
    });

    // Auto-remover ganador si está marcado
    if (this.chkAutoRemoveWinner && this.chkAutoRemoveWinner.checked) {
      setTimeout(async () => {
        if (this.lastWinningItem && this.lastWinningItem.id === item.id) {
          await this.removeWinnerFromList();
        }
      }, 2500);
    }
  }

  async removeWinnerFromList() {
    if (!this.lastWinningItem) return;
    const target = this.lastWinningItem;
    this.lastWinningItem = null;
    this.lastWinnerInfo = null;
    this.winnerBanner.style.display = 'none';

    try {
      await window.bibleAPI.roulette.removeItem(target.id);
      await this.selectListById(this.currentList.id);
      await this.refreshListsMetadata();
    } catch (err) {
      console.error('[RouletteController] Error al eliminar ganador:', err);
    }
  }

  async addItem() {
    const label = this.inputNewItem.value.trim();
    if (!label || !this.currentList) return;

    try {
      await window.bibleAPI.roulette.addItem(this.currentList.id, label);
      this.inputNewItem.value = '';
      await this.selectListById(this.currentList.id);
      await this.refreshListsMetadata();
    } catch (err) {
      this.showToast(err.message, true);
    }
  }

  async batchAddItems() {
    const raw = this.textareaBatchItems.value;
    if (!raw || !raw.trim() || !this.currentList) return;

    const tokens = raw
      .split(/[\n,;]+/)
      .map(t => t.trim())
      .filter(t => t.length > 0);

    if (!tokens.length) return;

    try {
      await window.bibleAPI.roulette.addItemsBatch(this.currentList.id, tokens);
      this.closeModalBatch();
      await this.selectListById(this.currentList.id);
      await this.refreshListsMetadata();
      this.showToast(`Se agregaron ${tokens.length} valores.`);
    } catch (err) {
      this.showToast(`Error al agregar valores: ${err.message}`, true);
    }
  }

  clearAllItems() {
    if (!this.currentList || !this.items.length) return;
    const count = this.items.length;
    const listName = this.currentList.name;

    this.openConfirmModal({
      title: 'Vaciar Todos los Valores',
      message: `¿Deseas eliminar todos los ${count} valores de la lista "${listName}"? Podrás agregar nuevos valores después.`,
      confirmLabel: 'Sí, vaciar todo',
      onConfirm: async () => {
        try {
          await window.bibleAPI.roulette.clearItems(this.currentList.id);
          this.lastWinningItem = null;
          this.lastWinnerInfo = null;
          this.winnerBanner.style.display = 'none';
          await this.selectListById(this.currentList.id);
          await this.refreshListsMetadata();
          this.showToast('Todos los valores de la lista fueron eliminados.');
        } catch (err) {
          this.showToast(err.message, true);
        }
      }
    });
  }

  shuffleItems() {
    if (!this.items || this.items.length < 2) return;
    // Fisher-Yates shuffle en memoria
    for (let i = this.items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.items[i], this.items[j]] = [this.items[j], this.items[i]];
    }
    this.renderItemsList();
    this.drawWheel();
    if (this.isProjected) {
      this.syncProjectionState();
    }
  }

  renameCurrentList() {
    if (!this.currentList) return;
    this.openModalRenameList();
  }

  openModalRenameList() {
    if (!this.currentList || !this.modalRenameList) return;
    this.inputRenameListName.value = this.currentList.name;
    this.modalRenameList.style.display = 'flex';
    setTimeout(() => {
      this.inputRenameListName.focus();
      this.inputRenameListName.select();
    }, 40);
  }

  closeModalRenameList() {
    if (this.modalRenameList) this.modalRenameList.style.display = 'none';
  }

  async confirmRenameList() {
    if (!this.currentList) return;
    const newName = this.inputRenameListName.value.trim();
    if (!newName) {
      this.showToast('Ingresa un nombre válido para la lista.', true);
      this.inputRenameListName.focus();
      return;
    }

    if (newName === this.currentList.name) {
      this.closeModalRenameList();
      return;
    }

    try {
      await window.bibleAPI.roulette.renameList(this.currentList.id, newName);
      this.closeModalRenameList();
      await this.loadLists();
      this.showToast(`Lista renombrada a "${newName}".`);
    } catch (err) {
      this.showToast(err.message, true);
    }
  }

  openModalEditItem(item) {
    if (!item || !this.modalEditItem) return;
    this.editingItemId = item.id;
    this.inputEditItemLabel.value = item.label || '';
    const currentColor = item.color || '#2563EB';
    this.inputEditItemColor.value = currentColor;
    this.renderColorSwatches(currentColor);
    this.modalEditItem.style.display = 'flex';
    setTimeout(() => {
      this.inputEditItemLabel.focus();
      this.inputEditItemLabel.select();
    }, 40);
  }

  closeModalEditItem() {
    this.editingItemId = null;
    if (this.modalEditItem) this.modalEditItem.style.display = 'none';
  }

  async confirmEditItem() {
    if (!this.editingItemId || !this.currentList) return;
    const newLabel = this.inputEditItemLabel.value.trim();
    const newColor = this.inputEditItemColor.value;

    if (!newLabel) {
      this.showToast('El texto del valor no puede estar vacío.', true);
      this.inputEditItemLabel.focus();
      return;
    }

    const targetItemId = this.editingItemId;
    try {
      await window.bibleAPI.roulette.updateItem(targetItemId, newLabel, newColor);
      this.closeModalEditItem();

      if (this.lastWinningItem && this.lastWinningItem.id === targetItemId) {
        this.lastWinningItem.label = newLabel;
        this.lastWinningItem.color = newColor;
        if (this.lastWinnerInfo) {
          this.lastWinnerInfo.winnerLabel = newLabel;
          this.lastWinnerInfo.color = newColor;
        }
        if (this.winnerBanner.style.display === 'flex') {
          this.winnerLabelText.textContent = newLabel;
          this.winnerBanner.style.borderColor = newColor;
        }
      }

      await this.selectListById(this.currentList.id);
      this.showToast('Valor actualizado correctamente.');
    } catch (err) {
      this.showToast(`Error al actualizar valor: ${err.message}`, true);
    }
  }

  openConfirmModal({ title, message, confirmLabel = 'Sí, eliminar', onConfirm }) {
    if (!this.modalConfirmAction) return;
    this.confirmActionTitle.textContent = title || 'Confirmar Acción';
    this.confirmActionMessage.textContent = message || '';
    this.btnConfirmActionSubmit.textContent = confirmLabel;
    this.pendingConfirmAction = onConfirm;
    this.modalConfirmAction.style.display = 'flex';
  }

  closeConfirmModal() {
    this.pendingConfirmAction = null;
    if (this.modalConfirmAction) this.modalConfirmAction.style.display = 'none';
  }

  async executeConfirmAction() {
    const action = this.pendingConfirmAction;
    this.closeConfirmModal();
    if (typeof action === 'function') {
      await action();
    }
  }

  deleteCurrentList() {
    if (!this.currentList) return;
    const listId = this.currentList.id;
    const listName = this.currentList.name;

    this.openConfirmModal({
      title: 'Eliminar Lista Completa',
      message: `¿Deseas eliminar por completo la lista "${listName}" junto con todos sus valores? Esta acción no se puede deshacer.`,
      confirmLabel: 'Sí, eliminar lista',
      onConfirm: async () => {
        try {
          await window.bibleAPI.roulette.deleteList(listId);
          this.currentList = null;
          this.lastWinningItem = null;
          this.lastWinnerInfo = null;
          this.winnerBanner.style.display = 'none';
          await this.loadLists();
          this.showToast(`Lista "${listName}" eliminada por completo.`);
        } catch (err) {
          this.showToast(err.message, true);
        }
      }
    });
  }

  openModalNewList() {
    this.inputNewListName.value = '';
    this.inputNewListInitialItems.value = '';
    this.modalNewList.style.display = 'flex';
    setTimeout(() => {
      this.inputNewListName.focus();
    }, 50);
  }

  closeModalNewList() {
    this.modalNewList.style.display = 'none';
  }

  async confirmCreateList() {
    const name = this.inputNewListName.value.trim();
    if (!name) {
      this.showToast('Ingresa un nombre para la nueva lista.', true);
      this.inputNewListName.focus();
      return;
    }

    const rawItems = this.inputNewListInitialItems.value;
    const items = rawItems
      .split(/[\n,;]+/)
      .map(t => t.trim())
      .filter(t => t.length > 0);

    try {
      const created = await window.bibleAPI.roulette.createList(name, items);
      this.closeModalNewList();
      await this.loadLists();
      await this.selectListById(created.id);
      this.showToast(`Lista "${name}" creada.`);
    } catch (err) {
      this.showToast(`Error al crear la lista: ${err.message}`, true);
    }
  }

  openModalBatch() {
    if (!this.currentList) return;
    this.textareaBatchItems.value = '';
    this.modalBatchAdd.style.display = 'flex';
    setTimeout(() => {
      this.textareaBatchItems.focus();
    }, 50);
  }

  closeModalBatch() {
    this.modalBatchAdd.style.display = 'none';
  }

  isAnyModalOpen() {
    return [
      this.modalNewList,
      this.modalBatchAdd,
      this.modalRenameList,
      this.modalEditItem,
      this.modalConfirmAction
    ].some(modal => modal && modal.style.display === 'flex');
  }

  closeAllModals() {
    this.closeModalNewList();
    this.closeModalBatch();
    this.closeModalRenameList();
    this.closeModalEditItem();
    this.closeConfirmModal();
  }

  bindEvents() {
    // Proyección y Giro
    this.btnProject.addEventListener('click', () => this.projectWheel());
    this.btnSpinMaster.addEventListener('click', () => this.spin());
    this.btnCenterHub.addEventListener('click', () => this.spin());

    // Controles de Escala (Ruleta, Contenido y Ganador)
    if (this.btnWheelSizeDown) this.btnWheelSizeDown.addEventListener('click', () => this.adjustScale('wheelScale', -10, 70, 135));
    if (this.btnWheelSizeUp) this.btnWheelSizeUp.addEventListener('click', () => this.adjustScale('wheelScale', 10, 70, 135));
    if (this.btnSliceFontDown) this.btnSliceFontDown.addEventListener('click', () => this.adjustScale('sliceFontScale', -15, 70, 180));
    if (this.btnSliceFontUp) this.btnSliceFontUp.addEventListener('click', () => this.adjustScale('sliceFontScale', 15, 70, 180));
    if (this.btnWinnerFontDown) this.btnWinnerFontDown.addEventListener('click', () => this.adjustScale('winnerFontScale', -15, 75, 180));
    if (this.btnWinnerFontUp) this.btnWinnerFontUp.addEventListener('click', () => this.adjustScale('winnerFontScale', 15, 75, 180));
    if (this.btnResetDisplayScale) this.btnResetDisplayScale.addEventListener('click', () => this.resetDisplayScale());

    // Agregar elemento
    this.btnAddItem.addEventListener('click', () => this.addItem());
    this.inputNewItem.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.addItem();
      }
    });

    // Enter en input de nueva lista
    this.inputNewListName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.confirmCreateList();
      }
    });

    // Selector de Lista
    this.selectList.addEventListener('change', () => {
      const val = parseInt(this.selectList.value, 10);
      if (val) this.selectListById(val);
    });

    // Herramientas de lista
    this.btnRenameList.addEventListener('click', () => this.renameCurrentList());
    this.btnDeleteList.addEventListener('click', () => this.deleteCurrentList());
    this.btnShuffleItems.addEventListener('click', () => this.shuffleItems());
    this.btnClearAllItems.addEventListener('click', () => this.clearAllItems());

    // Banner de ganador
    this.btnSpinAgain.addEventListener('click', () => this.spin());
    this.btnRemoveWinnerFromList.addEventListener('click', () => this.removeWinnerFromList());
    this.btnCloseWinnerBanner.addEventListener('click', () => {
      this.winnerBanner.style.display = 'none';
      this.lastWinnerInfo = null;
      if (this.isProjected) {
        this.projectWheel();
      }
    });

    // Modal Nueva Lista
    this.btnCreateList.addEventListener('click', () => this.openModalNewList());
    this.btnCloseModalNewList.addEventListener('click', () => this.closeModalNewList());
    this.btnCancelModalNewList.addEventListener('click', () => this.closeModalNewList());
    this.btnConfirmCreateList.addEventListener('click', () => this.confirmCreateList());

    // Modal Batch Add
    this.btnOpenBatchAdd.addEventListener('click', () => this.openModalBatch());
    this.btnCloseModalBatch.addEventListener('click', () => this.closeModalBatch());
    this.btnCancelModalBatch.addEventListener('click', () => this.closeModalBatch());
    this.btnConfirmBatchAdd.addEventListener('click', () => this.batchAddItems());

    // Modal Renombrar Lista
    if (this.btnCloseModalRenameList) this.btnCloseModalRenameList.addEventListener('click', () => this.closeModalRenameList());
    if (this.btnCancelModalRenameList) this.btnCancelModalRenameList.addEventListener('click', () => this.closeModalRenameList());
    if (this.btnConfirmRenameList) this.btnConfirmRenameList.addEventListener('click', () => this.confirmRenameList());
    if (this.inputRenameListName) {
      this.inputRenameListName.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.confirmRenameList();
        }
      });
    }

    // Modal Editar Valor
    if (this.btnCloseModalEditItem) this.btnCloseModalEditItem.addEventListener('click', () => this.closeModalEditItem());
    if (this.btnCancelModalEditItem) this.btnCancelModalEditItem.addEventListener('click', () => this.closeModalEditItem());
    if (this.btnConfirmEditItem) this.btnConfirmEditItem.addEventListener('click', () => this.confirmEditItem());
    if (this.inputEditItemLabel) {
      this.inputEditItemLabel.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.confirmEditItem();
        }
      });
    }
    if (this.inputEditItemColor) {
      this.inputEditItemColor.addEventListener('input', () => {
        this.renderColorSwatches(this.inputEditItemColor.value);
      });
    }

    // Modal Confirmación
    if (this.btnCloseModalConfirm) this.btnCloseModalConfirm.addEventListener('click', () => this.closeConfirmModal());
    if (this.btnCancelModalConfirm) this.btnCancelModalConfirm.addEventListener('click', () => this.closeConfirmModal());
    if (this.btnConfirmActionSubmit) this.btnConfirmActionSubmit.addEventListener('click', () => this.executeConfirmAction());

    // Barra espaciadora para girar y Escape para modales
    window.addEventListener('keydown', (e) => {
      const activeNav = document.querySelector('.nav-item.active');
      if (activeNav && activeNav.dataset.module !== 'roulette') return;

      if (this.isAnyModalOpen()) {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.closeAllModals();
        }
        return;
      }

      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        this.spin();
      }
    });
  }
}
