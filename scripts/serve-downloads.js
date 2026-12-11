const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = 4545;
const DOWNLOADS_DIR = path.join(__dirname, '../src/main/services/downloads');
const CENTER_HTML = path.join(__dirname, '../src/main/services/download-center.html');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.exe': 'application/vnd.microsoft.portable-executable',
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.apk': 'application/vnd.android.package-archive',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8'
};

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let pathname = decodeURIComponent(urlObj.pathname);

  // Normalize route
  if (pathname === '/' || pathname === '/download' || pathname === '/downloads' || pathname === '/descargas') {
    if (fs.existsSync(CENTER_HTML)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return fs.createReadStream(CENTER_HTML).pipe(res);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Centro de descargas no disponible');
    }
  }

  // Remove leading /download/ if present
  let filename = pathname;
  if (filename.startsWith('/download/')) {
    filename = filename.replace('/download/', '');
  } else if (filename.startsWith('/')) {
    filename = filename.substring(1);
  }

  const filePath = path.join(DOWNLOADS_DIR, filename);

  // Security check: prevent directory traversal
  if (!filePath.startsWith(DOWNLOADS_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Archivo no encontrado');
  }

  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    const chunksize = (end - start) + 1;
    const file = fs.createReadStream(filePath, { start, end });
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${path.basename(filePath)}"`
    });
    file.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': stat.size,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Content-Disposition': `attachment; filename="${path.basename(filePath)}"`
    });
    fs.createReadStream(filePath).pipe(res);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        addresses.push(net.address);
      }
    }
  }

  console.log('====================================================');
  console.log(`      CENTRO DE DESCARGAS BIBLE ACTIVO (PUERTO ${PORT})`);
  console.log('====================================================');
  console.log('Descargas disponibles:');
  console.log(`  🌐 Centro web:        http://localhost:${PORT}/download`);
  console.log(`  📥 Instalador Windows: http://localhost:${PORT}/download/BIBLE-Instalador-Windows.exe`);
  console.log(`  📦 Portable Windows:   http://localhost:${PORT}/download/BIBLE-Windows-Portable.zip`);
  if (addresses.length > 0) {
    console.log('\nEn la laptop con Windows en la misma red Wi-Fi:');
    addresses.forEach(ip => {
      console.log(`  🌐 http://${ip}:${PORT}/download`);
    });
  }
  console.log('====================================================');
});
