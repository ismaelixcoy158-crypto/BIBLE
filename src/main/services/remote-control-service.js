const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const QRCode = require('./qrcode-generator.js');
const projectionService = require('./projection-service.js');
const preachingService = require('./preaching-service.js');
const dbManager = require('../../database/database.js');

/**
 * BIBLE — RemoteControlService
 * Servidor HTTP local embebido de control remoto para teléfonos móviles (púlpito y multimedia).
 * 100% Offline: Funciona por Wi-Fi local sin internet, sin apps externas ni dependencias npm.
 */
class RemoteControlService {
  constructor() {
    this.server = null;
    this.port = 4545;
    this.isRunning = false;
    this.activeTokens = new Set();
    this.operatorWindow = null;
    this.publicWindow = null;
    this.clientHtml = null;
    this.thumbCache = new Map();
    this.lastCaptureAt = 0;
    this.lastCapturedStateVersion = 0;
    this.lastCapturedFrame = null;
  }

  getMediaDirectory() {
    try {
      const { app } = require('electron');
      if (app && typeof app.getPath === 'function') {
        return path.join(app.getPath('userData'), 'media');
      }
    } catch (_) {}
    return path.join('/tmp', 'bible-church-media-system', 'media');
  }

  resolveMediaFilePath(mediaUrl) {
    if (!mediaUrl || typeof mediaUrl !== 'string') return null;
    if (mediaUrl.startsWith('../shared/assets/')) {
      return path.resolve(__dirname, '../../renderer/shared/assets', path.basename(mediaUrl));
    }
    if (!mediaUrl.startsWith('bible-media://')) return null;

    try {
      const mediaDir = this.getMediaDirectory();
      const urlObj = new URL(mediaUrl);
      const host = urlObj.hostname || '';
      const rel = decodeURIComponent(urlObj.pathname || '').replace(/^\/+/, '');
      let candidate = host && host !== 'local'
        ? path.resolve(mediaDir, host, rel)
        : path.resolve(mediaDir, rel);

      if (!fs.existsSync(candidate)) {
        const direct = path.resolve(mediaDir, rel);
        if (fs.existsSync(direct)) candidate = direct;
      }

      const normRoot = path.resolve(mediaDir).toLowerCase();
      if (!path.resolve(candidate).toLowerCase().startsWith(normRoot)) {
        return null;
      }
      return fs.existsSync(candidate) ? candidate : null;
    } catch (_) {
      return null;
    }
  }

  encodeThumbnailDataUrl(filePath, maxWidth = 560) {
    if (!filePath || !fs.existsSync(filePath)) return null;
    try {
      const stat = fs.statSync(filePath);
      const cacheKey = `${filePath}:${stat.mtimeMs}:${maxWidth}`;
      if (this.thumbCache.has(cacheKey)) {
        const cached = this.thumbCache.get(cacheKey);
        this.thumbCache.delete(cacheKey);
        this.thumbCache.set(cacheKey, cached);
        return cached;
      }

      const ext = path.extname(filePath).toLowerCase();
      let dataUrl = null;
      if (ext === '.svg' && stat.size <= 140 * 1024) {
        const svgContent = fs.readFileSync(filePath);
        dataUrl = `data:image/svg+xml;base64,${svgContent.toString('base64')}`;
      } else {
        try {
          const { nativeImage } = require('electron');
          if (nativeImage && typeof nativeImage.createFromPath === 'function') {
            const img = nativeImage.createFromPath(filePath);
            if (img && !img.isEmpty()) {
              const size = img.getSize();
              const resized = size.width > maxWidth ? img.resize({ width: maxWidth, quality: 'good' }) : img;
              dataUrl = `data:image/jpeg;base64,${resized.toJPEG(62).toString('base64')}`;
            }
          }
        } catch (_) {}
      }

      if (dataUrl) {
        if (this.thumbCache.size >= 16) {
          const oldestKey = this.thumbCache.keys().next().value;
          if (oldestKey) this.thumbCache.delete(oldestKey);
        }
        this.thumbCache.set(cacheKey, dataUrl);
      }
      return dataUrl;
    } catch (_) {
      return null;
    }
  }

  extractBackgroundPreview(background) {
    if (!background) return { type: 'color', css: '#000000' };
    if (typeof background === 'string') {
      if (background.startsWith('linear-gradient') || background.startsWith('radial-gradient') || background.startsWith('#') || background.startsWith('rgb')) {
        return { type: 'gradient', css: background };
      }
      return { type: 'image', css: 'radial-gradient(circle at center, #1e293b 0%, #020617 100%)' };
    }
    if (typeof background === 'object') {
      const val = background.value || background.gradient;
      if (val && !background.url) {
        return { type: background.type || 'gradient', css: val };
      }
      if (background.type === 'video') {
        return { type: 'video', css: 'radial-gradient(circle at center, #172554 0%, #020617 100%)' };
      }
      return { type: background.type || 'image', css: 'radial-gradient(circle at center, #1e293b 0%, #020617 100%)' };
    }
    return { type: 'color', css: '#000000' };
  }

  getNextSlideHint(moduleName) {
    if (moduleName !== 'preaching') return null;
    try {
      const presId = preachingService.activePresentationState?.preachingId;
      const curIdx = preachingService.activePresentationState?.slideIndex ?? -1;
      if (!presId || curIdx < 0 || !preachingService.repo) return null;
      const pres = preachingService.repo.getById(presId);
      const next = pres?.slides?.[curIdx + 1];
      if (!next) return null;
      const label = (next.slide_title || next.slide_text || next.notes || `Diapositiva ${curIdx + 2}`).trim();
      return {
        slideNumber: curIdx + 2,
        totalSlides: pres.slide_count || pres.slides.length,
        label: label.slice(0, 90)
      };
    } catch (_) {
      return null;
    }
  }

  buildProjectionSummary() {
    const raw = projectionService.getState();
    const content = raw.activeContent || null;
    const moduleName = content?.module || null;
    const bgPreview = this.extractBackgroundPreview(content?.background || raw.currentBackground);

    let fallbackImage = null;
    if (raw.isLogo) {
      const logoSrc = raw.churchIdentity?.logoUrl || '../shared/assets/ima-logo.png';
      const logoPath = this.resolveMediaFilePath(logoSrc);
      fallbackImage = this.encodeThumbnailDataUrl(logoPath, 420);
    } else if (moduleName === 'preaching' && content?.slideUrl) {
      const slidePath = this.resolveMediaFilePath(content.slideUrl);
      fallbackImage = this.encodeThumbnailDataUrl(slidePath, 560);
    } else if (moduleName === 'spots') {
      if (content?.fileType === 'image' && content?.mediaUrl) {
        const spotPath = this.resolveMediaFilePath(content.mediaUrl);
        fallbackImage = this.encodeThumbnailDataUrl(spotPath, 560);
      } else if (content?.thumbnailUrl && /^https?:\/\//i.test(content.thumbnailUrl)) {
        fallbackImage = content.thumbnailUrl;
      }
    }

    return {
      ...raw,
      active: Boolean(content),
      module: moduleName,
      activeModule: moduleName,
      title: content?.slideTitle || content?.title || content?.reference || '',
      slideTitle: content?.slideTitle || '',
      text: content?.text || '',
      reference: content?.reference || '',
      refPosition: content?.refPosition || 'bottom',
      renderMode: content?.renderMode || 'original',
      currentSlide: content?.currentSlide || null,
      totalSlides: content?.totalSlides || null,
      textColor: raw.currentTextColor || content?.textColor || 'white',
      bgPreview,
      fallbackImage,
      nextSlideHint: this.getNextSlideHint(moduleName),
      winnerLabel: content?.winnerLabel || null,
      countdown: content?.countdown || null
    };
  }

  async captureLiveScreenFrame() {
    try {
      if (!this.publicWindow || this.publicWindow.isDestroyed()) return null;
      if (typeof this.publicWindow.isMinimized === 'function' && this.publicWindow.isMinimized()) return null;
      const wc = this.publicWindow.webContents;
      if (!wc || typeof wc.capturePage !== 'function') return null;

      const stateVersion = projectionService.state.lastUpdated || 0;
      const now = Date.now();
      if (
        this.lastCapturedFrame &&
        stateVersion === this.lastCapturedStateVersion &&
        (now - this.lastCaptureAt) < 650
      ) {
        return this.lastCapturedFrame;
      }

      const image = await wc.capturePage();
      if (!image || image.isEmpty()) return null;
      const size = image.getSize();
      const resized = size.width > 560 ? image.resize({ width: 560, quality: 'good' }) : image;
      const dataUrl = `data:image/jpeg;base64,${resized.toJPEG(60).toString('base64')}`;

      this.lastCapturedStateVersion = stateVersion;
      this.lastCaptureAt = now;
      this.lastCapturedFrame = dataUrl;
      return dataUrl;
    } catch (_) {
      return null;
    }
  }

  /**
   * Conecta las referencias de las ventanas del operador y pública
   */
  init({ operatorWindow, publicWindow } = {}) {
    if (operatorWindow) this.operatorWindow = operatorWindow;
    if (publicWindow) this.publicWindow = publicWindow;
    this.loadClientHtml();
  }

  /**
   * Carga en memoria la aplicación web móvil
   */
  loadClientHtml() {
    try {
      const htmlPath = path.join(__dirname, 'remote-client.html');
      if (fs.existsSync(htmlPath)) {
        this.clientHtml = fs.readFileSync(htmlPath, 'utf-8');
      }
    } catch (err) {
      console.warn('[RemoteControlService] No se pudo precargar remote-client.html:', err.message);
    }
  }

  /**
   * Detecta la dirección IP de la red Wi-Fi o red local activa
   */
  getLocalIpAddress() {
    try {
      const interfaces = os.networkInterfaces();
      const candidates = [];

      for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
          // Filtrar únicamente IPv4 no internas (no 127.0.0.1)
          if (iface.family === 'IPv4' && !iface.internal) {
            candidates.push({ name, address: iface.address });
          }
        }
      }

      if (candidates.length === 0) {
        return '127.0.0.1';
      }

      // Priorizar interfaces Wi-Fi o inalámbricas (wlan, wl, wi-fi, etc.)
      const wifiMatch = candidates.find(c => /wlan|wl|wifi|wi-fi/i.test(c.name));
      if (wifiMatch) return wifiMatch.address;

      // Priorizar interfaz Ethernet si no hay wifi
      const ethMatch = candidates.find(c => /eth|en/i.test(c.name));
      if (ethMatch) return ethMatch.address;

      return candidates[0].address;
    } catch (err) {
      return '127.0.0.1';
    }
  }

  /**
   * Retorna la URL local de conexión (para compatibilidad hacia atrás)
   */
  getUrl(mode = 'local') {
    if (mode === 'cloud') {
      return this.getCloudUrl();
    }
    const ip = this.getLocalIpAddress();
    return `http://${ip}:${this.port}`;
  }

  /**
   * Retorna el Código de Sala único persistente de esta laptop (siempre sincronizado con el PIN: BIB-XXXX)
   */
  getRoomId() {
    const pin = this.getPin();
    return `BIB-${pin}`;
  }

  /**
   * Establece un Código de Sala personalizado y sincroniza el PIN correspondiente
   */
  setRoomId(roomId) {
    const clean = String(roomId || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (clean.length < 4 || clean.length > 16) {
      throw new Error('El Código de Sala debe tener entre 4 y 16 caracteres');
    }
    const match = clean.match(/\d{4}$/);
    if (!match) {
      throw new Error('El Código de Sala debe terminar en 4 dígitos numéricos (Ej: BIB-7842)');
    }
    const pin = match[0];
    this.setPin(pin);
    return clean;
  }

  /**
   * Genera y guarda un nuevo Código de Sala y PIN sincronizados
   */
  generateNewRoomId() {
    const newPin = this.generateNewPin();
    return `BIB-${newPin}`;
  }

  /**
   * Retorna la URL Cloud Web universal (con room ID, PIN sincronizado y IP local)
   */
  getCloudUrl() {
    const roomId = this.getRoomId();
    const pin = this.getPin();
    const ip = this.getLocalIpAddress();
    let url = `https://bible-remote-ixcoy.web.app/?room=${roomId}&pin=${pin}`;
    if (ip && ip !== '127.0.0.1') {
      url += `&ip=${ip}`;
    }
    return url;
  }

  /**
   * Retorna la URL local directa (con room ID y PIN sincronizado)
   */
  getLocalUrl() {
    const ip = this.getLocalIpAddress();
    const roomId = this.getRoomId();
    const pin = this.getPin();
    return `http://${ip}:${this.port}/?room=${roomId}&pin=${pin}`;
  }

  /**
   * Genera el SVG del código QR para la URL según el modo (cloud o local)
   */
  getQrSvg(mode = 'cloud') {
    const targetUrl = mode === 'local' ? this.getUrl('local') : this.getCloudUrl();
    return QRCode.generateSVG(targetUrl, 2);
  }

  /**
   * Obtiene el PIN de seguridad actual desde SQLite
   */
  getPin() {
    try {
      const db = dbManager.getDb ? dbManager.getDb() : (dbManager.init && dbManager.init());
      if (db) {
        const row = db.prepare("SELECT value FROM settings WHERE key = 'remote_control_pin'").get();
        if (row && row.value && /^\d{4}$/.test(String(row.value).trim())) {
          return String(row.value).trim();
        }
        // Sembrar PIN por defecto '1234' y Sala 'BIB-1234'
        db.prepare(`
          INSERT INTO settings (key, value) VALUES ('remote_control_pin', '1234')
          ON CONFLICT(key) DO UPDATE SET value = excluded.value
        `).run();
        db.prepare(`
          INSERT INTO settings (key, value) VALUES ('remote_room_id', 'BIB-1234')
          ON CONFLICT(key) DO UPDATE SET value = excluded.value
        `).run();
      }
    } catch (err) {
      console.warn('[RemoteControlService] Error al consultar PIN en settings:', err.message);
    }
    return '1234';
  }

  /**
   * Establece un nuevo PIN de seguridad de 4 dígitos y sincroniza la Sala
   */
  setPin(pin) {
    const cleanPin = String(pin).trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      throw new Error('El PIN debe ser un código numérico exacto de 4 dígitos');
    }
    try {
      const db = dbManager.getDb ? dbManager.getDb() : (dbManager.init && dbManager.init());
      if (db) {
        db.prepare(`
          INSERT INTO settings (key, value) VALUES ('remote_control_pin', ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value
        `).run(cleanPin);
        // Sincronizar el roomId con el PIN para que nunca vayan separados
        db.prepare(`
          INSERT INTO settings (key, value) VALUES ('remote_room_id', ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value
        `).run(`BIB-${cleanPin}`);
      }
    } catch (err) {
      console.warn('[RemoteControlService] Error al guardar PIN:', err.message);
    }
    // Invalidar sesiones previas para exigir el nuevo PIN
    this.activeTokens.clear();
    return cleanPin;
  }

  /**
   * Genera un nuevo PIN aleatorio de 4 dígitos y actualiza la Sala
   */
  generateNewPin() {
    const newPin = Math.floor(1000 + Math.random() * 9000).toString();
    this.setPin(newPin);
    return newPin;
  }

  /**
   * Valida si un token de sesión es legítimo
   */
  isValidToken(token) {
    if (!token) return false;
    return this.activeTokens.has(token);
  }

  /**
   * Estado completo del servidor para el módulo de escritorio y el cliente móvil
   */
  getStatus() {
    const roomId = this.getRoomId();
    const cloudUrl = this.getCloudUrl();
    const localUrl = this.getLocalUrl();
    const ip = this.getLocalIpAddress();

    return {
      isRunning: this.isRunning,
      port: this.port,
      ip: ip,
      roomId: roomId,
      cloudUrl: cloudUrl,
      localUrl: localUrl,
      url: this.getUrl(),
      downloadCenterUrl: `http://${ip}:${this.port}/download`,
      apkUrl: `http://${ip}:${this.port}/download/bible-control.apk`,
      desktopUrl: `http://${ip}:${this.port}/download/bible-desktop-linux.tar.gz`,
      windowsUrl: `http://${ip}:${this.port}/download/bible-windows-setup.zip`,
      pin: this.getPin(),
      activeConnections: this.activeTokens.size,
      projection: this.buildProjectionSummary(),
      preaching: {
        activePreaching: preachingService.activePresentationState || null
      }
    };
  }

  async getLiveStatus({ includeFrame = true } = {}) {
    const status = this.getStatus();
    if (includeFrame) {
      const captured = await this.captureLiveScreenFrame();
      status.projection.monitorFrame = captured || status.projection.fallbackImage || null;
    }
    return status;
  }

  /**
   * Inicia el servidor HTTP en el proceso principal de Electron
   */
  start() {
    if (this.isRunning && this.server) {
      return Promise.resolve(this.getStatus());
    }

    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        this.handleHttpRequest(req, res);
      });

      const tryListen = () => {
        this.server.removeAllListeners('error');
        this.server.removeAllListeners('listening');

        this.server.once('error', (err) => {
          if (err.code === 'EADDRINUSE') {
            console.warn(`[RemoteControlService] Puerto ${this.port} ocupado, intentando puerto alternativo...`);
            this.port += 1;
            tryListen();
          } else {
            console.error('[RemoteControlService] Error en servidor HTTP:', err.message);
            reject(err);
          }
        });

        this.server.once('listening', () => {
          this.isRunning = true;
          console.log(`[RemoteControlService] Servidor de control remoto activo en ${this.getUrl()}`);
          resolve(this.getStatus());
        });

        this.server.listen(this.port, '0.0.0.0');
      };

      tryListen();
    });
  }

  /**
   * Detiene el servidor HTTP
   */
  stop() {
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => {
          this.server = null;
          this.isRunning = false;
          console.log('[RemoteControlService] Servidor detenido.');
          resolve(this.getStatus());
        });
      } else {
        resolve(this.getStatus());
      }
    });
  }

  /**
   * Ejecuta una acción de control (avanzar, retroceder, pánico F1-F4)
   */
  executeAction(action) {
    let actionResult = null;

    switch (action) {
      case 'next':
        // 1. Si la predicación está en curso, avanzar diapositiva en el servicio
        if (preachingService.activePresentationState?.preachingId) {
          actionResult = preachingService.nextSlide();
        }
        // 2. Reenviar al shell del operador para que la Biblia o Coritos avancen si están activos
        if (this.operatorWindow && !this.operatorWindow.isDestroyed()) {
          this.operatorWindow.webContents.send('remote:action', { action: 'next' });
        }
        break;

      case 'prev':
        // 1. Si la predicación está en curso, retroceder diapositiva en el servicio
        if (preachingService.activePresentationState?.preachingId) {
          actionResult = preachingService.prevSlide();
        }
        // 2. Reenviar al shell del operador para que la Biblia o Coritos retrocedan si están activos
        if (this.operatorWindow && !this.operatorWindow.isDestroyed()) {
          this.operatorWindow.webContents.send('remote:action', { action: 'prev' });
        }
        break;

      case 'toggle-blackout':
        actionResult = projectionService.toggleBlackout();
        break;

      case 'toggle-logo':
        actionResult = projectionService.toggleLogo();
        break;

      case 'toggle-clear-text':
        actionResult = projectionService.toggleClearText();
        break;

      case 'toggle-freeze':
        actionResult = projectionService.toggleFreeze();
        break;

      default:
        console.warn('[RemoteControlService] Acción desconocida:', action);
        break;
    }

    return {
      success: true,
      action,
      result: actionResult,
      state: projectionService.getState()
    };
  }

  /**
   * Manejador central de peticiones HTTP
   */
  handleHttpRequest(req, res) {
    // Permitir CORS básico para conexiones locales
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Auth-Token, Authorization');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const isGetOrHead = req.method === 'GET' || req.method === 'HEAD';

    // 1. Ruta raíz: Servir cliente móvil web
    if ((pathname === '/' || pathname === '/remote' || pathname === '/remote/') && isGetOrHead) {
      this.loadClientHtml();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      if (req.method === 'HEAD') { res.end(); return; }
      res.end(this.clientHtml || '<h1>IMA</h1>');
      return;
    }

    // Manifest PWA (Permite instalar en Android como una aplicación sin descargas)
    if ((pathname === '/manifest.json' || pathname === '/remote/manifest.json') && isGetOrHead) {
      const manifest = {
        name: 'IMA',
        short_name: 'IMA',
        description: 'Monitor y consola de púlpito IMA',
        start_url: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0f172a',
        theme_color: '#0f172a',
        icons: [
          {
            src: '/icon.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      };
      res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8' });
      if (req.method === 'HEAD') { res.end(); return; }
      res.end(JSON.stringify(manifest));
      return;
    }

    // Icono oficial de la aplicación
    if ((pathname === '/icon.png' || pathname === '/remote/icon.png') && isGetOrHead) {
      const iconPath = path.join(__dirname, '../../renderer/shared/assets/ima-logo.png');
      if (fs.existsSync(iconPath)) {
        res.writeHead(200, { 'Content-Type': 'image/png' });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(iconPath).pipe(res);
        return;
      }
    }

    // Centro de Descargas (HTML para descargar APK del celular y paquete para otra computadora)
    if ((pathname === '/download' || pathname === '/downloads' || pathname === '/descargas') && isGetOrHead) {
      const centerPath = path.join(__dirname, 'download-center.html');
      if (fs.existsSync(centerPath)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(centerPath).pipe(res);
        return;
      }
    }

    // Descarga directa del instalador nativo de Android (.apk)
    if ((pathname === '/bible-control.apk' || pathname === '/download/bible-control.apk') && isGetOrHead) {
      const apkPath = path.join(__dirname, 'downloads/bible-control.apk');
      if (fs.existsSync(apkPath)) {
        const stat = fs.statSync(apkPath);
        res.writeHead(200, {
          'Content-Type': 'application/vnd.android.package-archive',
          'Content-Length': stat.size,
          'Content-Disposition': 'attachment; filename="bible-control.apk"'
        });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(apkPath).pipe(res);
        return;
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('APK no disponible en este momento');
        return;
      }
    }

    // Descarga directa del paquete portable de BIBLE para Computadora (PC / Laptop Linux)
    if ((pathname === '/bible-desktop-linux.tar.gz' || pathname === '/download/bible-desktop-linux.tar.gz') && isGetOrHead) {
      const desktopPath = path.join(__dirname, 'downloads/bible-desktop-linux.tar.gz');
      if (fs.existsSync(desktopPath)) {
        const stat = fs.statSync(desktopPath);
        res.writeHead(200, {
          'Content-Type': 'application/gzip',
          'Content-Length': stat.size,
          'Content-Disposition': 'attachment; filename="bible-desktop-linux.tar.gz"'
        });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(desktopPath).pipe(res);
        return;
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Paquete de escritorio no disponible en este momento');
        return;
      }
    }

    // Descarga directa del Instalador Automático de Windows (.exe 1-Clic, se instala solo)
    if ((pathname === '/bible.exe' || pathname === '/download/bible.exe' || pathname === '/BIBLE-Instalador-Windows.exe' || pathname === '/download/BIBLE-Instalador-Windows.exe') && isGetOrHead) {
      const winExePath = path.join(__dirname, 'downloads/BIBLE-Instalador-Windows.exe');
      if (fs.existsSync(winExePath)) {
        const stat = fs.statSync(winExePath);
        res.writeHead(200, {
          'Content-Type': 'application/vnd.microsoft.portable-executable',
          'Content-Length': stat.size,
          'Content-Disposition': 'attachment; filename="BIBLE-Instalador-Windows.exe"'
        });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(winExePath).pipe(res);
        return;
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Instalador de Windows no disponible en este momento');
        return;
      }
    }

    // Descarga directa de BIBLE Portable para Windows (Con BIBLE.exe 100% listo, sin instalar Node ni Git)
    if ((pathname === '/BIBLE-Windows-Portable.zip' || pathname === '/download/BIBLE-Windows-Portable.zip') && isGetOrHead) {
      const winPortablePath = path.join(__dirname, 'downloads/BIBLE-Windows-Portable.zip');
      if (fs.existsSync(winPortablePath)) {
        const stat = fs.statSync(winPortablePath);
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Length': stat.size,
          'Content-Disposition': 'attachment; filename="BIBLE-Windows-Portable.zip"'
        });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(winPortablePath).pipe(res);
        return;
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('BIBLE Portable para Windows no disponible en este momento');
        return;
      }
    }

    // Descarga directa del paquete instalador para Computadora Windows (PC / Laptop)
    if ((pathname === '/bible-windows-setup.zip' || pathname === '/download/bible-windows-setup.zip') && isGetOrHead) {
      const winPath = path.join(__dirname, 'downloads/bible-windows-setup.zip');
      if (fs.existsSync(winPath)) {
        const stat = fs.statSync(winPath);
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Length': stat.size,
          'Content-Disposition': 'attachment; filename="bible-windows-setup.zip"'
        });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(winPath).pipe(res);
        return;
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Paquete de Windows no disponible en este momento');
        return;
      }
    }

    // 2. Estado de proyección y servidor (incluye captura visual en vivo para el monitor del predicador)
    if (pathname === '/api/status' && req.method === 'GET') {
      this.getLiveStatus({ includeFrame: true })
        .then((status) => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify(status));
        })
        .catch(() => {
          const fallback = this.getStatus();
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify(fallback));
        });
      return;
    }

    // 3. Código QR en formato SVG vectorial
    if (pathname === '/api/qr' && req.method === 'GET') {
      const mode = parsedUrl.searchParams.get('mode') || 'cloud';
      const svg = this.getQrSvg(mode);
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
      res.end(svg);
      return;
    }

    // 4. Autenticación por PIN de 4 dígitos
    if (pathname === '/api/auth' && req.method === 'POST') {
      this.readJsonBody(req, (err, body) => {
        if (err || !body || !body.pin) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ success: false, error: 'Debe ingresar un PIN' }));
          return;
        }

        const currentPin = this.getPin();
        if (String(body.pin).trim() === currentPin) {
          const token = crypto.randomBytes(16).toString('hex');
          this.activeTokens.add(token);
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ success: true, token }));
        } else {
          res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ success: false, error: 'PIN incorrecto. Verifica la pantalla del operador.' }));
        }
      });
      return;
    }

    // 5. Ejecución de Acciones de Control (Avanzar, Retroceder, Pánico F1-F4)
    if (pathname === '/api/action' && req.method === 'POST') {
      const token = req.headers['x-auth-token'] ||
                    (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '');

      if (!this.isValidToken(token)) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: false, error: 'No autorizado. Se requiere PIN válido.' }));
        return;
      }

      this.readJsonBody(req, (err, body) => {
        if (err || !body || !body.action) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ success: false, error: 'Acción no especificada' }));
          return;
        }

        const action = body.action;
        const resData = this.executeAction(action);

        setTimeout(() => {
          this.getLiveStatus({ includeFrame: true })
            .then((live) => {
              res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ ...resData, state: live.projection || resData.state }));
            })
            .catch(() => {
              res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify(resData));
            });
        }, 120);
      });
      return;
    }

    // Ruta no encontrada
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  }

  /**
   * Helper para parsear cuerpos de peticiones JSON
   */
  readJsonBody(req, callback) {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 1e5) { // 100 KB max
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(raw);
        callback(null, parsed);
      } catch (err) {
        callback(err, null);
      }
    });
  }
}

module.exports = new RemoteControlService();
