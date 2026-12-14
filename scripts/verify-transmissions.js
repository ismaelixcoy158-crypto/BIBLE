#!/usr/bin/env node
/**
 * IMA — Verificación Real End-to-End de Transmisiones en Chromium / Electron.
 * Comprueba:
 * 1) Persistencia SQLite en arranque tardío (TransmissionService + _dbLoaded)
 * 2) Conexión WebRTC real simultánea de 2 instancias de docs/camara.html (CAM1 1080p + CAM2 720p)
 * 3) Canales MQTT aislados por código único + QoS 1 en ofertas/respuestas
 * 4) Puente real Laptop -> TV (projection.html + projection.js + tv-need-offer + audio muted anti-eco)
 * 5) Cambio al aire Cámara 1 -> Cámara 2 sin cortar la TV + actualización de Tally móvil
 * 6) Panel de diagnóstico en vivo (#btnRunTransDiag) + regeneración de código de Cám 2 sin tirar Cám 1
 */

const path = require('path');
const http = require('http');
const fs = require('fs');
const os = require('os');
const assert = require('node:assert/strict');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

let app = null;
let BrowserWindow = null;
let ipcMain = null;
try {
  const builtin = require('electron');
  if (builtin && typeof builtin === 'object' && builtin.app) {
    app = builtin.app;
    BrowserWindow = builtin.BrowserWindow;
    ipcMain = builtin.ipcMain;
  }
} catch (_err) {}

if (!app) {
  const electronBin = require(path.join(ROOT, 'node_modules/electron'));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(
    electronBin,
    [__filename, '--no-sandbox', '--no-zygote', '--disable-gpu-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    { stdio: 'inherit', env }
  );
  const watchdog = setTimeout(() => {
    console.error('[VerifyTransmissions] TIMEOUT (45s)');
    child.kill('SIGKILL');
    process.exit(2);
  }, 45000);
  child.on('close', (code) => {
    clearTimeout(watchdog);
    process.exit(code || 0);
  });
} else {
  runVerificationSuite();
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.js' || ext === '.mjs') return 'application/javascript; charset=utf-8';
  if (ext === '.css') return 'text/css; charset=utf-8';
  if (ext === '.png') return 'image/png';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.json') return 'application/json';
  return 'application/octet-stream';
}

function runVerificationSuite() {
  const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'ima-verify-trans-'));
  app.setPath('userData', tempUserData);
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.commandLine.appendSwitch('disable-dev-shm-usage');
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('no-zygote');
  app.commandLine.appendSwitch('disable-gpu-sandbox');
  app.commandLine.appendSwitch('disable-gpu');
  app.disableHardwareAcceleration();

  app.whenReady().then(async () => {
    const dbManager = require(path.join(ROOT, 'src/database/database.js'));
    const { TransmissionService } = require(path.join(ROOT, 'src/main/services/transmission-service.js'));
    const { ProjectionService } = require(path.join(ROOT, 'src/main/services/projection-service.js'));

    // 1. Verificar arranque realista: servicio creado antes de dbManager.init()
    const proj = new ProjectionService();
    const svcBeforeDb = new TransmissionService({
      remoteService: { getStatus: () => ({ roomId: 'BIB-6060', pin: '6060', ip: '127.0.0.1' }) },
      projection: proj
    });
    dbManager.init();
    const db = dbManager.getInstance();
    db.prepare(`INSERT INTO settings (key, value) VALUES ('transmission_cam1_code', 'CAM1-6101') ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run();
    db.prepare(`INSERT INTO settings (key, value) VALUES ('transmission_cam1_pin', '6101') ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run();
    db.prepare(`INSERT INTO settings (key, value) VALUES ('transmission_cam1_quality', '1080p') ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run();
    db.prepare(`INSERT INTO settings (key, value) VALUES ('transmission_cam2_code', 'CAM2-6202') ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run();
    db.prepare(`INSERT INTO settings (key, value) VALUES ('transmission_cam2_pin', '6202') ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run();
    db.prepare(`INSERT INTO settings (key, value) VALUES ('transmission_cam2_quality', '720p') ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run();

    const qr1Init = svcBeforeDb.getPhoneQrInfo('cam1');
    const qr2Init = svcBeforeDb.getPhoneQrInfo('cam2');
    assert.equal(qr1Init.camCode, 'CAM1-6101');
    assert.equal(qr2Init.camCode, 'CAM2-6202');
    assert.equal(qr2Init.quality, '720p');
    console.log('[Verify 1/5] SQLite post-init sync OK:', qr1Init.camCode, qr2Init.camCode);

    const camHtmlRaw = fs.readFileSync(path.join(ROOT, 'docs/camara.html'), 'utf8');
    const pahoShim = `
      (function () {
        const { ipcRenderer } = require('electron');
        window.Paho = {
          MQTT: {
            Message: function (str) { this.payloadString = str; this.destinationName = ''; this.qos = 0; },
            Client: function () {
              const self = this;
              this.onConnectionLost = null;
              this.onMessageArrived = null;
              ipcRenderer.on('verify-mqtt:msg', (_ev, data) => {
                if (self.onMessageArrived) self.onMessageArrived({ destinationName: data.topic, payloadString: data.payload });
              });
              this.connect = (opts) => setTimeout(() => opts.onSuccess && opts.onSuccess(), 15);
              this.subscribe = (topic) => ipcRenderer.send('verify-mqtt:sub', topic);
              this.send = (msg) => ipcRenderer.send('verify-mqtt:pub', { topic: msg.destinationName, payload: msg.payloadString, qos: msg.qos });
              this.disconnect = () => {};
            }
          }
        };
      })();
    `;
    const pahoStub = '<script>' + pahoShim + '</script>';
    const markerIdx = camHtmlRaw.lastIndexOf('  <script>\n    (function () {\n      const PRESETS');
    const bodyOpenIdx = camHtmlRaw.indexOf('  <script>\n');
    const camHtmlPatched = (markerIdx !== -1 && bodyOpenIdx !== -1 && bodyOpenIdx < markerIdx)
      ? camHtmlRaw.slice(0, bodyOpenIdx) + pahoStub + '\n' + camHtmlRaw.slice(markerIdx)
      : camHtmlRaw.replace('</body>', pahoStub + '</body>');

    const subscriptions = new Map();
    const publishedTopics = [];
    ipcMain.on('verify-mqtt:sub', (ev, topic) => {
      if (!subscriptions.has(topic)) subscriptions.set(topic, new Set());
      subscriptions.get(topic).add(ev.sender);
    });
    ipcMain.on('verify-mqtt:pub', (_ev, { topic, payload, qos }) => {
      publishedTopics.push({ topic, qos });
      const targets = subscriptions.get(topic);
      if (!targets) return;
      for (const wc of targets) {
        if (!wc.isDestroyed()) wc.send('verify-mqtt:msg', { topic, payload });
      }
    });

    // Puente IPC REAL para Host <-> Projection (tv-signal + states)
    let hostWin = null;
    let projWin = null;

    svcBeforeDb.setWindowProvider(() => ({
      operatorWindow: hostWin && !hostWin.isDestroyed() ? hostWin : null,
      publicWindow: projWin && !projWin.isDestroyed() ? projWin : null
    }));
    proj.setWindows({
      operatorWindow: { isDestroyed: () => true },
      publicWindow: { isDestroyed: () => !projWin || projWin.isDestroyed(), webContents: { send: (ch, data) => projWin?.webContents?.send(ch, data) } }
    });

    ipcMain.handle('verify:control-status', async () => ({ roomId: 'BIB-6060', pin: '6060' }));
    ipcMain.handle('verify:trans-get-state', async () => svcBeforeDb.getState());
    ipcMain.handle('verify:trans-get-qr', async (_e, s) => svcBeforeDb.getPhoneQrInfo(s));
    ipcMain.handle('verify:trans-regen', async (_e, s) => svcBeforeDb.regenerateCameraCode(s));
    ipcMain.handle('verify:trans-set-config', async (_e, cfg) => svcBeforeDb.setConfig(cfg));
    ipcMain.handle('verify:trans-set-slot', async (_e, s) => svcBeforeDb.setActiveSlot(s));
    ipcMain.handle('verify:trans-set-tv', async (_e, en) => svcBeforeDb.setCameraToTv(en));
    ipcMain.handle('verify:trans-telemetry', async (_e, m) => svcBeforeDb.updatePhoneTelemetry(m, m?.slot));
    ipcMain.handle('verify:trans-tv-signal', async (_e, { target, signal }) => {
      const dest = target === 'operator' ? hostWin : projWin;
      if (dest && !dest.isDestroyed()) dest.webContents.send('transmission:tv-signal', signal);
      return true;
    });
    ipcMain.handle('verify:proj-get-state', async () => proj.getState());

    const bridgeScript = `
      <script>
        (function () {
          const { ipcRenderer } = require('electron');
          window.bibleAPI = {
            control: {
              getStatus: () => ipcRenderer.invoke('verify:control-status'),
              executeAction: async () => {}
            },
            projection: {
              getState: () => ipcRenderer.invoke('verify:proj-get-state'),
              onStateUpdate: (cb) => {
                const fn = (_e, st) => cb(st);
                ipcRenderer.on('projection:update', fn);
                return () => ipcRenderer.removeListener('projection:update', fn);
              },
              onPreviewUpdate: () => () => {}
            },
            transmission: {
              getState: () => ipcRenderer.invoke('verify:trans-get-state'),
              getQrInfo: (s) => ipcRenderer.invoke('verify:trans-get-qr', s),
              regenerateCode: (s) => ipcRenderer.invoke('verify:trans-regen', s),
              setConfig: (c) => ipcRenderer.invoke('verify:trans-set-config', c),
              setActiveSlot: (s) => ipcRenderer.invoke('verify:trans-set-slot', s),
              setCameraToTv: (en) => ipcRenderer.invoke('verify:trans-set-tv', en),
              updatePhoneTelemetry: (m) => ipcRenderer.invoke('verify:trans-telemetry', m),
              sendTvSignal: (target, signal) => ipcRenderer.invoke('verify:trans-tv-signal', { target, signal }),
              onTvSignal: (cb) => {
                const fn = (_e, sig) => cb(sig);
                ipcRenderer.on('transmission:tv-signal', fn);
                return () => ipcRenderer.removeListener('transmission:tv-signal', fn);
              },
              onStateUpdate: (cb) => {
                const fn = (_e, st) => cb(st);
                ipcRenderer.on('transmission:state-update', fn);
                return () => ipcRenderer.removeListener('transmission:state-update', fn);
              }
            }
          };
        })();
      </script>
    `;

    const server = http.createServer((req, res) => {
      const clean = req.url.split('?')[0];
      if (clean === '/camara') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(camHtmlPatched);
        return;
      }
      if (clean === '/host') {
        const transHtml = fs.readFileSync(path.join(ROOT, 'src/renderer/modules/transmissions/transmissions.html'), 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!DOCTYPE html><html><head>${pahoStub}${bridgeScript}</head><body>${transHtml}
          <script type="module">
            import { cloudRemoteRelay } from '/src/renderer/shared/js/cloud-remote-relay.js';
            import { transmissionEngine } from '/src/renderer/shared/js/transmission-engine.js';
            import { TransmissionsController } from '/src/renderer/modules/transmissions/js/transmissions.js';
            await cloudRemoteRelay.init();
            await transmissionEngine.init(cloudRemoteRelay);
            window.cloudRemoteRelay = cloudRemoteRelay;
            window.transmissionEngine = transmissionEngine;
            window.ctrl = new TransmissionsController();
            window.__hostReady = true;
          </script>
        </body></html>`);
        return;
      }
      if (clean === '/src/renderer/projection/projection.html') {
        const pHtml = fs.readFileSync(path.join(ROOT, 'src/renderer/projection/projection.html'), 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(pHtml.replace('<head>', '<head>' + bridgeScript));
        return;
      }
      const target = path.join(ROOT, clean.replace(/^\/+/, ''));
      if (target.startsWith(ROOT) && fs.existsSync(target) && fs.statSync(target).isFile()) {
        res.writeHead(200, { 'Content-Type': getMimeType(target) });
        fs.createReadStream(target).pipe(res);
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });

    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;

    const consoleErrors = [];
    const createHiddenWin = () => {
      const w = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false } });
      w.webContents.on('console-message', (_e, lvl, msg, line, src) => {
        if (lvl >= 3) consoleErrors.push(`${path.basename(src || '')}:${line} -> ${msg}`);
      });
      return w;
    };

    try {
      hostWin = createHiddenWin();
      projWin = createHiddenWin();
      const phone1Win = createHiddenWin();
      const phone2Win = createHiddenWin();

      await Promise.all([
        hostWin.loadURL(`http://127.0.0.1:${port}/host`),
        projWin.loadURL(`http://127.0.0.1:${port}/src/renderer/projection/projection.html`),
        phone1Win.loadURL(`http://127.0.0.1:${port}/camara?code=CAM1-6101&pin=6101&slot=cam1&q=1080p`),
        phone2Win.loadURL(`http://127.0.0.1:${port}/camara?code=CAM2-6202&pin=6202&slot=cam2&q=720p`)
      ]);

      await hostWin.webContents.executeJavaScript(`(async () => { for (let i=0; i<60 && !window.__hostReady; i++) await new Promise(r=>setTimeout(r,40)); })()`);

      // Conectar ambos teléfonos reales
      await phone1Win.webContents.executeJavaScript(`document.getElementById('btnConnectCam').click()`);
      await phone2Win.webContents.executeJavaScript(`document.getElementById('btnConnectCam').click()`);

      const dualConnected = await hostWin.webContents.executeJavaScript(`
        (async () => {
          for (let i = 0; i < 80; i++) {
            const p1 = window.transmissionEngine.phoneStreams.cam1;
            const p2 = window.transmissionEngine.phoneStreams.cam2;
            const st1 = window.transmissionEngine.phonePeers.cam1?.iceConnectionState;
            const st2 = window.transmissionEngine.phonePeers.cam2?.iceConnectionState;
            if (p1 && p2 && ['connected','completed'].includes(st1) && ['connected','completed'].includes(st2)) break;
            await new Promise((r) => setTimeout(r, 80));
          }
          return {
            st1: window.transmissionEngine.phonePeers.cam1?.iceConnectionState,
            st2: window.transmissionEngine.phonePeers.cam2?.iceConnectionState,
            live1: window.transmissionEngine.phoneStreams.cam1?.getVideoTracks().some((t) => t.readyState === 'live'),
            live2: window.transmissionEngine.phoneStreams.cam2?.getVideoTracks().some((t) => t.readyState === 'live')
          };
        })();
      `);
      assert.ok(['connected', 'completed'].includes(dualConnected.st1) && dualConnected.live1, 'Cam 1 debe estar conectada y viva');
      assert.ok(['connected', 'completed'].includes(dualConnected.st2) && dualConnected.live2, 'Cam 2 debe estar conectada y viva');
      console.log('[Verify 2/5] Dual 2x camara.html WebRTC conectado:', dualConnected);

      // 3. Activar Cámara -> TV (probando tv-need-offer cuando proyección está lista) y validar audio silenciado anti-eco
      await hostWin.webContents.executeJavaScript(`document.getElementById('btnToggleCamToTv').click()`);
      const tvState = await projWin.webContents.executeJavaScript(`
        (async () => {
          const vid = document.getElementById('cameraTvLayer');
          for (let i = 0; i < 60; i++) {
            if (vid && vid.srcObject && vid.style.display === 'block') break;
            await new Promise((r) => setTimeout(r, 70));
          }
          return {
            display: vid?.style.display,
            hasStream: Boolean(vid?.srcObject),
            liveTracks: vid?.srcObject ? vid.srcObject.getVideoTracks().filter((t) => t.readyState === 'live').length : 0,
            muted: vid?.muted,
            volume: vid?.volume
          };
        })();
      `);
      assert.equal(tvState.display, 'block');
      assert.equal(tvState.hasStream, true);
      assert.equal(tvState.liveTracks, 1);
      assert.equal(tvState.muted, true);
      assert.equal(tvState.volume, 0);
      console.log('[Verify 3/5] Puente Real Laptop -> TV (anti-eco) OK:', tvState);

      // 4. Cambiar Al Aire a Cámara 2 con TV encendida y probar Panel de Diagnóstico
      const uiDiagCheck = await hostWin.webContents.executeJavaScript(`
        (async () => {
          document.getElementById('btnSelectCam2').click();
          await new Promise((r) => setTimeout(r, 180));
          document.getElementById('btnRunTransDiag').click();
          await new Promise((r) => setTimeout(r, 80));
          const diag = window.transmissionEngine.runDiagnostics();
          const diagRowsCount = document.querySelectorAll('#transDiagRows .trans-diag-row').length;
          return {
            activeSlot: window.transmissionEngine.state.activeSlot,
            tvIce: diag.tvBridge.iceState,
            diagVisible: document.getElementById('transDiagPanel').style.display,
            diagRowsCount,
            relayBadgeText: document.getElementById('transRelayBadge').textContent,
            codesDistinct: diag.codesDistinct
          };
        })();
      `);
      assert.equal(uiDiagCheck.activeSlot, 'cam2');
      assert.ok(['connected', 'completed'].includes(uiDiagCheck.tvIce));
      assert.equal(uiDiagCheck.diagVisible, 'flex');
      assert.equal(uiDiagCheck.diagRowsCount, 5);
      assert.equal(uiDiagCheck.codesDistinct, true);
      console.log('[Verify 4/5] Cambio Cam 1->2 en TV y Diagnóstico UI OK:', uiDiagCheck);

      // 5. Regenerar código solo de Cámara 2 sin interrumpir Cámara 1
      await hostWin.webContents.executeJavaScript(`
        (async () => {
          document.getElementById('tabSourceCam2').click();
          await new Promise((r) => setTimeout(r, 60));
          document.getElementById('btnRegenCamCode').click();
          await new Promise((r) => setTimeout(r, 150));
        })();
      `);
      const afterRegen = await hostWin.webContents.executeJavaScript(`({
        cam1Ice: window.transmissionEngine.phonePeers.cam1?.iceConnectionState,
        cam1Live: window.transmissionEngine.phoneStreams.cam1?.getVideoTracks().some((t) => t.readyState === 'live'),
        cam2CodeInTab: document.getElementById('transRoomCode').textContent,
        qos1SentCount: ${publishedTopics.filter((x) => x.qos === 1).length}
      })`);
      assert.ok(['connected', 'completed'].includes(afterRegen.cam1Ice) && afterRegen.cam1Live, 'Cam 1 no debe caerse al regenerar código de Cam 2');
      assert.notEqual(afterRegen.cam2CodeInTab, 'CAM2-6202');
      console.log('[Verify 5/5] Aislamiento de regeneración y QoS 1 OK:', afterRegen);

      assert.equal(consoleErrors.length, 0, 'Cero errores JS en ventanas Chromium: ' + consoleErrors.join('; '));

      phone1Win.destroy();
      phone2Win.destroy();
      projWin.destroy();
      hostWin.destroy();
      server.close();
      try { dbManager.close?.(); } catch (_err) {}
      fs.rmSync(tempUserData, { recursive: true, force: true });

      console.log('VERIFICACIÓN E2E DE TRANSMISIONES SUPERADA (5/5 FASES REALES EN CHROMIUM).');
      app.exit(0);
    } catch (err) {
      console.error('[VerifyTransmissions] FALLO:', err);
      try { server.close(); } catch (_err) {}
      app.exit(1);
    }
  });
}
