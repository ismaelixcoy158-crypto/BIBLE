const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const http = require('http');
const zlib = require('zlib');

const REPO_OWNER = 'ismaelixcoy158-crypto';
const REPO_NAME = 'BIBLE';
const DEFAULT_BRANCH = 'main';
const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 20000;
const DOWNLOAD_TIMEOUT_MS = 90000;

/**
 * Compara dos versiones SemVer (X.Y.Z).
 * @param {string} a Versión candidata
 * @param {string} b Versión base
 * @returns {number} 1 si a > b, -1 si a < b, 0 si son iguales
 */
function compareSemver(a, b) {
  const clean = (v) => String(v || '0.0.0').replace(/^[^0-9]*/, '').split('-')[0].split('.');
  const pa = clean(a);
  const pb = clean(b);
  for (let i = 0; i < 3; i += 1) {
    const na = parseInt(pa[i] || '0', 10) || 0;
    const nb = parseInt(pb[i] || '0', 10) || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

/**
 * Parsea registros PAX extended header ('<len> <key>=<value>\n') de un tar.
 * @param {Buffer} buf
 * @returns {Record<string, string>}
 */
function parsePaxHeader(buf) {
  const result = {};
  let cursor = 0;
  while (cursor < buf.length) {
    const spaceIdx = buf.indexOf(0x20, cursor); // espacio ASCII
    if (spaceIdx === -1) break;
    const recordLen = parseInt(buf.subarray(cursor, spaceIdx).toString('ascii'), 10);
    if (!Number.isFinite(recordLen) || recordLen <= 0 || cursor + recordLen > buf.length) break;
    // El último byte del registro es '\n'
    const record = buf.subarray(spaceIdx + 1, cursor + recordLen - 1).toString('utf8');
    const eqIdx = record.indexOf('=');
    if (eqIdx !== -1) {
      const key = record.slice(0, eqIdx);
      const val = record.slice(eqIdx + 1);
      result[key] = val;
    }
    cursor += recordLen;
  }
  return result;
}

/**
 * Garantiza que una ruta destino permanezca dentro del directorio raíz permitido.
 * @param {string} rootDir
 * @param {string} relativePath
 * @returns {string}
 */
function resolveSafeSubpath(rootDir, relativePath) {
  const resolvedRoot = path.resolve(rootDir);
  const normalizedRel = String(relativePath || '').replace(/^\/+/, '');
  const resolvedTarget = path.resolve(resolvedRoot, normalizedRel);
  if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    throw new Error(`Ruta insegura bloqueada en paquete de actualización: ${relativePath}`);
  }
  return resolvedTarget;
}

/**
 * Extrae un archivo .tar.gz en memoria usando Node puro (compatible con Windows y Linux sin binarios externos).
 * Soporta encabezados USTAR, PAX ('x'), PAX global ('g') y GNU LongName ('L').
 * @param {Buffer} gzBuffer
 * @param {string} destDir
 * @returns {string} Directorio raíz extraído dentro de destDir
 */
function extractTarGzBuffer(gzBuffer, destDir) {
  const tarBuffer = zlib.gunzipSync(gzBuffer);
  fs.mkdirSync(destDir, { recursive: true });

  let offset = 0;
  let nextPax = {};
  let nextLongName = '';
  const topDirs = new Set();

  while (offset + 512 <= tarBuffer.length) {
    const header = tarBuffer.subarray(offset, offset + 512);
    offset += 512;

    // Bloque vacío indica fin del archivo tar
    if (header.every((b) => b === 0)) {
      break;
    }

    const nameRaw = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefixRaw = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const sizeOctal = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
    const typeFlag = String.fromCharCode(header[156]);
    const fileSize = parseInt(sizeOctal || '0', 8) || 0;
    const dataBlocksSize = Math.ceil(fileSize / 512) * 512;
    const fileData = tarBuffer.subarray(offset, offset + fileSize);
    offset += dataBlocksSize;

    // Encabezado global PAX (git archive emite pax_global_header)
    if (typeFlag === 'g') {
      continue;
    }

    // Encabezado extendido PAX para la siguiente entrada
    if (typeFlag === 'x') {
      nextPax = parsePaxHeader(fileData);
      continue;
    }

    // Extensión GNU LongName
    if (typeFlag === 'L') {
      nextLongName = fileData.toString('utf8').replace(/\0.*$/, '');
      continue;
    }

    let entryPath = nextPax.path || nextLongName || (prefixRaw ? `${prefixRaw}/${nameRaw}` : nameRaw);
    nextPax = {};
    nextLongName = '';

    entryPath = entryPath.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!entryPath || entryPath === 'pax_global_header') continue;

    const firstSegment = entryPath.split('/').filter(Boolean)[0];
    if (firstSegment) topDirs.add(firstSegment);

    // Ignorar enlaces simbólicos o especiales por seguridad y compatibilidad Windows
    if (typeFlag === '2' || typeFlag === '1') {
      continue;
    }

    const targetPath = resolveSafeSubpath(destDir, entryPath);
    if (typeFlag === '5' || entryPath.endsWith('/')) {
      fs.mkdirSync(targetPath, { recursive: true });
    } else if (typeFlag === '0' || typeFlag === '\0') {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, fileData);
    }
  }

  if (topDirs.size === 1) {
    return path.join(destDir, Array.from(topDirs)[0]);
  }
  return destDir;
}

/**
 * Copia recursivamente directorios/archivos aplicando filtros opcionales de exclusión.
 * @param {string} srcDir
 * @param {string} destDir
 * @param {(relPath: string, name: string) => boolean} [shouldSkip]
 */
function copyDirFiltered(srcDir, destDir, shouldSkip = null, baseRel = '') {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const rel = baseRel ? `${baseRel}/${entry.name}` : entry.name;
    if (shouldSkip && shouldSkip(rel, entry.name)) continue;

    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirFiltered(srcPath, destPath, shouldSkip, rel);
    } else if (entry.isFile()) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * Realiza una petición HTTP(S) GET siguiendo redirecciones y retornando un Buffer.
 * @param {string} urlStr
 * @param {{ timeoutMs?: number, headers?: Record<string, string>, onProgress?: (info: { loaded: number, total: number }) => void }} [options]
 * @returns {Promise<{ statusCode: number, body: Buffer }>}
 */
function httpGetBuffer(urlStr, options = {}, redirectCount = 0) {
  const timeoutMs = options.timeoutMs || REQUEST_TIMEOUT_MS;
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (_err) {
      reject(new Error(`URL inválida: ${urlStr}`));
      return;
    }

    const client = parsed.protocol === 'http:' ? http : https;
    const req = client.get(
      urlStr,
      {
        headers: {
          'User-Agent': 'IMA-App-Updater/1.0',
          'Cache-Control': 'no-cache',
          ...(options.headers || {})
        },
        timeout: timeoutMs
      },
      (res) => {
        const status = res.statusCode || 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
          res.resume();
          if (redirectCount >= MAX_REDIRECTS) {
            reject(new Error('Demasiadas redirecciones al descargar la actualización.'));
            return;
          }
          const nextUrl = new URL(res.headers.location, urlStr).toString();
          httpGetBuffer(nextUrl, options, redirectCount + 1).then(resolve, reject);
          return;
        }

        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`Error HTTP ${status} al consultar ${parsed.hostname}`));
          return;
        }

        const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
        let loaded = 0;
        const chunks = [];

        res.on('data', (chunk) => {
          chunks.push(chunk);
          loaded += chunk.length;
          if (typeof options.onProgress === 'function') {
            options.onProgress({ loaded, total });
          }
        });

        res.on('end', () => {
          resolve({ statusCode: status, body: Buffer.concat(chunks) });
        });

        res.on('error', reject);
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Tiempo de espera agotado al conectar con el servidor de actualizaciones.'));
    });

    req.on('error', reject);
  });
}

class AppUpdaterService {
  /**
   * @param {{
   *   appRoot?: string,
   *   httpGet?: typeof httpGetBuffer,
   *   owner?: string,
   *   repo?: string,
   *   branch?: string,
   *   relauncher?: () => void
   * }} [options]
   */
  constructor(options = {}) {
    this.customAppRoot = options.appRoot || null;
    this.httpGet = options.httpGet || httpGetBuffer;
    this.owner = options.owner || REPO_OWNER;
    this.repo = options.repo || REPO_NAME;
    this.branch = options.branch || DEFAULT_BRANCH;
    this.customRelauncher = options.relauncher || null;
    this.isUpdating = false;
  }

  /**
   * Obtiene el directorio raíz de la aplicación (carpeta con package.json y src/).
   * @returns {string}
   */
  getAppRoot() {
    if (this.customAppRoot) return path.resolve(this.customAppRoot);
    try {
      const { app } = require('electron');
      if (app && typeof app.getAppPath === 'function') {
        const appPath = app.getAppPath();
        if (fs.existsSync(path.join(appPath, 'package.json'))) {
          return appPath;
        }
      }
    } catch (_err) {
      // Modo Node / tests unitarios
    }
    return path.resolve(__dirname, '../../..');
  }

  /**
   * Lee la versión actualmente instalada desde package.json sin caché de require().
   * @returns {string}
   */
  getInstalledVersion() {
    const pkgPath = path.join(this.getAppRoot(), 'package.json');
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const pkg = JSON.parse(raw);
    return String(pkg.version || '0.0.0');
  }

  getManifestUrl() {
    return `https://raw.githubusercontent.com/${this.owner}/${this.repo}/${this.branch}/package.json?cb=${Date.now()}`;
  }

  getArchiveUrl() {
    return `https://codeload.github.com/${this.owner}/${this.repo}/tar.gz/refs/heads/${this.branch}`;
  }

  /**
   * Consulta en línea si existe una versión más reciente publicada en la rama principal.
   * @returns {Promise<{
   *   currentVersion: string,
   *   latestVersion: string,
   *   hasUpdate: boolean,
   *   channel: string,
   *   downloadUrl: string,
   *   checkedAt: string
   * }>}
   */
  async checkForUpdates() {
    const currentVersion = this.getInstalledVersion();
    const manifestUrl = this.getManifestUrl();

    let response;
    try {
      response = await this.httpGet(manifestUrl, { timeoutMs: REQUEST_TIMEOUT_MS });
    } catch (err) {
      throw new Error(`No se pudo conectar para verificar actualizaciones (${err.message}).`);
    }

    let remotePkg;
    try {
      remotePkg = JSON.parse(response.body.toString('utf8'));
    } catch (_err) {
      throw new Error('La respuesta del servidor de actualizaciones no tiene un formato válido.');
    }

    const latestVersion = String(remotePkg.version || '').trim();
    if (!latestVersion) {
      throw new Error('No se encontró un número de versión válido en el servidor.');
    }

    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
    return {
      currentVersion,
      latestVersion,
      hasUpdate,
      channel: `github-${this.branch}`,
      downloadUrl: this.getArchiveUrl(),
      checkedAt: new Date().toISOString()
    };
  }

  /**
   * Descarga, valida, respalda y aplica la actualización dentro de la aplicación sin tocar userData/BD.
   * Incluye rollback automático si ocurre cualquier fallo al reemplazar archivos.
   * @param {{ force?: boolean, onProgress?: (state: { stage: string, percent: number, message: string }) => void }} [options]
   */
  async downloadAndApplyUpdate(options = {}) {
    if (this.isUpdating) {
      throw new Error('Ya hay una actualización en curso.');
    }

    const emit = (stage, percent, message) => {
      if (typeof options.onProgress === 'function') {
        options.onProgress({ stage, percent, message });
      }
    };

    this.isUpdating = true;
    const tempBase = fs.mkdtempSync(path.join(os.tmpdir(), 'ima-update-'));
    const backupDir = path.join(tempBase, 'backup');
    const extractDir = path.join(tempBase, 'extracted');
    const appRoot = this.getAppRoot();

    try {
      emit('checking', 5, 'Verificando la versión más reciente disponible...');
      const check = await this.checkForUpdates();

      if (!check.hasUpdate && !options.force) {
        emit('up-to-date', 100, `IMA ya está actualizado en la versión v${check.currentVersion}.`);
        return {
          updated: false,
          alreadyUpToDate: true,
          previousVersion: check.currentVersion,
          newVersion: check.latestVersion,
          requiresRestart: false
        };
      }

      // Verificar permisos de escritura en la carpeta de la app
      try {
        fs.accessSync(appRoot, fs.constants.W_OK);
        fs.accessSync(path.join(appRoot, 'package.json'), fs.constants.W_OK);
      } catch (_err) {
        throw new Error(
          `Sin permisos de escritura en ${appRoot}. Ejecuta la app con permisos de usuario dueño o usa el actualizador externo.`
        );
      }

      emit('downloading', 15, `Descargando IMA v${check.latestVersion}...`);
      const archiveRes = await this.httpGet(check.downloadUrl, {
        timeoutMs: DOWNLOAD_TIMEOUT_MS,
        onProgress: ({ loaded, total }) => {
          if (total > 0) {
            const pct = Math.min(60, 15 + Math.round((loaded / total) * 45));
            emit('downloading', pct, `Descargando IMA v${check.latestVersion} (${Math.round((loaded / total) * 100)}%)...`);
          } else {
            const mb = (loaded / (1024 * 1024)).toFixed(1);
            emit('downloading', 38, `Descargando actualización (${mb} MB)...`);
          }
        }
      });

      emit('extracting', 68, 'Descomprimiendo y validando paquete de actualización...');
      const sourceRoot = extractTarGzBuffer(archiveRes.body, extractDir);
      const extractedPkgPath = path.join(sourceRoot, 'package.json');
      const extractedMainPath = path.join(sourceRoot, 'src', 'main', 'main.js');

      if (!fs.existsSync(extractedPkgPath) || !fs.existsSync(extractedMainPath)) {
        throw new Error('El paquete descargado está incompleto y no contiene el núcleo de IMA.');
      }

      const extractedPkg = JSON.parse(fs.readFileSync(extractedPkgPath, 'utf8'));
      const newVersion = String(extractedPkg.version || check.latestVersion);
      if (!options.force && compareSemver(newVersion, check.currentVersion) <= 0) {
        emit('up-to-date', 100, `IMA ya está en la versión v${check.currentVersion}.`);
        return {
          updated: false,
          alreadyUpToDate: true,
          previousVersion: check.currentVersion,
          newVersion,
          requiresRestart: false
        };
      }

      emit('backing-up', 78, 'Respaldando versión actual y protegiendo base de datos...');
      this._createBackup(appRoot, backupDir);

      emit('installing', 88, 'Instalando nuevos módulos sin alterar tus datos...');
      try {
        this._applySourceFiles(sourceRoot, appRoot);
        this._syncOptionalCliScripts(sourceRoot, appRoot);
      } catch (applyErr) {
        emit('rolling-back', 90, 'Error al instalar; restaurando versión anterior...');
        this._restoreBackup(backupDir, appRoot);
        throw new Error(`Error al aplicar archivos (se restauró v${check.currentVersion}): ${applyErr.message}`);
      }

      emit('completed', 100, `IMA actualizado a v${newVersion}. Reinicia para usar las novedades.`);
      return {
        updated: true,
        alreadyUpToDate: false,
        previousVersion: check.currentVersion,
        newVersion,
        requiresRestart: true
      };
    } finally {
      this.isUpdating = false;
      try {
        fs.rmSync(tempBase, { recursive: true, force: true });
      } catch (_err) {
        // Ignorar limpieza fallida en tmp
      }
    }
  }

  /**
   * Respalda archivos de aplicación (nunca userData, node_modules ni downloads).
   * @param {string} appRoot
   * @param {string} backupDir
   */
  _createBackup(appRoot, backupDir) {
    fs.mkdirSync(backupDir, { recursive: true });
    const pkgPath = path.join(appRoot, 'package.json');
    if (fs.existsSync(pkgPath)) {
      fs.copyFileSync(pkgPath, path.join(backupDir, 'package.json'));
    }
    const srcDir = path.join(appRoot, 'src');
    if (fs.existsSync(srcDir)) {
      copyDirFiltered(srcDir, path.join(backupDir, 'src'), (rel) => {
        return rel === 'main/services/downloads' || rel.startsWith('main/services/downloads/');
      });
    }
    const scriptsDir = path.join(appRoot, 'scripts');
    if (fs.existsSync(scriptsDir)) {
      copyDirFiltered(scriptsDir, path.join(backupDir, 'scripts'));
    }
  }

  /**
   * Restaura respaldo completo en caso de fallo durante la copia.
   * @param {string} backupDir
   * @param {string} appRoot
   */
  _restoreBackup(backupDir, appRoot) {
    const backupPkg = path.join(backupDir, 'package.json');
    if (fs.existsSync(backupPkg)) {
      fs.copyFileSync(backupPkg, path.join(appRoot, 'package.json'));
    }
    const backupSrc = path.join(backupDir, 'src');
    if (fs.existsSync(backupSrc)) {
      copyDirFiltered(backupSrc, path.join(appRoot, 'src'));
    }
    const backupScripts = path.join(backupDir, 'scripts');
    if (fs.existsSync(backupScripts)) {
      copyDirFiltered(backupScripts, path.join(appRoot, 'scripts'));
    }
  }

  /**
   * Aplica package.json, src/ y scripts/ desde el paquete extraído preservando descargas locales y userData.
   * @param {string} sourceRoot
   * @param {string} appRoot
   */
  _applySourceFiles(sourceRoot, appRoot) {
    // 1. Actualizar src/ manteniendo cualquier archivo local en src/main/services/downloads
    const newSrc = path.join(sourceRoot, 'src');
    const targetSrc = path.join(appRoot, 'src');
    copyDirFiltered(newSrc, targetSrc, (rel) => {
      return rel === 'main/services/downloads' || rel.startsWith('main/services/downloads/');
    });

    // 2. Actualizar scripts/ si viene en el paquete
    const newScripts = path.join(sourceRoot, 'scripts');
    if (fs.existsSync(newScripts)) {
      copyDirFiltered(newScripts, path.join(appRoot, 'scripts'));
    }

    // 3. Actualizar package.json al final como confirmación de versión
    fs.copyFileSync(path.join(sourceRoot, 'package.json'), path.join(appRoot, 'package.json'));
  }

  /**
   * En instalaciones Windows (resources/app), sincroniza también scripts CLI si existe carpeta ../../cli.
   * @param {string} sourceRoot
   * @param {string} appRoot
   */
  _syncOptionalCliScripts(sourceRoot, appRoot) {
    const cliDir = path.resolve(appRoot, '..', '..', 'cli');
    if (!fs.existsSync(cliDir)) return;
    const files = ['bible.cmd', 'bible.ps1', 'bible-update.ps1'];
    for (const file of files) {
      const srcFile = path.join(sourceRoot, 'scripts', file);
      if (fs.existsSync(srcFile)) {
        try {
          fs.copyFileSync(srcFile, path.join(cliDir, file));
        } catch (_err) {
          // No fallar si un wrapper CLI está temporalmente abierto
        }
      }
    }
  }

  /**
   * Reinicia la aplicación Electron inmediatamente para cargar la nueva versión instalada.
   */
  relaunchApp() {
    if (this.customRelauncher) {
      this.customRelauncher();
      return true;
    }
    const { app } = require('electron');
    setTimeout(() => {
      app.relaunch();
      app.exit(0);
    }, 150);
    return true;
  }
}

const defaultUpdater = new AppUpdaterService();

module.exports = {
  AppUpdaterService,
  defaultUpdater,
  compareSemver,
  parsePaxHeader,
  extractTarGzBuffer,
  httpGetBuffer
};
