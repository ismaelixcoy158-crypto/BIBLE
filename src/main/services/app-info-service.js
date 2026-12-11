const os = require('os');
const path = require('path');

/**
 * Obtiene la versión actual definida en package.json
 * @returns {string}
 */
function getAppVersion() {
  try {
    const pkgPath = path.join(__dirname, '../../../package.json');
    delete require.cache[require.resolve(pkgPath)];
    const pkg = require(pkgPath);
    if (pkg && pkg.version) {
      return String(pkg.version);
    }
  } catch {}
  return '0.2.1';
}

/**
 * Traduce el identificador de plataforma a un nombre legible para el operador
 * @param {string} [platform]
 * @returns {string}
 */
function getPlatformLabel(platform = process.platform) {
  if (platform === 'win32') return 'Windows 10 / 11';
  if (platform === 'linux') return 'Linux Escritorio';
  if (platform === 'darwin') return 'macOS';
  return os.platform();
}

/**
 * Retorna la ficha oficial de marca, versión y entorno para la intro y pie del shell
 */
function getAppInfo() {
  return {
    name: 'BIBLE',
    tagline: 'Presentación y Multimedia Profesional para Iglesias',
    brand: 'IXCOYDEV',
    brandFullName: 'Ixcoydev Studio',
    mission: 'Software 100% gratuito y sin fines de lucro para iglesias',
    version: getAppVersion(),
    platform: process.platform,
    platformLabel: getPlatformLabel(process.platform),
    arch: process.arch
  };
}

module.exports = {
  getAppVersion,
  getPlatformLabel,
  getAppInfo
};

