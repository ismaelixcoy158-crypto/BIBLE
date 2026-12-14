const QRCode = require('./qrcode-generator.js');
const remoteControlService = require('./remote-control-service.js');
const projectionService = require('./projection-service.js');

const QUALITY_PRESETS = {
  '480p': {
    id: '480p',
    label: 'Largo Alcance (480p · 2.5 Mbps · Cero Cortes)',
    width: 854,
    height: 480,
    fps: 30,
    maxBitrateKbps: 2500,
    minBitrateKbps: 1000,
    startBitrateKbps: 1800
  },
  '720p': {
    id: '720p',
    label: 'HD Fluida (720p · 4.5 Mbps)',
    width: 1280,
    height: 720,
    fps: 30,
    maxBitrateKbps: 4500,
    minBitrateKbps: 2000,
    startBitrateKbps: 3400
  },
  '1080p': {
    id: '1080p',
    label: 'Full HD Alta Nitidez (1080p · 8.0 Mbps · Recomendada)',
    width: 1920,
    height: 1080,
    fps: 30,
    maxBitrateKbps: 8000,
    minBitrateKbps: 3500,
    startBitrateKbps: 5500
  },
  '1080p60': {
    id: '1080p60',
    label: 'Estudio Pro 5GHz (1080p60 · 10.0 Mbps)',
    width: 1920,
    height: 1080,
    fps: 60,
    maxBitrateKbps: 10000,
    minBitrateKbps: 4500,
    startBitrateKbps: 7000
  }
};

const VALID_SLOTS = ['cam1', 'cam2'];
const VALID_DUAL_MODES = ['dual-video', 'turbo-preview'];
const VALID_CODECS = ['auto', 'vp8', 'h264'];
const VALID_ROUTE_MODES = ['church-and-stream', 'church-only', 'stream-only'];
const VALID_TV_LAYOUTS = ['background-with-text', 'camera-only'];
const VALID_VIDEO_FITS = ['cover', 'contain'];

function createDefaultSlotState(slotId, label) {
  return {
    slotId,
    label,
    camCode: '',
    camPin: '',
    quality: '1080p',
    connected: false,
    reconnecting: false,
    deviceLabel: '',
    width: 0,
    height: 0,
    fps: 0,
    bitrateKbps: 0,
    latencyMs: 0,
    battery: null,
    facingMode: 'environment',
    torchOn: false,
    zoom: 1,
    orientation: 'landscape'
  };
}

function deriveDistinctDigits(seedPin, offset) {
  const num = parseInt(String(seedPin || '1234').replace(/\D/g, ''), 10);
  const safeNum = Number.isFinite(num) ? num : 1234;
  return String(1000 + ((safeNum + offset) % 9000)).padStart(4, '0');
}

function getSafeDb() {
  try {
    const dbManager = require('../../database/database.js');
    if (dbManager && dbManager.db) {
      return dbManager.db;
    }
    if (dbManager && typeof dbManager.getDb === 'function') {
      return dbManager.getDb();
    }
  } catch (_err) {}
  return null;
}

/**
 * Servicio central y reutilizable para el módulo Transmisiones de IMA.
 * Asigna códigos y resolución independientes a cada cámara (Cámara 1 y Cámara 2)
 * con señalización MQTT aislada, conmutación al aire sin cortes y puente hacia la TV.
 */
class TransmissionService {
  constructor(deps = {}) {
    this.remoteService = deps.remoteService || remoteControlService;
    this.projection = deps.projection || projectionService;
    this.windowProvider = deps.windowProvider || null;
    this.db = deps.db !== undefined ? deps.db : undefined;
    this._dbLoaded = false;

    this.state = {
      sourceMode: 'phone-qr', // 'phone-qr' | 'usb-camera'
      activeSlot: 'cam1',     // 'cam1' | 'cam2'
      slots: {
        cam1: createDefaultSlotState('cam1', 'Cámara 1'),
        cam2: createDefaultSlotState('cam2', 'Cámara 2')
      },
      autoRotate: {
        enabled: false,
        intervalSec: 20
      },
      localDeviceId: '',
      quality: '1080p',
      dualMode: 'dual-video', // 'dual-video' (HD en ambas) | 'turbo-preview' (Ahorro Wi-Fi)
      videoCodec: 'auto',     // 'auto' | 'vp8' | 'h264'
      cameraToTv: false,
      cameraTvLayout: 'background-with-text', // 'background-with-text' | 'camera-only'
      tvVideoFit: 'cover', // 'cover' | 'contain'
      mirrorCamera: false,
      routeMode: 'church-and-stream', // 'church-and-stream' | 'church-only' | 'stream-only'
      lastUpdated: Date.now()
    };
  }

  _resolveDb() {
    if (this.db !== undefined) return this.db;
    return getSafeDb();
  }

  _readDbSetting(key) {
    try {
      const db = this._resolveDb();
      if (!db) return null;
      const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
      return row?.value ? String(row.value).trim() : null;
    } catch (_err) {
      return null;
    }
  }

  _writeDbSetting(key, value) {
    try {
      const db = this._resolveDb();
      if (!db) return false;
      db.prepare(`
        INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(key, String(value));
      return true;
    } catch (_err) {
      return false;
    }
  }

  _ensureSlotCredentials() {
    const remoteStatus = this.remoteService?.getStatus?.() || {};
    const basePin = String(remoteStatus.pin || '1234').trim();
    const db = this._resolveDb();
    const shouldSyncFromDb = Boolean(db) && !this._dbLoaded;

    for (const slotId of VALID_SLOTS) {
      const slot = this.state.slots[slotId];
      const prefix = slotId === 'cam2' ? 'CAM2' : 'CAM1';
      const codeKey = `transmission_${slotId}_code`;
      const pinKey = `transmission_${slotId}_pin`;
      const qualityKey = `transmission_${slotId}_quality`;

      if (shouldSyncFromDb || !slot.camCode) {
        const savedCode = this._readDbSetting(codeKey);
        if (savedCode && /^CAM[12]-[A-Z0-9]{4,8}$/i.test(savedCode)) {
          slot.camCode = savedCode.toUpperCase();
        } else if (!slot.camCode || shouldSyncFromDb) {
          const offset = slotId === 'cam2' ? 4729 : 1357;
          const digits = db
            ? String(Math.floor(1000 + Math.random() * 9000))
            : deriveDistinctDigits(basePin, offset);
          slot.camCode = `${prefix}-${digits}`;
          this._writeDbSetting(codeKey, slot.camCode);
        }
      }

      if (shouldSyncFromDb || !slot.camPin) {
        const savedPin = this._readDbSetting(pinKey);
        if (savedPin && /^\d{4,6}$/.test(savedPin)) {
          slot.camPin = savedPin;
        } else if (!slot.camPin || shouldSyncFromDb) {
          const offset = slotId === 'cam2' ? 5813 : 2461;
          slot.camPin = db
            ? String(Math.floor(1000 + Math.random() * 9000))
            : deriveDistinctDigits(basePin, offset);
          this._writeDbSetting(pinKey, slot.camPin);
        }
      }

      if (shouldSyncFromDb) {
        const savedQuality = this._readDbSetting(qualityKey);
        if (savedQuality && savedQuality in QUALITY_PRESETS) {
          slot.quality = savedQuality;
        }
      }
    }

    if (shouldSyncFromDb) {
      this._dbLoaded = true;
    }

    // Garantizar que cam1 y cam2 nunca compartan ni código ni PIN idénticos
    if (this.state.slots.cam2.camCode === this.state.slots.cam1.camCode) {
      this.state.slots.cam2.camCode = `CAM2-${deriveDistinctDigits(basePin, 6947)}`;
      this._writeDbSetting('transmission_cam2_code', this.state.slots.cam2.camCode);
    }
    if (this.state.slots.cam2.camPin === this.state.slots.cam1.camPin) {
      this.state.slots.cam2.camPin = deriveDistinctDigits(this.state.slots.cam1.camPin, 3571);
      this._writeDbSetting('transmission_cam2_pin', this.state.slots.cam2.camPin);
    }
  }

  /**
   * Regenera únicamente el código y PIN de Cámara 1 o Cámara 2 sin interrumpir la otra cámara.
   */
  regenerateCameraCode(slotId = 'cam1') {
    this._ensureSlotCredentials();
    const safeSlot = VALID_SLOTS.includes(slotId) ? slotId : 'cam1';
    const otherSlot = safeSlot === 'cam1' ? 'cam2' : 'cam1';
    const prefix = safeSlot === 'cam2' ? 'CAM2' : 'CAM1';

    let newDigits = String(Math.floor(1000 + Math.random() * 9000));
    let newCode = `${prefix}-${newDigits}`;
    while (newCode === this.state.slots[safeSlot].camCode || newCode === this.state.slots[otherSlot].camCode) {
      newDigits = String(Math.floor(1000 + Math.random() * 9000));
      newCode = `${prefix}-${newDigits}`;
    }

    let newPin = String(Math.floor(1000 + Math.random() * 9000));
    while (newPin === this.state.slots[otherSlot].camPin) {
      newPin = String(Math.floor(1000 + Math.random() * 9000));
    }

    this.state.slots[safeSlot].camCode = newCode;
    this.state.slots[safeSlot].camPin = newPin;
    this._writeDbSetting(`transmission_${safeSlot}_code`, newCode);
    this._writeDbSetting(`transmission_${safeSlot}_pin`, newPin);

    this.state.lastUpdated = Date.now();
    this._emitState();
    return this.getPhoneQrInfo(safeSlot);
  }

  setWindowProvider(providerFn) {
    this.windowProvider = providerFn;
  }

  getQualityPresets() {
    return Object.values(QUALITY_PRESETS);
  }

  getState() {
    this._ensureSlotCredentials();
    const activeSlotKey = VALID_SLOTS.includes(this.state.activeSlot) ? this.state.activeSlot : 'cam1';
    const enrichSlot = (slot) => {
      const q = slot.quality in QUALITY_PRESETS ? slot.quality : this.state.quality;
      return {
        ...slot,
        quality: q,
        qualityPreset: QUALITY_PRESETS[q] || QUALITY_PRESETS['1080p']
      };
    };
    const slotsCopy = {
      cam1: enrichSlot(this.state.slots.cam1),
      cam2: enrichSlot(this.state.slots.cam2)
    };
    const dualActive = Boolean(slotsCopy.cam1.connected && slotsCopy.cam2.connected);
    const activeSlotQuality = slotsCopy[activeSlotKey].quality || this.state.quality;
    return {
      ...this.state,
      quality: activeSlotQuality,
      activeSlot: activeSlotKey,
      slots: slotsCopy,
      dualActive,
      autoRotate: { ...this.state.autoRotate },
      // Compatibilidad directa con consumidores que leen phoneStatus del slot activo
      phoneStatus: { ...slotsCopy[activeSlotKey] },
      qualityPreset: QUALITY_PRESETS[activeSlotQuality] || QUALITY_PRESETS['1080p']
    };
  }

  /**
   * Genera enlace HTTPS + código QR con código y resolución únicos para Cámara 1 o Cámara 2.
   */
  getPhoneQrInfo(slotId = 'cam1') {
    this._ensureSlotCredentials();
    const safeSlot = VALID_SLOTS.includes(slotId) ? slotId : 'cam1';
    const slotState = this.state.slots[safeSlot];
    const remoteStatus = this.remoteService?.getStatus?.() || {};
    const roomId = String(remoteStatus.roomId || 'BIB-7842').trim().toUpperCase();
    const roomPin = String(remoteStatus.pin || '1234').trim();
    const localIp = remoteStatus.ip || '127.0.0.1';
    const camCode = slotState.camCode;
    const camPin = slotState.camPin;
    const quality = (slotState.quality && slotState.quality in QUALITY_PRESETS)
      ? slotState.quality
      : (this.state.quality in QUALITY_PRESETS ? this.state.quality : '1080p');

    const cameraUrl = `https://bible-remote-ixcoy.web.app/camara?code=${encodeURIComponent(camCode)}&pin=${encodeURIComponent(camPin)}&room=${encodeURIComponent(roomId)}&slot=${encodeURIComponent(safeSlot)}&q=${encodeURIComponent(quality)}`;
    const qrSvg = QRCode.generateSVG(cameraUrl, 2);

    return {
      slotId: safeSlot,
      camCode,
      camPin,
      cameraUrl,
      qrSvg,
      roomId,
      pin: roomPin,
      localIp,
      quality,
      qualityPreset: QUALITY_PRESETS[quality]
    };
  }

  /**
   * Actualiza configuración persistente de cámaras (incluyendo calidad por cámara), rotación, TV y enrutamiento.
   */
  setConfig(partial = {}) {
    this._ensureSlotCredentials();
    if (partial.sourceMode === 'phone-qr' || partial.sourceMode === 'usb-camera') {
      this.state.sourceMode = partial.sourceMode;
    }
    if (VALID_SLOTS.includes(partial.activeSlot)) {
      this.state.activeSlot = partial.activeSlot;
    }
    if (partial.autoRotate && typeof partial.autoRotate === 'object') {
      const nextEnabled = partial.autoRotate.enabled !== undefined
        ? Boolean(partial.autoRotate.enabled)
        : this.state.autoRotate.enabled;
      const parsedInterval = parseInt(partial.autoRotate.intervalSec, 10);
      const nextInterval = Number.isFinite(parsedInterval)
        ? Math.max(5, Math.min(300, parsedInterval))
        : this.state.autoRotate.intervalSec;
      this.state.autoRotate = {
        enabled: nextEnabled,
        intervalSec: nextInterval
      };
    }
    if (typeof partial.localDeviceId === 'string') {
      this.state.localDeviceId = partial.localDeviceId;
    }
    if (partial.quality && partial.quality in QUALITY_PRESETS) {
      if (VALID_SLOTS.includes(partial.slotId)) {
        this.state.slots[partial.slotId].quality = partial.quality;
        this._writeDbSetting(`transmission_${partial.slotId}_quality`, partial.quality);
      } else {
        this.state.quality = partial.quality;
        this.state.slots.cam1.quality = partial.quality;
        this.state.slots.cam2.quality = partial.quality;
        this._writeDbSetting('transmission_cam1_quality', partial.quality);
        this._writeDbSetting('transmission_cam2_quality', partial.quality);
      }
    }
    if (partial.slotQualities && typeof partial.slotQualities === 'object') {
      for (const sId of VALID_SLOTS) {
        const qVal = partial.slotQualities[sId];
        if (qVal && qVal in QUALITY_PRESETS) {
          this.state.slots[sId].quality = qVal;
          this._writeDbSetting(`transmission_${sId}_quality`, qVal);
        }
      }
    }
    if (VALID_DUAL_MODES.includes(partial.dualMode)) {
      this.state.dualMode = partial.dualMode;
    }
    if (VALID_CODECS.includes(partial.videoCodec)) {
      this.state.videoCodec = partial.videoCodec;
    }
    if (typeof partial.cameraToTv === 'boolean') {
      this.state.cameraToTv = partial.cameraToTv;
    }
    if (VALID_TV_LAYOUTS.includes(partial.cameraTvLayout)) {
      this.state.cameraTvLayout = partial.cameraTvLayout;
    }
    if (VALID_VIDEO_FITS.includes(partial.tvVideoFit)) {
      this.state.tvVideoFit = partial.tvVideoFit;
    }
    if (typeof partial.mirrorCamera === 'boolean') {
      this.state.mirrorCamera = partial.mirrorCamera;
    }
    if (VALID_ROUTE_MODES.includes(partial.routeMode)) {
      this.state.routeMode = partial.routeMode;
    }

    this.state.lastUpdated = Date.now();
    this._syncProjectionCameraFeed();
    this._emitState();
    return this.getState();
  }

  /**
   * Cambia al aire entre Cámara 1 y Cámara 2 sin interrumpir la conexión.
   */
  setActiveSlot(slotId) {
    if (!VALID_SLOTS.includes(slotId)) return this.getState();
    return this.setConfig({ sourceMode: 'phone-qr', activeSlot: slotId });
  }

  setCameraToTv(enabled, extraConfig = {}) {
    return this.setConfig({
      ...extraConfig,
      cameraToTv: Boolean(enabled)
    });
  }

  /**
   * Actualiza telemetría en tiempo real de un teléfono específico (cam1 o cam2).
   */
  updatePhoneTelemetry(metrics = {}, slotId = null) {
    const resolvedSlot = VALID_SLOTS.includes(metrics?.slot)
      ? metrics.slot
      : (VALID_SLOTS.includes(slotId) ? slotId : this.state.activeSlot);
    const prev = this.state.slots[resolvedSlot] || createDefaultSlotState(resolvedSlot, resolvedSlot);

    this.state.slots[resolvedSlot] = {
      ...prev,
      connected: metrics.connected !== undefined ? Boolean(metrics.connected) : prev.connected,
      reconnecting: metrics.reconnecting !== undefined ? Boolean(metrics.reconnecting) : prev.reconnecting,
      deviceLabel: typeof metrics.deviceLabel === 'string' ? metrics.deviceLabel : prev.deviceLabel,
      width: Number.isFinite(Number(metrics.width)) ? Number(metrics.width) : prev.width,
      height: Number.isFinite(Number(metrics.height)) ? Number(metrics.height) : prev.height,
      fps: Number.isFinite(Number(metrics.fps)) ? Number(metrics.fps) : prev.fps,
      bitrateKbps: Number.isFinite(Number(metrics.bitrateKbps)) ? Number(metrics.bitrateKbps) : prev.bitrateKbps,
      latencyMs: Number.isFinite(Number(metrics.latencyMs)) ? Number(metrics.latencyMs) : prev.latencyMs,
      battery: metrics.battery !== undefined ? metrics.battery : prev.battery,
      facingMode: metrics.facingMode || prev.facingMode,
      torchOn: metrics.torchOn !== undefined ? Boolean(metrics.torchOn) : prev.torchOn,
      zoom: Number.isFinite(Number(metrics.zoom)) ? Number(metrics.zoom) : prev.zoom,
      orientation: metrics.orientation || prev.orientation
    };
    this.state.lastUpdated = Date.now();
    this._emitState();
    return this.getState();
  }

  _syncProjectionCameraFeed() {
    if (this.projection && typeof this.projection.setCameraFeed === 'function') {
      this.projection.setCameraFeed({
        enabled: Boolean(this.state.cameraToTv),
        layout: this.state.cameraTvLayout,
        fit: this.state.tvVideoFit,
        mirror: Boolean(this.state.mirrorCamera)
      });
    }
  }

  _emitState() {
    if (typeof this.windowProvider !== 'function') return;
    try {
      const { operatorWindow } = this.windowProvider() || {};
      if (operatorWindow && !operatorWindow.isDestroyed()) {
        operatorWindow.webContents.send('transmission:state-update', this.getState());
      }
    } catch (_err) {
      // Ignorar si no hay ventana activa en modo prueba
    }
  }
}

const defaultTransmissionService = new TransmissionService();

module.exports = defaultTransmissionService;
module.exports.TransmissionService = TransmissionService;
module.exports.QUALITY_PRESETS = QUALITY_PRESETS;
module.exports.VALID_SLOTS = VALID_SLOTS;
