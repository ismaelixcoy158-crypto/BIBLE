const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const countdownService = require('../../src/main/services/countdown-service.js');
const projectionService = require('../../src/main/services/projection-service.js');

describe('CountdownService - Temporizador de Precisión y Proyección', () => {
  beforeEach(() => {
    countdownService.stopInterval();
    countdownService.state.subtitle = 'El culto comenzará en breve';
    countdownService.state.endMessage = '¡Bienvenidos a la Casa de Dios! El culto ha comenzado';
    countdownService.state.titleFontSize = 100;
    countdownService.state.endFontSize = 100;
    countdownService.reset();
  });

  afterEach(() => {
    countdownService.stopInterval();
  });

  test('debe configurar tiempo personalizado con setTime omitiendo ceros de hora cuando es menor a 1h', () => {
    const state = countdownService.setTime(450, '¡Dios les bendiga!', { id: 'ocean' }, 'Comenzamos en breve');
    assert.equal(state.totalSeconds, 450);
    assert.equal(state.remainingSeconds, 450);
    assert.equal(state.formattedTime, '07:30');
    assert.equal(state.endMessage, '¡Dios les bendiga!');
    assert.equal(state.subtitle, 'Comenzamos en breve');
    assert.equal(state.isRunning, false);
    assert.equal(state.isFinished, false);
  });

  test('debe mostrar horas solo cuando sea >= 1 hora y omitirlas cuando solo hay minutos/segundos', () => {
    assert.equal(countdownService.formatTime(45), '00:45');
    assert.equal(countdownService.formatTime(300), '05:00');
    assert.equal(countdownService.formatTime(3599), '59:59');
    assert.equal(countdownService.formatTime(3600), '1:00:00');
    assert.equal(countdownService.formatTime(3665), '1:01:05');
    assert.equal(countdownService.formatTime(36000), '10:00:00');
  });

  test('debe sumar y restar tiempo con addSeconds', () => {
    countdownService.setTime(300);
    assert.equal(countdownService.getState().formattedTime, '05:00');

    countdownService.addSeconds(60);
    assert.equal(countdownService.getState().formattedTime, '06:00');
    assert.equal(countdownService.getState().remainingSeconds, 360);

    countdownService.addSeconds(-120);
    assert.equal(countdownService.getState().formattedTime, '04:00');
    assert.equal(countdownService.getState().remainingSeconds, 240);
  });

  test('debe pausar, reanudar y reiniciar el temporizador', () => {
    countdownService.start(100);
    assert.equal(countdownService.getState().isRunning, true);
    assert.equal(countdownService.getState().isPaused, false);

    countdownService.pause();
    assert.equal(countdownService.getState().isRunning, false);
    assert.equal(countdownService.getState().isPaused, true);

    countdownService.resume();
    assert.equal(countdownService.getState().isRunning, true);
    assert.equal(countdownService.getState().isPaused, false);

    countdownService.reset();
    assert.equal(countdownService.getState().isRunning, false);
    assert.equal(countdownService.getState().isPaused, false);
    assert.equal(countdownService.getState().remainingSeconds, 100);
  });

  test('debe actualizar título, mensaje final y tamaños sin detener un conteo activo', () => {
    countdownService.start(90);
    assert.equal(countdownService.getState().isRunning, true);

    const updated = countdownService.updateSettings({
      subtitle: 'Servicio de Alabanza',
      endMessage: '¡Comenzamos Ahora!',
      titleFontSize: 165,
      endFontSize: 190
    });

    assert.equal(updated.isRunning, true);
    assert.equal(updated.remainingSeconds, 90);
    assert.equal(updated.subtitle, 'Servicio de Alabanza');
    assert.equal(updated.endMessage, '¡Comenzamos Ahora!');
    assert.equal(updated.titleFontSize, 165);
    assert.equal(updated.endFontSize, 190);

    const projState = projectionService.getState();
    assert.equal(projState.activeContent?.reference, 'Servicio de Alabanza');
    assert.equal(projState.activeContent?.refFontSize, 165);
    assert.equal(projState.activeContent?.endFontSize, 190);
  });

  test('debe proyectar el temporizador en projectionService con background y tipografía', () => {
    const bgCustom = { id: 'test_bg', type: 'color', value: '#123456' };
    countdownService.setTime(180, '¡Bienvenidos!');
    countdownService.project({
      background: bgCustom,
      textColor: 'black',
      fontSize: 120,
      fontFamily: 'bold'
    });

    const projState = projectionService.getState();
    assert.equal(projState.activeContent?.module, 'countdown');
    assert.equal(projState.activeContent?.text, '03:00');
    assert.equal(projState.activeContent?.reference, 'El culto comenzará en breve');
    assert.deepEqual(projState.currentBackground, bgCustom);
    assert.equal(projState.currentTextColor, 'black');
    assert.equal(projState.currentFontSize, 120);
    assert.equal(projState.currentFontFamily, 'bold');
  });

  test('debe preservar y sincronizar el tamaño de letra personalizado sin revertir a 100%', () => {
    countdownService.setTime(300);
    countdownService.project();

    // El operador aumenta el tamaño de letra al 160% desde la barra inferior
    projectionService.updateFontSize(160);
    assert.equal(projectionService.getState().currentFontSize, 160);
    assert.equal(projectionService.getState().activeContent?.fontSize, 160);

    // Al emitir un tick de sincronización, NO debe restablecerse al 100%
    countdownService.emitSync();
    const projState = projectionService.getState();
    assert.equal(projState.currentFontSize, 160);
    assert.equal(projState.activeContent?.fontSize, 160);
  });

  test('debe emitir mensaje de bienvenida al finalizar con endFontSize personalizado', () => {
    countdownService.setTime(2, '¡Bienvenidos a la congregación!', null, null, { endFontSize: 175 });
    countdownService.finish();

    const state = countdownService.getState();
    assert.equal(state.isFinished, true);
    assert.equal(state.remainingSeconds, 0);
    assert.equal(state.formattedTime, '00:00');

    const projState = projectionService.getState();
    assert.equal(projState.activeContent?.module, 'countdown');
    assert.equal(projState.activeContent?.text, '¡Bienvenidos a la congregación!');
    assert.equal(projState.activeContent?.reference, '¡Bienvenidos!');
    assert.equal(projState.activeContent?.endFontSize, 175);
  });

  test('UI, CSS, IPC y Preload deben permitir editar segundos sin interferencias y escalar título/finalización', () => {
    const rootDir = path.join(__dirname, '../..');
    const html = fs.readFileSync(path.join(rootDir, 'src/renderer/modules/countdown/countdown.html'), 'utf8');
    const css = fs.readFileSync(path.join(rootDir, 'src/renderer/modules/countdown/css/countdown.css'), 'utf8');
    const js = fs.readFileSync(path.join(rootDir, 'src/renderer/modules/countdown/js/countdown.js'), 'utf8');
    const projJs = fs.readFileSync(path.join(rootDir, 'src/renderer/projection/js/projection.js'), 'utf8');
    const ipc = fs.readFileSync(path.join(rootDir, 'src/main/ipc/register-ipc-handlers.js'), 'utf8');
    const preload = fs.readFileSync(path.join(rootDir, 'src/preload/preload.js'), 'utf8');

    assert.ok(html.includes('id="inputCustomSeconds"'));
    assert.ok(!html.includes('id="inputCustomSeconds" min='));
    assert.ok(html.includes('id="btnTitleFontInc"'));
    assert.ok(html.includes('id="btnEndFontInc"'));
    assert.ok(html.includes('id="btnPreviewEndMessage"'));
    assert.ok(css.includes('--countdown-title-scale'));
    assert.ok(css.includes('--countdown-end-scale'));
    assert.ok(css.includes('appearance: none'));
    assert.ok(js.includes('timeInputsDirty'));
    assert.ok(js.includes('bindTimeUnitInput'));
    assert.ok(projJs.includes('activeEndFontSize'));
    assert.ok(projJs.includes('isShortClock'));
    assert.ok(ipc.includes("ipcMain.handle('countdown:update-settings'"));
    assert.ok(preload.includes('updateSettings:'));
  });
});
