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
  return '0.2.3';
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
 * Retorna la ficha oficial de marca de Startup IXCOY, versión y entorno
 */
function getAppInfo() {
  return {
    name: 'BIBLE',
    tagline: 'Hacemos tecnología para la iglesia',
    brand: 'IXCOY',
    brandFullName: 'Startup IXCOY',
    mission: 'Startup IXCOY — Hacemos tecnología para la iglesia de forma gratuita y sin fines de lucro.',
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
