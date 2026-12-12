const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { TransmissionService, QUALITY_PRESETS } = require('../../src/main/services/transmission-service.js');
const { ProjectionService } = require('../../src/main/services/projection-service.js');

describe('TransmissionService — Módulo Reutilizable de Cámara Inalámbrica y TV', () => {
  const rootDir = path.join(__dirname, '../..');

  it('debe reutilizar Room/PIN y QRCode para generar enlace seguro HTTPS de cámara móvil', () => {
    const mockProjection = new ProjectionService();
    const mockRemote = {
      getStatus: () => ({ roomId: 'BIB-9090', pin: '4321', ip: '192.168.1.50' })
    };
    const svc = new TransmissionService({
      remoteService: mockRemote,
      projection: mockProjection
    });

    const qrInfo = svc.getPhoneQrInfo();
    assert.equal(qrInfo.roomId, 'BIB-9090');
    assert.equal(qrInfo.pin, '4321');
    assert.equal(qrInfo.quality, '720p');
    assert.ok(qrInfo.cameraUrl.startsWith('https://bible-remote-ixcoy.web.app/camara?'));
    assert.ok(qrInfo.cameraUrl.includes('room=BIB-9090'));
    assert.ok(qrInfo.cameraUrl.includes('pin=4321'));
    assert.ok(qrInfo.qrSvg.includes('<svg'), 'Debe reutilizar qrcode-generator para SVG');
    assert.equal(QUALITY_PRESETS['1080p60'].maxBitrateKbps, 6000);
    assert.equal(QUALITY_PRESETS['1080p'].maxBitrateKbps, 5000);
    assert.equal(QUALITY_PRESETS['720p'].maxBitrateKbps, 3500);
    assert.equal(QUALITY_PRESETS['480p'].maxBitrateKbps, 2000);
  });

  it('debe sincronizar el estado Cámara → TV en ProjectionService sin afectar modos inválidos', () => {
    const mockProjection = new ProjectionService();
    const emitted = [];
    const svc = new TransmissionService({
      remoteService: { getStatus: () => ({ roomId: 'BIB-1111', pin: '0000' }) },
      projection: mockProjection,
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
    assert.equal(s2.quality, '720p');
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

  it('preferH264Codec debe priorizar códecs H.264 en SDP para máxima fluidez móvil', async () => {
    const { preferH264Codec } = await import('../../src/renderer/shared/js/transmission-engine.js');
    const sampleSdp = [
      'v=0',
      'm=audio 9 UDP/TLS/RTP/SAVPF 111',
      'm=video 9 UDP/TLS/RTP/SAVPF 96 98 102 103',
      'a=rtpmap:96 VP8/90000',
      'a=rtpmap:98 VP9/90000',
      'a=rtpmap:102 H264/90000',
      'a=rtpmap:103 H264/90000'
    ].join('\r\n');

    const updated = preferH264Codec(sampleSdp);
    assert.ok(updated.includes('m=video 9 UDP/TLS/RTP/SAVPF 102 103 96 98'));
    assert.ok(updated.includes('b=AS:5000') && updated.includes('x-google-start-bitrate=2800'));

    const { tuneSdpVideo } = await import('../../src/renderer/shared/js/transmission-engine.js');
    const tunedVp8 = tuneSdpVideo(sampleSdp, { codec: 'vp8', minBitrateKbps: 1400, startBitrateKbps: 2600, maxBitrateKbps: 3500 });
    assert.ok(tunedVp8.includes('m=video 9 UDP/TLS/RTP/SAVPF 96 '));
    assert.ok(tunedVp8.includes('b=AS:3500') && tunedVp8.includes('x-google-min-bitrate=1400'));
  });

  it('debe integrar CloudRemoteRelay, IPC, Preload, Proyección anti-eco y web /camara', () => {
    const relay = fs.readFileSync(path.join(rootDir, 'src/renderer/shared/js/cloud-remote-relay.js'), 'utf8');
    const ipc = fs.readFileSync(path.join(rootDir, 'src/main/ipc/register-ipc-handlers.js'), 'utf8');
    const preload = fs.readFileSync(path.join(rootDir, 'src/preload/preload.js'), 'utf8');
    const projHtml = fs.readFileSync(path.join(rootDir, 'src/renderer/projection/projection.html'), 'utf8');
    const projJs = fs.readFileSync(path.join(rootDir, 'src/renderer/projection/js/projection.js'), 'utf8');
    const shellHtml = fs.readFileSync(path.join(rootDir, 'src/renderer/shared/shell.html'), 'utf8');
    const camHtml = fs.readFileSync(path.join(rootDir, 'docs/camara.html'), 'utf8');
    const firebaseCfg = fs.readFileSync(path.join(rootDir, 'firebase.json'), 'utf8');

    assert.ok(relay.includes('cam-from-phone') && relay.includes('cam-to-phone'));
    assert.ok(ipc.includes("'transmissions'") && ipc.includes("ipcMain.handle('transmission:tv-signal'"));
    assert.ok(preload.includes('transmission:') && preload.includes('sendTvSignal'));
    assert.ok(projHtml.includes('id="cameraTvLayer"') && projHtml.includes('muted'));
    assert.ok(projJs.includes('cameraTvLayer.muted = true') && projJs.includes('cameraTvLayer.volume = 0'));
    assert.ok(shellHtml.includes('data-module="transmissions"') && shellHtml.includes('id="btnQuickCameraToTv"'));
    assert.ok(camHtml.includes("degradationPreference = 'balanced'") && camHtml.includes('wakeLock') && camHtml.includes('focusMode'));
    assert.ok(camHtml.includes('scaleResolutionDownBy = 1.0') && camHtml.includes('startStandbyPreviewLoop'));
    assert.ok(camHtml.includes('sessionId') && camHtml.includes('isCreatingOffer'), 'Debe prevenir bucles glare al negociar WebRTC');
    assert.ok(firebaseCfg.includes('"/camara"') && firebaseCfg.includes('"/camara.html"'));
  });

  it('debe soportar 2 cámaras simultáneas (cam1 y cam2), Tally móvil, replaceTrack y rotación automática', () => {
    const mockProjection = new ProjectionService();
    const svc = new TransmissionService({
      remoteService: { getStatus: () => ({ roomId: 'BIB-5555', pin: '2026' }) },
      projection: mockProjection
    });

    const qr1 = svc.getPhoneQrInfo('cam1');
    const qr2 = svc.getPhoneQrInfo('cam2');
    assert.ok(qr1.cameraUrl.includes('slot=cam1'));
    assert.ok(qr2.cameraUrl.includes('slot=cam2'));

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
    assert.ok(engineSrc.includes('_slotSessionIds') && engineSrc.includes('targetSlot: slotId'), 'Debe aislar reconexiones por slot sin romper el otro teléfono');
    assert.ok(engineSrc.includes('_slotPendingIce') && engineSrc.includes('phoneDataChannels'), 'Debe encolar ICE y usar DataChannel para vista previa Turbo');
    assert.ok(transHtml.includes('id="previewSlotCam1"') && transHtml.includes('id="previewImgCam2"') && transHtml.includes('id="selDualMode"'));
    assert.ok(camHtml.includes('cam-tally') && camHtml.includes('pendingIce') && camHtml.includes('previewDc'));
  });
});

