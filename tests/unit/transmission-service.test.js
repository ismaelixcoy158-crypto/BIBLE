const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { TransmissionService, QUALITY_PRESETS } = require('../../src/main/services/transmission-service.js');
const { ProjectionService } = require('../../src/main/services/projection-service.js');

describe('TransmissionService — Módulo Reutilizable de Cámara Inalámbrica y TV', () => {
  const rootDir = path.join(__dirname, '../..');

  it('debe asignar código, PIN, canal y resolución independientes a Cámara 1 y Cámara 2', () => {
    const mockProjection = new ProjectionService();
    const mockRemote = {
      getStatus: () => ({ roomId: 'BIB-9090', pin: '4321', ip: '192.168.1.50' })
    };
    const svc = new TransmissionService({
      remoteService: mockRemote,
      projection: mockProjection,
      db: null
    });

    const qr1 = svc.getPhoneQrInfo('cam1');
    const qr2 = svc.getPhoneQrInfo('cam2');
    assert.equal(qr1.roomId, 'BIB-9090');
    assert.equal(qr1.pin, '4321');
    assert.equal(qr1.quality, '1080p');
    assert.ok(qr1.camCode.startsWith('CAM1-') && qr2.camCode.startsWith('CAM2-'));
    assert.notEqual(qr1.camCode, qr2.camCode);
    assert.notEqual(qr1.camPin, qr2.camPin);
    assert.ok(qr1.cameraUrl.startsWith('https://bible-remote-ixcoy.web.app/camara?'));
    assert.ok(qr1.cameraUrl.includes(`code=${qr1.camCode}`));
    assert.ok(qr1.cameraUrl.includes(`pin=${qr1.camPin}`));
    assert.ok(qr2.cameraUrl.includes(`code=${qr2.camCode}`));
    assert.ok(qr1.qrSvg.includes('<svg'), 'Debe reutilizar qrcode-generator para SVG');
    assert.equal(QUALITY_PRESETS['1080p60'].maxBitrateKbps, 10000);
    assert.equal(QUALITY_PRESETS['1080p'].maxBitrateKbps, 8000);
    assert.equal(QUALITY_PRESETS['720p'].maxBitrateKbps, 4500);
    assert.equal(QUALITY_PRESETS['480p'].maxBitrateKbps, 2500);

    // Resolución independiente por cámara
    svc.setConfig({ slotId: 'cam2', quality: '720p' });
    assert.equal(svc.getPhoneQrInfo('cam1').quality, '1080p');
    assert.equal(svc.getPhoneQrInfo('cam2').quality, '720p');

    // Regenerar solo el código de Cámara 2 sin tocar Cámara 1
    const rotatedCam2 = svc.regenerateCameraCode('cam2');
    assert.equal(svc.getPhoneQrInfo('cam1').camCode, qr1.camCode);
    assert.notEqual(rotatedCam2.camCode, qr2.camCode);

    // Simular arranque real (constructor antes de dbManager.init()): luego al llegar DB debe cargar lo persistido
    const store = new Map([
      ['transmission_cam1_code', 'CAM1-7777'],
      ['transmission_cam1_pin', '7701'],
      ['transmission_cam1_quality', '1080p60'],
      ['transmission_cam2_code', 'CAM2-8888'],
      ['transmission_cam2_pin', '8802'],
      ['transmission_cam2_quality', '720p']
    ]);
    let fakeDb = null;
    const delayedSvc = new TransmissionService({
      remoteService: mockRemote,
      projection: mockProjection,
      db: undefined
    });
    // Sobrescribir _resolveDb tras instanciación (como cuando main.js ejecuta dbManager.init() después de require)
    fakeDb = {
      prepare: (sql) => ({
        get: (k) => (sql.includes('SELECT') && store.has(k) ? { value: store.get(k) } : undefined),
        run: (k, v) => store.set(k, v)
      })
    };
    delayedSvc._resolveDb = () => fakeDb;
    const loaded1 = delayedSvc.getPhoneQrInfo('cam1');
    const loaded2 = delayedSvc.getPhoneQrInfo('cam2');
    assert.equal(loaded1.camCode, 'CAM1-7777');
    assert.equal(loaded1.camPin, '7701');
    assert.equal(loaded1.quality, '1080p60');
    assert.equal(loaded2.camCode, 'CAM2-8888');
    assert.equal(loaded2.camPin, '8802');
    assert.equal(loaded2.quality, '720p');
  });

  it('debe sincronizar el estado Cámara → TV en ProjectionService sin afectar modos inválidos', () => {
    const mockProjection = new ProjectionService();
    const emitted = [];
    const svc = new TransmissionService({
      remoteService: { getStatus: () => ({ roomId: 'BIB-1111', pin: '0000' }) },
      projection: mockProjection,
      db: null,
      windowProvider: () => ({
        operatorWindow: {
          isDestroyed: () => false,
          webContents: { send: (_ch, data) => emitted.push(data) }
        }
      })
    });

    const s1 = svc.setCameraToTv(true, { cameraTvLayout: 'camera-only', tvVideoFit: 'contain', mirrorCamera: true });
    assert.equal(s1.cameraToTv, true);
    assert.equal(mockProjection.getState().cameraFeed.enabled, true);
    assert.equal(mockProjection.getState().cameraFeed.layout, 'camera-only');
    assert.equal(mockProjection.getState().cameraFeed.fit, 'contain');
    assert.equal(mockProjection.getState().cameraFeed.mirror, true);
    assert.equal(emitted.length, 1);

    // Ignorar valores inválidos preservando los válidos
    const s2 = svc.setConfig({ quality: 'invalid', routeMode: 'invalid', tvVideoFit: 'cover' });
    assert.equal(s2.quality, '1080p');
    assert.equal(s2.routeMode, 'church-and-stream');
    assert.equal(s2.tvVideoFit, 'cover');

    const tel = svc.updatePhoneTelemetry({
      connected: true,
      deviceLabel: 'Pixel Trasera',
      width: 1920,
      height: 1080,
      fps: 30,
      bitrateKbps: 7850,
      latencyMs: 14,
      battery: 88
    });
    assert.equal(tel.phoneStatus.connected, true);
    assert.equal(tel.phoneStatus.width, 1920);
    assert.equal(tel.phoneStatus.battery, 88);
  });

  it('tuneSdpVideo y preferH264Codec deben preservar alta resolución sin contaminar rtx', async () => {
    const { preferH264Codec, tuneSdpVideo } = await import('../../src/renderer/shared/js/transmission-engine.js');
    const sampleSdp = [
      'v=0',
      'm=audio 9 UDP/TLS/RTP/SAVPF 111',
      'm=video 9 UDP/TLS/RTP/SAVPF 96 97 102 103',
      'a=rtpmap:96 VP8/90000',
      'a=rtpmap:97 rtx/90000',
      'a=rtpmap:102 H264/90000',
      'a=rtpmap:103 H264/90000'
    ].join('\r\n');

    const updated = preferH264Codec(sampleSdp);
    assert.ok(updated.includes('m=video 9 UDP/TLS/RTP/SAVPF 102 103 96 97'));
    assert.ok(updated.includes('b=AS:5000') && updated.includes('x-google-start-bitrate=2800'));

    const tunedAuto = tuneSdpVideo(sampleSdp, { codec: 'auto', minBitrateKbps: 3500, startBitrateKbps: 5500, maxBitrateKbps: 8000 });
    assert.ok(tunedAuto.includes('b=AS:8000') && tunedAuto.includes('x-google-min-bitrate=3500'));
    assert.ok(tunedAuto.includes('a=fmtp:96 x-google-min-bitrate=3500'));
    assert.ok(!tunedAuto.includes('a=fmtp:97 x-google-min-bitrate='), 'No debe inyectar bitrate en payloads RTX');
  });

  it('debe integrar CloudRemoteRelay por código aislado, IPC, Preload, Proyección anti-eco y web /camara', () => {
    const relay = fs.readFileSync(path.join(rootDir, 'src/renderer/shared/js/cloud-remote-relay.js'), 'utf8');
    const ipc = fs.readFileSync(path.join(rootDir, 'src/main/ipc/register-ipc-handlers.js'), 'utf8');
    const preload = fs.readFileSync(path.join(rootDir, 'src/preload/preload.js'), 'utf8');
    const projHtml = fs.readFileSync(path.join(rootDir, 'src/renderer/projection/projection.html'), 'utf8');
    const projJs = fs.readFileSync(path.join(rootDir, 'src/renderer/projection/js/projection.js'), 'utf8');
    const shellHtml = fs.readFileSync(path.join(rootDir, 'src/renderer/shared/shell.html'), 'utf8');
    const camHtml = fs.readFileSync(path.join(rootDir, 'docs/camara.html'), 'utf8');
    const firebaseCfg = fs.readFileSync(path.join(rootDir, 'firebase.json'), 'utf8');

    assert.ok(relay.includes('bible/cam/') && relay.includes('cam-from-phone') && relay.includes('cam-to-phone'));
    assert.ok(ipc.includes("'transmissions'") && ipc.includes("transmission:regenerate-code") && ipc.includes("ipcMain.handle('transmission:tv-signal'"));
    assert.ok(preload.includes('transmission:') && preload.includes('regenerateCode') && preload.includes('sendTvSignal'));
    assert.ok(projHtml.includes('id="cameraTvLayer"') && projHtml.includes('muted'));
    assert.ok(projJs.includes('cameraTvLayer.muted = true') && projJs.includes('cameraTvLayer.volume = 0'));
    assert.ok(shellHtml.includes('data-module="transmissions"') && shellHtml.includes('id="btnQuickCameraToTv"'));
    assert.ok(camHtml.includes("degradationPreference = 'maintain-resolution'") && camHtml.includes('wakeLock') && camHtml.includes('focusMode'));
    assert.ok(camHtml.includes('scaleResolutionDownBy = 1.0') && camHtml.includes('usesDedicatedCamChannel') && camHtml.includes('lastAppliedEncodingKey'));
    assert.ok(camHtml.includes('sessionId') && camHtml.includes('isCreatingOffer'), 'Debe prevenir bucles glare al negociar WebRTC');
    assert.ok(firebaseCfg.includes('"/camara"') && firebaseCfg.includes('"/camara.html"'));
  });

  it('debe soportar 2 cámaras simultáneas (cam1 y cam2) con códigos independientes, Tally, replaceTrack y rotación', () => {
    const mockProjection = new ProjectionService();
    const svc = new TransmissionService({
      remoteService: { getStatus: () => ({ roomId: 'BIB-5555', pin: '2026' }) },
      projection: mockProjection,
      db: null
    });

    const qr1 = svc.getPhoneQrInfo('cam1');
    const qr2 = svc.getPhoneQrInfo('cam2');
    assert.ok(qr1.cameraUrl.includes('slot=cam1') && qr1.cameraUrl.includes(`code=${qr1.camCode}`));
    assert.ok(qr2.cameraUrl.includes('slot=cam2') && qr2.cameraUrl.includes(`code=${qr2.camCode}`));

    svc.updatePhoneTelemetry({ slot: 'cam1', connected: true, width: 1920, height: 1080, fps: 30 });
    svc.updatePhoneTelemetry({ slot: 'cam2', connected: true, width: 1920, height: 1080, fps: 60, battery: 74 });

    const beforeSwitch = svc.getState();
    assert.equal(beforeSwitch.activeSlot, 'cam1');
    assert.equal(beforeSwitch.dualActive, true);
    assert.equal(beforeSwitch.slots.cam1.connected, true);
    assert.equal(beforeSwitch.slots.cam2.battery, 74);

    const switched = svc.setActiveSlot('cam2');
    assert.equal(switched.activeSlot, 'cam2');
    assert.equal(switched.phoneStatus.fps, 60);

    const rot = svc.setConfig({ autoRotate: { enabled: true, intervalSec: 15 } });
    assert.equal(rot.autoRotate.enabled, true);
    assert.equal(rot.autoRotate.intervalSec, 15);

    const engineSrc = fs.readFileSync(path.join(rootDir, 'src/renderer/shared/js/transmission-engine.js'), 'utf8');
    const transHtml = fs.readFileSync(path.join(rootDir, 'src/renderer/modules/transmissions/transmissions.html'), 'utf8');
    const camHtml = fs.readFileSync(path.join(rootDir, 'docs/camara.html'), 'utf8');

    assert.ok(engineSrc.includes('replaceTrack(') && engineSrc.includes('broadcastTally'));
    assert.ok(engineSrc.includes('_slotCredentials') && engineSrc.includes('_resolveSignalSlot'), 'Debe aislar credenciales y tópicos MQTT por cámara');
    assert.ok(engineSrc.includes('_slotPendingIce') && engineSrc.includes('phoneDataChannels'), 'Debe encolar ICE y mantener compatibilidad DataChannel');
    assert.ok(engineSrc.includes('_slotStallCount') && engineSrc.includes('runDiagnostics()'), 'Debe detectar congelamiento de frames y exponer diagnóstico verificable');
    assert.ok(engineSrc.indexOf("if (signal.type === 'tv-need-offer')") < engineSrc.indexOf('if (!this._tvPc) return;'), 'Debe atender tv-need-offer aunque _tvPc sea null');
    assert.ok(transHtml.includes('id="previewSlotCam1"') && transHtml.includes('id="btnRegenCamCode"') && transHtml.includes('id="btnRunTransDiag"'));
    assert.ok(transHtml.includes('id="transRelayBadge"') && transHtml.includes('id="transDiagPanel"'));
    assert.ok(camHtml.includes('cam-tally') && camHtml.includes('pendingIce') && camHtml.includes('previewDc'));
    assert.ok(camHtml.includes('iceRecoveryTimer') && fs.existsSync(path.join(rootDir, 'scripts/verify-transmissions.js')));
  });
});

