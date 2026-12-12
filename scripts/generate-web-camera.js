const fs = require('fs');
const path = require('path');

const pahoPath = path.join(__dirname, '../src/renderer/shared/js/paho-mqtt.min.js');
const pahoCode = fs.existsSync(pahoPath) ? fs.readFileSync(pahoPath, 'utf8') : '';

const htmlTemplate = String.raw`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="theme-color" content="#070b14">
  <link rel="icon" type="image/png" href="icon.png">
  <title>IMA · Cámara Pro</title>
  <style>
    :root {
      --bg: #070b14;
      --surface: rgba(15, 23, 42, 0.86);
      --border: rgba(148, 163, 184, 0.22);
      --accent: #38bdf8;
      --live: #ef4444;
      --ok: #22c55e;
      --warn: #f59e0b;
      --text: #f8fafc;
      --muted: #94a3b8;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }
    html, body {
      width: 100%; height: 100%; overflow: hidden;
      background: var(--bg); color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .cam-viewport {
      position: relative; width: 100%; height: 100%;
      background: #000; display: flex; align-items: center; justify-content: center;
    }
    video#localPreview {
      width: 100%; height: 100%; object-fit: cover;
    }
    .hud-top {
      position: fixed; top: max(12px, env(safe-area-inset-top)); left: 12px; right: 12px;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      z-index: 20; pointer-events: none; flex-wrap: wrap;
    }
    .hud-pill {
      pointer-events: auto;
      display: inline-flex; align-items: center; gap: 8px;
      padding: 8px 12px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--border);
      backdrop-filter: blur(12px); font-size: 12px; font-weight: 700;
    }
    .dot {
      width: 9px; height: 9px; border-radius: 50%; background: var(--warn);
    }
    .dot.live { background: var(--live); box-shadow: 0 0 12px var(--live); animation: pulse 1.3s infinite; }
    .dot.ok { background: var(--ok); }
    @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.45; } }
    .hud-bottom {
      position: fixed; bottom: max(12px, env(safe-area-inset-bottom)); left: 12px; right: 12px;
      display: flex; flex-direction: column; gap: 10px; z-index: 20;
    }
    .zoom-row {
      display: flex; align-items: center; gap: 10px;
      padding: 8px 14px; border-radius: 14px;
      background: var(--surface); border: 1px solid var(--border);
      backdrop-filter: blur(12px);
    }
    .zoom-row span { font-size: 12px; font-weight: 700; min-width: 42px; color: var(--accent); }
    .zoom-row input[type="range"] { flex: 1; accent-color: var(--accent); }
    .controls-bar {
      display: flex; flex-wrap: wrap; gap: 8px; justify-content: center;
      padding: 10px; border-radius: 18px;
      background: var(--surface); border: 1px solid var(--border);
      backdrop-filter: blur(12px);
    }
    .cam-btn, .cam-select {
      border: 1px solid var(--border); background: rgba(30, 41, 59, 0.9); color: var(--text);
      border-radius: 12px; padding: 9px 12px; font-size: 12px; font-weight: 700; cursor: pointer;
    }
    .cam-btn.active { border-color: var(--accent); background: rgba(56, 189, 248, 0.2); color: var(--accent); }
    .setup-modal {
      position: fixed; inset: 0; z-index: 50; background: rgba(7, 11, 20, 0.95);
      display: flex; align-items: center; justify-content: center; padding: 20px;
    }
    .setup-card {
      width: 100%; max-width: 390px; background: #0f172a; border: 1px solid var(--border);
      border-radius: 20px; padding: 22px; display: flex; flex-direction: column; gap: 12px;
    }
    .setup-card h1 { font-size: 18px; font-weight: 800; }
    .setup-card p { font-size: 12.5px; color: var(--muted); line-height: 1.45; }
    .slot-badge-preview {
      display: inline-flex; align-items: center; justify-content: center;
      padding: 6px 12px; border-radius: 10px;
      background: rgba(56, 189, 248, 0.14); border: 1px solid rgba(56, 189, 248, 0.4);
      color: var(--accent); font-size: 12.5px; font-weight: 800;
    }
    .field { width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--border); background: #020617; color: var(--text); font-size: 14px; }
    .primary-cta {
      width: 100%; padding: 13px; border: none; border-radius: 12px;
      background: linear-gradient(135deg, #0284c7, #38bdf8); color: #fff;
      font-size: 15px; font-weight: 800; cursor: pointer;
    }
    .lock-curtain {
      position: fixed; inset: 0; z-index: 80; background: rgba(0, 0, 0, 0.92);
      display: none; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
      text-align: center; padding: 24px;
    }
    .lock-curtain.visible { display: flex; }
    .lock-curtain p { font-size: 13px; color: #cbd5e1; }
  </style>
</head>
<body>
  <div class="cam-viewport">
    <video id="localPreview" autoplay playsinline muted></video>
  </div>

  <div class="hud-top">
    <div class="hud-pill">
      <span id="statusDot" class="dot"></span>
      <span id="statusLabel">Listo para conectar</span>
    </div>
    <div id="tallyPill" class="hud-pill" style="display: none;">
      <span id="tallyDot" class="dot ok"></span>
      <span id="tallyText">EN ESPERA · Busca tu ángulo</span>
    </div>
    <div class="hud-pill">
      <span id="metricsBadge">720p · 3.5M</span>
    </div>
  </div>

  <div class="hud-bottom">
    <div id="zoomRow" class="zoom-row" style="display: none;">
      <span id="zoomValLabel">1.0x</span>
      <input id="zoomRange" type="range" min="1" max="4" step="0.1" value="1">
    </div>
    <div class="controls-bar">
      <select id="lensSelect" class="cam-select" title="Elegir lente/cámara"></select>
      <select id="qualitySelect" class="cam-select" title="Calidad de video">
        <option value="480p">480p · 2M</option>
        <option value="720p" selected>720p · 3.5M</option>
        <option value="1080p">1080p · 5M</option>
        <option value="1080p60">1080p60 · 6M</option>
      </select>
      <button id="btnFlip" class="cam-btn" type="button">Voltear</button>
      <button id="btnTorch" class="cam-btn" type="button" style="display: none;">Luz</button>
      <button id="btnAudioMute" class="cam-btn" type="button">Solo Video</button>
      <button id="btnScreenLock" class="cam-btn" type="button">Bloquear</button>
    </div>
  </div>

  <div id="setupModal" class="setup-modal">
    <div class="setup-card">
      <h1>IMA · Cámara Inalámbrica Pro</h1>
      <div id="slotBannerPreview" class="slot-badge-preview">Conectando como: CÁMARA 1</div>
      <p>Conecta este teléfono directo por Wi-Fi local a tu laptop con prioridad automática para que nunca se pixele ni se trabe.</p>
      <select id="slotSelect" class="field" title="Número de cámara">
        <option value="cam1">Cámara 1 (Principal / Altar)</option>
        <option value="cam2">Cámara 2 (Móvil / Segundo Ángulo)</option>
      </select>
      <input id="roomInput" class="field" placeholder="Sala (ej. BIB-7842)" autocomplete="off">
      <input id="pinInput" class="field" placeholder="PIN (ej. 1234)" inputmode="numeric" autocomplete="off">
      <button id="btnConnectCam" class="primary-cta" type="button">Activar Cámara en Vivo</button>
      <p id="setupErr" style="color: #fca5a5; display: none;"></p>
    </div>
  </div>

  <div id="lockCurtain" class="lock-curtain">
    <div class="hud-pill"><span class="dot live"></span><span>CÁMARA EN VIVO · AHORRO DE BATERÍA</span></div>
    <p>Toca dos veces aquí para desbloquear los controles</p>
  </div>

  <script>
__PAHO_CODE__
  </script>
  <script>
    (function () {
      const PRESETS = {
        '480p': { width: 854, height: 480, fps: 30, minBitrateKbps: 900, startBitrateKbps: 1600, maxBitrate: 2000000 },
        '720p': { width: 1280, height: 720, fps: 30, minBitrateKbps: 1400, startBitrateKbps: 2600, maxBitrate: 3500000 },
        '1080p': { width: 1920, height: 1080, fps: 30, minBitrateKbps: 1800, startBitrateKbps: 3500, maxBitrate: 5000000 },
        '1080p60': { width: 1920, height: 1080, fps: 60, minBitrateKbps: 2200, startBitrateKbps: 4200, maxBitrate: 6000000 }
      };
      const BROKERS = [
        { name: 'EMQX', host: 'broker.emqx.io', port: 8084, path: '/mqtt' },
        { name: 'HiveMQ', host: 'broker.hivemq.com', port: 8884, path: '/mqtt' }
      ];

      const params = new URLSearchParams(window.location.search);
      const slotSelect = document.getElementById('slotSelect');
      const slotBannerPreview = document.getElementById('slotBannerPreview');
      const roomInput = document.getElementById('roomInput');
      const pinInput = document.getElementById('pinInput');
      const setupModal = document.getElementById('setupModal');
      const setupErr = document.getElementById('setupErr');
      const btnConnectCam = document.getElementById('btnConnectCam');
      const localPreview = document.getElementById('localPreview');
      const statusDot = document.getElementById('statusDot');
      const statusLabel = document.getElementById('statusLabel');
      const tallyPill = document.getElementById('tallyPill');
      const tallyDot = document.getElementById('tallyDot');
      const tallyText = document.getElementById('tallyText');
      const metricsBadge = document.getElementById('metricsBadge');
      const lensSelect = document.getElementById('lensSelect');
      const qualitySelect = document.getElementById('qualitySelect');
      const btnFlip = document.getElementById('btnFlip');
      const btnTorch = document.getElementById('btnTorch');
      const btnAudioMute = document.getElementById('btnAudioMute');
      const btnScreenLock = document.getElementById('btnScreenLock');
      const lockCurtain = document.getElementById('lockCurtain');
      const zoomRow = document.getElementById('zoomRow');
      const zoomRange = document.getElementById('zoomRange');
      const zoomValLabel = document.getElementById('zoomValLabel');

      roomInput.value = (params.get('room') || localStorage.getItem('ima_cam_room') || '').toUpperCase();
      pinInput.value = params.get('pin') || localStorage.getItem('ima_cam_pin') || '';
      const initialSlot = (params.get('slot') === 'cam2') ? 'cam2' : 'cam1';
      slotSelect.value = initialSlot;
      if (params.get('q') && PRESETS[params.get('q')]) {
        qualitySelect.value = params.get('q');
      }

      function refreshSlotBanner() {
        slotBannerPreview.textContent = slotSelect.value === 'cam2'
          ? 'Conectando como: CÁMARA 2 (Segundo Ángulo)'
          : 'Conectando como: CÁMARA 1 (Principal)';
      }
      refreshSlotBanner();
      slotSelect.addEventListener('change', refreshSlotBanner);

      const sessionId = Math.random().toString(36).slice(2, 10);
      let currentSlot = initialSlot;
      let roomId = '';
      let pin = '';
      let localStream = null;
      let pc = null;
      let pcCreatedAt = 0;
      let isCreatingOffer = false;
      let pendingIce = [];
      let videoSender = null;
      let previewDc = null;
      let previewTimer = null;
      let previewCanvas = null;
      let mqtt = null;
      let brokerIdx = 0;
      let mqttConnected = false;
      let helloTimer = null;
      let wakeLock = null;
      let facingMode = 'environment';
      let currentDeviceId = '';
      let torchOn = false;
      let micEnabled = false;
      let batteryLevel = null;
      let currentActiveSlot = 'cam1';
      let currentCameraToTv = false;
      let isDualActive = false;
      let activeDualMode = 'turbo-preview';
      let activeVideoCodec = 'vp8';

      function tuneSdp(sdp, codec, preset) {
        if (!sdp) return '';
        const lines = sdp.split(/\r?\n/);
        const mIdx = lines.findIndex((l) => l.startsWith('m=video '));
        if (mIdx === -1) return sdp;

        const targetPts = [];
        const regex = codec === 'h264'
          ? /^a=rtpmap:(\d+)\s+H264\/90000/i
          : (codec === 'vp8' ? /^a=rtpmap:(\d+)\s+VP8\/90000/i : null);

        if (regex) {
          for (let i = mIdx + 1; i < lines.length; i++) {
            if (lines[i].startsWith('m=')) break;
            const m = lines[i].match(regex);
            if (m) targetPts.push(m[1]);
          }
        }
        if (targetPts.length) {
          const parts = lines[mIdx].split(' ');
          const hdr = parts.slice(0, 3);
          const fmts = parts.slice(3);
          lines[mIdx] = [...hdr, ...targetPts.filter((p) => fmts.includes(p)), ...fmts.filter((p) => !targetPts.includes(p))].join(' ');
        }

        const maxKbps = Math.round((preset.maxBitrate || 3500000) / 1000);
        const nextM = lines.findIndex((l, idx) => idx > mIdx && l.startsWith('m='));
        const endIdx = nextM === -1 ? lines.length : nextM;
        const bIdx = lines.findIndex((l, idx) => idx > mIdx && idx < endIdx && l.startsWith('b=AS:'));
        if (bIdx !== -1) {
          lines[bIdx] = 'b=AS:' + maxKbps;
        } else {
          const cIdx = lines.findIndex((l, idx) => idx > mIdx && idx < endIdx && l.startsWith('c='));
          lines.splice((cIdx !== -1 ? cIdx : mIdx) + 1, 0, 'b=AS:' + maxKbps);
        }

        const ptsForFmtp = targetPts.length ? targetPts : lines[mIdx].split(' ').slice(3, 5);
        const bw = 'x-google-min-bitrate=' + preset.minBitrateKbps + ';x-google-start-bitrate=' + preset.startBitrateKbps + ';x-google-max-bitrate=' + maxKbps;
        for (const pt of ptsForFmtp) {
          const endUpdated = lines.findIndex((l, idx) => idx > mIdx && l.startsWith('m='));
          const limit = endUpdated === -1 ? lines.length : endUpdated;
          const fmtpIdx = lines.findIndex((l, idx) => idx > mIdx && idx < limit && l.startsWith('a=fmtp:' + pt + ' '));
          if (fmtpIdx !== -1) {
            if (!lines[fmtpIdx].includes('x-google-start-bitrate')) lines[fmtpIdx] += ';' + bw;
          } else {
            const mapIdx = lines.findIndex((l, idx) => idx > mIdx && idx < limit && l.startsWith('a=rtpmap:' + pt + ' '));
            if (mapIdx !== -1) lines.splice(mapIdx + 1, 0, 'a=fmtp:' + pt + ' ' + bw);
          }
        }
        return lines.join('\r\n');
      }

      function stopStandbyPreviewLoop() {
        if (previewTimer) {
          clearInterval(previewTimer);
          previewTimer = null;
        }
      }

      function startStandbyPreviewLoop() {
        if (previewTimer) return;
        if (!previewCanvas) {
          previewCanvas = document.createElement('canvas');
          previewCanvas.width = 426;
          previewCanvas.height = 240;
        }
        previewTimer = setInterval(() => {
          if (!previewDc || previewDc.readyState !== 'open') return;
          if (!localPreview || localPreview.readyState < 2) return;
          // Protección contra congestión: nunca acumular frames pendientes
          if (previewDc.bufferedAmount > 65536) return;
          try {
            const ctx = previewCanvas.getContext('2d');
            ctx.drawImage(localPreview, 0, 0, previewCanvas.width, previewCanvas.height);
            previewCanvas.toBlob((blob) => {
              if (!blob || !previewDc || previewDc.readyState !== 'open') return;
              blob.arrayBuffer().then((buf) => {
                if (previewDc && previewDc.readyState === 'open' && previewDc.bufferedAmount < 65536) {
                  previewDc.send(buf);
                }
              }).catch(() => {});
            }, 'image/jpeg', 0.62);
          } catch (_err) {}
        }, 240);
      }

      async function applyRoleEncoding() {
        const preset = PRESETS[qualitySelect.value] || PRESETS['720p'];
        const isStandbyDual = isDualActive && currentActiveSlot !== currentSlot;
        const isTurboStandby = isStandbyDual && activeDualMode !== 'dual-video';
        const vTrack = localStream?.getVideoTracks?.()[0];
        const actualHeight = vTrack?.getSettings?.().height || preset.height;

        if (vTrack) {
          vTrack.enabled = !isTurboStandby;
        }

        if (isTurboStandby) {
          startStandbyPreviewLoop();
          metricsBadge.textContent = 'Previa Turbo';
        } else if (isStandbyDual) {
          stopStandbyPreviewLoop();
          metricsBadge.textContent = 'Previa · 1.2M';
        } else {
          stopStandbyPreviewLoop();
          const mb = (preset.maxBitrate / 1e6).toFixed(1).replace('.0', '');
          metricsBadge.textContent = actualHeight + 'p · ' + mb + 'M';
        }

        if (!videoSender || !videoSender.getParameters) return;
        try {
          const params = videoSender.getParameters();
          if (!params.encodings || !params.encodings.length) params.encodings = [{}];
          params.encodings[0].scaleResolutionDownBy = 1.0;
          if (isTurboStandby) {
            params.encodings[0].maxBitrate = 150000;
            params.encodings[0].maxFramerate = 5;
          } else if (isStandbyDual) {
            params.encodings[0].maxBitrate = 1200000;
            params.encodings[0].maxFramerate = 15;
          } else {
            params.encodings[0].maxBitrate = preset.maxBitrate;
            params.encodings[0].maxFramerate = preset.fps;
          }
          params.degradationPreference = 'balanced';
          await videoSender.setParameters(params);
        } catch (_err) {}
      }

      function updateTallyUi(activeSlot, cameraToTv, dualActive, dualMode) {
        currentActiveSlot = activeSlot || 'cam1';
        currentCameraToTv = Boolean(cameraToTv);
        if (dualActive !== undefined) isDualActive = Boolean(dualActive);
        if (dualMode) activeDualMode = dualMode;
        applyRoleEncoding();

        if (!tallyPill || !tallyDot || !tallyText) return;
        tallyPill.style.display = 'inline-flex';
        const isOnAir = currentActiveSlot === currentSlot;
        if (isOnAir) {
          tallyDot.className = 'dot live';
          tallyText.textContent = currentCameraToTv ? 'AL AIRE EN TV' : 'CÁMARA ACTIVA';
          tallyPill.style.borderColor = 'rgba(239, 68, 68, 0.75)';
        } else {
          tallyDot.className = 'dot ok';
          tallyText.textContent = 'EN ESPERA · Busca tu ángulo';
          tallyPill.style.borderColor = 'rgba(34, 197, 94, 0.55)';
        }
      }

      if (navigator.getBattery) {
        navigator.getBattery().then((bat) => {
          batteryLevel = Math.round(bat.level * 100);
          bat.addEventListener('levelchange', () => { batteryLevel = Math.round(bat.level * 100); });
        }).catch(() => {});
      }

      function setStatus(text, state = 'warn') {
        statusLabel.textContent = text;
        statusDot.className = 'dot ' + (state === 'live' ? 'live' : (state === 'ok' ? 'ok' : ''));
      }

      async function keepAwake() {
        try {
          if ('wakeLock' in navigator && !wakeLock) {
            wakeLock = await navigator.wakeLock.request('screen');
            wakeLock.addEventListener('release', () => { wakeLock = null; });
          }
        } catch (_err) {}
      }
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && localStream) keepAwake();
      });

      async function populateLenses() {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const cams = devices.filter((d) => d.kind === 'videoinput');
          lensSelect.innerHTML = '';
          cams.forEach((cam, i) => {
            const opt = document.createElement('option');
            opt.value = cam.deviceId;
            opt.textContent = cam.label || ('Cámara ' + (i + 1));
            if (cam.deviceId === currentDeviceId) opt.selected = true;
            lensSelect.appendChild(opt);
          });
        } catch (_err) {}
      }

      async function startCameraCapture() {
        const preset = PRESETS[qualitySelect.value] || PRESETS['720p'];
        if (localStream) {
          localStream.getTracks().forEach((t) => t.stop());
        }
        const videoConstraint = currentDeviceId
          ? { deviceId: { exact: currentDeviceId }, width: { ideal: preset.width }, height: { ideal: preset.height }, frameRate: { ideal: preset.fps } }
          : { facingMode: { ideal: facingMode }, width: { ideal: preset.width }, height: { ideal: preset.height }, frameRate: { ideal: preset.fps } };

        localStream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: micEnabled ? { echoCancellation: false, noiseSuppression: true, autoGainControl: false } : false
        });

        localPreview.srcObject = localStream;
        localPreview.muted = true;
        localPreview.onloadedmetadata = () => localPreview.play().catch(() => {});
        localPreview.play().catch(() => {});

        const vTrack = localStream.getVideoTracks()[0];
        if (vTrack) {
          currentDeviceId = vTrack.getSettings().deviceId || currentDeviceId;
          try {
            const caps = vTrack.getCapabilities ? vTrack.getCapabilities() : {};
            const adv = {};
            if (caps.focusMode && caps.focusMode.includes('continuous')) adv.focusMode = 'continuous';
            if (caps.exposureMode && caps.exposureMode.includes('continuous')) adv.exposureMode = 'continuous';
            if (caps.whiteBalanceMode && caps.whiteBalanceMode.includes('continuous')) adv.whiteBalanceMode = 'continuous';
            if (Object.keys(adv).length) {
              await vTrack.applyConstraints({ advanced: [adv] }).catch(() => {});
            }
            if (caps.zoom) {
              zoomRow.style.display = 'flex';
              zoomRange.min = caps.zoom.min || 1;
              zoomRange.max = Math.min(caps.zoom.max || 4, 6);
              zoomRange.step = caps.zoom.step || 0.1;
              zoomRange.value = vTrack.getSettings().zoom || 1;
              zoomValLabel.textContent = Number(zoomRange.value).toFixed(1) + 'x';
            } else {
              zoomRow.style.display = 'none';
            }
            btnTorch.style.display = caps.torch ? 'inline-block' : 'none';
          } catch (_err) {}
        }
        applyRoleEncoding();
        await populateLenses();
      }

      function publishCamSignal(payload) {
        if (!mqttConnected || !mqtt || !roomId) return;
        try {
          const msg = new Paho.MQTT.Message(JSON.stringify({ roomId, pin, slot: currentSlot, sessionId, ...payload }));
          msg.destinationName = 'bible/room/' + roomId + '/cam-from-phone';
          msg.qos = 0;
          mqtt.send(msg);
        } catch (_err) {}
      }

      async function createAndSendOffer() {
        if (!localStream || isCreatingOffer) return;
        isCreatingOffer = true;
        try {
          if (previewDc) { try { previewDc.close(); } catch (_err) {} previewDc = null; }
          if (pc) { try { pc.close(); } catch (_err) {} pc = null; videoSender = null; }
          pendingIce = [];
          pcCreatedAt = Date.now();

          pc = new RTCPeerConnection({
            iceServers: [
              { urls: 'stun:stun.l.google.com:19302' },
              { urls: 'stun:stun1.l.google.com:19302' }
            ]
          });

          // Canal de datos rápido tipo UDP para vista previa ligera y tally instantáneo (< 5ms)
          previewDc = pc.createDataChannel('cam-preview', { ordered: false, maxRetransmits: 0 });
          previewDc.onopen = () => applyRoleEncoding();
          previewDc.onmessage = (ev) => {
            if (typeof ev.data === 'string') handleLaptopMessage(ev.data);
          };

          localStream.getTracks().forEach((track) => {
            const sender = pc.addTrack(track, localStream);
            if (track.kind === 'video') {
              videoSender = sender;
              setTimeout(() => { applyRoleEncoding(); }, 120);
            } else if (track.kind === 'audio' && sender.getParameters) {
              setTimeout(() => {
                try {
                  const params = sender.getParameters();
                  if (!params.encodings || !params.encodings.length) params.encodings = [{}];
                  params.encodings[0].maxBitrate = 64000;
                  sender.setParameters(params).catch(() => {});
                } catch (_err) {}
              }, 120);
            }
          });

          pc.onicecandidate = (e) => {
            if (e.candidate) {
              publishCamSignal({ type: 'cam-ice', candidate: e.candidate.toJSON() });
            }
          };

          pc.oniceconnectionstatechange = () => {
            if (!pc) return;
            if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
              setStatus('EN VIVO (' + currentSlot.toUpperCase() + ')', 'live');
              applyRoleEncoding();
            } else if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
              setStatus('Reconectando Wi-Fi...', 'warn');
            }
          };

          const preset = PRESETS[qualitySelect.value] || PRESETS['720p'];
          const offer = await pc.createOffer();
          offer.sdp = tuneSdp(offer.sdp, activeVideoCodec, preset);
          await pc.setLocalDescription(offer);
          publishCamSignal({
            type: 'cam-offer',
            sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
          });
        } finally {
          isCreatingOffer = false;
        }
      }

      async function handleLaptopMessage(raw) {
        let data;
        try { data = JSON.parse(raw); } catch (_err) { return; }
        if (!data || !data.type) return;

        if (data.videoCodec) activeVideoCodec = data.videoCodec;

        if (data.type === 'cam-tally' || data.activeSlot) {
          updateTallyUi(data.activeSlot || 'cam1', Boolean(data.cameraToTv), data.dualActive, data.dualMode);
          if (data.type === 'cam-tally') return;
        }

        if (data.targetSlot && data.targetSlot !== currentSlot) {
          return;
        }

        if (data.type === 'cam-accept' || data.type === 'cam-laptop-online') {
          if (data.targetSessionId && data.targetSessionId !== sessionId) return;
          const st = pc?.iceConnectionState || '';
          if (isCreatingOffer || ['connected', 'completed'].includes(st) || (st === 'checking' && (Date.now() - pcCreatedAt) < 9000)) {
            return;
          }
          if (data.quality && PRESETS[data.quality] && qualitySelect.value !== data.quality) {
            qualitySelect.value = data.quality;
            await startCameraCapture();
          }
          await createAndSendOffer();
          return;
        }
        if (data.type === 'cam-reconnect') {
          if (data.quality && PRESETS[data.quality] && qualitySelect.value !== data.quality) {
            qualitySelect.value = data.quality;
            await startCameraCapture();
          }
          await createAndSendOffer();
          return;
        }
        if (data.type === 'cam-answer' && data.sdp && pc) {
          const preset = PRESETS[qualitySelect.value] || PRESETS['720p'];
          await pc.setRemoteDescription({ type: data.sdp.type || 'answer', sdp: tuneSdp(data.sdp.sdp || '', activeVideoCodec, preset) });
          const queued = pendingIce.splice(0);
          for (const cand of queued) {
            try { await pc.addIceCandidate(new RTCIceCandidate(cand)); } catch (_err) {}
          }
          return;
        }
        if (data.type === 'cam-ice' && data.candidate) {
          if (!pc || !pc.remoteDescription) {
            pendingIce.push(data.candidate);
          } else {
            try { await pc.addIceCandidate(new RTCIceCandidate(data.candidate)); } catch (_err) {}
          }
          return;
        }
        if (data.type === 'cam-set-quality' && data.quality && PRESETS[data.quality]) {
          qualitySelect.value = data.quality;
          await startCameraCapture();
          await createAndSendOffer();
          return;
        }
        if (data.type === 'cam-toggle-torch') {
          btnTorch.click();
          return;
        }
        if (data.type === 'cam-flip') {
          btnFlip.click();
        }
      }

      function connectMqtt() {
        const broker = BROKERS[brokerIdx];
        const cid = 'ima-cam-' + roomId + '-' + Math.random().toString(36).slice(2, 6);
        mqtt = new Paho.MQTT.Client(broker.host, broker.port, broker.path, cid);
        mqtt.onConnectionLost = () => {
          mqttConnected = false;
          setStatus('Reconectando sala...', 'warn');
          setTimeout(connectMqtt, 2500);
        };
        mqtt.onMessageArrived = (msg) => handleLaptopMessage(msg.payloadString);
        mqtt.connect({
          useSSL: true,
          timeout: 6,
          cleanSession: true,
          onSuccess: () => {
            mqttConnected = true;
            setStatus('Buscando IMA (' + currentSlot.toUpperCase() + ')', 'ok');
            mqtt.subscribe('bible/room/' + roomId + '/cam-to-phone', { qos: 0 });
            sendHello();
            if (helloTimer) clearInterval(helloTimer);
            helloTimer = setInterval(() => {
              const st = pc?.iceConnectionState || '';
              if (!pc || st === 'new' || st === 'failed' || st === 'closed' || (st === 'checking' && (Date.now() - pcCreatedAt) > 9000)) {
                sendHello();
              } else if (st === 'connected' || st === 'completed') {
                publishCamSignal({
                  type: 'cam-telemetry',
                  deviceLabel: lensSelect.options[lensSelect.selectedIndex]?.text || 'Cámara Móvil',
                  battery: batteryLevel,
                  facingMode,
                  torchOn,
                  zoom: Number(zoomRange.value || 1),
                  orientation: window.innerHeight > window.innerWidth ? 'portrait' : 'landscape'
                });
              }
            }, 4000);
          },
          onFailure: () => {
            mqttConnected = false;
            brokerIdx = (brokerIdx + 1) % BROKERS.length;
            setTimeout(connectMqtt, 2500);
          }
        });
      }

      function sendHello() {
        publishCamSignal({
          type: 'cam-hello',
          deviceLabel: lensSelect.options[lensSelect.selectedIndex]?.text || 'Teléfono HD',
          battery: batteryLevel,
          facingMode,
          torchOn,
          zoom: Number(zoomRange.value || 1),
          quality: qualitySelect.value,
          orientation: window.innerHeight > window.innerWidth ? 'portrait' : 'landscape'
        });
      }

      btnConnectCam.addEventListener('click', async () => {
        roomId = roomInput.value.trim().toUpperCase();
        pin = pinInput.value.trim();
        currentSlot = slotSelect.value === 'cam2' ? 'cam2' : 'cam1';
        if (!roomId || !pin) {
          setupErr.textContent = 'Ingresa Sala y PIN de IMA.';
          setupErr.style.display = 'block';
          return;
        }
        setupErr.style.display = 'none';
        localStorage.setItem('ima_cam_room', roomId);
        localStorage.setItem('ima_cam_pin', pin);
        try {
          await keepAwake();
          await startCameraCapture();
          setupModal.style.display = 'none';
          connectMqtt();
        } catch (err) {
          setupErr.textContent = 'No se pudo abrir la cámara (' + (err.message || err.name) + '). Verifica permisos.';
          setupErr.style.display = 'block';
        }
      });

      lensSelect.addEventListener('change', async () => {
        currentDeviceId = lensSelect.value;
        await startCameraCapture();
        await createAndSendOffer();
      });

      qualitySelect.addEventListener('change', async () => {
        await startCameraCapture();
        await createAndSendOffer();
      });

      btnFlip.addEventListener('click', async () => {
        currentDeviceId = '';
        facingMode = facingMode === 'environment' ? 'user' : 'environment';
        await startCameraCapture();
        await createAndSendOffer();
      });

      btnTorch.addEventListener('click', async () => {
        const vTrack = localStream?.getVideoTracks?.()[0];
        if (!vTrack) return;
        torchOn = !torchOn;
        try {
          await vTrack.applyConstraints({ advanced: [{ torch: torchOn }] });
          btnTorch.classList.toggle('active', torchOn);
        } catch (_err) { torchOn = false; }
      });

      zoomRange.addEventListener('input', async () => {
        const vTrack = localStream?.getVideoTracks?.()[0];
        const val = Number(zoomRange.value);
        zoomValLabel.textContent = val.toFixed(1) + 'x';
        if (vTrack) {
          try { await vTrack.applyConstraints({ advanced: [{ zoom: val }] }); } catch (_err) {}
        }
      });

      btnAudioMute.addEventListener('click', async () => {
        micEnabled = !micEnabled;
        btnAudioMute.textContent = micEnabled ? 'Mic: Activo' : 'Solo Video';
        btnAudioMute.classList.toggle('active', micEnabled);
        await startCameraCapture();
        await createAndSendOffer();
      });

      btnScreenLock.addEventListener('click', () => lockCurtain.classList.add('visible'));
      let lastTap = 0;
      lockCurtain.addEventListener('click', () => {
        const now = Date.now();
        if (now - lastTap < 360) lockCurtain.classList.remove('visible');
        lastTap = now;
      });
    })();
  </script>
</body>
</html>
`;

const outputHtml = htmlTemplate.replace('__PAHO_CODE__', pahoCode);
const outPath = path.join(__dirname, '../docs/camara.html');
fs.writeFileSync(outPath, outputHtml, 'utf8');
console.log('Generated', outPath);
