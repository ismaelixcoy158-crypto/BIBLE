const VALID_SLOTS = ['cam1', 'cam2'];

/**
 * Reestructura el SDP para priorizar un códec específico ('vp8' o 'h264')
 * e inyecta piso/inicio/tope de bitrate para evitar que WebRTC arranque pixelado a 300 kbps.
 * @param {string} sdp
 * @param {{ codec?: string, minBitrateKbps?: number, startBitrateKbps?: number, maxBitrateKbps?: number }} [opts]
 * @returns {string}
 */
export function tuneSdpVideo(sdp = '', opts = {}) {
  if (!sdp || typeof sdp !== 'string') return '';
  const codec = (opts.codec || 'auto').toLowerCase();
  const minKbps = Number(opts.minBitrateKbps) || 2000;
  const startKbps = Number(opts.startBitrateKbps) || 3500;
  const maxKbps = Number(opts.maxBitrateKbps) || 8000;

  const lines = sdp.split(/\r?\n/);
  const mVideoIdx = lines.findIndex((line) => line.startsWith('m=video '));
  if (mVideoIdx === -1) return sdp;

  // Encontrar payloads del códec deseado en la sección de video
  const targetPts = [];
  const codecRegex = codec === 'h264'
    ? /^a=rtpmap:(\d+)\s+H264\/90000/i
    : (codec === 'vp8' ? /^a=rtpmap:(\d+)\s+VP8\/90000/i : null);

  if (codecRegex) {
    for (let i = mVideoIdx + 1; i < lines.length; i++) {
      if (lines[i].startsWith('m=')) break;
      const m = lines[i].match(codecRegex);
      if (m) targetPts.push(m[1]);
    }
  }

  if (targetPts.length > 0) {
    const mParts = lines[mVideoIdx].split(' ');
    const header = mParts.slice(0, 3);
    const formats = mParts.slice(3);
    const reordered = [
      ...targetPts.filter((pt) => formats.includes(pt)),
      ...formats.filter((pt) => !targetPts.includes(pt))
    ];
    lines[mVideoIdx] = [...header, ...reordered].join(' ');
  }

  // Asegurar b=AS:<maxKbps> justo después de c=IN o m=video
  const nextMIdx = lines.findIndex((l, idx) => idx > mVideoIdx && l.startsWith('m='));
  const endVideoIdx = nextMIdx === -1 ? lines.length : nextMIdx;
  const existingBIdx = lines.findIndex((l, idx) => idx > mVideoIdx && idx < endVideoIdx && l.startsWith('b=AS:'));
  if (existingBIdx !== -1) {
    lines[existingBIdx] = `b=AS:${maxKbps}`;
  } else {
    const cIdx = lines.findIndex((l, idx) => idx > mVideoIdx && idx < endVideoIdx && l.startsWith('c='));
    lines.splice((cIdx !== -1 ? cIdx : mIdxFallback(mVideoIdx)) + 1, 0, `b=AS:${maxKbps}`);
  }

  const realVideoPts = [];
  const scanEnd = (() => {
    const n = lines.findIndex((l, idx) => idx > mVideoIdx && l.startsWith('m='));
    return n === -1 ? lines.length : n;
  })();
  for (let i = mVideoIdx + 1; i < scanEnd; i++) {
    const m = lines[i].match(/^a=rtpmap:(\d+)\s+([A-Za-z0-9-]+)\/90000/);
    if (m && !/^rtx$/i.test(m[2])) {
      realVideoPts.push(m[1]);
    }
  }

  // Inyectar x-google-min/start/max-bitrate en los fmtp del códec principal (o todos los códecs reales si auto)
  const ptsForFmtp = targetPts.length > 0
    ? targetPts
    : (realVideoPts.length > 0 ? realVideoPts.slice(0, 4) : lines[mVideoIdx].split(' ').slice(3, 5));
  const bwParams = `x-google-min-bitrate=${minKbps};x-google-start-bitrate=${startKbps};x-google-max-bitrate=${maxKbps}`;

  for (const pt of ptsForFmtp) {
    const updatedEnd = (() => {
      const n = lines.findIndex((l, idx) => idx > mVideoIdx && l.startsWith('m='));
      return n === -1 ? lines.length : n;
    })();
    const fmtpPrefix = `a=fmtp:${pt} `;
    const fmtpIdx = lines.findIndex((l, idx) => idx > mVideoIdx && idx < updatedEnd && l.startsWith(fmtpPrefix));
    if (fmtpIdx !== -1) {
      if (!lines[fmtpIdx].includes('x-google-start-bitrate')) {
        lines[fmtpIdx] = `${lines[fmtpIdx]};${bwParams}`;
      }
    } else {
      const rtpmapIdx = lines.findIndex((l, idx) => idx > mVideoIdx && idx < updatedEnd && l.startsWith(`a=rtpmap:${pt} `));
      if (rtpmapIdx !== -1) {
        lines.splice(rtpmapIdx + 1, 0, `a=fmtp:${pt} ${bwParams}`);
      }
    }
  }

  return lines.join('\r\n');
}

function mIdxFallback(mVideoIdx) {
  return mVideoIdx;
}

/**
 * Alias compatible con versiones anteriores para priorizar H.264.
 * @param {string} sdp
 * @returns {string}
 */
export function preferH264Codec(sdp = '') {
  return tuneSdpVideo(sdp, { codec: 'h264', minBitrateKbps: 1500, startBitrateKbps: 2800, maxBitrateKbps: 5000 });
}

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ],
  iceCandidatePoolSize: 2
};

/**
 * Motor persistente y reutilizable de Transmisiones de IMA.
 * Soporta hasta 2 teléfonos inalámbricos simultáneos con cola ICE estricta,
 * vista previa Turbo DataChannel P2P para cero tirones en Wi-Fi y conmutación sin parpadeos hacia la TV.
 */
export class TransmissionEngine {
  constructor() {
    this.relay = null;
    this.state = null;
    this.activeStream = null;
    this.usbStream = null;

    this.phonePeers = { cam1: null, cam2: null };
    this.phoneStreams = { cam1: null, cam2: null };
    this.phoneDataChannels = { cam1: null, cam2: null };
    this._slotPendingIce = { cam1: [], cam2: [] };
    this._slotSessionIds = { cam1: '', cam2: '' };
    this._slotCredentials = {
      cam1: { camCode: '', camPin: '', quality: '1080p' },
      cam2: { camCode: '', camPin: '', quality: '1080p' }
    };
    this._slotLastHelloAt = { cam1: 0, cam2: 0 };
    this._slotStatsTimers = {};
    this._slotReconnectTimers = {};
    this._slotLastBytes = { cam1: 0, cam2: 0 };
    this._slotLastTs = { cam1: 0, cam2: 0 };
    this._slotLastFramesDecoded = { cam1: 0, cam2: 0 };
    this._slotStallCount = { cam1: 0, cam2: 0 };
    this._slotDiagnostics = {
      cam1: { iceState: 'idle', codecName: '', lossPct: 0, networkPath: '—', framesDecoded: 0 },
      cam2: { iceState: 'idle', codecName: '', lossPct: 0, networkPath: '—', framesDecoded: 0 }
    };
    this._slotFreezeUrls = { cam1: null, cam2: null };
    this._slotPreviewFrameUrls = { cam1: null, cam2: null };

    this._tvPc = null;
    this._tvVideoSender = null;
    this._tvPendingIce = [];
    this._tvLastOfferAt = 0;
    this._autoRotateTimer = null;
    this._snapshotCanvas = null;
    this._subscribers = new Set();
    this._previewSubscribers = new Set();
    this._lastDualActive = false;
  }

  _normalizeSlot(slotId) {
    return VALID_SLOTS.includes(slotId) ? slotId : 'cam1';
  }

  _syncSlotCredentials(stateObj) {
    if (!stateObj?.slots) return;
    for (const slotId of VALID_SLOTS) {
      const s = stateObj.slots[slotId];
      if (!s) continue;
      this._slotCredentials[slotId] = {
        camCode: String(s.camCode || '').trim().toUpperCase(),
        camPin: String(s.camPin || '').trim(),
        quality: s.quality || stateObj.quality || '1080p'
      };
    }
  }

  _resolveSignalSlot(signal) {
    const incomingCode = String(signal?.code || signal?._topicCode || '').trim().toUpperCase();
    if (incomingCode) {
      if (incomingCode === this._slotCredentials.cam1.camCode || incomingCode.startsWith('CAM1-')) return 'cam1';
      if (incomingCode === this._slotCredentials.cam2.camCode || incomingCode.startsWith('CAM2-')) return 'cam2';
    }
    return this._normalizeSlot(signal?.slot);
  }

  async init(relay) {
    this.relay = relay;
    this._ensureSnapshotCanvas();

    if (window.bibleAPI?.transmission?.getState) {
      try {
        this.state = await window.bibleAPI.transmission.getState();
        this._syncSlotCredentials(this.state);
      } catch (_err) {}
    }

    if (this.relay?.onCameraSignal) {
      this.relay.onCameraSignal((signal) => this.handlePhoneSignal(signal));
    }

    if (window.bibleAPI?.transmission?.onStateUpdate) {
      window.bibleAPI.transmission.onStateUpdate((nextState) => {
        const prevCamToTv = this.state?.cameraToTv;
        const prevSourceMode = this.state?.sourceMode;
        const prevActiveSlot = this.state?.activeSlot;
        const prevDualMode = this.state?.dualMode;
        const prevRotEnabled = this.state?.autoRotate?.enabled;
        const prevRotSec = this.state?.autoRotate?.intervalSec;
        const prevCode1 = this._slotCredentials.cam1.camCode;
        const prevCode2 = this._slotCredentials.cam2.camCode;

        this.state = nextState;
        this._syncSlotCredentials(nextState);

        // Si regeneraron el código de una sola cámara, desconectar únicamente esa cámara
        if (prevCode1 && this._slotCredentials.cam1.camCode && prevCode1 !== this._slotCredentials.cam1.camCode) {
          this.disconnectPhoneCamera('cam1');
        }
        if (prevCode2 && this._slotCredentials.cam2.camCode && prevCode2 !== this._slotCredentials.cam2.camCode) {
          this.disconnectPhoneCamera('cam2');
        }

        if (prevSourceMode !== nextState.sourceMode || prevActiveSlot !== nextState.activeSlot) {
          this.broadcastTally();
          this._syncActiveStreamWithSlotTransition(prevActiveSlot !== nextState.activeSlot);
        }
        if (prevDualMode !== nextState.dualMode) {
          this.broadcastTally();
        }
        if (prevCamToTv !== nextState.cameraToTv) {
          this._syncTvBridge();
          this.broadcastTally();
        }
        if (this._lastDualActive !== Boolean(nextState.dualActive)) {
          this._lastDualActive = Boolean(nextState.dualActive);
          this.broadcastTally();
        }
        if (prevRotEnabled !== nextState.autoRotate?.enabled || prevRotSec !== nextState.autoRotate?.intervalSec) {
          this._syncAutoRotateTimer();
        }

        this._notifySubscribers();
      });
    }

    if (window.bibleAPI?.transmission?.onTvSignal) {
      window.bibleAPI.transmission.onTvSignal((signal) => this.handleTvSignal(signal));
    }

    window.addEventListener('cloud-relay:status', (e) => {
      if (e.detail?.connected) {
        for (const slotId of VALID_SLOTS) {
          const slotState = this.state?.slots?.[slotId];
          const preset = slotState?.qualityPreset || this.state?.qualityPreset || {
            width: 1920, height: 1080, fps: 30, maxBitrateKbps: 8000, minBitrateKbps: 3500, startBitrateKbps: 5500
          };
          this.sendPhoneCommand({
            targetSlot: slotId,
            type: 'cam-laptop-online',
            quality: slotState?.quality || this.state?.quality || '1080p',
            dualMode: this.state?.dualMode || 'dual-video',
            videoCodec: this.state?.videoCodec || 'auto',
            maxBitrateKbps: preset.maxBitrateKbps,
            minBitrateKbps: preset.minBitrateKbps,
            startBitrateKbps: preset.startBitrateKbps,
            activeSlot: this.state?.activeSlot || 'cam1',
            cameraToTv: Boolean(this.state?.cameraToTv)
          });
        }
      }
    });

    this._syncAutoRotateTimer();
  }

  _ensureSnapshotCanvas() {
    if (typeof document === 'undefined' || this._snapshotCanvas) return;
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    this._snapshotCanvas = c;
  }

  captureSlotFrame(slotId = 'cam1') {
    const safeSlot = this._normalizeSlot(slotId);
    const uiVidId = safeSlot === 'cam2' ? 'previewSlotCam2' : 'previewSlotCam1';
    const vid = (typeof document !== 'undefined' && (document.getElementById(uiVidId) || document.getElementById('transCamPreviewVideo'))) || null;
    if (!vid || !this._snapshotCanvas || vid.readyState < 2) {
      return this._slotPreviewFrameUrls[safeSlot] || this._slotFreezeUrls[safeSlot];
    }
    try {
      const ctx = this._snapshotCanvas.getContext('2d');
      ctx.drawImage(vid, 0, 0, this._snapshotCanvas.width, this._snapshotCanvas.height);
      this._slotFreezeUrls[safeSlot] = this._snapshotCanvas.toDataURL('image/jpeg', 0.72);
    } catch (_err) {}
    return this._slotFreezeUrls[safeSlot];
  }

  subscribe(callback) {
    if (typeof callback !== 'function') return () => {};
    this._subscribers.add(callback);
    callback(this.getSnapshot());
    return () => this._subscribers.delete(callback);
  }

  subscribePreviewFrames(callback) {
    if (typeof callback !== 'function') return () => {};
    this._previewSubscribers.add(callback);
    return () => this._previewSubscribers.delete(callback);
  }

  getSnapshot() {
    const activeSlot = this._normalizeSlot(this.state?.activeSlot);
    const activeStatus = this.state?.slots?.[activeSlot] || {};
    return {
      state: this.state,
      activeSlot,
      activeStream: this.activeStream,
      phoneConnected: Boolean(activeStatus.connected),
      reconnecting: Boolean(activeStatus.reconnecting),
      lastFreezeDataUrl: this._slotFreezeUrls[activeSlot] || null,
      slots: {
        cam1: {
          stream: this.phoneStreams.cam1,
          previewFrameUrl: this._slotPreviewFrameUrls.cam1 || null,
          freezeUrl: this._slotFreezeUrls.cam1,
          status: this.state?.slots?.cam1 || {}
        },
        cam2: {
          stream: this.phoneStreams.cam2,
          previewFrameUrl: this._slotPreviewFrameUrls.cam2 || null,
          freezeUrl: this._slotFreezeUrls.cam2,
          status: this.state?.slots?.cam2 || {}
        }
      }
    };
  }

  _notifySubscribers() {
    const snap = this.getSnapshot();
    this._subscribers.forEach((cb) => {
      try { cb(snap); } catch (_err) {}
    });
    window.dispatchEvent(new CustomEvent('transmission:engine-update', { detail: snap }));
  }

  _setActiveStream(stream) {
    this.activeStream = stream || null;
    this._syncTvBridge();
    this._notifySubscribers();
  }

  _syncActiveStreamWithSlotTransition(slotChanged = false) {
    const mode = this.state?.sourceMode || 'phone-qr';
    if (mode === 'usb-camera') {
      this._setActiveStream(this.usbStream);
      return;
    }
    const activeSlot = this._normalizeSlot(this.state?.activeSlot);
    const nextStream = this.phoneStreams[activeSlot];
    // En Modo Turbo cuando cambia de cámara, dar 200ms a que la cámara entrante active su pista de video
    // antes de hacer replaceTrack en TV y evitar fotograma negro momentáneo
    if (slotChanged && this.state?.dualMode !== 'dual-video' && nextStream && this.state?.cameraToTv) {
      setTimeout(() => {
        if (this._normalizeSlot(this.state?.activeSlot) === activeSlot) {
          this._setActiveStream(this.phoneStreams[activeSlot]);
        }
      }, 220);
      return;
    }
    this._setActiveStream(nextStream);
  }

  async startUsbCamera(deviceId = '') {
    const constraints = {
      video: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        width: { ideal: 1280 },
        height: { ideal: 720 },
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

  async _ensureSlotCredsReady(slotId) {
    if (!this._slotCredentials[slotId]?.camCode && window.bibleAPI?.transmission?.getState) {
      try {
        this.state = await window.bibleAPI.transmission.getState();
        this._syncSlotCredentials(this.state);
      } catch (_err) {}
    }
  }

  async handlePhoneSignal(signal) {
    if (!signal || !signal.type) return;

    const prelimSlot = this._resolveSignalSlot(signal);
    await this._ensureSlotCredsReady(prelimSlot);

    const slotId = this._resolveSignalSlot(signal);
    const incomingPin = String(signal.pin || '').trim();
    const slotPin = String(this._slotCredentials[slotId]?.camPin || '').trim();
    const roomPin = String(this.relay?.pin || '').trim();
    const usesDedicatedCode = Boolean(signal.code || signal._topicCode);

    if (incomingPin) {
      if (usesDedicatedCode && slotPin) {
        if (incomingPin !== slotPin && incomingPin !== roomPin) return;
      } else if (roomPin && incomingPin !== roomPin && incomingPin !== slotPin) {
        return;
      }
    }

    if (signal.type === 'cam-hello') {
      const incomingSid = String(signal.sessionId || '');
      const existingPc = this.phonePeers[slotId];
      const existingState = existingPc?.iceConnectionState || '';
      const sameSession = incomingSid && incomingSid === this._slotSessionIds[slotId];
      const now = Date.now();

      if (sameSession && ['connected', 'completed', 'checking'].includes(existingState) && (now - (this._slotLastHelloAt[slotId] || 0)) < 8500) {
        this.broadcastTally();
        return;
      }
      this._slotSessionIds[slotId] = incomingSid;
      this._slotLastHelloAt[slotId] = now;

      await window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
        slot: slotId,
        deviceLabel: signal.deviceLabel || `Teléfono ${slotId.toUpperCase()}`,
        battery: signal.battery ?? null,
        facingMode: signal.facingMode || 'environment',
        torchOn: Boolean(signal.torchOn),
        zoom: signal.zoom || 1,
        orientation: signal.orientation || 'landscape'
      });

      const slotState = this.state?.slots?.[slotId];
      const preset = slotState?.qualityPreset || this.state?.qualityPreset || {
        width: 1920, height: 1080, fps: 30, maxBitrateKbps: 8000, minBitrateKbps: 3500, startBitrateKbps: 5500
      };
      const otherSlot = slotId === 'cam1' ? 'cam2' : 'cam1';
      const dualActive = Boolean(this.phoneStreams[otherSlot]);
      this.sendPhoneCommand({
        targetSlot: slotId,
        targetSessionId: incomingSid,
        type: 'cam-accept',
        quality: slotState?.quality || this.state?.quality || '1080p',
        dualMode: this.state?.dualMode || 'dual-video',
        videoCodec: this.state?.videoCodec || 'auto',
        maxBitrateKbps: preset.maxBitrateKbps,
        minBitrateKbps: preset.minBitrateKbps,
        startBitrateKbps: preset.startBitrateKbps,
        width: preset.width,
        height: preset.height,
        fps: preset.fps,
        activeSlot: this.state?.activeSlot || 'cam1',
        cameraToTv: Boolean(this.state?.cameraToTv),
        dualActive
      });
      return;
    }

    if (signal.type === 'cam-telemetry') {
      await window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
        slot: slotId,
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
      await this._acceptPhoneOffer(slotId, signal.sdp);
      return;
    }

    if (signal.type === 'cam-ice' && signal.candidate) {
      const pc = this.phonePeers[slotId];
      if (!pc || !pc.remoteDescription) {
        // Cola segura para candidatos ICE que llegan antes de setRemoteDescription
        this._slotPendingIce[slotId].push(signal.candidate);
      } else {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        } catch (_err) {}
      }
    }
  }

  _bindDataChannel(slotId, dc) {
    this.phoneDataChannels[slotId] = dc;
    dc.binaryType = 'arraybuffer';
    dc.onopen = () => {
      this.broadcastTally();
    };
    dc.onmessage = (event) => {
      if (typeof event.data === 'string') {
        if (event.data.startsWith('data:image/')) {
          this._slotPreviewFrameUrls[slotId] = event.data;
          this._previewSubscribers.forEach((cb) => {
            try { cb({ slotId, url: event.data }); } catch (_err) {}
          });
          return;
        }
        try {
          const parsed = JSON.parse(event.data);
          if (parsed?.type === 'cam-preview-frame' && parsed.dataUrl) {
            this._slotPreviewFrameUrls[slotId] = parsed.dataUrl;
            this._previewSubscribers.forEach((cb) => {
              try { cb({ slotId, url: parsed.dataUrl }); } catch (_err) {}
            });
          }
        } catch (_err) {}
      } else if (event.data instanceof ArrayBuffer) {
        const blob = new Blob([event.data], { type: 'image/jpeg' });
        const prevUrl = this._slotPreviewFrameUrls[slotId];
        const nextUrl = URL.createObjectURL(blob);
        this._slotPreviewFrameUrls[slotId] = nextUrl;
        if (prevUrl && prevUrl.startsWith('blob:')) {
          URL.revokeObjectURL(prevUrl);
        }
        this._previewSubscribers.forEach((cb) => {
          try { cb({ slotId, url: nextUrl }); } catch (_err) {}
        });
      }
    };
    dc.onclose = () => {
      if (this.phoneDataChannels[slotId] === dc) {
        this.phoneDataChannels[slotId] = null;
      }
    };
  }

  async _acceptPhoneOffer(slotId, sdpDesc) {
    this._closeSlotPc(slotId, false);
    this._slotPendingIce[slotId] = [];

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.phonePeers[slotId] = pc;

    pc.ondatachannel = (event) => {
      if (event.channel) {
        this._bindDataChannel(slotId, event.channel);
      }
    };

    pc.ontrack = (event) => {
      const inboundTrack = event.track;
      let remoteStream = this.phoneStreams[slotId];
      if (event.streams && event.streams[0]) {
        remoteStream = event.streams[0];
      } else {
        const hasLiveTracks = remoteStream && remoteStream.getTracks().some((t) => t.readyState === 'live');
        if (!remoteStream || !hasLiveTracks) {
          remoteStream = new MediaStream([inboundTrack]);
        } else if (inboundTrack && !remoteStream.getTracks().some((t) => t.id === inboundTrack.id)) {
          remoteStream.addTrack(inboundTrack);
        }
      }
      this.phoneStreams[slotId] = remoteStream;

      // Si conectaron únicamente esta cámara (ej. cam2 sin cam1), promoverla automáticamente para no mostrar pantalla en negro
      const currentActive = this._normalizeSlot(this.state?.activeSlot);
      const otherSlot = slotId === 'cam1' ? 'cam2' : 'cam1';
      if (!this.phoneStreams[currentActive] && !this.phoneStreams[otherSlot] && currentActive !== slotId) {
        window.bibleAPI?.transmission?.setActiveSlot?.(slotId);
      }

      if (!inboundTrack || inboundTrack.kind === 'video') {
        if ((this.state?.sourceMode || 'phone-qr') === 'phone-qr' && this._normalizeSlot(this.state?.activeSlot) === slotId) {
          this._setActiveStream(remoteStream);
        } else {
          this._notifySubscribers();
        }
        if (inboundTrack) {
          inboundTrack.onunmute = () => {
            this._notifySubscribers();
            if (this._normalizeSlot(this.state?.activeSlot) === slotId) {
              this._syncTvBridge();
            }
          };
        }
      }

      window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
        slot: slotId,
        connected: true,
        reconnecting: false
      });
      this.broadcastTally();
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendPhoneCommand({
          targetSlot: slotId,
          type: 'cam-ice',
          candidate: event.candidate.toJSON()
        });
      }
    };

    pc.oniceconnectionstatechange = () => {
      const st = pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        if (this._slotReconnectTimers[slotId]) {
          clearTimeout(this._slotReconnectTimers[slotId]);
          this._slotReconnectTimers[slotId] = null;
        }
        window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
          slot: slotId,
          connected: true,
          reconnecting: false
        });
        this.broadcastTally();
      } else if (st === 'disconnected' || st === 'failed') {
        this.captureSlotFrame(slotId);
        window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
          slot: slotId,
          connected: false,
          reconnecting: true
        });
        this._scheduleSlotReconnect(slotId);
      }
    };

    const slotState = this.state?.slots?.[slotId];
    const preset = slotState?.qualityPreset || this.state?.qualityPreset || { minBitrateKbps: 3500, startBitrateKbps: 5500, maxBitrateKbps: 8000 };
    const sdpOpts = {
      codec: this.state?.videoCodec || 'auto',
      minBitrateKbps: preset.minBitrateKbps || 2000,
      startBitrateKbps: preset.startBitrateKbps || 3500,
      maxBitrateKbps: preset.maxBitrateKbps || 8000
    };

    const tunedOffer = tuneSdpVideo(sdpDesc.sdp || '', sdpOpts);
    await pc.setRemoteDescription({ type: sdpDesc.type || 'offer', sdp: tunedOffer });

    // Vaciar candidatos ICE acumulados durante la espera de setRemoteDescription
    const queued = this._slotPendingIce[slotId].splice(0);
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch (_err) {}
    }

    const answer = await pc.createAnswer();
    answer.sdp = tuneSdpVideo(answer.sdp, sdpOpts);
    await pc.setLocalDescription(answer);

    this.sendPhoneCommand({
      targetSlot: slotId,
      targetSessionId: this._slotSessionIds[slotId] || undefined,
      type: 'cam-answer',
      sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
    });

    this._startSlotStatsLoop(slotId);
  }

  _scheduleSlotReconnect(slotId) {
    if (this._slotReconnectTimers[slotId]) return;
    this._slotReconnectTimers[slotId] = setTimeout(() => {
      this._slotReconnectTimers[slotId] = null;
      const slotState = this.state?.slots?.[slotId];
      const preset = slotState?.qualityPreset || this.state?.qualityPreset || {};
      this.sendPhoneCommand({
        targetSlot: slotId,
        type: 'cam-reconnect',
        quality: slotState?.quality || this.state?.quality || '1080p',
        dualMode: this.state?.dualMode || 'dual-video',
        videoCodec: this.state?.videoCodec || 'auto',
        maxBitrateKbps: preset.maxBitrateKbps || 8000,
        minBitrateKbps: preset.minBitrateKbps || 3500,
        startBitrateKbps: preset.startBitrateKbps || 5500
      });
    }, 2200);
  }

  _startSlotStatsLoop(slotId) {
    if (this._slotStatsTimers[slotId]) clearInterval(this._slotStatsTimers[slotId]);
    this._slotLastBytes[slotId] = 0;
    this._slotLastTs[slotId] = performance.now();
    this._slotLastFramesDecoded[slotId] = 0;
    this._slotStallCount[slotId] = 0;

    this._slotStatsTimers[slotId] = setInterval(async () => {
      const pc = this.phonePeers[slotId];
      if (!pc) return;
      try {
        const stats = await pc.getStats();
        let width = 0;
        let height = 0;
        let fps = 0;
        let bitrateKbps = 0;
        let latencyMs = 0;
        let framesDecoded = 0;
        let packetsLost = 0;
        let packetsReceived = 0;
        let codecId = '';
        let localCandId = '';

        stats.forEach((report) => {
          if (report.type === 'inbound-rtp' && report.kind === 'video') {
            width = report.frameWidth || width;
            height = report.frameHeight || height;
            fps = Math.round(report.framesPerSecond || fps);
            framesDecoded = report.framesDecoded || framesDecoded;
            packetsLost = report.packetsLost || packetsLost;
            packetsReceived = report.packetsReceived || packetsReceived;
            codecId = report.codecId || codecId;
            const now = performance.now();
            const dt = (now - this._slotLastTs[slotId]) / 1000;
            if (dt > 0.2 && this._slotLastBytes[slotId] > 0 && report.bytesReceived >= this._slotLastBytes[slotId]) {
              bitrateKbps = Math.round(((report.bytesReceived - this._slotLastBytes[slotId]) * 8) / dt / 1000);
            }
            this._slotLastBytes[slotId] = report.bytesReceived || 0;
            this._slotLastTs[slotId] = now;
          }
          if (report.type === 'candidate-pair' && report.state === 'succeeded') {
            if (report.currentRoundTripTime) {
              latencyMs = Math.round((report.currentRoundTripTime * 1000) / 2);
            }
            localCandId = report.localCandidateId || localCandId;
          }
        });

        let codecName = '';
        let networkPath = 'P2P';
        if (codecId && stats.get?.(codecId)) {
          const mime = String(stats.get(codecId).mimeType || '');
          codecName = mime.replace(/^video\//i, '').toUpperCase();
        }
        if (localCandId && stats.get?.(localCandId)) {
          const cType = stats.get(localCandId).candidateType;
          networkPath = cType === 'host' ? 'LAN Local Directa' : (cType === 'srflx' ? 'NAT / STUN' : (cType || 'P2P'));
        }
        const totalPkts = packetsReceived + Math.max(0, packetsLost);
        const lossPct = totalPkts > 0 ? Number(((Math.max(0, packetsLost) / totalPkts) * 100).toFixed(1)) : 0;

        this._slotDiagnostics[slotId] = {
          iceState: pc.iceConnectionState || 'unknown',
          codecName,
          lossPct,
          networkPath,
          framesDecoded
        };

        // Perro guardián anti-congelamiento: si la pista está conectada, no está en espera Turbo y los fotogramas dejan de avanzar
        const isStandbyTurbo = Boolean(this.state?.dualActive) && this.state?.dualMode === 'turbo-preview' && this._normalizeSlot(this.state?.activeSlot) !== slotId;
        if (['connected', 'completed'].includes(pc.iceConnectionState) && !isStandbyTurbo && this._slotLastFramesDecoded[slotId] > 0) {
          if (framesDecoded === this._slotLastFramesDecoded[slotId]) {
            this._slotStallCount[slotId] += 1;
            if (this._slotStallCount[slotId] >= 3) {
              this._slotStallCount[slotId] = 0;
              const slotState = this.state?.slots?.[slotId];
              this.sendPhoneCommand({
                targetSlot: slotId,
                type: 'cam-reconnect',
                quality: slotState?.quality || this.state?.quality || '1080p',
                videoCodec: this.state?.videoCodec || 'auto'
              });
            }
          } else {
            this._slotStallCount[slotId] = 0;
          }
        } else {
          this._slotStallCount[slotId] = 0;
        }
        if (framesDecoded > 0) this._slotLastFramesDecoded[slotId] = framesDecoded;

        if (width > 0 || fps > 0 || bitrateKbps > 0) {
          await window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
            slot: slotId,
            connected: true,
            reconnecting: false,
            width,
            height,
            fps,
            bitrateKbps,
            latencyMs
          });
        } else {
          this._notifySubscribers();
        }
      } catch (_err) {}
    }, 2500);
  }

  _closeSlotPc(slotId, clearStream = true) {
    if (this._slotStatsTimers[slotId]) {
      clearInterval(this._slotStatsTimers[slotId]);
      this._slotStatsTimers[slotId] = null;
    }
    if (this.phoneDataChannels[slotId]) {
      try { this.phoneDataChannels[slotId].close(); } catch (_err) {}
      this.phoneDataChannels[slotId] = null;
    }
    if (this.phonePeers[slotId]) {
      try { this.phonePeers[slotId].close(); } catch (_err) {}
      this.phonePeers[slotId] = null;
    }
    this._slotPendingIce[slotId] = [];
    if (clearStream) {
      this.phoneStreams[slotId] = null;
      const oldUrl = this._slotPreviewFrameUrls[slotId];
      if (oldUrl && oldUrl.startsWith('blob:')) URL.revokeObjectURL(oldUrl);
      this._slotPreviewFrameUrls[slotId] = null;
    }
  }

  disconnectPhoneCamera(slotId = 'cam1') {
    const safeSlot = this._normalizeSlot(slotId);
    if (this._slotReconnectTimers[safeSlot]) {
      clearTimeout(this._slotReconnectTimers[safeSlot]);
      this._slotReconnectTimers[safeSlot] = null;
    }
    this._closeSlotPc(safeSlot, true);
    if ((this.state?.sourceMode || 'phone-qr') === 'phone-qr' && this._normalizeSlot(this.state?.activeSlot) === safeSlot) {
      this._setActiveStream(null);
    } else {
      this._notifySubscribers();
    }
    window.bibleAPI?.transmission?.updatePhoneTelemetry?.({
      slot: safeSlot,
      connected: false,
      reconnecting: false,
      width: 0,
      height: 0,
      fps: 0,
      bitrateKbps: 0,
      latencyMs: 0
    });
  }

  broadcastTally() {
    const dualActive = Boolean(this.phoneStreams.cam1 && this.phoneStreams.cam2);
    const activeSlot = this._normalizeSlot(this.state?.activeSlot);
    const cameraToTv = Boolean(this.state?.cameraToTv);
    const dualMode = this.state?.dualMode || 'dual-video';
    // Enviar de manera independiente a cada cámara por su DataChannel P2P (< 5ms) y por su propio código MQTT
    for (const slotId of VALID_SLOTS) {
      const slotPreset = this.state?.slots?.[slotId]?.qualityPreset || {};
      const payload = {
        targetSlot: slotId,
        type: 'cam-tally',
        activeSlot,
        cameraToTv,
        dualActive,
        dualMode,
        quality: this.state?.slots?.[slotId]?.quality || this.state?.quality || '1080p',
        maxBitrateKbps: slotPreset.maxBitrateKbps || 8000
      };
      const dc = this.phoneDataChannels[slotId];
      if (dc && dc.readyState === 'open') {
        try {
          dc.send(JSON.stringify(payload));
        } catch (_err) {}
      }
      this.sendPhoneCommand(payload);
    }
  }

  sendPhoneCommand(payloadObj) {
    const slotId = VALID_SLOTS.includes(payloadObj?.targetSlot) ? payloadObj.targetSlot : null;
    const creds = slotId ? this._slotCredentials[slotId] : null;
    if (slotId) {
      const dc = this.phoneDataChannels[slotId];
      if (dc && dc.readyState === 'open' && !['cam-answer', 'cam-ice'].includes(payloadObj.type)) {
        try {
          dc.send(JSON.stringify(payloadObj));
        } catch (_err) {}
      }
    }
    if (!this.relay?.sendCameraSignal) return false;
    return this.relay.sendCameraSignal({
      pin: creds?.camPin || this.relay?.pin,
      targetCode: creds?.camCode || undefined,
      ...payloadObj
    });
  }

  _syncAutoRotateTimer() {
    if (this._autoRotateTimer) {
      clearInterval(this._autoRotateTimer);
      this._autoRotateTimer = null;
    }
    const rot = this.state?.autoRotate;
    if (!rot?.enabled) return;

    const ms = Math.max(5, Number(rot.intervalSec) || 20) * 1000;
    this._autoRotateTimer = setInterval(() => {
      if (this.state?.sourceMode !== 'phone-qr') return;
      const s1 = this.phoneStreams.cam1;
      const s2 = this.phoneStreams.cam2;
      const st1 = this.state?.slots?.cam1;
      const st2 = this.state?.slots?.cam2;
      if (!s1 || !s2 || st1?.reconnecting || st2?.reconnecting) return;

      const current = this._normalizeSlot(this.state?.activeSlot);
      const nextSlot = current === 'cam1' ? 'cam2' : 'cam1';
      window.bibleAPI?.transmission?.setActiveSlot?.(nextSlot);
    }, ms);
  }

  async _syncTvBridge() {
    if (this.state?.cameraToTv && this.activeStream) {
      const videoTrack = this.activeStream.getVideoTracks().find((t) => t.readyState === 'live') || this.activeStream.getVideoTracks()[0];
      if (!videoTrack || videoTrack.readyState !== 'live') return;

      const isConnAlive = this._tvPc &&
        this._tvVideoSender &&
        ['connected', 'completed'].includes(this._tvPc.iceConnectionState);

      if (isConnAlive) {
        try {
          await this._tvVideoSender.replaceTrack(videoTrack);
          return;
        } catch (_err) {}
      }
      await this._startTvLoopback();
    } else {
      this._stopTvLoopback();
    }
  }

  async _startTvLoopback() {
    if (!this.activeStream || !window.bibleAPI?.transmission?.sendTvSignal) return;
    this._stopTvLoopback();
    this._tvLastOfferAt = Date.now();

    const pc = new RTCPeerConnection();
    this._tvPc = pc;
    this._tvVideoSender = null;
    this._tvPendingIce = [];

    const videoTracks = this.activeStream.getVideoTracks();
    for (const track of videoTracks) {
      this._tvVideoSender = pc.addTrack(track, new MediaStream([track]));
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        window.bibleAPI.transmission.sendTvSignal('public', {
          type: 'tv-ice',
          candidate: event.candidate.toJSON()
        });
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc !== this._tvPc) return;
      const st = pc.iceConnectionState;
      if ((st === 'disconnected' || st === 'failed') && this.state?.cameraToTv && this.activeStream) {
        setTimeout(() => {
          if (pc === this._tvPc && ['disconnected', 'failed'].includes(pc.iceConnectionState) && this.state?.cameraToTv && this.activeStream) {
            this._startTvLoopback();
          }
        }, 1200);
      }
      this._notifySubscribers();
    };

    const offer = await pc.createOffer();
    offer.sdp = tuneSdpVideo(offer.sdp, { codec: 'auto', minBitrateKbps: 3500, startBitrateKbps: 6500, maxBitrateKbps: 10000 });
    await pc.setLocalDescription(offer);
    await window.bibleAPI.transmission.sendTvSignal('public', {
      type: 'tv-offer',
      sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
    });
  }

  async handleTvSignal(signal) {
    if (!signal) return;
    if (signal.type === 'tv-need-offer') {
      if (this.state?.cameraToTv && this.activeStream) {
        const now = Date.now();
        const st = this._tvPc?.iceConnectionState || '';
        const isNegotiating = !signal.force && ['new', 'checking'].includes(st) && (now - this._tvLastOfferAt) < 1500;
        if (!isNegotiating) {
          await this._startTvLoopback();
        }
      }
      return;
    }
    if (!this._tvPc) return;
    if (signal.type === 'tv-answer' && signal.sdp) {
      await this._tvPc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      const queued = this._tvPendingIce.splice(0);
      for (const cand of queued) {
        try { await this._tvPc.addIceCandidate(new RTCIceCandidate(cand)); } catch (_err) {}
      }
    } else if (signal.type === 'tv-ice' && signal.candidate) {
      if (!this._tvPc.remoteDescription) {
        this._tvPendingIce.push(signal.candidate);
      } else {
        try {
          await this._tvPc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        } catch (_err) {}
      }
    }
  }

  runDiagnostics() {
    const relayConnected = Boolean(this.relay?.isConnected);
    const brokerName = this.relay?.activeBrokerName || (relayConnected ? 'MQTT WSS' : 'Desconectado');
    const roomId = this.relay?.roomId || '—';
    const subscribedTopics = this.relay?._subscribedCamTopics
      ? Array.from(this.relay._subscribedCamTopics)
      : [];

    const buildCamDiag = (slotId) => {
      const code = this._slotCredentials[slotId]?.camCode || this.state?.slots?.[slotId]?.camCode || '';
      const peer = this.phonePeers[slotId];
      const stream = this.phoneStreams[slotId];
      const liveTracks = stream ? stream.getVideoTracks().filter((t) => t.readyState === 'live').length : 0;
      const d = this._slotDiagnostics[slotId] || {};
      const st = this.state?.slots?.[slotId] || {};
      return {
        slotId,
        camCode: code,
        quality: st.quality || '1080p',
        connected: Boolean(st.connected && liveTracks > 0),
        iceState: peer?.iceConnectionState || d.iceState || 'idle',
        liveTracks,
        width: st.width || 0,
        height: st.height || 0,
        fps: st.fps || 0,
        bitrateKbps: st.bitrateKbps || 0,
        lossPct: d.lossPct || 0,
        codecName: d.codecName || '—',
        networkPath: d.networkPath || '—'
      };
    };

    const cam1 = buildCamDiag('cam1');
    const cam2 = buildCamDiag('cam2');
    const codesDistinct = Boolean(cam1.camCode && cam2.camCode && cam1.camCode !== cam2.camCode);
    const tvLiveTracks = this.activeStream ? this.activeStream.getVideoTracks().filter((t) => t.readyState === 'live').length : 0;

    return {
      timestamp: Date.now(),
      codesDistinct,
      relay: {
        connected: relayConnected,
        broker: brokerName,
        roomId,
        subscribedTopics
      },
      cam1,
      cam2,
      tvBridge: {
        cameraToTv: Boolean(this.state?.cameraToTv),
        iceState: this._tvPc?.iceConnectionState || 'idle',
        hasSender: Boolean(this._tvVideoSender),
        activeStreamLiveTracks: tvLiveTracks
      }
    };
  }

  _stopTvLoopback() {
    this._tvVideoSender = null;
    this._tvPendingIce = [];
    if (this._tvPc) {
      try { this._tvPc.close(); } catch (_err) {}
      this._tvPc = null;
    }
  }
}

export const transmissionEngine = new TransmissionEngine();
