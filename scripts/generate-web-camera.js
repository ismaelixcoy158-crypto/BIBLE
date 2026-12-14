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
      display: flex; flex-wrap: wrap; gap: 6px; justify-content: center;
      padding: 8px; border-radius: 16px;
      background: var(--surface); border: 1px solid var(--border);
      backdrop-filter: blur(12px);
    }
    .cam-btn, .cam-select {
      border: 1px solid var(--border); background: rgba(30, 41, 59, 0.9); color: var(--text);
      border-radius: 10px; padding: 7px 10px; font-size: 11.5px; font-weight: 700; cursor: pointer;
    }
    .cam-btn.active { border-color: var(--accent); background: rgba(56, 189, 248, 0.2); color: var(--accent); }
    .setup-modal {
      position: fixed; inset: 0; z-index: 50; background: rgba(7, 11, 20, 0.95);
      display: flex; align-items: center; justify-content: center; padding: 14px; overflow-y: auto;
    }
    .setup-card {
      width: 100%; max-width: 390px; max-height: 92dvh; overflow-y: auto; background: #0f172a; border: 1px solid var(--border);
      border-radius: 18px; padding: 18px; display: flex; flex-direction: column; gap: 10px;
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
      <span id="metricsBadge">1080p · 8M</span>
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
        <option value="480p">480p · 2.5M</option>
        <option value="720p">720p · 4.5M</option>
        <option value="1080p" selected>1080p Full HD · 8M</option>
        <option value="1080p60">1080p60 · 10M</option>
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
      <p>Cada cámara usa su propio código independiente para transmitir en alta resolución sin interferencias.</p>
      <select id="slotSelect" class="field" title="Número de cámara">
        <option value="cam1">Cámara 1 (Principal / Altar)</option>
        <option value="cam2">Cámara 2 (Móvil / Segundo Ángulo)</option>
      </select>
      <input id="codeInput" class="field" placeholder="Código de Cámara (ej. CAM1-4821 o CAM2-9173)" autocomplete="off">
      <input id="pinInput" class="field" placeholder="PIN (ej. 4821)" inputmode="numeric" autocomplete="off">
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
        '480p': { width: 854, height: 480, fps: 30, minBitrateKbps: 1000, startBitrateKbps: 1800, maxBitrate: 2500000 },
        '720p': { width: 1280, height: 720, fps: 30, minBitrateKbps: 2000, startBitrateKbps: 3400, maxBitrate: 4500000 },
        '1080p': { width: 1920, height: 1080, fps: 30, minBitrateKbps: 3500, startBitrateKbps: 5500, maxBitrate: 8000000 },
        '1080p60': { width: 1920, height: 1080, fps: 60, minBitrateKbps: 4500, startBitrateKbps: 7000, maxBitrate: 10000000 }
      };
      const BROKERS = [
        { name: 'EMQX', host: 'broker.emqx.io', port: 8084, path: '/mqtt' },
        { name: 'HiveMQ', host: 'broker.hivemq.com', port: 8884, path: '/mqtt' }
      ];

      const params = new URLSearchParams(window.location.search);
      const slotSelect = document.getElementById('slotSelect');
      const slotBannerPreview = document.getElementById('slotBannerPreview');
      const codeInput = document.getElementById('codeInput');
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

      function normalizeCamCode(raw) {
        let v = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
        if (/^(CAM[12]|C[12])([A-Z0-9]{4,8})$/.test(v)) {
          v = v.replace(/^(CAM[12]|C[12])([A-Z0-9]{4,8})$/, '$1-$2');
        }
        return v;
      }

      const urlSlot = params.get('slot') === 'cam2' ? 'cam2' : (params.get('slot') === 'cam1' ? 'cam1' : null);
      const rawUrlCode = normalizeCamCode(params.get('code') || params.get('room') || '');
      const inferredInitialSlot = urlSlot || (/^CAM2-|^C2-/.test(rawUrlCode) ? 'cam2' : 'cam1');
      const cachedSlotCode = normalizeCamCode(localStorage.getItem('ima_cam_code_' + inferredInitialSlot) || localStorage.getItem('ima_cam_code') || '');
      const cachedSlotPin = localStorage.getItem('ima_cam_pin_' + inferredInitialSlot) || localStorage.getItem('ima_cam_pin') || '';

      codeInput.value = rawUrlCode || cachedSlotCode;
      pinInput.value = params.get('pin') || cachedSlotPin;
      const initialSlot = (urlSlot || /^CAM2-|^C2-/.test(codeInput.value)) ? (urlSlot || 'cam2') : 'cam1';
      slotSelect.value = initialSlot;
      if (params.get('q') && PRESETS[params.get('q')]) {
        qualitySelect.value = params.get('q');
      }

      function refreshSlotBanner() {
        const curCode = normalizeCamCode(codeInput.value);
        const codeTag = curCode ? (' · ' + curCode) : '';
        slotBannerPreview.textContent = slotSelect.value === 'cam2'
          ? ('Conectando como: CÁMARA 2 (Segundo Ángulo)' + codeTag)
          : ('Conectando como: CÁMARA 1 (Principal)' + codeTag);
      }
      refreshSlotBanner();
      slotSelect.addEventListener('change', () => {
        const nextSlot = slotSelect.value === 'cam2' ? 'cam2' : 'cam1';
        if (!params.get('code')) {
          const savedC = normalizeCamCode(localStorage.getItem('ima_cam_code_' + nextSlot) || '');
          const savedP = localStorage.getItem('ima_cam_pin_' + nextSlot) || '';
          if (savedC) codeInput.value = savedC;
          if (savedP) pinInput.value = savedP;
        }
        refreshSlotBanner();
      });
      codeInput.addEventListener('input', () => {
        const v = normalizeCamCode(codeInput.value);
        if (/^CAM2-|^C2-/.test(v)) slotSelect.value = 'cam2';
        else if (/^CAM1-|^C1-/.test(v)) slotSelect.value = 'cam1';
        refreshSlotBanner();
      });

      const sessionId = Math.random().toString(36).slice(2, 10);
      let currentSlot = initialSlot;
      let channelCode = '';
      let roomId = (params.get('room') || '').toUpperCase();
      let pin = '';
      let localStream = null;
      let captureQueue = Promise.resolve();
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
      let activeDualMode = 'dual-video';
      let activeVideoCodec = 'auto';
      let lastAppliedEncodingKey = '';
      let iceRecoveryTimer = null;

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

        const maxKbps = Math.round((preset.maxBitrate || 8000000) / 1000);
        const nextM = lines.findIndex((l, idx) => idx > mIdx && l.startsWith('m='));
        const endIdx = nextM === -1 ? lines.length : nextM;
        const bIdx = lines.findIndex((l, idx) => idx > mIdx && idx < endIdx && l.startsWith('b=AS:'));
        if (bIdx !== -1) {
          lines[bIdx] = 'b=AS:' + maxKbps;
        } else {
          const cIdx = lines.findIndex((l, idx) => idx > mIdx && idx < endIdx && l.startsWith('c='));
          lines.splice((cIdx !== -1 ? cIdx : mIdx) + 1, 0, 'b=AS:' + maxKbps);
        }

        const realVideoPts = [];
        const endScan = lines.findIndex((l, idx) => idx > mIdx && l.startsWith('m='));
        const limitScan = endScan === -1 ? lines.length : endScan;
        for (let i = mIdx + 1; i < limitScan; i++) {
          const m = lines[i].match(/^a=rtpmap:(\d+)\s+([A-Za-z0-9-]+)\/90000/);
          if (m && !/^rtx$/i.test(m[2])) realVideoPts.push(m[1]);
        }

        const ptsForFmtp = targetPts.length
          ? targetPts
          : (realVideoPts.length ? realVideoPts.slice(0, 4) : lines[mIdx].split(' ').slice(3, 5));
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
          previewCanvas.width = 512;
          previewCanvas.height = 288;
        }
        previewTimer = setInterval(() => {
          if (!previewDc || previewDc.readyState !== 'open') return;
          if (!localPreview || localPreview.readyState < 2) return;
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
            }, 'image/jpeg', 0.72);
          } catch (_err) {}
        }, 220);
      }

      async function applyRoleEncoding(force = false) {
        const preset = PRESETS[qualitySelect.value] || PRESETS['1080p'];
        const isStandbyDual = isDualActive && currentActiveSlot !== currentSlot;
        const isTurboStandby = isStandbyDual && activeDualMode === 'turbo-preview';
        const vTrack = localStream?.getVideoTracks?.()[0];
        const actualHeight = vTrack?.getSettings?.().height || preset.height;

        if (vTrack) {
          vTrack.enabled = !isTurboStandby;
          try { vTrack.contentHint = 'motion'; } catch (_err) {}
        }

        if (isTurboStandby) {
          startStandbyPreviewLoop();
          metricsBadge.textContent = 'Previa Turbo';
        } else if (isStandbyDual) {
          stopStandbyPreviewLoop();
          metricsBadge.textContent = actualHeight + 'p · 3M';
        } else {
          stopStandbyPreviewLoop();
          const mb = (preset.maxBitrate / 1e6).toFixed(1).replace('.0', '');
          metricsBadge.textContent = actualHeight + 'p · ' + mb + 'M';
        }

        const encodingKey = [
          currentSlot,
          currentActiveSlot,
          isDualActive ? '1' : '0',
          activeDualMode,
          qualitySelect.value,
          videoSender ? '1' : '0'
        ].join('|');

        if (!force && encodingKey === lastAppliedEncodingKey) return;
        lastAppliedEncodingKey = encodingKey;

        if (!videoSender || !videoSender.getParameters) return;
        try {
          const params = videoSender.getParameters();
          if (!params.encodings || !params.encodings.length) params.encodings = [{}];
          params.encodings[0].scaleResolutionDownBy = 1.0;
          if (isTurboStandby) {
            params.encodings[0].maxBitrate = 150000;
            params.encodings[0].maxFramerate = 5;
          } else if (isStandbyDual) {
            params.encodings[0].maxBitrate = Math.min(preset.maxBitrate, 3000000);
            params.encodings[0].maxFramerate = Math.min(preset.fps, 30);
          } else {
            params.encodings[0].maxBitrate = preset.maxBitrate;
            params.encodings[0].maxFramerate = preset.fps;
            try { params.encodings[0].networkPriority = 'high'; } catch (_err) {}
          }
          // Siempre mantener resolución real HD en lugar de degradarla a píxeles borrosos
          params.degradationPreference = 'maintain-resolution';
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

      function startCameraCapture() {
        captureQueue = captureQueue.then(async () => {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('La cámara requiere abrir el enlace seguro HTTPS');
          }
          const preset = PRESETS[qualitySelect.value] || PRESETS['1080p'];
          const oldVTrack = localStream?.getVideoTracks?.()[0];
          const oldATrack = localStream?.getAudioTracks?.()[0];
          const sameDevice = Boolean(oldVTrack && oldVTrack.readyState === 'live' && (!currentDeviceId || oldVTrack.getSettings?.().deviceId === currentDeviceId) && (oldVTrack.getSettings?.().facingMode ? oldVTrack.getSettings().facingMode === facingMode : true));
          const sameAudio = Boolean(oldATrack && oldATrack.readyState === 'live') === Boolean(micEnabled);

          if (sameDevice && sameAudio && oldVTrack.applyConstraints) {
            try {
              await oldVTrack.applyConstraints({
                width: { ideal: preset.width },
                height: { ideal: preset.height },
                frameRate: { ideal: preset.fps }
              });
              const s = oldVTrack.getSettings ? oldVTrack.getSettings() : {};
              if (s.height && s.height >= Math.round(preset.height * 0.85)) {
                try { oldVTrack.contentHint = 'motion'; } catch (_err) {}
                applyRoleEncoding(true);
                return;
              }
            } catch (_err) {}
          }

          if (localStream) {
            localStream.getTracks().forEach((t) => t.stop());
          }
          const baseTarget = currentDeviceId
            ? { deviceId: { exact: currentDeviceId } }
            : { facingMode: { ideal: facingMode } };
          const strictHD = {
            ...baseTarget,
            width: { min: Math.min(640, preset.width), ideal: preset.width },
            height: { min: Math.min(360, preset.height), ideal: preset.height },
            frameRate: { ideal: preset.fps }
          };
          const fallbackIdeal = {
            ...baseTarget,
            width: { ideal: preset.width },
            height: { ideal: preset.height },
            frameRate: { ideal: preset.fps }
          };
          const audioOpt = micEnabled ? { echoCancellation: false, noiseSuppression: true, autoGainControl: false } : false;

          try {
            localStream = await navigator.mediaDevices.getUserMedia({ video: strictHD, audio: audioOpt });
          } catch (_err) {
            localStream = await navigator.mediaDevices.getUserMedia({ video: fallbackIdeal, audio: audioOpt });
          }

          localPreview.srcObject = localStream;
          localPreview.muted = true;
          localPreview.onloadedmetadata = () => localPreview.play().catch(() => {});
          localPreview.play().catch(() => {});

          const vTrack = localStream.getVideoTracks()[0];
          if (vTrack) {
            currentDeviceId = vTrack.getSettings().deviceId || currentDeviceId;
            try { vTrack.contentHint = 'motion'; } catch (_err) {}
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
          applyRoleEncoding(true);
          await populateLenses();
        });
        return captureQueue;
      }

      function usesDedicatedCamChannel() {
        return /^CAM[12]-[A-Z0-9]{4,8}$/i.test(channelCode);
      }

      function publishCamSignal(payload) {
        if (!mqttConnected || !mqtt || !channelCode) return;
        try {
          const critical = ['cam-hello', 'cam-offer', 'cam-answer'].includes(payload?.type);
          const msg = new Paho.MQTT.Message(JSON.stringify({
            code: channelCode,
            roomId: roomId || channelCode,
            pin,
            slot: currentSlot,
            sessionId,
            ...payload
          }));
          msg.destinationName = usesDedicatedCamChannel()
            ? ('bible/cam/' + channelCode + '/from-phone')
            : ('bible/room/' + channelCode + '/cam-from-phone');
          msg.qos = critical ? 1 : 0;
          mqtt.send(msg);
        } catch (_err) {}
      }

      async function createAndSendOffer() {
        if (!localStream || isCreatingOffer) return;
        isCreatingOffer = true;
        if (iceRecoveryTimer) { clearTimeout(iceRecoveryTimer); iceRecoveryTimer = null; }
        try {
          if (previewDc) { try { previewDc.close(); } catch (_err) {} previewDc = null; }
          if (pc) { try { pc.close(); } catch (_err) {} pc = null; videoSender = null; }
          pendingIce = [];
          lastAppliedEncodingKey = '';
          pcCreatedAt = Date.now();

          pc = new RTCPeerConnection({
            iceServers: [
              { urls: 'stun:stun.l.google.com:19302' },
              { urls: 'stun:stun1.l.google.com:19302' },
              { urls: 'stun:stun2.l.google.com:19302' },
              { urls: 'stun:stun.cloudflare.com:3478' }
            ],
            iceCandidatePoolSize: 2
          });

          // Canal de datos rápido tipo UDP para vista previa ligera y tally instantáneo (< 5ms)
          previewDc = pc.createDataChannel('cam-preview', { ordered: false, maxRetransmits: 0 });
          previewDc.onopen = () => applyRoleEncoding(true);
          previewDc.onmessage = (ev) => {
            if (typeof ev.data === 'string') handleLaptopMessage(ev.data);
          };

          localStream.getTracks().forEach((track) => {
            const sender = pc.addTrack(track, localStream);
            if (track.kind === 'video') {
              videoSender = sender;
              setTimeout(() => { applyRoleEncoding(true); }, 120);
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
            const st = pc.iceConnectionState;
            if (st === 'connected' || st === 'completed') {
              if (iceRecoveryTimer) { clearTimeout(iceRecoveryTimer); iceRecoveryTimer = null; }
              setStatus('EN VIVO (' + channelCode + ')', 'live');
              applyRoleEncoding(true);
            } else if (st === 'disconnected' || st === 'failed') {
              setStatus('Reconectando Wi-Fi...', 'warn');
              if (!iceRecoveryTimer) {
                iceRecoveryTimer = setTimeout(() => {
                  iceRecoveryTimer = null;
                  if (pc && ['disconnected', 'failed'].includes(pc.iceConnectionState) && mqttConnected) {
                    createAndSendOffer();
                  }
                }, 2000);
              }
            }
          };

          const preset = PRESETS[qualitySelect.value] || PRESETS['1080p'];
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

        if (data.targetCode && channelCode && data.targetCode !== channelCode) {
          return;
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
          const preset = PRESETS[qualitySelect.value] || PRESETS['1080p'];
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
        const cid = 'ima-cam-' + channelCode + '-' + Math.random().toString(36).slice(2, 6);
        mqtt = new Paho.MQTT.Client(broker.host, broker.port, broker.path, cid);
        mqtt.onConnectionLost = () => {
          mqttConnected = false;
          setStatus('Reconectando ' + channelCode + '...', 'warn');
          setTimeout(connectMqtt, 1200);
        };
        mqtt.onMessageArrived = (msg) => handleLaptopMessage(msg.payloadString);
        mqtt.connect({
          useSSL: true,
          timeout: 4,
          cleanSession: true,
          onSuccess: () => {
            mqttConnected = true;
            setStatus('Buscando IMA (' + channelCode + ')', 'ok');
            const rxTopic = usesDedicatedCamChannel()
              ? ('bible/cam/' + channelCode + '/to-phone')
              : ('bible/room/' + channelCode + '/cam-to-phone');
            mqtt.subscribe(rxTopic, { qos: 0 });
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
            setTimeout(connectMqtt, 1200);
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
        channelCode = normalizeCamCode(codeInput.value);
        pin = pinInput.value.trim();
        currentSlot = /^CAM2-|^C2-/.test(channelCode) ? 'cam2' : (slotSelect.value === 'cam2' ? 'cam2' : 'cam1');
        if (!channelCode || !pin) {
          setupErr.textContent = 'Ingresa el Código de Cámara y PIN de IMA.';
          setupErr.style.display = 'block';
          return;
        }
        setupErr.style.display = 'none';
        localStorage.setItem('ima_cam_code', channelCode);
        localStorage.setItem('ima_cam_pin', pin);
        localStorage.setItem('ima_cam_code_' + currentSlot, channelCode);
        localStorage.setItem('ima_cam_pin_' + currentSlot, pin);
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
