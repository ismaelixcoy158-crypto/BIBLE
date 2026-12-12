/**
 * Reestructura el SDP para priorizar el códec H.264 acelerado por hardware
 * y evitar pérdida de nitidez en cámaras móviles inalámbricas.
 * @param {string} sdp
 * @returns {string}
 */
export function preferH264Codec(sdp = '') {
  if (!sdp || typeof sdp !== 'string') return '';
  const lines = sdp.split(/\r?\n/);
  const mVideoIdx = lines.findIndex((line) => line.startsWith('m=video '));
  if (mVideoIdx === -1) return sdp;

  const h264Payloads = [];
  for (const line of lines) {
    const match = line.match(/^a=rtpmap:(\d+)\s+H264\/90000/i);
    if (match) h264Payloads.push(match[1]);
  }
  if (!h264Payloads.length) return sdp;

  const mParts = lines[mVideoIdx].split(' ');
  const header = mParts.slice(0, 3);
  const formats = mParts.slice(3);
  const reordered = [
    ...h264Payloads.filter((pt) => formats.includes(pt)),
    ...formats.filter((pt) => !h264Payloads.includes(pt))
  ];
  lines[mVideoIdx] = [...header, ...reordered].join(' ');
  return lines.join('\r\n');
}

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

/**
 * Motor persistente y reutilizable de Transmisiones de IMA.
 * Vive en shell para que cambiar de módulo (Biblia/Coros/etc.) no corte la cámara ni la TV.
 */
export class TransmissionEngine {
  constructor() {
    this.relay = null;
    this.state = null;
    this.activeStream = null;
    this.phoneStream = null;
    this.usbStream = null;

    this._phonePc = null;
    this._tvPc = null;
    this._statsTimer = null;
    this._reconnectTimer = null;
    this._prevBytesReceived = 0;
    this._prevStatsTs = 0;
    this._lastFreezeDataUrl = null;
    this._subscribers = new Set();

    // Elemento de video oculto y persistente fuera del contenedor de módulos
    this.persistentVideo = null;
    this._snapshotCanvas = null;
  }

  async init(relay) {
    this.relay = relay;
    this._ensureHiddenVideo();

    if (window.bibleAPI?.transmission?.getState) {
      try {
        this.state = await window.bibleAPI.transmission.getState();
      } catch (_err) {}
    }

    if (this.relay?.onCameraSignal) {
      this.relay.onCameraSignal((signal) => this.handlePhoneSignal(signal));
    }

    if (window.bibleAPI?.transmission?.onStateUpdate) {
      window.bibleAPI.transmission.onStateUpdate((nextState) => {
        const prevCamToTv = this.state?.cameraToTv;
        const prevSourceMode = this.state?.sourceMode;
        this.state = nextState;
        if (prevSourceMode !== nextState.sourceMode) {
          this._syncActiveStreamFromMode();
        }
        if (prevCamToTv !== nextState.cameraToTv) {
          this._syncTvBridge();
        }
        this._notifySubscribers();
      });
    }

    if (window.bibleAPI?.transmission?.onTvSignal) {
      window.bibleAPI.transmission.onTvSignal((signal) => this.handleTvSignal(signal));
    }

    // Ping inicial si la sala ya conectó o cuando conecte
    window.addEventListener('cloud-relay:status', (e) => {
      if (e.detail?.connected) {
        this.sendPhoneCommand({ type: 'cam-laptop-online', quality: this.state?.quality || '1080p' });
      }
    });
  }

  _ensureHiddenVideo() {
    if (typeof document === 'undefined' || !document.body) return;
    if (!this.persistentVideo) {
      const vid = document.createElement('video');
      vid.id = 'imaPersistentCamVideo';
      vid.autoplay = true;
      vid.playsInline = true;
      vid.muted = true;
      vid.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:2px;height:2px;opacity:0;pointer-events:none;';
      document.body.appendChild(vid);
      this.persistentVideo = vid;
    }
    if (!this._snapshotCanvas) {
      const c = document.createElement('canvas');
      c.width = 1280;
      c.height = 720;
      this._snapshotCanvas = c;
    }
  }

  captureLastFrameSnapshot() {
    if (!this.persistentVideo || !this._snapshotCanvas || this.persistentVideo.readyState < 2) {
      return this._lastFreezeDataUrl;
    }
    try {
      const vw = this.persistentVideo.videoWidth || 1280;
      const vh = this.persistentVideo.videoHeight || 720;
      this._snapshotCanvas.width = vw;
      this._snapshotCanvas.height = vh;
      const ctx = this._snapshotCanvas.getContext('2d');
      ctx.drawImage(this.persistentVideo, 0, 0, vw, vh);
      this._lastFreezeDataUrl = this._snapshotCanvas.toDataURL('image/jpeg', 0.8);
    } catch (_err) {}
    return this._lastFreezeDataUrl;
  }

  subscribe(callback) {
    if (typeof callback !== 'function') return () => {};
    this._subscribers.add(callback);
    callback(this.getSnapshot());
    return () => this._subscribers.delete(callback);
  }

  getSnapshot() {
    return {
      state: this.state,
      activeStream: this.activeStream,
      phoneConnected: Boolean(this.state?.phoneStatus?.connected),
      reconnecting: Boolean(this.state?.phoneStatus?.reconnecting),
      lastFreezeDataUrl: this._lastFreezeDataUrl
    };
  }

  _notifySubscribers() {
    const snap = this.getSnapshot();
    this._subscribers.forEach((cb) => {
      try {
        cb(snap);
      } catch (_err) {}
    });
    window.dispatchEvent(new CustomEvent('transmission:engine-update', { detail: snap }));
  }

  _setActiveStream(stream) {
    this.activeStream = stream || null;
    if (this.persistentVideo) {
      this.persistentVideo.srcObject = this.activeStream;
      if (this.activeStream) {
        this.persistentVideo.play().catch(() => {});
      }
    }
    this._syncTvBridge();
    this._notifySubscribers();
  }

  _syncActiveStreamFromMode() {
    const mode = this.state?.sourceMode || 'phone-qr';
    if (mode === 'usb-camera') {
      this._setActiveStream(this.usbStream);
    } else {
      this._setActiveStream(this.phoneStream);
    }
  }

  /**
   * Inicia captura desde una cámara USB / capturadora HDMI local (reutilizando la misma salida)
   */
  async startUsbCamera(deviceId = '') {
    const constraints = {
      video: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30, max: 60 }
      },
      audio: false
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    if (this.usbStream) {
      this.usbStream.getTracks().forEach((t) => t.stop());
    }
    this.usbStream = stream;
    if (window.bibleAPI?.transmission?.setConfig) {
      await window.bibleAPI.transmission.setConfig({
        sourceMode: 'usb-camera',
        localDeviceId: deviceId || ''
      });
    }
    this._setActiveStream(stream);
    return stream;
  }

  stopUsbCamera() {
    if (this.usbStream) {
      this.usbStream.getTracks().forEach((t) => t.stop());
      this.usbStream = null;
    }
    if (this.state?.sourceMode === 'usb-camera') {
      this._setActiveStream(null);
    }
  }

  /**
   * Procesa mensajes WebRTC / telemetría provenientes del teléfono
   */
  async handlePhoneSignal(signal) {
    if (!signal || !signal.type) return;

    // Verificar PIN de seguridad
    const activePin = String(this.relay?.pin || '').trim();
    if (signal.pin && activePin && String(signal.pin).trim() !== activePin) {
      return;
    }

    if (signal.type === 'cam-hello') {
      await window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
        deviceLabel: signal.deviceLabel || 'Teléfono Cámara HD',
        battery: signal.battery ?? null,
        facingMode: signal.facingMode || 'environment',
        torchOn: Boolean(signal.torchOn),
        zoom: signal.zoom || 1,
        orientation: signal.orientation || 'landscape'
      });
      const preset = this.state?.qualityPreset || { width: 1920, height: 1080, fps: 30, maxBitrateKbps: 8000 };
      this.sendPhoneCommand({
        type: 'cam-accept',
        quality: this.state?.quality || '1080p',
        maxBitrateKbps: preset.maxBitrateKbps,
        width: preset.width,
        height: preset.height,
        fps: preset.fps
      });
      return;
    }

    if (signal.type === 'cam-telemetry') {
      await window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
        connected: true,
        reconnecting: false,
        deviceLabel: signal.deviceLabel,
        battery: signal.battery,
        facingMode: signal.facingMode,
        torchOn: signal.torchOn,
        zoom: signal.zoom,
        orientation: signal.orientation
      });
      return;
    }

    if (signal.type === 'cam-offer' && signal.sdp) {
      await this._acceptPhoneOffer(signal.sdp);
      return;
    }

    if (signal.type === 'cam-ice' && signal.candidate && this._phonePc) {
      try {
        await this._phonePc.addIceCandidate(new RTCIceCandidate(signal.candidate));
      } catch (_err) {}
    }
  }

  async _acceptPhoneOffer(sdpDesc) {
    this._closePhonePc(false);

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this._phonePc = pc;

    pc.ontrack = (event) => {
      const remoteStream = (event.streams && event.streams[0]) || new MediaStream([event.track]);
      this.phoneStream = remoteStream;
      if ((this.state?.sourceMode || 'phone-qr') === 'phone-qr') {
        this._setActiveStream(remoteStream);
      }
      window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
        connected: true,
        reconnecting: false
      });
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendPhoneCommand({
          type: 'cam-ice',
          candidate: event.candidate.toJSON()
        });
      }
    };

    pc.oniceconnectionstatechange = () => {
      const st = pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        if (this._reconnectTimer) {
          clearTimeout(this._reconnectTimer);
          this._reconnectTimer = null;
        }
        window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
          connected: true,
          reconnecting: false
        });
      } else if (st === 'disconnected' || st === 'failed') {
        // Guardar fotograma limpio y solicitar auto-reconexión sin parpadear negro
        this.captureLastFrameSnapshot();
        window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
          connected: false,
          reconnecting: true
        });
        this._scheduleAutoReconnect();
      }
    };

    const preferredSdp = preferH264Codec(sdpDesc.sdp || '');
    await pc.setRemoteDescription({ type: sdpDesc.type || 'offer', sdp: preferredSdp });

    const answer = await pc.createAnswer();
    answer.sdp = preferH264Codec(answer.sdp);
    await pc.setLocalDescription(answer);

    this.sendPhoneCommand({
      type: 'cam-answer',
      sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
    });

    this._startPhoneStatsLoop();
  }

  _scheduleAutoReconnect() {
    if (this._reconnectTimer) return;
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      this.sendPhoneCommand({
        type: 'cam-reconnect',
        quality: this.state?.quality || '1080p',
        maxBitrateKbps: this.state?.qualityPreset?.maxBitrateKbps || 8000
      });
    }, 1500);
  }

  _startPhoneStatsLoop() {
    if (this._statsTimer) clearInterval(this._statsTimer);
    this._prevBytesReceived = 0;
    this._prevStatsTs = performance.now();

    this._statsTimer = setInterval(async () => {
      if (!this._phonePc) return;
      try {
        const stats = await this._phonePc.getStats();
        let width = 0;
        let height = 0;
        let fps = 0;
        let bitrateKbps = 0;
        let latencyMs = 0;

        stats.forEach((report) => {
          if (report.type === 'inbound-rtp' && report.kind === 'video') {
            width = report.frameWidth || width;
            height = report.frameHeight || height;
            fps = Math.round(report.framesPerSecond || fps);
            const now = performance.now();
            const dt = (now - this._prevStatsTs) / 1000;
            if (dt > 0.2 && this._prevBytesReceived > 0 && report.bytesReceived >= this._prevBytesReceived) {
              bitrateKbps = Math.round(((report.bytesReceived - this._prevBytesReceived) * 8) / dt / 1000);
            }
            this._prevBytesReceived = report.bytesReceived || 0;
            this._prevStatsTs = now;
          }
          if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.currentRoundTripTime) {
            latencyMs = Math.round((report.currentRoundTripTime * 1000) / 2);
          }
        });

        if (width > 0 || fps > 0) {
          this.captureLastFrameSnapshot();
          await window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
            connected: true,
            reconnecting: false,
            width,
            height,
            fps,
            bitrateKbps,
            latencyMs
          });
        }
      } catch (_err) {}
    }, 1500);
  }

  _closePhonePc(clearStream = true) {
    if (this._statsTimer) {
      clearInterval(this._statsTimer);
      this._statsTimer = null;
    }
    if (this._phonePc) {
      try {
        this._phonePc.close();
      } catch (_err) {}
      this._phonePc = null;
    }
    if (clearStream) {
      this.phoneStream = null;
    }
  }

  disconnectPhoneCamera() {
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    this._closePhonePc(true);
    if ((this.state?.sourceMode || 'phone-qr') === 'phone-qr') {
      this._setActiveStream(null);
    }
    window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
      connected: false,
      reconnecting: false,
      width: 0,
      height: 0,
      fps: 0,
      bitrateKbps: 0,
      latencyMs: 0
    });
  }

  sendPhoneCommand(payloadObj) {
    if (!this.relay?.sendCameraSignal) return false;
    return this.relay.sendCameraSignal({
      pin: this.relay?.pin,
      ...payloadObj
    });
  }

  // --- PUENTE WEBRTC INTERNO HACIA LA VENTANA PÚBLICA (TV DEL TEMPLO) ---
  async _syncTvBridge() {
    if (this.state?.cameraToTv && this.activeStream) {
      await this._startTvLoopback();
    } else {
      this._stopTvLoopback();
    }
  }

  async _startTvLoopback() {
    if (!this.activeStream || !window.bibleAPI?.transmission?.sendTvSignal) return;
    this._stopTvLoopback();

    const pc = new RTCPeerConnection();
    this._tvPc = pc;

    // Solo enviamos pista de VIDEO a la TV para jamás generar eco con bocinas
    const videoTracks = this.activeStream.getVideoTracks();
    for (const track of videoTracks) {
      pc.addTrack(track, new MediaStream([track]));
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        window.bibleAPI.transmission.sendTvSignal('public', {
          type: 'tv-ice',
          candidate: event.candidate.toJSON()
        });
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await window.bibleAPI.transmission.sendTvSignal('public', {
      type: 'tv-offer',
      sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
    });
  }

  async handleTvSignal(signal) {
    if (!signal || !this._tvPc) return;
    if (signal.type === 'tv-answer' && signal.sdp) {
      await this._tvPc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
    } else if (signal.type === 'tv-ice' && signal.candidate) {
      try {
        await this._tvPc.addIceCandidate(new RTCIceCandidate(signal.candidate));
      } catch (_err) {}
    } else if (signal.type === 'tv-need-offer' && this.state?.cameraToTv && this.activeStream) {
      await this._startTvLoopback();
    }
  }

  _stopTvLoopback() {
    if (this._tvPc) {
      try {
        this._tvPc.close();
      } catch (_err) {}
      this._tvPc = null;
    }
  }
}

export const transmissionEngine = new TransmissionEngine();

