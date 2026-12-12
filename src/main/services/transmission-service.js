const QRCode = require('./qrcode-generator.js');
const remoteControlService = require('./remote-control-service.js');
const projectionService = require('./projection-service.js');

const QUALITY_PRESETS = {
  '480p': {
    id: '480p',
    label: 'Largo Alcance (480p · 2.0 Mbps · Cero Cortes)',
    width: 854,
    height: 480,
    fps: 30,
    maxBitrateKbps: 2000,
    minBitrateKbps: 900,
    startBitrateKbps: 1600
  },
  '720p': {
    id: '720p',
    label: 'HD Fluida (720p · 3.5 Mbps · Recomendada)',
    width: 1280,
    height: 720,
    fps: 30,
    maxBitrateKbps: 3500,
    minBitrateKbps: 1400,
    startBitrateKbps: 2600
  },
  '1080p': {
    id: '1080p',
    label: 'Full HD Nitidez (1080p · 5.0 Mbps · 5GHz)',
    width: 1920,
    height: 1080,
    fps: 30,
    maxBitrateKbps: 5000,
    minBitrateKbps: 1800,
    startBitrateKbps: 3500
  },
  '1080p60': {
    id: '1080p60',
    label: 'Estudio 5GHz (1080p60 · 6.0 Mbps)',
    width: 1920,
    height: 1080,
    fps: 60,
    maxBitrateKbps: 6000,
    minBitrateKbps: 2200,
    startBitrateKbps: 4200
  }
};

const VALID_SLOTS = ['cam1', 'cam2'];
const VALID_DUAL_MODES = ['turbo-preview', 'dual-video'];
const VALID_CODECS = ['vp8', 'h264', 'auto'];
const VALID_ROUTE_MODES = ['church-and-stream', 'church-only', 'stream-only'];
const VALID_TV_LAYOUTS = ['background-with-text', 'camera-only'];
const VALID_VIDEO_FITS = ['cover', 'contain'];

function createDefaultSlotState(slotId, label) {
  return {
    slotId,
    label,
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

/**
 * Servicio central y reutilizable para el módulo Transmisiones de IMA.
 * Soporta hasta 2 teléfonos inalámbricos simultáneos (Cámara 1 y Cámara 2)
 * con vista previa independiente, conmutación al aire sin cortes, rotación automática opcional
 * y puente hacia la TV del templo.
 */
class TransmissionService {
  constructor(deps = {}) {
    this.remoteService = deps.remoteService || remoteControlService;
    this.projection = deps.projection || projectionService;
    this.windowProvider = deps.windowProvider || null;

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
      quality: '720p',
      dualMode: 'turbo-preview', // 'turbo-preview' | 'dual-video'
      videoCodec: 'vp8',         // 'vp8' | 'h264' | 'auto'
      cameraToTv: false,
      cameraTvLayout: 'background-with-text', // 'background-with-text' | 'camera-only'
      tvVideoFit: 'cover', // 'cover' | 'contain'
      mirrorCamera: false,
      routeMode: 'church-and-stream', // 'church-and-stream' | 'church-only' | 'stream-only'
      lastUpdated: Date.now()
    };
  }

  setWindowProvider(providerFn) {
    this.windowProvider = providerFn;
  }

  getQualityPresets() {
    return Object.values(QUALITY_PRESETS);
  }

  getState() {
    const activeSlotKey = VALID_SLOTS.includes(this.state.activeSlot) ? this.state.activeSlot : 'cam1';
    const slotsCopy = {
      cam1: { ...this.state.slots.cam1 },
      cam2: { ...this.state.slots.cam2 }
    };
    const dualActive = Boolean(slotsCopy.cam1.connected && slotsCopy.cam2.connected);
    return {
      ...this.state,
      activeSlot: activeSlotKey,
      slots: slotsCopy,
      dualActive,
      autoRotate: { ...this.state.autoRotate },
      // Compatibilidad directa con consumidores que leen phoneStatus del slot activo
      phoneStatus: { ...slotsCopy[activeSlotKey] },
      qualityPreset: QUALITY_PRESETS[this.state.quality] || QUALITY_PRESETS['720p']
    };
  }

  /**
   * Genera enlace HTTPS + código QR para conectar Cámara 1 o Cámara 2 por QR.
   */
  getPhoneQrInfo(slotId = 'cam1') {
    const safeSlot = VALID_SLOTS.includes(slotId) ? slotId : 'cam1';
    const remoteStatus = this.remoteService?.getStatus?.() || {};
    const roomId = String(remoteStatus.roomId || 'BIB-7842').trim().toUpperCase();
    const pin = String(remoteStatus.pin || '1234').trim();
    const localIp = remoteStatus.ip || '127.0.0.1';
    const quality = this.state.quality in QUALITY_PRESETS ? this.state.quality : '720p';

    const cameraUrl = `https://bible-remote-ixcoy.web.app/camara?room=${encodeURIComponent(roomId)}&pin=${encodeURIComponent(pin)}&slot=${encodeURIComponent(safeSlot)}&q=${encodeURIComponent(quality)}`;
    const qrSvg = QRCode.generateSVG(cameraUrl, 2);

    return {
      slotId: safeSlot,
      cameraUrl,
      qrSvg,
      roomId,
      pin,
      localIp,
      quality,
      qualityPreset: QUALITY_PRESETS[quality]
    };
  }

  /**
   * Actualiza configuración persistente de cámaras, rotación, TV y enrutamiento.
   */
  setConfig(partial = {}) {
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
      this.state.quality = partial.quality;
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
