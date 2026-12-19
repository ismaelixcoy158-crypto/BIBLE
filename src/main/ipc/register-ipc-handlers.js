const { ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const dbManager = require('../../database/database.js');
const projectionService = require('../services/projection-service.js');
const churchService = require('../services/church-service.js');
const preachingService = require('../services/preaching-service.js');
const spotsService = require('../services/spots-service.js');
const countdownService = require('../services/countdown-service.js');
const remoteControlService = require('../services/remote-control-service.js');
const backgroundService = require('../services/background-service.js');
const BibleRepository = require('../../database/repositories/bible.repository.js');
const ChorusesRepository = require('../../database/repositories/choruses.repository.js');
const RouletteRepository = require('../../database/repositories/roulette.repository.js');
const windowManager = require('../windows/window-manager.js');
const { getAppInfo } = require('../services/app-info-service.js');
const { defaultUpdater } = require('../services/app-updater-service.js');

/**
 * Registra todos los manejadores IPC con validación estricta de parámetros
 */
function registerIpcHandlers() {
  const db = dbManager.getInstance();
  const bibleRepo = new BibleRepository(db);
  const chorusesRepo = new ChorusesRepository(db);
  const rouletteRepo = new RouletteRepository(db);

  // Conectar SQLite con ProjectionService para persistir transiciones por módulo
  projectionService.setDatabase(db);

  // Sincronizar identidad inicial con el servicio de proyección
  try {
    projectionService.setChurchIdentity(churchService.getIdentity());
  } catch (err) {
    console.warn('[IPC] No se pudo cargar identidad inicial para proyección:', err);
  }

  // --- 1. PROYECCIÓN ---
  ipcMain.handle('projection:project', async (_event, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Payload inválido para proyección');
    }
    const state = projectionService.project(payload);

    // Registrar en el historial si es contenido válido
    if (payload.module && payload.title) {
      try {
        db.prepare(
          'INSERT INTO projection_history (module, title, content) VALUES (?, ?, ?)'
        ).run(payload.module, payload.title, payload.text || '');
      } catch (err) {
        console.error('[IPC] Error al registrar historial:', err);
      }
    }

    return state;
  });

  ipcMain.handle('projection:toggle-blackout', async (_event, force) => {
    return projectionService.toggleBlackout(typeof force === 'boolean' ? force : null);
  });

  ipcMain.handle('projection:toggle-logo', async (_event, force) => {
    return projectionService.toggleLogo(typeof force === 'boolean' ? force : null);
  });

  ipcMain.handle('projection:toggle-clear-text', async (_event, force) => {
    return projectionService.toggleClearText(typeof force === 'boolean' ? force : null);
  });

  ipcMain.handle('projection:toggle-freeze', async (_event, force) => {
    return projectionService.toggleFreeze(typeof force === 'boolean' ? force : null);
  });

  ipcMain.handle('projection:update-background', async (_event, background) => {
    return projectionService.updateBackground(background);
  });

  ipcMain.handle('projection:update-text-color', async (_event, textColor) => {
    return projectionService.updateTextColor(textColor);
  });

  ipcMain.handle('projection:update-font-size', async (_event, fontSize) => {
    return projectionService.updateFontSize(fontSize);
  });

  ipcMain.handle('projection:update-ref-font-size', async (_event, refFontSize) => {
    return projectionService.updateRefFontSize(refFontSize);
  });

  ipcMain.handle('projection:update-font-family', async (_event, fontFamily) => {
    return projectionService.updateFontFamily(fontFamily);
  });

  ipcMain.handle('projection:update-slide-transition', async (_event, payload) => {
    const transition = typeof payload === 'object' ? payload?.transition : payload;
    const moduleName = typeof payload === 'object' ? payload?.module : null;
    if (moduleName === 'preaching') {
      return {
        ...projectionService.updateSlideTransition(transition, 'preaching'),
        currentSlideTransition: preachingService.setSlideTransition(transition)
      };
    }
    return projectionService.updateSlideTransition(transition, moduleName);
  });

  ipcMain.handle('projection:get-state', async () => {
    return projectionService.getState();
  });

  ipcMain.handle('projection:toggle-window', async () => {
    return windowManager.togglePublicWindow();
  });

  // --- 2. BASE DE DATOS Y CONFIGURACIÓN ---
  ipcMain.handle('db:get-setting', async (_event, key) => {
    if (typeof key !== 'string') return null;
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    if (!row) return null;
    try {
      return JSON.parse(row.value);
    } catch {
      return row.value;
    }
  });

  ipcMain.handle('db:set-setting', async (_event, { key, value }) => {
    if (typeof key !== 'string') throw new Error('Clave de configuración inválida');
    const jsonValue = JSON.stringify(value);
    db.prepare(`
      INSERT INTO settings (key, value, updated_at) 
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
    `).run(key, jsonValue);
    return true;
  });

  ipcMain.handle('db:get-history', async (_event, limit = 50) => {
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    return db.prepare(
      'SELECT * FROM projection_history ORDER BY projected_at DESC LIMIT ?'
    ).all(safeLimit);
  });

  // --- 3. PANTALLAS Y METADATOS DE SISTEMA ---
  ipcMain.handle('system:get-app-info', async () => {
    return getAppInfo();
  });

  ipcMain.handle('system:get-displays', async () => {
    return windowManager.getDisplays();
  });

  ipcMain.handle('system:open-external', async (_event, url) => {
    if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
      shell.openExternal(url);
      return true;
    }
    return false;
  });

  ipcMain.handle('system:check-updates', async () => {
    return defaultUpdater.checkForUpdates();
  });

  ipcMain.handle('system:apply-update', async (event) => {
    return defaultUpdater.downloadAndApplyUpdate({
      onProgress: (progress) => {
        try {
          if (event?.sender && !event.sender.isDestroyed()) {
            event.sender.send('system:update-progress', progress);
          }
        } catch (_err) {
          // Ventana cerrada durante descarga
        }
      }
    });
  });

  ipcMain.handle('system:relaunch-app', async () => {
    return defaultUpdater.relaunchApp();
  });

  ipcMain.handle('system:get-module-html', async (_event, moduleName) => {
    const validModules = ['church-identity', 'bible', 'choruses', 'preaching', 'spots', 'roulette', 'countdown', 'control'];
    if (!validModules.includes(moduleName)) return '<p>Módulo no válido</p>';
    const filePath = path.join(__dirname, `../../renderer/modules/${moduleName}/${moduleName}.html`);
    const fs = require('fs');
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf-8');
    }
    return `<p>Vista para ${moduleName} no encontrada</p>`;
  });

  // --- 4. IDENTIDAD DE LA IGLESIA ---
  ipcMain.handle('church:get-identity', async () => {
    return churchService.getIdentity();
  });

  ipcMain.handle('church:update-name', async (_event, name) => {
    const updated = churchService.updateName(name);
    projectionService.setChurchIdentity(updated);
    return updated;
  });

  ipcMain.handle('church:select-local-logo', async (event) => {
    const parentWin = windowManager.getWindows().operatorWindow;
    const updated = await churchService.selectLocalLogo(parentWin);
    if (updated) {
      projectionService.setChurchIdentity(updated);
    }
    return updated;
  });

  ipcMain.handle('church:upload-logo-base64', async (_event, { base64Data, filename } = {}) => {
    const updated = churchService.uploadLogoBase64(base64Data, filename);
    projectionService.setChurchIdentity(updated);
    return updated;
  });

  ipcMain.handle('church:download-logo-url', async (_event, url) => {
    const updated = await churchService.downloadLogoUrl(url);
    projectionService.setChurchIdentity(updated);
    return updated;
  });

  ipcMain.handle('church:delete-logo', async () => {
    const updated = churchService.deleteLogo();
    projectionService.setChurchIdentity(updated);
    return updated;
  });

  ipcMain.handle('church:reset', async () => {
    const updated = churchService.reset();
    projectionService.setChurchIdentity(updated);
    return updated;
  });

  // --- 5. BIBLIA ---
  ipcMain.handle('bible:get-versions', async () => {
    return bibleRepo.getAllVersions();
  });

  ipcMain.handle('bible:get-books', async () => {
    return bibleRepo.getAllBooks();
  });

  ipcMain.handle('bible:get-verses-by-chapter', async (_event, { bookId, chapter, version }) => {
    return bibleRepo.getVersesByChapter(parseInt(bookId, 10), parseInt(chapter, 10), version || 'RV1909');
  });

  ipcMain.handle('bible:search-reference', async (_event, payload) => {
    if (typeof payload === 'string') {
      return bibleRepo.searchReference(payload, 'RV1909');
    }
    const { rawReference, version } = payload || {};
    return bibleRepo.searchReference(rawReference, version || 'RV1909');
  });

  ipcMain.handle('bible:search-text', async (_event, { keyword, limit, version, bookId }) => {
    return bibleRepo.searchByText(keyword, limit, version || 'RV1909', { bookId });
  });

  ipcMain.handle('bible:find-books', async (_event, { query, limit }) => {
    return bibleRepo.findBookMatches(query, limit || 8);
  });

  ipcMain.handle('bible:project-verse', async (_event, payload) => {
    const { title, text, reference, refPosition, background, customStyles, bookId, chapter, verseNumber, slideTransition } = payload || {};
    return projectionService.project({
      module: 'bible',
      title: title || reference,
      text,
      reference,
      refPosition: refPosition || 'bottom',
      background: background || null,
      customStyles: customStyles || null,
      bookId,
      chapter,
      verseNumber,
      slideTransition
    });
  });

  ipcMain.handle('bible:select-background-file', async () => {
    const parentWin = windowManager.getWindows().operatorWindow;
    return backgroundService.selectLocalBackground(parentWin);
  });

  ipcMain.handle('bible:process-url-background', async (_event, url) => {
    return backgroundService.processUrlBackground(url);
  });

  ipcMain.handle('bible:get-background-presets', async () => {
    return backgroundService.getPresets();
  });

  // --- 6. CORITOS ---
  ipcMain.handle('choruses:get-all', async (_event, categoryId) => {
    return chorusesRepo.getAll(categoryId || null);
  });

  ipcMain.handle('choruses:get-by-id', async (_event, id) => {
    return chorusesRepo.getById(id);
  });

  ipcMain.handle('choruses:get-categories', async () => {
    return chorusesRepo.getAllCategories();
  });

  ipcMain.handle('choruses:search-spontaneous', async (_event, { query, limit, favoritesOnly }) => {
    return chorusesRepo.searchSpontaneous(query, limit, { favoritesOnly: Boolean(favoritesOnly) });
  });

  ipcMain.handle('choruses:get-favorites', async () => {
    return chorusesRepo.getFavorites();
  });

  ipcMain.handle('choruses:set-favorite', async (_event, { id, isFavorite }) => {
    return chorusesRepo.setFavorite(id, Boolean(isFavorite));
  });

  ipcMain.handle('choruses:toggle-favorite', async (_event, id) => {
    return chorusesRepo.toggleFavorite(id);
  });

  ipcMain.handle('choruses:is-christian-query', async (_event, query) => {
    return chorusesRepo.isChristianQuery(query);
  });

  ipcMain.handle('choruses:search-online', async (_event, query) => {
    return await chorusesRepo.searchOnline(query);
  });

  ipcMain.handle('choruses:create', async (_event, data) => {
    return chorusesRepo.create(data);
  });

  ipcMain.handle('choruses:update', async (_event, { id, data }) => {
    return chorusesRepo.update(id, data);
  });

  ipcMain.handle('choruses:delete', async (_event, id) => {
    return chorusesRepo.delete(id);
  });

  ipcMain.handle('choruses:project-slide', async (_event, payload) => {
    const { title, slideText, background, textColor, customStyles, refPosition, chorusId, slideIndex, slideTransition } = payload || {};
    return projectionService.project({
      module: 'choruses',
      title,
      text: slideText,
      reference: title,
      refPosition: refPosition || 'top',
      background: background || null,
      textColor: textColor || null,
      customStyles: customStyles || null,
      chorusId,
      slideIndex,
      slideTransition
    });
  });

  ipcMain.handle('choruses:get-playlists', async () => {
    return chorusesRepo.getPlaylists();
  });

  ipcMain.handle('choruses:create-playlist', async (_event, payload) => {
    if (typeof payload === 'object' && payload !== null) {
      return chorusesRepo.createPlaylist(payload.name, payload.serviceDate || null);
    }
    return chorusesRepo.createPlaylist(payload);
  });

  ipcMain.handle('choruses:get-playlist-items', async (_event, playlistId) => {
    return chorusesRepo.getPlaylistItems(playlistId);
  });

  ipcMain.handle('choruses:add-to-playlist', async (_event, { playlistId, chorusId }) => {
    return chorusesRepo.addChorusToPlaylist(playlistId, chorusId);
  });

  ipcMain.handle('choruses:remove-from-playlist', async (_event, { playlistId, chorusId }) => {
    return chorusesRepo.removeChorusFromPlaylist(playlistId, chorusId);
  });

  ipcMain.handle('choruses:delete-playlist', async (_event, playlistId) => {
    return chorusesRepo.deletePlaylist(playlistId);
  });

  ipcMain.handle('choruses:update-playlist', async (_event, { id, data }) => {
    return chorusesRepo.updatePlaylist(id, data);
  });

  ipcMain.handle('choruses:reorder-playlist-item', async (_event, { playlistId, chorusId, direction }) => {
    return chorusesRepo.reorderPlaylistItem(playlistId, chorusId, direction);
  });

  // --- 7. PREDICACIÓN (PRESENTACIONES Y DOCUMENTOS) ---
  ipcMain.handle('preaching:get-all', async () => {
    return preachingService.getAll();
  });

  ipcMain.handle('preaching:get-by-id', async (_event, id) => {
    return preachingService.getById(id);
  });

  ipcMain.handle('preaching:import-file', async () => {
    const parentWin = windowManager.getWindows().operatorWindow;
    return preachingService.selectAndImportPresentation(parentWin);
  });

  ipcMain.handle('preaching:create-manual', async (_event, payload) => {
    return preachingService.createManualPreaching(payload);
  });

  ipcMain.handle('preaching:update-render-mode', async (_event, { id, renderMode }) => {
    return preachingService.updateRenderMode(id, renderMode);
  });

  ipcMain.handle('preaching:project-slide', async (_event, { preachingId, slideIndex, renderMode, slideTransition }) => {
    return preachingService.projectSlide(preachingId, slideIndex, renderMode, slideTransition);
  });

  ipcMain.handle('preaching:get-transition', async () => {
    return preachingService.getSlideTransition();
  });

  ipcMain.handle('preaching:set-transition', async (_event, transition) => {
    return preachingService.setSlideTransition(transition);
  });

  ipcMain.handle('preaching:resume', async () => {
    return preachingService.resumeActivePreaching();
  });

  ipcMain.handle('preaching:get-editor-scene', async (_event, { preachingId, slideIndex }) => {
    return preachingService.getSlideEditorScene(preachingId, slideIndex);
  });

  ipcMain.handle('preaching:pick-editor-image', async () => {
    return preachingService.pickEditorImage();
  });

  ipcMain.handle('preaching:open-impress', async (_event, preachingId) => {
    return preachingService.openInLibreOfficeImpress(preachingId);
  });

  ipcMain.handle('preaching:sync-impress', async (_event, preachingId) => {
    return preachingService.syncFromLibreOfficeImpress(preachingId);
  });

  ipcMain.handle('preaching:update-slide', async (_event, payload) => {
    return preachingService.updateSlide(payload);
  });

  ipcMain.handle('preaching:restore-slide', async (_event, { preachingId, slideIndex }) => {
    return preachingService.restoreSlideOriginal(preachingId, slideIndex);
  });

  ipcMain.handle('preaching:duplicate-slide', async (_event, { preachingId, slideIndex }) => {
    return preachingService.duplicateSlide(preachingId, slideIndex);
  });

  ipcMain.handle('preaching:delete', async (_event, id) => {
    return preachingService.delete(id);
  });

  ipcMain.handle('preaching:check-libreoffice', async () => {
    return preachingService.checkLibreOffice();
  });

  // --- 8. SPOTS MULTIMEDIA (IMÁGENES Y VIDEOS) ---
  ipcMain.handle('spots:get-all', async (_event, fileType) => {
    return spotsService.getAll(fileType || null);
  });

  ipcMain.handle('spots:get-by-id', async (_event, id) => {
    return spotsService.getById(id);
  });

  ipcMain.handle('spots:import-file', async () => {
    const parentWin = windowManager.getWindows().operatorWindow;
    return spotsService.selectAndImportSpot(parentWin);
  });

  ipcMain.handle('spots:add-url', async (_event, payload) => {
    return spotsService.createFromUrl(payload);
  });

  ipcMain.handle('spots:update', async (_event, { id, data }) => {
    return spotsService.update(id, data);
  });

  ipcMain.handle('spots:project', async (_event, id, options) => {
    return spotsService.projectSpot(id, options);
  });

  ipcMain.handle('spots:delete', async (_event, id) => {
    return spotsService.delete(id);
  });

  ipcMain.handle('spots:media-command', async (_event, commandData) => {
    projectionService.sendMediaCommand(commandData);
    return true;
  });

  ipcMain.handle('spots:time-update', async (_event, timeData) => {
    projectionService.notifyMediaTimeUpdate(timeData);
    return true;
  });

  ipcMain.handle('spots:play', async () => {
    spotsService.play();
    return true;
  });

  ipcMain.handle('spots:pause', async () => {
    spotsService.pause();
    return true;
  });

  ipcMain.handle('spots:seek', async (_event, seconds) => {
    spotsService.seek(seconds);
    return true;
  });

  ipcMain.handle('spots:set-volume', async (_event, { volume, muted }) => {
    spotsService.setVolume(volume, muted);
    return true;
  });

  ipcMain.handle('spots:set-loop', async (_event, { spotId, loop }) => {
    spotsService.setLoop(spotId, loop);
    return true;
  });

  ipcMain.handle('spots:stop', async () => {
    spotsService.stop();
    return true;
  });

  // --- 9. RULETA ---
  ipcMain.handle('roulette:get-lists', async () => {
    return rouletteRepo.getAllLists();
  });

  ipcMain.handle('roulette:get-list-by-id', async (_event, id) => {
    return rouletteRepo.getListById(id);
  });

  ipcMain.handle('roulette:create-list', async (_event, { name, items }) => {
    return rouletteRepo.createList(name, items);
  });

  ipcMain.handle('roulette:add-item', async (_event, { listId, label, color }) => {
    return rouletteRepo.addItem(listId, label, color);
  });

  ipcMain.handle('roulette:add-items-batch', async (_event, { listId, labels }) => {
    return rouletteRepo.addItemsBatch(listId, labels);
  });

  ipcMain.handle('roulette:update-item', async (_event, { itemId, label, color }) => {
    return rouletteRepo.updateItem(itemId, label, color);
  });

  ipcMain.handle('roulette:remove-item', async (_event, itemId) => {
    return rouletteRepo.removeItem(itemId);
  });

  ipcMain.handle('roulette:clear-items', async (_event, listId) => {
    return rouletteRepo.clearItems(listId);
  });

  ipcMain.handle('roulette:rename-list', async (_event, { id, name }) => {
    return rouletteRepo.renameList(id, name);
  });

  ipcMain.handle('roulette:delete-list', async (_event, id) => {
    return rouletteRepo.deleteList(id);
  });

  ipcMain.handle('roulette:project-wheel', async (_event, { listName, items, wheelScale, sliceFontScale, winnerFontScale }) => {
    return projectionService.project({
      module: 'roulette',
      title: listName || 'Ruleta Dinámica',
      text: listName || 'Ruleta Dinámica',
      reference: 'Ruleta',
      items: items || [],
      wheelScale: wheelScale || 100,
      sliceFontScale: sliceFontScale || 100,
      winnerFontScale: winnerFontScale || 100,
      isSpinning: false,
      winnerLabel: null
    });
  });

  ipcMain.handle('roulette:project-spin', async (_event, payload) => {
    const { items, winningIndex, durationMs, winnerLabel, listName, wheelScale, sliceFontScale, winnerFontScale } = payload;
    return projectionService.project({
      module: 'roulette',
      title: listName || 'Ruleta en Vivo',
      text: winnerLabel || '',
      reference: 'Ruleta Dinámica',
      items,
      winningIndex,
      durationMs: durationMs || 5000,
      wheelScale: wheelScale || 100,
      sliceFontScale: sliceFontScale || 100,
      winnerFontScale: winnerFontScale || 100,
      isSpinning: true,
      winnerLabel: winnerLabel || null
    });
  });

  ipcMain.handle('roulette:project-winner', async (_event, { winnerLabel, color, items, winningIndex, wheelScale, sliceFontScale, winnerFontScale }) => {
    return projectionService.project({
      module: 'roulette',
      title: '¡Ganador Seleccionado!',
      text: winnerLabel,
      reference: '¡Ganador!',
      items: items || [],
      winningIndex: winningIndex !== undefined ? winningIndex : null,
      wheelScale: wheelScale || 100,
      sliceFontScale: sliceFontScale || 100,
      winnerFontScale: winnerFontScale || 100,
      customStyles: { color: color || '#FCD34D' },
      isSpinning: false,
      winnerLabel
    });
  });

  // --- 10. CUENTA REGRESIVA ---
  ipcMain.handle('countdown:get-presets', async () => {
    return countdownService.getPresets();
  });

  ipcMain.handle('countdown:get-state', async () => {
    return countdownService.getState();
  });

  ipcMain.handle('countdown:start', async (_event, { seconds, endMessage, background, subtitle, titleFontSize, endFontSize } = {}) => {
    return countdownService.start(seconds, endMessage, background, subtitle, { titleFontSize, endFontSize });
  });

  ipcMain.handle('countdown:set-time', async (_event, { seconds, endMessage, background, subtitle, titleFontSize, endFontSize } = {}) => {
    return countdownService.setTime(seconds, endMessage, background, subtitle, { titleFontSize, endFontSize });
  });

  ipcMain.handle('countdown:update-settings', async (_event, payload = {}) => {
    return countdownService.updateSettings(payload);
  });

  ipcMain.handle('countdown:add-seconds', async (_event, delta) => {
    return countdownService.addSeconds(delta);
  });

  ipcMain.handle('countdown:pause', async () => {
    return countdownService.pause();
  });

  ipcMain.handle('countdown:resume', async () => {
    return countdownService.resume();
  });

  ipcMain.handle('countdown:reset', async () => {
    return countdownService.reset();
  });

  ipcMain.handle('countdown:project', async (_event, options = {}) => {
    return countdownService.project(options);
  });

  // --- 11. CONTROL REMOTO / MONITOR IMA ---
  ipcMain.handle('control:get-status', async () => {
    return remoteControlService.getLiveStatus();
  });

  ipcMain.handle('control:get-room-id', async () => {
    return remoteControlService.getRoomId();
  });

  ipcMain.handle('control:set-room-id', async (_event, roomId) => {
    return remoteControlService.setRoomId(roomId);
  });

  ipcMain.handle('control:generate-new-room-id', async () => {
    return remoteControlService.generateNewRoomId();
  });

  ipcMain.handle('control:start-server', async () => {
    return remoteControlService.start();
  });

  ipcMain.handle('control:stop-server', async () => {
    return remoteControlService.stop();
  });

  ipcMain.handle('control:generate-new-pin', async () => {
    return remoteControlService.generateNewPin();
  });

  ipcMain.handle('control:set-pin', async (_event, pin) => {
    return remoteControlService.setPin(pin);
  });

  ipcMain.handle('control:get-qr-svg', async (_event, mode = 'cloud') => {
    return remoteControlService.getQrSvg(mode);
  });

  ipcMain.handle('control:execute-action', async (_event, action) => {
    return remoteControlService.executeAction(action);
  });
}

module.exports = registerIpcHandlers;
