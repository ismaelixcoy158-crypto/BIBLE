/**
 * IMA — TransmissionsController
 * Interfaz multicámara del módulo Transmisiones (Cámara 1 y Cámara 2 por QR + USB/HDMI)
 * conectada al motor persistente shared/transmission-engine.js.
 */
export class TransmissionsController {
  constructor() {
    this.engine = window.transmissionEngine;
    this._currentQrUrl = '';
    this._selectedQrSlot = 'cam1';
    this._unsubEngine = null;
    this._unsubPreview = null;
    this._relayStatusHandler = null;
    this._diagOpen = false;
    this.cacheElements();
    this.init();
  }

  cacheElements() {
    this.relayBadge = document.getElementById('transRelayBadge');
    this.btnRunTransDiag = document.getElementById('btnRunTransDiag');
    this.diagPanel = document.getElementById('transDiagPanel');
    this.diagRows = document.getElementById('transDiagRows');
    this.diagTimestamp = document.getElementById('transDiagTimestamp');
    this.connBadge = document.getElementById('transConnBadge');
    this.mainMonitorTitle = document.getElementById('transMainMonitorTitle');
    this.resChip = document.getElementById('transResChip');
    this.bitrateChip = document.getElementById('transBitrateChip');
    this.latencyChip = document.getElementById('transLatencyChip');
    this.batteryChip = document.getElementById('transBatteryChip');

    this.previewVideo = document.getElementById('transCamPreviewVideo');
    this.freezeImg = document.getElementById('transCamFreezeImg');
    this.emptyOverlay = document.getElementById('transEmptyOverlay');
    this.reconnectBanner = document.getElementById('transReconnectBanner');

    // Conmutador dual Cámara 1 / Cámara 2 y rotación
    this.slotEls = {
      cam1: {
        card: document.getElementById('camSlotCard1'),
        video: document.getElementById('previewSlotCam1'),
        img: document.getElementById('previewImgCam1'),
        badge: document.getElementById('slotBadgeCam1'),
        meta: document.getElementById('slotMetaCam1'),
        btn: document.getElementById('btnSelectCam1')
      },
      cam2: {
        card: document.getElementById('camSlotCard2'),
        video: document.getElementById('previewSlotCam2'),
        img: document.getElementById('previewImgCam2'),
        badge: document.getElementById('slotBadgeCam2'),
        meta: document.getElementById('slotMetaCam2'),
        btn: document.getElementById('btnSelectCam2')
      }
    };
    this.chkAutoRotate = document.getElementById('chkAutoRotate');
    this.selAutoRotateSec = document.getElementById('selAutoRotateSec');
    this.selDualMode = document.getElementById('selDualMode');
    this.selVideoCodec = document.getElementById('selVideoCodec');

    this.btnToggleCamToTv = document.getElementById('btnToggleCamToTv');
    this.txtBtnToggleCamToTv = document.getElementById('txtBtnToggleCamToTv');
    this.selTvLayout = document.getElementById('selTvLayout');
    this.selTvFit = document.getElementById('selTvFit');
    this.chkMirrorCam = document.getElementById('chkMirrorCam');

    this.tabCam1 = document.getElementById('tabSourceCam1');
    this.tabCam2 = document.getElementById('tabSourceCam2');
    this.tabUsbCam = document.getElementById('tabSourceUsbCam');
    this.panelPhoneQr = document.getElementById('panelPhoneQr');
    this.panelUsbCamera = document.getElementById('panelUsbCamera');

    this.qrBox = document.getElementById('transQrBox');
    this.qrSlotLabel = document.getElementById('transQrSlotLabel');
    this.qrPhoneTarget = document.getElementById('transQrPhoneTarget');
    this.remoteTargetLabel = document.getElementById('transRemoteTargetLabel');
    this.roomCodeEl = document.getElementById('transRoomCode');
    this.roomPinEl = document.getElementById('transRoomPin');
    this.btnCopyCamUrl = document.getElementById('btnCopyCamUrl');
    this.btnRegenCamCode = document.getElementById('btnRegenCamCode');
    this.btnDisconnectPhone = document.getElementById('btnDisconnectPhone');
    this.lblCamQuality = document.getElementById('lblCamQuality');
    this.selCamQuality = document.getElementById('selCamQuality');
    this.btnRemoteFlip = document.getElementById('btnRemoteFlip');
    this.btnRemoteTorch = document.getElementById('btnRemoteTorch');
    this.btnRemoteReconnect = document.getElementById('btnRemoteReconnect');

    this.selUsbCamera = document.getElementById('selUsbCamera');
    this.btnRefreshUsbCams = document.getElementById('btnRefreshUsbCams');
    this.btnStartUsbCam = document.getElementById('btnStartUsbCam');
    this.btnStopUsbCam = document.getElementById('btnStopUsbCam');
  }

  async init() {
    this.bindEvents();
    await this.loadQrInfo(this._selectedQrSlot);
    await this.loadUsbCameras();

    if (this.engine?.subscribe) {
      this._unsubEngine = this.engine.subscribe((snapshot) => {
        if (!document.body.contains(this.previewVideo)) {
          this._unsubEngine?.();
          this._unsubEngine = null;
          this._unsubPreview?.();
          this._unsubPreview = null;
          if (this._relayStatusHandler) {
            window.removeEventListener('cloud-relay:status', this._relayStatusHandler);
            this._relayStatusHandler = null;
          }
          return;
        }
        this.renderSnapshot(snapshot);
      });
    }

    this._updateRelayBadge(
      Boolean(window.cloudRemoteRelay?.isConnected),
      window.cloudRemoteRelay?.activeBrokerName || 'Cloud Relay'
    );
    this._relayStatusHandler = (e) => {
      this._updateRelayBadge(Boolean(e?.detail?.connected), e?.detail?.broker || 'Cloud Relay');
      if (this._diagOpen) this.renderDiagnostics();
    };
    window.addEventListener('cloud-relay:status', this._relayStatusHandler);

    if (this.engine?.subscribePreviewFrames) {
      this._unsubPreview = this.engine.subscribePreviewFrames(({ slotId, url }) => {
        const els = this.slotEls[slotId];
        if (!els || !els.img || !url) return;
        const isActive = this.engine?.state?.activeSlot === slotId;
        const isTurboStandby = Boolean(this.engine?.state?.dualActive) && !isActive && this.engine?.state?.dualMode !== 'dual-video';
        if (isTurboStandby) {
          els.img.src = url;
          els.img.style.display = 'block';
        }
      });
    }
  }

  bindEvents() {
    this.tabCam1?.addEventListener('click', () => this.switchSourceTab('phone-qr', 'cam1'));
    this.tabCam2?.addEventListener('click', () => this.switchSourceTab('phone-qr', 'cam2'));
    this.tabUsbCam?.addEventListener('click', () => this.switchSourceTab('usb-camera'));

    // Cambiar entre Cámara 1 y Cámara 2 al aire
    this.slotEls.cam1.btn?.addEventListener('click', () => this.switchActiveSlot('cam1'));
    this.slotEls.cam1.video?.addEventListener('click', () => this.switchActiveSlot('cam1'));
    this.slotEls.cam1.img?.addEventListener('click', () => this.switchActiveSlot('cam1'));
    this.slotEls.cam2.btn?.addEventListener('click', () => this.switchActiveSlot('cam2'));
    this.slotEls.cam2.video?.addEventListener('click', () => this.switchActiveSlot('cam2'));
    this.slotEls.cam2.img?.addEventListener('click', () => this.switchActiveSlot('cam2'));

    const updateAutoRotate = async () => {
      await window.bibleAPI?.transmission?.setConfig?.({
        autoRotate: {
          enabled: Boolean(this.chkAutoRotate?.checked),
          intervalSec: parseInt(this.selAutoRotateSec?.value || '20', 10)
        }
      });
    };
    this.chkAutoRotate?.addEventListener('change', updateAutoRotate);
    this.selAutoRotateSec?.addEventListener('change', updateAutoRotate);

    this.btnToggleCamToTv?.addEventListener('click', async () => {
      const current = Boolean(this.engine?.state?.cameraToTv);
      await window.bibleAPI?.transmission?.setCameraToTv?.(!current);
    });

    this.btnRunTransDiag?.addEventListener('click', () => {
      this._diagOpen = !this._diagOpen;
      if (this.diagPanel) this.diagPanel.style.display = this._diagOpen ? 'flex' : 'none';
      if (this.btnRunTransDiag) {
        this.btnRunTransDiag.textContent = this._diagOpen ? 'Ocultar diagnóstico' : 'Verificar';
      }
      if (this._diagOpen) {
        this.renderDiagnostics();
      }
    });

    this.selTvLayout?.addEventListener('change', async () => {
      await window.bibleAPI?.transmission?.setConfig?.({ cameraTvLayout: this.selTvLayout.value });
    });

    this.selTvFit?.addEventListener('change', async () => {
      await window.bibleAPI?.transmission?.setConfig?.({ tvVideoFit: this.selTvFit.value });
    });

    this.chkMirrorCam?.addEventListener('change', async () => {
      await window.bibleAPI?.transmission?.setConfig?.({ mirrorCamera: this.chkMirrorCam.checked });
    });

    this.selCamQuality?.addEventListener('change', async () => {
      const quality = this.selCamQuality.value;
      await window.bibleAPI?.transmission?.setConfig?.({ slotId: this._selectedQrSlot, quality });
      await this.loadQrInfo(this._selectedQrSlot);
      this.engine?.sendPhoneCommand?.({ targetSlot: this._selectedQrSlot, type: 'cam-set-quality', quality });
    });

    this.selDualMode?.addEventListener('change', async () => {
      await window.bibleAPI?.transmission?.setConfig?.({ dualMode: this.selDualMode.value });
    });

    this.selVideoCodec?.addEventListener('change', async () => {
      const codec = this.selVideoCodec.value;
      await window.bibleAPI?.transmission?.setConfig?.({ videoCodec: codec });
      for (const sId of ['cam1', 'cam2']) {
        this.engine?.sendPhoneCommand?.({ targetSlot: sId, type: 'cam-reconnect', videoCodec: codec });
      }
    });

    this.btnRegenCamCode?.addEventListener('click', async () => {
      if (!window.bibleAPI?.transmission?.regenerateCode) return;
      await window.bibleAPI.transmission.regenerateCode(this._selectedQrSlot);
      await this.loadQrInfo(this._selectedQrSlot);
    });

    this.btnCopyCamUrl?.addEventListener('click', async () => {
      if (!this._currentQrUrl) return;
      try {
        await navigator.clipboard.writeText(this._currentQrUrl);
        const orig = this.btnCopyCamUrl.textContent;
        this.btnCopyCamUrl.textContent = '¡Copiado!';
        setTimeout(() => {
          if (this.btnCopyCamUrl) this.btnCopyCamUrl.textContent = orig;
        }, 1800);
      } catch (_err) {}
    });

    this.btnDisconnectPhone?.addEventListener('click', () => {
      this.engine?.disconnectPhoneCamera?.(this._selectedQrSlot);
    });

    this.btnRemoteFlip?.addEventListener('click', () => {
      this.engine?.sendPhoneCommand?.({ targetSlot: this._selectedQrSlot, type: 'cam-flip' });
    });

    this.btnRemoteTorch?.addEventListener('click', () => {
      this.engine?.sendPhoneCommand?.({ targetSlot: this._selectedQrSlot, type: 'cam-toggle-torch' });
    });

    this.btnRemoteReconnect?.addEventListener('click', () => {
      this.engine?.sendPhoneCommand?.({
        targetSlot: this._selectedQrSlot,
        type: 'cam-reconnect',
        quality: this.selCamQuality?.value || '1080p'
      });
    });

    this.btnRefreshUsbCams?.addEventListener('click', () => this.loadUsbCameras());
    this.btnStartUsbCam?.addEventListener('click', async () => {
      await this.engine?.startUsbCamera?.(this.selUsbCamera?.value || '');
    });
    this.btnStopUsbCam?.addEventListener('click', async () => {
      this.engine?.stopUsbCamera?.();
    });
  }

  async switchActiveSlot(slotId) {
    await window.bibleAPI?.transmission?.setActiveSlot?.(slotId);
  }

  async switchSourceTab(mode, qrSlot = null) {
    const isUsb = mode === 'usb-camera';
    if (!isUsb && qrSlot) {
      this._selectedQrSlot = qrSlot;
      await this.loadQrInfo(qrSlot);
    }

    this.tabCam1?.classList.toggle('active', !isUsb && this._selectedQrSlot === 'cam1');
    this.tabCam2?.classList.toggle('active', !isUsb && this._selectedQrSlot === 'cam2');
    this.tabUsbCam?.classList.toggle('active', isUsb);

    if (this.panelPhoneQr) this.panelPhoneQr.style.display = isUsb ? 'none' : 'flex';
    if (this.panelUsbCamera) this.panelUsbCamera.style.display = isUsb ? 'flex' : 'none';

    const labelNum = this._selectedQrSlot === 'cam2' ? '2' : '1';
    if (this.qrSlotLabel) this.qrSlotLabel.textContent = `CÓDIGO ÚNICO · CÁMARA ${labelNum}`;
    if (this.qrPhoneTarget) this.qrPhoneTarget.textContent = `Teléfono ${labelNum}`;
    if (this.lblCamQuality) this.lblCamQuality.textContent = `Resolución y Bitrate · Cámara ${labelNum}:`;
    if (this.remoteTargetLabel) this.remoteTargetLabel.textContent = `Control remoto de Cámara ${labelNum}:`;

    if (isUsb) {
      await window.bibleAPI?.transmission?.setConfig?.({ sourceMode: 'usb-camera' });
    } else if (this.engine?.state?.sourceMode === 'usb-camera') {
      await window.bibleAPI?.transmission?.setConfig?.({ sourceMode: 'phone-qr' });
    }
  }

  async loadQrInfo(slotId = 'cam1') {
    if (!window.bibleAPI?.transmission?.getQrInfo) return;
    try {
      const info = await window.bibleAPI.transmission.getQrInfo(slotId);
      this._currentQrUrl = info.cameraUrl || '';
      if (this.roomCodeEl) this.roomCodeEl.textContent = info.camCode || info.roomId || '—';
      if (this.roomPinEl) this.roomPinEl.textContent = info.camPin || info.pin || '—';
      if (this.selCamQuality && info.quality) this.selCamQuality.value = info.quality;
      if (this.qrBox && info.qrSvg) {
        this.qrBox.innerHTML = info.qrSvg;
      }
    } catch (_err) {}
  }

  async loadUsbCameras() {
    if (!this.selUsbCamera || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      this.selUsbCamera.innerHTML = '';
      if (!videoInputs.length) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'No se detectaron cámaras USB/HDMI';
        this.selUsbCamera.appendChild(opt);
        return;
      }
      videoInputs.forEach((dev, idx) => {
        const opt = document.createElement('option');
        opt.value = dev.deviceId;
        opt.textContent = dev.label || `Cámara ${idx + 1}`;
        this.selUsbCamera.appendChild(opt);
      });
    } catch (_err) {}
  }

  _attachVideoStream(videoEl, stream) {
    if (!videoEl) return;
    if (stream) {
      if (videoEl.srcObject !== stream) {
        videoEl.srcObject = stream;
        videoEl.muted = true;
        videoEl.defaultMuted = true;
        const playSafe = () => videoEl.play().catch(() => {});
        videoEl.onloadedmetadata = playSafe;
        const vTrack = stream.getVideoTracks?.()[0];
        if (vTrack) vTrack.onunmute = playSafe;
        playSafe();
      }
    } else if (videoEl.srcObject) {
      videoEl.srcObject = null;
    }
  }

  _renderSlotCard(slotId, activeSlot, slotSnap, state) {
    const els = this.slotEls[slotId];
    if (!els) return;
    const isOnAir = slotId === activeSlot;
    const num = slotId === 'cam2' ? '2' : '1';
    const status = slotSnap?.status || {};
    const stream = slotSnap?.stream || null;
    const previewFrameUrl = slotSnap?.previewFrameUrl || null;
    const isTurboStandby = Boolean(state?.dualActive) && !isOnAir && state?.dualMode !== 'dual-video';

    els.card?.classList.toggle('is-active', isOnAir);
    if (isTurboStandby && previewFrameUrl && els.img) {
      els.img.src = previewFrameUrl;
      els.img.style.display = 'block';
      if (els.video) els.video.style.display = 'none';
    } else {
      if (els.img) els.img.style.display = 'none';
      if (els.video) els.video.style.display = 'block';
      this._attachVideoStream(els.video, stream);
    }
    if (els.badge) {
      els.badge.className = `trans-slot-badge ${isOnAir ? 'is-onair' : (stream ? 'is-preview' : '')}`;
      els.badge.textContent = isOnAir
        ? `AL AIRE · CÁM ${num}`
        : (stream ? `BUSCANDO ÁNGULO · CÁM ${num}` : `CÁM ${num} LIBRE`);
    }
    if (els.meta) {
      if (status.reconnecting) {
        els.meta.textContent = 'Reconectando...';
      } else if (status.width && status.height) {
        els.meta.textContent = `${status.height}p · ${status.fps || 30}fps`;
      } else if (stream) {
        els.meta.textContent = 'En vivo';
      } else {
        els.meta.textContent = status.camCode ? `${status.camCode} · Libre` : 'Sin señal';
      }
    }
    if (els.btn) {
      els.btn.classList.toggle('is-onair', isOnAir);
      els.btn.textContent = isOnAir ? `Al Aire: Cámara ${num}` : `Cambiar a Cámara ${num}`;
    }
  }

  renderSnapshot(snapshot) {
    if (!snapshot) return;
    const { state, activeSlot, activeStream, reconnecting, lastFreezeDataUrl, slots } = snapshot;
    const phone = state?.phoneStatus || {};
    const camLabel = state?.sourceMode === 'usb-camera'
      ? 'USB / HDMI'
      : (activeSlot === 'cam2' ? 'Cámara 2' : 'Cámara 1');

    if (this.mainMonitorTitle) {
      this.mainMonitorTitle.textContent = `Monitor Al Aire (${camLabel})`;
    }

    // 1. Stream principal al aire
    if (this.previewVideo) {
      this._attachVideoStream(this.previewVideo, activeStream);
      this.previewVideo.style.objectFit = state?.tvVideoFit === 'contain' ? 'contain' : 'cover';
      this.previewVideo.style.transform = state?.mirrorCamera ? 'scaleX(-1)' : 'none';
    }

    // 2. Recuperación visual sin pantalla negra
    if (this.freezeImg && this.reconnectBanner) {
      if (reconnecting && lastFreezeDataUrl) {
        this.freezeImg.src = lastFreezeDataUrl;
        this.freezeImg.style.display = 'block';
        this.reconnectBanner.style.display = 'block';
      } else {
        this.freezeImg.style.display = 'none';
        this.reconnectBanner.style.display = 'none';
      }
    }

    if (this.emptyOverlay) {
      this.emptyOverlay.style.display = (activeStream || (reconnecting && lastFreezeDataUrl)) ? 'none' : 'flex';
    }

    // 3. Tarjetas en vivo Cámara 1 y Cámara 2
    this._renderSlotCard('cam1', activeSlot, slots?.cam1, state);
    this._renderSlotCard('cam2', activeSlot, slots?.cam2, state);

    // 4. Estado y telemetría de la cámara al aire
    if (this.connBadge) {
      if (reconnecting) {
        this.connBadge.className = 'trans-status-pill is-reconnecting';
        this.connBadge.textContent = `Reconectando ${camLabel}...`;
      } else if (activeStream) {
        this.connBadge.className = 'trans-status-pill is-live';
        this.connBadge.textContent = state?.sourceMode === 'usb-camera'
          ? 'Cámara USB / HDMI Activa'
          : `${camLabel}: ${phone.deviceLabel || 'Teléfono HD'}`;
      } else {
        this.connBadge.className = 'trans-status-pill';
        this.connBadge.textContent = 'Esperando cámara';
      }
    }

    if (this.resChip) {
      this.resChip.textContent = phone.width && phone.height
        ? `${phone.width}×${phone.height} · ${phone.fps || 30} fps`
        : (activeStream ? 'Video activo' : '—');
    }
    if (this.bitrateChip) {
      this.bitrateChip.textContent = phone.bitrateKbps > 0
        ? `${(phone.bitrateKbps / 1000).toFixed(1)} Mbps`
        : '— Mbps';
    }
    if (this.latencyChip) {
      this.latencyChip.textContent = phone.latencyMs > 0 ? `${phone.latencyMs} ms` : '— ms';
    }
    if (this.batteryChip) {
      if (phone.battery !== null && phone.battery !== undefined && state?.sourceMode === 'phone-qr') {
        this.batteryChip.style.display = 'inline-flex';
        this.batteryChip.textContent = `🔋 ${phone.battery}%`;
      } else {
        this.batteryChip.style.display = 'none';
      }
    }

    // 5. Sincronizar controles TV y rotación
    const camToTv = Boolean(state?.cameraToTv);
    if (this.btnToggleCamToTv && this.txtBtnToggleCamToTv) {
      this.btnToggleCamToTv.classList.toggle('is-tv-live', camToTv);
      this.txtBtnToggleCamToTv.textContent = camToTv
        ? 'Quitar Cámara de la TV'
        : 'Enviar Cámara a TV del Templo';
    }
    if (this.chkAutoRotate) this.chkAutoRotate.checked = Boolean(state?.autoRotate?.enabled);
    if (this.selAutoRotateSec && state?.autoRotate?.intervalSec) {
      this.selAutoRotateSec.value = String(state.autoRotate.intervalSec);
    }
    if (this.selTvLayout && state?.cameraTvLayout) this.selTvLayout.value = state.cameraTvLayout;
    if (this.selTvFit && state?.tvVideoFit) this.selTvFit.value = state.tvVideoFit;
    if (this.chkMirrorCam) this.chkMirrorCam.checked = Boolean(state?.mirrorCamera);
    if (this.selCamQuality && state?.slots?.[this._selectedQrSlot]?.quality) {
      this.selCamQuality.value = state.slots[this._selectedQrSlot].quality;
    } else if (this.selCamQuality && state?.quality) {
      this.selCamQuality.value = state.quality;
    }
    if (this.selDualMode && state?.dualMode) this.selDualMode.value = state.dualMode;
    if (this.selVideoCodec && state?.videoCodec) this.selVideoCodec.value = state.videoCodec;
    if (this._diagOpen) {
      this.renderDiagnostics();
    }
  }

  _updateRelayBadge(connected, brokerName = 'Cloud Relay') {
    if (!this.relayBadge) return;
    if (connected) {
      this.relayBadge.className = 'trans-status-pill is-live';
      this.relayBadge.textContent = `Relay: ${brokerName || 'En línea'} ✓`;
    } else {
      this.relayBadge.className = 'trans-status-pill is-reconnecting';
      this.relayBadge.textContent = 'Relay: Conectando...';
    }
  }

  renderDiagnostics() {
    if (!this.diagRows || !this.engine?.runDiagnostics) return;
    const d = this.engine.runDiagnostics();
    if (this.diagTimestamp) {
      this.diagTimestamp.textContent = new Date(d.timestamp).toLocaleTimeString();
    }

    const fmtCam = (cam) => {
      if (cam.connected) {
        const res = cam.width && cam.height ? `${cam.width}×${cam.height} @ ${cam.fps || 30}fps` : 'En vivo';
        const mbps = cam.bitrateKbps > 0 ? `${(cam.bitrateKbps / 1000).toFixed(1)} Mbps` : '—';
        return {
          ok: true,
          val: `${res} · ${mbps} · ${cam.codecName || 'P2P'} · Pérdida ${cam.lossPct}% (${cam.networkPath})`
        };
      }
      return {
        ok: false,
        val: `${cam.camCode || '—'} · ICE: ${cam.iceState} (${cam.quality})`
      };
    };

    const c1 = fmtCam(d.cam1);
    const c2 = fmtCam(d.cam2);
    const items = [
      {
        label: 'Códigos Únicos',
        ok: d.codesDistinct,
        val: d.codesDistinct ? `✓ ${d.cam1.camCode} vs ${d.cam2.camCode}` : 'Falta código único'
      },
      {
        label: 'Señalización MQTT',
        ok: d.relay.connected,
        val: d.relay.connected
          ? `✓ ${d.relay.broker} (${d.relay.subscribedTopics.length} canales aislados)`
          : 'Reconectando broker WSS...'
      },
      { label: 'Cámara 1', ok: c1.ok, val: c1.val },
      { label: 'Cámara 2', ok: c2.ok, val: c2.val },
      {
        label: 'Puente TV Anti-Eco',
        ok: !d.tvBridge.cameraToTv || ['connected', 'completed'].includes(d.tvBridge.iceState),
        val: d.tvBridge.cameraToTv
          ? `Al Aire · ICE: ${d.tvBridge.iceState} · Audio TV silenciado`
          : 'En espera (TV en reposo)'
      }
    ];

    this.diagRows.textContent = '';
    for (const item of items) {
      const row = document.createElement('div');
      row.className = `trans-diag-row ${item.ok ? 'is-ok' : 'is-warn'}`;
      const lblEl = document.createElement('span');
      lblEl.textContent = item.label;
      const valEl = document.createElement('span');
      valEl.className = 'trans-diag-val';
      valEl.textContent = item.val;
      row.appendChild(lblEl);
      row.appendChild(valEl);
      this.diagRows.appendChild(row);
    }
  }
}
