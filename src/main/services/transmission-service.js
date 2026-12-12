const QRCode = require('./qrcode-generator.js');
const remoteControlService = require('./remote-control-service.js');
const projectionService = require('./projection-service.js');

const QUALITY_PRESETS = {
  '720p': {
    id: '720p',
    label: 'Estable HD (720p · 4 Mbps)',
    width: 1280,
    height: 720,
    fps: 30,
    maxBitrateKbps: 4000
  },
  '1080p': {
    id: '1080p',
    label: 'Alta Calidad (1080p · 8 Mbps)',
    width: 1920,
    height: 1080,
    fps: 30,
    maxBitrateKbps: 8000
  },
  '1080p60': {
    id: '1080p60',
    label: 'Estudio 5GHz (1080p · 10 Mbps)',
    width: 1920,
    height: 1080,
    fps: 60,
    maxBitrateKbps: 10000
  }
};

const VALID_ROUTE_MODES = ['church-and-stream', 'church-only', 'stream-only'];
const VALID_TV_LAYOUTS = ['background-with-text', 'camera-only'];
const VALID_VIDEO_FITS = ['cover', 'contain'];

/**
 * Servicio central y reutilizable para el módulo Transmisiones de IMA.
 * Administra fuentes de cámara inalámbrica por QR / USB, calidad WebRTC,
 * puente hacia la TV del templo y enrutamiento Iglesia / Transmisión.
 */
class TransmissionService {
  constructor(deps = {}) {
    this.remoteService = deps.remoteService || remoteControlService;
    this.projection = deps.projection || projectionService;
    this.windowProvider = deps.windowProvider || null;

    this.state = {
      sourceMode: 'phone-qr', // 'phone-qr' | 'usb-camera'
      localDeviceId: '',
      quality: '1080p',
      cameraToTv: false,
      cameraTvLayout: 'background-with-text', // 'background-with-text' | 'camera-only'
      tvVideoFit: 'cover', // 'cover' | 'contain'
      mirrorCamera: false,
      routeMode: 'church-and-stream', // 'church-and-stream' | 'church-only' | 'stream-only'
      phoneStatus: {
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
      },
      lastUpdated: Date.now()
    };
  }

  /**
   * Configura proveedor de ventanas Electron para notificaciones en tiempo real.
   */
  setWindowProvider(providerFn) {
    this.windowProvider = providerFn;
  }

  getQualityPresets() {
    return Object.values(QUALITY_PRESETS);
  }

  getState() {
    return {
      ...this.state,
      phoneStatus: { ...this.state.phoneStatus },
      qualityPreset: QUALITY_PRESETS[this.state.quality] || QUALITY_PRESETS['1080p']
    };
  }

  /**
   * Reutiliza la Sala y PIN oficiales de IMA y genera el enlace HTTPS + código QR
   * para conectar el teléfono como cámara inalámbrica en máxima calidad.
   */
  getPhoneQrInfo() {
    const remoteStatus = this.remoteService?.getStatus?.() || {};
    const roomId = String(remoteStatus.roomId || 'BIB-7842').trim().toUpperCase();
    const pin = String(remoteStatus.pin || '1234').trim();
    const localIp = remoteStatus.ip || '127.0.0.1';
    const quality = this.state.quality in QUALITY_PRESETS ? this.state.quality : '1080p';

    const cameraUrl = `https://bible-remote-ixcoy.web.app/camara?room=${encodeURIComponent(roomId)}&pin=${encodeURIComponent(pin)}&q=${encodeURIComponent(quality)}`;
    const qrSvg = QRCode.generateSVG(cameraUrl, 2);

    return {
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
   * Actualiza configuración persistente de cámara, TV y enrutamiento.
   */
  setConfig(partial = {}) {
    if (partial.sourceMode === 'phone-qr' || partial.sourceMode === 'usb-camera') {
      this.state.sourceMode = partial.sourceMode;
    }
    if (typeof partial.localDeviceId === 'string') {
      this.state.localDeviceId = partial.localDeviceId;
    }
    if (partial.quality && partial.quality in QUALITY_PRESETS) {
      this.state.quality = partial.quality;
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
   * Enciende o apaga el envío en vivo de la cámara hacia la TV del templo.
   */
  setCameraToTv(enabled, extraConfig = {}) {
    return this.setConfig({
      ...extraConfig,
      cameraToTv: Boolean(enabled)
    });
  }

  /**
   * Actualiza telemetría en tiempo real recibida del teléfono y estadísticas WebRTC.
   */
  updatePhoneTelemetry(metrics = {}) {
    const prev = this.state.phoneStatus;
    this.state.phoneStatus = {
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

