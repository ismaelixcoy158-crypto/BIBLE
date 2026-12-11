const { describe, it } = require('node:test');
const assert = require('node:assert');
const windowManager = require('../../src/main/windows/window-manager.js');

describe('WindowManager — Arquitectura Multi-Monitor y Proyección Independiente', () => {
  it('debe exportar la instancia singleton de WindowManager', () => {
    assert.ok(windowManager);
    assert.strictEqual(typeof windowManager.getDisplays, 'function');
    assert.strictEqual(typeof windowManager.createOperatorWindow, 'function');
    assert.strictEqual(typeof windowManager.createPublicWindow, 'function');
    assert.strictEqual(typeof windowManager.applySecondaryDisplayBounds, 'function');
    assert.strictEqual(typeof windowManager.togglePublicWindow, 'function');
    assert.strictEqual(typeof windowManager.setupDisplayListeners, 'function');
  });

  it('debe obtener pantallas disponibles y estructurar primaryDisplay y secondaryDisplay', () => {
    const { displays, primaryDisplay } = windowManager.getDisplays();
    assert.ok(Array.isArray(displays), 'displays debe ser un arreglo');
    assert.ok(primaryDisplay, 'primaryDisplay debe existir');
    assert.ok(primaryDisplay.bounds, 'primaryDisplay debe tener bounds');
  });

  it('debe gestionar el ciclo de vida sin lanzar excepciones cuando las ventanas son nulas', () => {
    assert.strictEqual(windowManager.operatorWindow, null);
    assert.strictEqual(windowManager.publicWindow, null);
    // applySecondaryDisplayBounds con null no debe fallar
    windowManager.applySecondaryDisplayBounds(null);
  });

  it('debe aislar las banderas exclusivas de Windows 10/11 para proteger Linux Mint', () => {
    const fs = require('fs');
    const path = require('path');
    const source = fs.readFileSync(
      path.join(__dirname, '../../src/main/windows/window-manager.js'),
      'utf8'
    );
    assert.ok(source.includes("process.platform === 'win32'"), 'debe discriminar Windows vs Linux');
    assert.ok(source.includes('showInactive'), 'debe usar showInactive para no robar foco al operador');
    assert.ok(source.includes('focusOperator'), 'debe permitir conservar el foco de otras ventanas');
  });
});

