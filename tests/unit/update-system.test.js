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

describe('AppUpdaterService — Actualizador En Un Clic Dentro de la App (Windows y Linux)', () => {
  const os = require('os');
  const zlib = require('zlib');
  const {
    AppUpdaterService,
    compareSemver,
    extractTarGzBuffer
  } = require('../../src/main/services/app-updater-service.js');

  function makeTarEntry(entryPath, contentBuf, typeFlag = '0') {
    const header = Buffer.alloc(512, 0);
    const nameBytes = Buffer.from(entryPath, 'utf8');
    if (nameBytes.length <= 100) {
      nameBytes.copy(header, 0);
    }
    Buffer.from(contentBuf.length.toString(8).padStart(11, '0') + '\0', 'ascii').copy(header, 124);
    header[156] = typeFlag.charCodeAt(0);
    Buffer.from('ustar\0', 'ascii').copy(header, 257);
    const pad = (512 - (contentBuf.length % 512)) % 512;
    return Buffer.concat([header, contentBuf, Buffer.alloc(pad, 0)]);
  }

  function makePaxEntry(paxPath, contentBuf) {
    const recordBody = ` path=${paxPath}\n`;
    const totalLen = Buffer.byteLength(recordBody, 'utf8') + String(Buffer.byteLength(recordBody, 'utf8')).length;
    const lenStr = String(totalLen + (String(totalLen).length > String(Buffer.byteLength(recordBody, 'utf8')).length ? 1 : 0));
    const exactLine = (() => {
      let l = Buffer.byteLength(recordBody, 'utf8') + 2;
      while (Buffer.byteLength(`${l}${recordBody}`, 'utf8') !== l) {
        l = Buffer.byteLength(`${l}${recordBody}`, 'utf8');
      }
      return Buffer.from(`${l}${recordBody}`, 'utf8');
    })();
    const paxHdr = makeTarEntry('PaxHeader/entry', exactLine, 'x');
    const dataHdr = makeTarEntry('truncated-fallback-name', contentBuf, '0');
    return Buffer.concat([paxHdr, dataHdr]);
  }

  function buildFakeRepoTarGz(version, files = {}) {
    const prefix = 'BIBLE-main';
    const blocks = [];
    // Simular pax_global_header como git archive
    blocks.push(makeTarEntry('pax_global_header', Buffer.from('52 comment=deadbeef\n', 'utf8'), 'g'));
    const allFiles = {
      'package.json': Buffer.from(JSON.stringify({ name: 'bible-church-media-system', version }, null, 2)),
      'src/main/main.js': Buffer.from(`// main v${version}\n`, 'utf8'),
      'scripts/bible.cmd': Buffer.from(`@echo off\r\nREM v${version}\r\n`, 'utf8'),
      ...files
    };
    for (const [rel, raw] of Object.entries(allFiles)) {
      const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), 'utf8');
      const fullPath = `${prefix}/${rel}`;
      if (Buffer.byteLength(fullPath, 'utf8') > 95 || /[^\x20-\x7e]/.test(fullPath)) {
        blocks.push(makePaxEntry(fullPath, buf));
      } else {
        blocks.push(makeTarEntry(fullPath, buf, '0'));
      }
    }
    blocks.push(Buffer.alloc(1024, 0));
    return zlib.gzipSync(Buffer.concat(blocks));
  }

  it('debe comparar versiones SemVer y parsear nombres PAX con acentos UTF-8 sin corrupción', () => {
    assert.strictEqual(compareSemver('0.2.24', '0.2.23'), 1);
    assert.strictEqual(compareSemver('v0.2.24', '0.2.24'), 0);
    assert.strictEqual(compareSemver('0.2.23', '0.2.24'), -1);

    const tmpExtract = fs.mkdtempSync(path.join(os.tmpdir(), 'ima-tar-test-'));
    try {
      const gz = buildFakeRepoTarGz('0.2.25', {
        'src/renderer/modules/church-identity/canción_especial.txt': 'Hola Iglesia'
      });
      const root = extractTarGzBuffer(gz, tmpExtract);
      const extractedAccented = path.join(root, 'src/renderer/modules/church-identity/canción_especial.txt');
      assert.ok(fs.existsSync(extractedAccented), 'Debe extraer ruta UTF-8 PAX intacta');
      assert.strictEqual(fs.readFileSync(extractedAccented, 'utf8'), 'Hola Iglesia');
    } finally {
      fs.rmSync(tmpExtract, { recursive: true, force: true });
    }
  });

  it('debe detectar nueva versión, actualizar archivos preservando userData/downloads y respaldar ante fallos', async () => {
    const tmpApp = fs.mkdtempSync(path.join(os.tmpdir(), 'ima-app-update-'));
    const installRoot = path.join(tmpApp, 'install');
    const appRoot = path.join(installRoot, 'resources', 'app');
    const cliDir = path.join(installRoot, 'cli');
    const dbDir = path.join(appRoot, 'userData', 'database');
    const downloadsDir = path.join(appRoot, 'src', 'main', 'services', 'downloads');
    const modulesDir = path.join(appRoot, 'node_modules', 'better-sqlite3');

    try {
      fs.mkdirSync(path.join(appRoot, 'src', 'main'), { recursive: true });
      fs.mkdirSync(cliDir, { recursive: true });
      fs.mkdirSync(dbDir, { recursive: true });
      fs.mkdirSync(downloadsDir, { recursive: true });
      fs.mkdirSync(modulesDir, { recursive: true });

      fs.writeFileSync(path.join(appRoot, 'package.json'), JSON.stringify({ name: 'bible-church-media-system', version: '0.2.23' }));
      fs.writeFileSync(path.join(appRoot, 'src', 'main', 'main.js'), '// old main');
      fs.writeFileSync(path.join(cliDir, 'bible.cmd'), '@echo off\r\nREM old\r\n');
      fs.writeFileSync(path.join(dbDir, 'bible.db'), 'SQLITE_USER_DATA_KEEP');
      fs.writeFileSync(path.join(downloadsDir, 'installer.zip'), 'LOCAL_DOWNLOAD_KEEP');
      fs.writeFileSync(path.join(modulesDir, 'index.js'), 'NATIVE_KEEP');

      const fakeGz = buildFakeRepoTarGz('0.2.24', {
        'src/renderer/modules/church-identity/nuevo.html': '<div>Actualizado</div>'
      });

      const updater = new AppUpdaterService({
        appRoot,
        httpGet: async (url) => {
          if (url.includes('package.json')) {
            return { statusCode: 200, body: Buffer.from(JSON.stringify({ version: '0.2.24' })) };
          }
          return { statusCode: 200, body: fakeGz };
        }
      });

      const check = await updater.checkForUpdates();
      assert.strictEqual(check.currentVersion, '0.2.23');
      assert.strictEqual(check.latestVersion, '0.2.24');
      assert.strictEqual(check.hasUpdate, true);

      const stages = [];
      const result = await updater.downloadAndApplyUpdate({
        onProgress: (evt) => stages.push(evt.stage)
      });

      assert.strictEqual(result.updated, true);
      assert.strictEqual(result.previousVersion, '0.2.23');
      assert.strictEqual(result.newVersion, '0.2.24');
      assert.strictEqual(result.requiresRestart, true);
      assert.ok(stages.includes('downloading') && stages.includes('completed'));

      // Código y CLI actualizados
      assert.strictEqual(JSON.parse(fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8')).version, '0.2.24');
      assert.strictEqual(fs.readFileSync(path.join(appRoot, 'src/main/main.js'), 'utf8'), '// main v0.2.24\n');
      assert.strictEqual(fs.readFileSync(path.join(cliDir, 'bible.cmd'), 'utf8'), '@echo off\r\nREM v0.2.24\r\n');

      // Datos del usuario y descargas locales intactos
      assert.strictEqual(fs.readFileSync(path.join(dbDir, 'bible.db'), 'utf8'), 'SQLITE_USER_DATA_KEEP');
      assert.strictEqual(fs.readFileSync(path.join(downloadsDir, 'installer.zip'), 'utf8'), 'LOCAL_DOWNLOAD_KEEP');
      assert.strictEqual(fs.readFileSync(path.join(modulesDir, 'index.js'), 'utf8'), 'NATIVE_KEEP');

      // Si se vuelve a comprobar tras actualizar, debe reportar ya actualizado
      const secondCheck = await updater.checkForUpdates();
      assert.strictEqual(secondCheck.hasUpdate, false);

      // Rollback automático si falla la instalación a mitad del proceso
      const updaterRollback = new AppUpdaterService({
        appRoot,
        httpGet: async (url) => {
          if (url.includes('package.json')) {
            return { statusCode: 200, body: Buffer.from(JSON.stringify({ version: '0.2.25' })) };
          }
          return { statusCode: 200, body: buildFakeRepoTarGz('0.2.25') };
        }
      });
      updaterRollback._applySourceFiles = () => {
        fs.writeFileSync(path.join(appRoot, 'package.json'), '{"version":"corrupt"}');
        throw new Error('Disco simulado lleno');
      };
      await assert.rejects(
        () => updaterRollback.downloadAndApplyUpdate(),
        /se restauró v0\.2\.24/
      );
      assert.strictEqual(JSON.parse(fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8')).version, '0.2.24');
    } finally {
      fs.rmSync(tmpApp, { recursive: true, force: true });
    }
  });

  it('debe exponer controles de actualización en un clic en Identidad de la Iglesia, preload e IPC', () => {
    const rootDir = path.join(__dirname, '../..');
    const html = fs.readFileSync(path.join(rootDir, 'src/renderer/modules/church-identity/church-identity.html'), 'utf8');
    const js = fs.readFileSync(path.join(rootDir, 'src/renderer/modules/church-identity/js/church-identity.js'), 'utf8');
    const preload = fs.readFileSync(path.join(rootDir, 'src/preload/preload.js'), 'utf8');
    const ipc = fs.readFileSync(path.join(rootDir, 'src/main/ipc/register-ipc-handlers.js'), 'utf8');

    assert.ok(html.includes('id="appUpdaterSection"') && html.includes('id="btnApplyUpdate"'));
    assert.ok(html.includes('id="btnCheckUpdates"') && html.includes('id="btnRelaunchUpdatedApp"'));
    assert.ok(js.includes('checkUpdates') && js.includes('applyUpdate') && js.includes('relaunchApp'));
    assert.ok(preload.includes("ipcRenderer.invoke('system:check-updates')") && preload.includes("ipcRenderer.invoke('system:apply-update')"));
    assert.ok(ipc.includes("ipcMain.handle('system:check-updates'") && ipc.includes("ipcMain.handle('system:apply-update'"));
  });
});


