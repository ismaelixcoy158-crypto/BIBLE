const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

describe('UpdateSystem — Sistema de Actualizaciones Automáticas CLI', () => {
  const rootDir = path.join(__dirname, '../..');
  const scriptsDir = path.join(rootDir, 'scripts');

  it('debe existir el script de actualización PowerShell (bible-update.ps1)', () => {
    const updatePs1 = path.join(scriptsDir, 'bible-update.ps1');
    assert.ok(fs.existsSync(updatePs1), 'bible-update.ps1 debe existir');
    const content = fs.readFileSync(updatePs1, 'utf8');
    assert.ok(content.includes('Compare-Semver'), 'debe contener la función de comparación de versiones');
    assert.ok(content.includes('SHA256'), 'debe soportar verificación de integridad criptográfica');
    assert.ok(content.includes('Stop-Process'), 'debe gestionar el cierre limpio de procesos');
    assert.ok(content.includes('BackupDir') || content.includes('.bak'), 'debe soportar respaldo y rollback');
    assert.ok(content.includes('ValueFromRemainingArguments'), 'debe aceptar argumentos adicionales CLI');
    assert.ok(content.includes('Tls12'), 'debe garantizar TLS 1.2 para Windows 10/11');
  });

  it('debe existir el comando CLI de terminal bible.cmd y bible.ps1', () => {
    const bibleCmd = path.join(scriptsDir, 'bible.cmd');
    const biblePs1 = path.join(scriptsDir, 'bible.ps1');
    const updateCmd = path.join(scriptsDir, 'bible-update.cmd');

    assert.ok(fs.existsSync(bibleCmd), 'bible.cmd debe existir');
    assert.ok(fs.existsSync(biblePs1), 'bible.ps1 debe existir');
    assert.ok(fs.existsSync(updateCmd), 'bible-update.cmd debe existir');

    const cmdContent = fs.readFileSync(bibleCmd, 'utf8');
    assert.ok(cmdContent.includes('bible-update.ps1'), 'bible.cmd debe invocar bible-update.ps1 para el subcomando update');
    assert.ok(cmdContent.includes('version'), 'debe soportar subcomando version');
  });

  it('debe comparar versiones semánticas correctamente', () => {
    function compareSemver(v1, v2) {
      const parse = v => (v || '').replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
      const p1 = parse(v1);
      const p2 = parse(v2);
      const maxLen = Math.max(p1.length, p2.length);
      for (let i = 0; i < maxLen; i++) {
        const num1 = p1[i] || 0;
        const num2 = p2[i] || 0;
        if (num1 > num2) return 1;
        if (num1 < num2) return -1;
      }
      return 0;
    }

    assert.strictEqual(compareSemver('0.2.0', '0.1.0'), 1, '0.2.0 > 0.1.0');
    assert.strictEqual(compareSemver('0.1.1', '0.1.0'), 1, '0.1.1 > 0.1.0');
    assert.strictEqual(compareSemver('0.1.0', '0.1.0'), 0, '0.1.0 == 0.1.0');
    assert.strictEqual(compareSemver('0.1.0', '0.2.0'), -1, '0.1.0 < 0.2.0');
    assert.strictEqual(compareSemver('v1.0.0', '0.9.9'), 1, 'v1.0.0 > 0.9.9');
  });

  it('debe configurar ventana de proyección sin bordes (thickFrame: false, roundedCorners: false)', () => {
    const wmPath = path.join(rootDir, 'src/main/windows/window-manager.js');
    const wmContent = fs.readFileSync(wmPath, 'utf8');
    assert.ok(wmContent.includes('thickFrame: false'), 'debe tener thickFrame: false');
    assert.ok(wmContent.includes('roundedCorners: false'), 'debe tener roundedCorners: false');
    assert.ok(wmContent.includes('screen-saver'), 'debe aplicar nivel de z-order screen-saver');
    assert.ok(wmContent.includes('setFullScreen(true)'), 'debe aplicar pantalla completa para cubrir la barra de tareas al 100%');
  });
});

