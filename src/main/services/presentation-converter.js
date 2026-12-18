const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { parsePptxToEditorScene, buildPptxFromEditorScenes } = require('./pptx-scene-parser.js');

/**
 * Descomprime un archivo ZIP o PPTX de forma 100% nativa y autónoma
 * sin depender de módulos externos de npm (ni extract-zip, ni pump).
 * Utiliza zlib nativo de Node.js con fallback a herramientas del SO.
 */
function unzipPptx(zipPath, targetDir) {
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  const resolvedTargetDir = path.resolve(targetDir);

  // Intento 1: Descompresión binaria en Node.js puro usando zlib
  try {
    const buf = fs.readFileSync(zipPath);
    let offset = 0;
    let extractedCount = 0;
    let needsOsFallback = false;

    while (offset < buf.length - 30) {
      if (buf.readUInt32LE(offset) !== 0x04034b50) {
        break;
      }

      const flags = buf.readUInt16LE(offset + 6);
      const method = buf.readUInt16LE(offset + 8);
      const compSize = buf.readUInt32LE(offset + 18);
      const nameLen = buf.readUInt16LE(offset + 26);
      const extraLen = buf.readUInt16LE(offset + 28);

      // Si el ZIP usa data descriptors (bit 3) con compSize=0 en el header local, delegar al extractor ZIP completo del SO
      if ((flags & 0x0008) !== 0 && compSize === 0) {
        needsOsFallback = true;
        break;
      }

      const fileName = buf.toString('utf8', offset + 30, offset + 30 + nameLen);
      const dataOffset = offset + 30 + nameLen + extraLen;

      if (!fileName.endsWith('/') && compSize > 0) {
        const outFilePath = path.resolve(resolvedTargetDir, fileName);
        if (!outFilePath.startsWith(resolvedTargetDir + path.sep)) {
          throw new Error(`Entrada ZIP inválida fuera del directorio de destino: ${fileName}`);
        }

        const outDir = path.dirname(outFilePath);
        if (!fs.existsSync(outDir)) {
          fs.mkdirSync(outDir, { recursive: true });
        }

        const compData = buf.subarray(dataOffset, dataOffset + compSize);
        let uncompData;

        if (method === 0) {
          uncompData = compData;
        } else if (method === 8) {
          uncompData = zlib.inflateRawSync(compData);
        }

        if (uncompData) {
          fs.writeFileSync(outFilePath, uncompData);
          extractedCount++;
        }
      }

      offset = dataOffset + compSize;
    }

    if (!needsOsFallback && extractedCount > 0 && fs.existsSync(path.join(resolvedTargetDir, 'ppt', 'presentation.xml'))) {
      return true;
    }
  } catch {}

  // Intento 2: Herramientas del Sistema Operativo (.NET ZipFile en Windows / unzip en Linux)
  // Nota: Expand-Archive en PowerShell 5.1 rechaza extensiones .pptx; ZipFile funciona con cualquier ZIP/PPTX
  if (process.platform === 'win32') {
    const safeZip = zipPath.replace(/'/g, "''");
    const safeTarget = resolvedTargetDir.replace(/'/g, "''");
    const psCmd = `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${safeZip}', '${safeTarget}')`;
    if (fs.existsSync(resolvedTargetDir)) {
      fs.rmSync(resolvedTargetDir, { recursive: true, force: true });
    }
    execSync(`powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "${psCmd}"`, {
      stdio: 'pipe',
      timeout: 60000
    });
    return true;
  } else {
    execSync(`unzip -q -o "${zipPath}" -d "${resolvedTargetDir}"`, {
      stdio: 'pipe',
      timeout: 60000
    });
    return true;
  }
}

function isCommandAvailable(cmd) {
  try {
    const isWin = process.platform === 'win32';
    const checkCmd = isWin ? `where ${cmd}` : `which ${cmd}`;
    execSync(checkCmd, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function escapeXml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

/**
 * Resuelve el orden exacto de diapositivas de un PPTX descomprimido
 */
function readPptxStructure(tempDir) {
  const presXmlPath = path.join(tempDir, 'ppt', 'presentation.xml');
  const presRelsPath = path.join(tempDir, 'ppt', '_rels', 'presentation.xml.rels');

  if (!fs.existsSync(presXmlPath)) {
    throw new Error('El archivo no tiene el formato estándar de presentación PowerPoint.');
  }

  const presXml = fs.readFileSync(presXmlPath, 'utf8');

  const relsMap = {};
  if (fs.existsSync(presRelsPath)) {
    const relsXml = fs.readFileSync(presRelsPath, 'utf8');
    const relMatches = relsXml.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g);
    for (const match of relMatches) {
      relsMap[match[1]] = match[2];
    }
  }

  const slideOrder = [];
  const sldIdMatches = presXml.matchAll(/<p:sldId[^>]*r:id="([^"]+)"/g);
  for (const match of sldIdMatches) {
    const target = relsMap[match[1]];
    if (target) {
      slideOrder.push(target.replace(/^\/?ppt\//, '').replace(/^slides\//, ''));
    }
  }

  const slidesDir = path.join(tempDir, 'ppt', 'slides');
  let slideFiles = [];
  if (slideOrder.length > 0) {
    slideFiles = slideOrder;
  } else if (fs.existsSync(slidesDir)) {
    slideFiles = fs.readdirSync(slidesDir)
      .filter(f => f.startsWith('slide') && f.endsWith('.xml'))
      .sort((a, b) => {
        const numA = parseInt(a.replace(/\D/g, ''), 10) || 0;
        const numB = parseInt(b.replace(/\D/g, ''), 10) || 0;
        return numA - numB;
      });
  }

  return { slidesDir, slideFiles };
}

/**
 * Extrae bloques de texto y si corresponden al título de la diapositiva
 */
function extractSlideTextBlocksFromXml(xml) {
  const blocks = [];
  const spMatches = xml.matchAll(/<p:sp\b[^>]*>[\s\S]*?<\/p:sp>/g);

  for (const spMatch of spMatches) {
    const spXml = spMatch[0];
    if (!/<(?:p|a):txBody\b[\s\S]*?<a:t\b/.test(spXml)) {
      continue;
    }

    const paragraphs = [];
    const pMatches = spXml.matchAll(/<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/g);
    for (const pMatch of pMatches) {
      const textPieces = [];
      const tMatches = pMatch[1].matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g);
      for (const tMatch of tMatches) {
        textPieces.push(unescapeXml(tMatch[1]));
      }
      const line = textPieces.join('').trim();
      if (line) paragraphs.push(line);
    }

    if (!paragraphs.length) continue;

    blocks.push({
      isTitle: /<p:ph\b[^>]*type="(?:title|ctrTitle)"/i.test(spXml),
      text: paragraphs.join('\n')
    });
  }

  return blocks;
}

/**
 * Genera una diapositiva vectorial Full HD (1920x1080) limpia, elegante y de alto contraste
 * respetando el color de fondo original del documento si fue definido.
 */
function generateSlideSvg({ slideNumber, totalSlides, title, text, bgColor = '#0b0f19' }) {
  const safeTitle = escapeXml(title || `Diapositiva ${slideNumber}`);
  const rawLines = (text || '').split('\n').map(l => l.trim()).filter(Boolean);

  // Calcular luminancia del fondo para contrastar texto automáticamente
  let isLightBg = false;
  const hex = bgColor.replace('#', '');
  if (hex.length === 6) {
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b);
    isLightBg = luminance > 140;
  }

  const textColor = isLightBg ? '#0f172a' : '#f8fafc';
  const titleColor = isLightBg ? '#020617' : '#ffffff';
  const subtitleColor = isLightBg ? '#475569' : '#94a3b8';
  const chipBg = isLightBg ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.1)';
  const shadowFilter = isLightBg ? '' : 'filter="url(#shadow)"';

  const wrappedLines = [];
  for (const line of rawLines) {
    if (line.length <= 58) {
      wrappedLines.push(line);
    } else {
      const words = line.split(' ');
      let current = '';
      for (const w of words) {
        if ((current + ' ' + w).trim().length > 58) {
          if (current) wrappedLines.push(current);
          current = w;
        } else {
          current = (current + ' ' + w).trim();
        }
      }
      if (current) wrappedLines.push(current);
    }
  }

  const maxLines = Math.min(wrappedLines.length, 10);
  const displayLines = wrappedLines.slice(0, maxLines);
  const startY = displayLines.length <= 4 ? 470 : 380 - (displayLines.length * 14);
  const lineHeight = 66;

  const tspans = displayLines.map((l, idx) => {
    return `<tspan x="960" y="${startY + (idx * lineHeight)}">${escapeXml(l)}</tspan>`;
  }).join('\n      ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="1920" height="1080">
  <defs>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#000000" flood-opacity="0.7"/>
    </filter>
  </defs>

  <!-- Fondo respetado de la diapositiva -->
  <rect width="1920" height="1080" fill="${bgColor}"/>

  <!-- Indicador sutil de Diapositiva -->
  <rect x="90" y="75" width="170" height="34" rx="6" fill="${chipBg}"/>
  <text x="175" y="98" fill="${subtitleColor}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="600" letter-spacing="1px" text-anchor="middle">DIAPOSITIVA ${slideNumber}/${totalSlides}</text>

  <!-- Título de la Diapositiva -->
  <text x="960" y="240" fill="${titleColor}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="56" font-weight="700" text-anchor="middle" ${shadowFilter}>${safeTitle}</text>

  <!-- Contenido / Texto Bíblico / Puntos -->
  <text fill="${textColor}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="38" font-weight="500" text-anchor="middle" ${shadowFilter}>
      ${tspans}
  </text>
</svg>`;
}

/**
 * BIBLE — PresentationConverter
 * Conversor universal y autónomo de presentaciones PowerPoint (PPTX/PPT), documentos PDF e imágenes.
 * Ofrece 3 capas de ejecución inteligente:
 * 1. Microsoft PowerPoint COM Automation (Nativo en Windows con Office instalado).
 * 2. LibreOffice headless (si está instalado en el sistema).
 * 3. Motor Nativo Autónomo BIBLE (100% puro, sin requerir software externo ni descargas al usuario).
 */
class PresentationConverter {
  /**
   * Detecta la ubicación de LibreOffice / soffice si está disponible
   * @returns {string|null} Ruta física al ejecutable o comando, o null.
   */
  static findLibreOfficeExecutable() {
    const isWin = process.platform === 'win32';

    if (isWin) {
      const candidates = [
        process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'LibreOffice', 'program', 'soffice.exe'),
        process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'LibreOffice', 'program', 'soffice.exe'),
        process.env.ProgramW6432 && path.join(process.env.ProgramW6432, 'LibreOffice', 'program', 'soffice.exe'),
        process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'LibreOffice', 'program', 'soffice.exe'),
        'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
        'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'
      ].filter(Boolean);

      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
      }

      try {
        const out = execSync('where soffice.exe', { stdio: 'pipe' }).toString().trim().split(/\r?\n/)[0];
        if (out && fs.existsSync(out)) return out;
      } catch {}

      try {
        const out = execSync('where libreoffice.exe', { stdio: 'pipe' }).toString().trim().split(/\r?\n/)[0];
        if (out && fs.existsSync(out)) return out;
      } catch {}

      return null;
    }

    // Linux Mint / Unix (nativo, /usr/bin, Snap o Flatpak)
    if (isCommandAvailable('libreoffice')) return 'libreoffice';
    if (isCommandAvailable('soffice')) return 'soffice';
    for (const candidate of ['/usr/bin/libreoffice', '/usr/bin/soffice', '/usr/local/bin/libreoffice', '/snap/bin/libreoffice']) {
      if (fs.existsSync(candidate)) return candidate;
    }
    try {
      execSync('flatpak info org.libreoffice.LibreOffice', { stdio: 'ignore' });
      return 'flatpak run org.libreoffice.LibreOffice';
    } catch {}
    return null;
  }

  /**
   * Convierte presentación usando Microsoft PowerPoint COM Automation en Windows (invisible y nativo)
   * @param {string} sourceFilePath Ruta física del archivo PPTX/PPT
   * @param {string} targetDir Directorio de destino
   * @returns {Array|null} Lista de diapositivas o null si no está disponible
   */
  static convertWithPowerPointCom(sourceFilePath, targetDir) {
    if (process.platform !== 'win32') return null;

    const tempPsPath = path.join(targetDir, `_ppt_com_${Date.now()}.ps1`);
    const psScript = `
$ErrorActionPreference = 'Stop'
$sourceFullPath = [System.IO.Path]::GetFullPath('${sourceFilePath.replace(/'/g, "''")}')
$targetFullPath = [System.IO.Path]::GetFullPath('${targetDir.replace(/'/g, "''")}')

try {
    $ppt = New-Object -ComObject PowerPoint.Application
} catch {
    exit 2
}

try {
    # Abrir presentación en segundo plano sin ventana visible:
    # ReadOnly = -1, Untitled = 0, WithWindow = 0
    # No asignar $ppt.Visible = $false ya que PowerPoint COM lanza excepción deliberada
    $pres = $ppt.Presentations.Open($sourceFullPath, -1, 0, 0)
    $slideCount = $pres.Slides.Count
    if ($slideCount -eq 0) {
        try { $pres.Close() } catch {}
        try { $ppt.Quit() } catch {}
        exit 4
    }

    $i = 1
    foreach ($slide in $pres.Slides) {
        $slideName = "slide-{0:D3}.png" -f $i
        $outPath = Join-Path $targetFullPath $slideName
        # Exportar cada diapositiva en Full HD 1080p nativo preservando 100% de fuentes, colores, fondos y diseño
        $slide.Export($outPath, "PNG", 1920, 1080)
        $i++
    }

    $pres.Close()
    $ppt.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) | Out-Null
    Write-Output "OK:$slideCount"
    exit 0
} catch {
    try { if ($pres) { $pres.Close() } } catch {}
    try { if ($ppt) { $ppt.Quit() } } catch {}
    exit 3
}
`;

    try {
      fs.writeFileSync(tempPsPath, psScript, 'utf8');
      const out = execSync(`powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${tempPsPath}"`, {
        stdio: 'pipe',
        timeout: 90000
      }).toString();

      if (!out.includes('OK:')) return null;

      // Buscar archivos slide-*.png generados directamente
      let exportedFiles = fs.readdirSync(targetDir)
        .filter(f => /^slide-\d{3}\.png$/i.test(f))
        .sort((a, b) => {
          const numA = parseInt(a.replace(/\D/g, ''), 10) || 0;
          const numB = parseInt(b.replace(/\D/g, ''), 10) || 0;
          return numA - numB;
        });

      // Si por alguna razón PowerPoint guardó con nombres Diapositiva*.png o en subcarpeta, normalizarlos
      if (!exportedFiles.length) {
        const anyImages = fs.readdirSync(targetDir)
          .filter(f => /\.(png|jpe?g)$/i.test(f))
          .sort((a, b) => {
            const numA = parseInt(a.replace(/\D/g, ''), 10) || 0;
            const numB = parseInt(b.replace(/\D/g, ''), 10) || 0;
            return numA - numB;
          });

        anyImages.forEach((file, index) => {
          const ext = path.extname(file).toLowerCase();
          const normName = `slide-${String(index + 1).padStart(3, '0')}${ext}`;
          if (file !== normName) {
            fs.renameSync(path.join(targetDir, file), path.join(targetDir, normName));
          }
        });

        exportedFiles = fs.readdirSync(targetDir)
          .filter(f => /^slide-\d{3}\.(png|jpe?g)$/i.test(f))
          .sort((a, b) => {
            const numA = parseInt(a.replace(/\D/g, ''), 10) || 0;
            const numB = parseInt(b.replace(/\D/g, ''), 10) || 0;
            return numA - numB;
          });
      }

      if (!exportedFiles.length) return null;

      const pptxMeta = /\.pptx$/i.test(sourceFilePath)
        ? PresentationConverter.extractPptxMetadata(sourceFilePath)
        : [];

      const slides = [];
      exportedFiles.forEach((file, index) => {
        const meta = pptxMeta[index] || {};
        const fallbackTitle = `Diapositiva ${index + 1}`;
        const title = meta.title || fallbackTitle;
        const text = meta.text || '';
        slides.push({
          slideIndex: index,
          imagePath: file,
          slide_image_path: file,
          baseImagePath: file,
          title,
          slide_title: title,
          text,
          slide_text: text,
          notes: meta.notes || fallbackTitle
        });
      });

      return slides.length ? slides : null;
    } catch {
      return null;
    } finally {
      if (fs.existsSync(tempPsPath)) {
        try { fs.unlinkSync(tempPsPath); } catch {}
      }
    }
  }

  /**
   * En Windows 10/11: Convierte un PDF en imágenes PNG individuales usando la API nativa
   * de Windows Runtime (Windows.Data.Pdf.PdfDocument) a través de PowerShell, sin dependencias externas.
   */
  static convertPdfToImagesWindows(pdfPath, targetDir) {
    const psScript = `
$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName 'System.Runtime.WindowsRuntime'
} catch {}

$pdfFullPath = [System.IO.Path]::GetFullPath('${pdfPath.replace(/'/g, "''")}')
$targetFullPath = [System.IO.Path]::GetFullPath('${targetDir.replace(/'/g, "''")}')

if (-not (Test-Path $pdfFullPath)) {
    Write-Error "PDF no encontrado: $pdfFullPath"
    exit 1
}

$storageFileAsync = [Windows.Storage.StorageFile]::GetFileFromPathAsync($pdfFullPath)
$storageFile = $storageFileAsync.GetAwaiter().GetResult()

$pdfDocAsync = [Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($storageFile)
$pdfDoc = $pdfDocAsync.GetAwaiter().GetResult()

$pageCount = $pdfDoc.PageCount
if ($pageCount -eq 0) {
    Write-Error "El documento no contiene diapositivas."
    exit 1
}

for ($i = 0; $i -lt $pageCount; $i++) {
    $pageNum = $i + 1
    $slideName = "slide-{0:D3}.png" -f $pageNum
    $outPath = Join-Path $targetFullPath $slideName

    $page = $pdfDoc.GetPage([uint32]$i)
    $stream = $null
    $reader = $null

    try {
        $renderOptions = New-Object Windows.Data.Pdf.PdfPageRenderOptions
        $renderOptions.DestinationWidth = 1920
        $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream

        $renderAsync = $page.RenderToStreamAsync($stream, $renderOptions)
        $renderAsync.GetAwaiter().GetResult()

        $inputStream = $stream.GetInputStreamAt(0)
        $reader = New-Object Windows.Storage.Streams.DataReader($inputStream)
        $loadAsync = $reader.LoadAsync([uint32]$stream.Size)
        $loadAsync.GetAwaiter().GetResult()

        $bytes = New-Object byte[]([int]$stream.Size)
        $reader.ReadBytes($bytes)
        [System.IO.File]::WriteAllBytes($outPath, $bytes)
    }
    finally {
        if ($reader) { $reader.Dispose() }
        if ($stream) { $stream.Dispose() }
        if ($page)   { $page.Dispose() }
    }
}
Write-Output "OK:$pageCount"
`;

    const tempPsPath = path.join(targetDir, `_convert_${Date.now()}.ps1`);
    try {
      fs.writeFileSync(tempPsPath, psScript, 'utf-8');
      execSync(`powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${tempPsPath}"`, {
        stdio: 'pipe',
        timeout: 120000
      });
    } catch (psErr) {
      throw new Error(`Error al renderizar diapositivas en Windows: ${psErr.message}`);
    } finally {
      if (fs.existsSync(tempPsPath)) {
        try { fs.unlinkSync(tempPsPath); } catch {}
      }
    }
  }

  /**
   * MOTOR NATIVO AUTÓNOMO DE BIBLE (CERO DEPENDENCIAS EXTERNAS)
   * Extrae la estructura OpenXML de una presentación PPTX directamente,
   * recupera títulos, párrafos, notas y gráficos incrustados, y genera
   * diapositivas Full HD listas para emisión.
   */
  static async extractPptxNative(sourceFilePath, targetDir) {
    const tempDir = path.join(targetDir, `_pptx_extract_${Date.now()}`);
    try {
      unzipPptx(sourceFilePath, tempDir);
      const { slidesDir, slideFiles } = readPptxStructure(tempDir);

      if (!slideFiles.length) {
        throw new Error('La presentación PowerPoint no contiene diapositivas procesables.');
      }

      const slides = [];
      const total = slideFiles.length;

      for (let i = 0; i < total; i++) {
        const slideFile = slideFiles[i];
        const slideXmlPath = path.join(slidesDir, slideFile);
        if (!fs.existsSync(slideXmlPath)) continue;

        const xml = fs.readFileSync(slideXmlPath, 'utf8');
        const textBlocks = extractSlideTextBlocksFromXml(xml);

        // Extraer párrafos de texto limpios
        const paragraphs = [];
        const pMatches = xml.matchAll(/<a:p[\s>](.*?)<\/a:p>/gs);
        for (const pMatch of pMatches) {
          const pContent = pMatch[1];
          const textPieces = [];
          const tMatches = pContent.matchAll(/<a:t[^>]*>(.*?)<\/a:t>/g);
          for (const tMatch of tMatches) {
            textPieces.push(unescapeXml(tMatch[1]));
          }
          const line = textPieces.join('').trim();
          if (line) paragraphs.push(line);
        }

        // Extraer título explícito o implícito
        let title = '';
        const titleBlock = textBlocks.find(b => b.isTitle);
        if (titleBlock) {
          title = titleBlock.text.replace(/\n+/g, ' ').trim();
        }

        if (!title && paragraphs.length > 0) {
          title = paragraphs[0];
        }
        if (!title) {
          title = `Diapositiva ${i + 1}`;
        }

        let bodyParagraphs = paragraphs;
        if (paragraphs.length > 0 && paragraphs[0] === title) {
          bodyParagraphs = paragraphs.slice(1);
        }
        const bodyText = bodyParagraphs.join('\n');

        // Extraer notas de orador
        let notesText = '';
        const notesFile = path.join(tempDir, 'ppt', 'notesSlides', `notesSlide${i + 1}.xml`);
        if (fs.existsSync(notesFile)) {
          const notesXml = fs.readFileSync(notesFile, 'utf8');
          const nMatches = notesXml.matchAll(/<a:t[^>]*>(.*?)<\/a:t>/g);
          const nPieces = [];
          for (const n of nMatches) nPieces.push(unescapeXml(n[1]));
          notesText = nPieces.join(' ').trim();
        }

        // Buscar imagen incrustada de la diapositiva en slide rels (fondos, imágenes y diseños)
        const slideRelsPath = path.join(slidesDir, '_rels', `${slideFile}.rels`);
        let primaryImagePath = null;

        if (fs.existsSync(slideRelsPath)) {
          const relsXml = fs.readFileSync(slideRelsPath, 'utf8');
          const imgMatches = relsXml.matchAll(/<Relationship[^>]*Target="([^"]*(?:media\/[^"]+\.(?:png|jpe?g|webp|gif|bmp|svg)))"/gi);
          for (const m of imgMatches) {
            const relTarget = m[1].replace(/^\.\.\//, '');
            const candidate = path.join(tempDir, 'ppt', relTarget);
            if (fs.existsSync(candidate)) {
              primaryImagePath = candidate;
              break;
            }
          }
        }

        const slideIndexStr = String(i + 1).padStart(3, '0');
        let finalFilename = '';

        if (primaryImagePath) {
          // Si la diapositiva incluye un diseño o imagen gráfica original, conservarla al 100%
          const imgExt = path.extname(primaryImagePath).toLowerCase();
          finalFilename = `slide-${slideIndexStr}${imgExt}`;
          fs.copyFileSync(primaryImagePath, path.join(targetDir, finalFilename));
        } else {
          // Extraer color de fondo real del XML de la diapositiva si existe
          let slideBgColor = '#0b0f19';
          const colorMatch = xml.match(/<a:srgbClr\s+val="([A-Fa-f0-9]{6})"/i);
          if (colorMatch) {
            slideBgColor = `#${colorMatch[1]}`;
          }

          finalFilename = `slide-${slideIndexStr}.svg`;
          const svgContent = generateSlideSvg({
            slideNumber: i + 1,
            totalSlides: total,
            title,
            text: bodyText || title,
            bgColor: slideBgColor
          });
          fs.writeFileSync(path.join(targetDir, finalFilename), svgContent, 'utf8');
        }

        slides.push({
          slideIndex: i,
          imagePath: finalFilename,
          slide_image_path: finalFilename,
          baseImagePath: finalFilename,
          title,
          slide_title: title,
          text: bodyText,
          slide_text: bodyText,
          notes: notesText || paragraphs.join('\n') || `Diapositiva ${i + 1}`
        });
      }

      return slides;
    } finally {
      if (fs.existsSync(tempDir)) {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
      }
    }
  }

  /**
   * Conversión mediante LibreOffice headless (cuando está disponible)
   */
  static async convertWithLibreOfficePipeline(sourceFilePath, loExec, targetDir) {
    const tempDir = path.join(targetDir, `_lo_temp_${Date.now()}`);
    fs.mkdirSync(tempDir, { recursive: true });

    try {
      const profileDir = path.join(tempDir, 'lo_profile');
      fs.mkdirSync(profileDir, { recursive: true });

      const isWin = process.platform === 'win32';
      const profileUrl = isWin
        ? `file:///${profileDir.replace(/\\/g, '/')}`
        : `file://${profileDir}`;

      const libreCmd = isWin
        ? `"${loExec}" "-env:UserInstallation=${profileUrl}" --headless --convert-to pdf "${sourceFilePath}" --outdir "${tempDir}"`
        : `${loExec} -env:UserInstallation=${profileUrl} --headless --convert-to pdf "${sourceFilePath}" --outdir "${tempDir}"`;

      execSync(libreCmd, { stdio: 'pipe', timeout: 90000 });

      const baseName = path.basename(sourceFilePath, path.extname(sourceFilePath));
      let convertedPdf = path.join(tempDir, `${baseName}.pdf`);

      if (!fs.existsSync(convertedPdf)) {
        const anyPdf = fs.readdirSync(tempDir).find(f => f.toLowerCase().endsWith('.pdf'));
        if (anyPdf) {
          convertedPdf = path.join(tempDir, anyPdf);
        } else {
          throw new Error('LibreOffice no generó el PDF de la presentación.');
        }
      }

      const pdfSlides = await PresentationConverter.convertPdfToSlides(convertedPdf, targetDir);
      if (/\.pptx$/i.test(sourceFilePath)) {
        const pptxMeta = PresentationConverter.extractPptxMetadata(sourceFilePath);
        return pdfSlides.map((slide, idx) => {
          const meta = pptxMeta[idx];
          if (!meta) return slide;
          return {
            ...slide,
            baseImagePath: slide.imagePath,
            title: meta.title || slide.title,
            slide_title: meta.title || slide.slide_title,
            text: meta.text || slide.text,
            slide_text: meta.text || slide.slide_text,
            notes: meta.notes || slide.notes
          };
        });
      }
      return pdfSlides;
    } finally {
      if (fs.existsSync(tempDir)) {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
      }
    }
  }

  /**
   * Convierte un archivo PDF a diapositivas PNG
   */
  static async convertPdfToSlides(pdfPath, targetDir) {
    const isWin = process.platform === 'win32';

    if (isCommandAvailable('pdftoppm')) {
      const slidePrefix = path.join(targetDir, 'slide');
      const pdftoppmCmd = `pdftoppm -png -r 150 "${pdfPath}" "${slidePrefix}"`;
      execSync(pdftoppmCmd, { stdio: 'pipe', timeout: 60000 });
    } else if (isWin) {
      PresentationConverter.convertPdfToImagesWindows(pdfPath, targetDir);
    } else {
      throw new Error('Para convertir archivos PDF en Linux se requiere pdftoppm instalado.');
    }

    const slideFiles = fs.readdirSync(targetDir)
      .filter(f => f.startsWith('slide-') && f.endsWith('.png'))
      .sort((a, b) => {
        const numA = parseInt(a.replace('slide-', '').replace('.png', ''), 10) || 0;
        const numB = parseInt(b.replace('slide-', '').replace('.png', ''), 10) || 0;
        return numA - numB;
      });

    if (!slideFiles.length) {
      throw new Error('No se pudieron extraer diapositivas del documento PDF.');
    }

    const slides = [];
    const hasPdfToText = isCommandAvailable('pdftotext');

    slideFiles.forEach((file, index) => {
      const pageNum = index + 1;
      let pageText = '';

      if (hasPdfToText) {
        try {
          const textBuf = execSync(`pdftotext "${pdfPath}" -f ${pageNum} -l ${pageNum} -`, { timeout: 8000 });
          pageText = textBuf.toString('utf-8').trim();
        } catch {
          pageText = '';
        }
      }

      const lines = pageText.split('\n').map(l => l.trim()).filter(Boolean);
      const slideTitle = lines[0] || `Diapositiva ${pageNum}`;
      const slideBody = lines.slice(1).join('\n') || pageText;

      slides.push({
        slideIndex: index,
        imagePath: file,
        slide_image_path: file,
        title: slideTitle,
        slide_title: slideTitle,
        text: slideBody,
        slide_text: slideBody,
        notes: pageText || `Diapositiva ${pageNum}`
      });
    });

    return slides;
  }

  /**
   * Convierte un archivo PDF o PowerPoint a un conjunto de diapositivas
   * @param {string} sourceFilePath Ruta física del archivo de origen
   * @param {string} targetDir Directorio de destino
   * @returns {Promise<Array>} Lista de diapositivas procesadas
   */
  static async convertToSlides(sourceFilePath, targetDir) {
    if (!fs.existsSync(sourceFilePath)) {
      throw new Error(`Archivo no encontrado: ${sourceFilePath}`);
    }

    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const ext = path.extname(sourceFilePath).toLowerCase();
    const isWin = process.platform === 'win32';

    // 1. PRESENTACIONES POWERPOINT (.pptx y .ppt)
    if (ext === '.pptx' || ext === '.ppt') {
      // Intento 1: Microsoft PowerPoint COM Automation (Nativo en Windows con Office instalado)
      if (isWin) {
        try {
          const comSlides = PresentationConverter.convertWithPowerPointCom(sourceFilePath, targetDir);
          if (comSlides && comSlides.length) {
            return comSlides;
          }
        } catch (comErr) {
          console.warn('[PresentationConverter] PowerPoint COM no disponible:', comErr.message);
        }
      }

      // Intento 2: LibreOffice (si está instalado en el equipo)
      const loExec = PresentationConverter.findLibreOfficeExecutable();
      if (loExec) {
        try {
          return await PresentationConverter.convertWithLibreOfficePipeline(sourceFilePath, loExec, targetDir);
        } catch (loErr) {
          console.warn('[PresentationConverter] LibreOffice falló, pasando a motor nativo:', loErr.message);
        }
      }

      // Intento 3: Motor Nativo Autónomo BIBLE (100% Sin dependencias ni software externo)
      if (ext === '.pptx') {
        return await PresentationConverter.extractPptxNative(sourceFilePath, targetDir);
      }

      throw new Error(
        'El archivo seleccionado tiene formato antiguo .ppt (PowerPoint 97-2003).\n\n' +
        'Por favor ábrelo en PowerPoint y elige "Guardar como" formato .pptx o formato Imágenes (PNG/JPG) para importarlo directamente.'
      );
    }

    // 2. DOCUMENTOS PDF (.pdf)
    if (ext === '.pdf') {
      return await PresentationConverter.convertPdfToSlides(sourceFilePath, targetDir);
    }

    // 3. ARCHIVOS DE IMAGEN
    return PresentationConverter.importImageFiles([sourceFilePath], targetDir);
  }

  /**
   * Importa un conjunto de imágenes existentes como diapositivas
   */
  static importImageFiles(filePaths, targetDir) {
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const validExts = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.jfif', '.svg', '.avif', '.tif', '.tiff', '.ico'];
    const filteredPaths = filePaths.filter(fp => validExts.includes(path.extname(fp).toLowerCase()));

    filteredPaths.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

    const slides = [];
    filteredPaths.forEach((srcPath, index) => {
      const ext = path.extname(srcPath).toLowerCase();
      const filename = `slide-${String(index + 1).padStart(3, '0')}${ext}`;
      const destPath = path.join(targetDir, filename);
      fs.copyFileSync(srcPath, destPath);

      const title = path.basename(srcPath, ext);

      slides.push({
        slideIndex: index,
        imagePath: filename,
        slide_image_path: filename,
        baseImagePath: filename,
        title,
        slide_title: title,
        text: '',
        slide_text: '',
        notes: `Diapositiva ${index + 1}: ${title}`
      });
    });

    return slides;
  }

  /**
   * Extrae títulos, textos y notas de cada diapositiva de un .pptx para el índice y el modo Fondo del Culto
   */
  static extractPptxMetadata(sourceFilePath) {
    if (!sourceFilePath || !fs.existsSync(sourceFilePath) || !/\.pptx$/i.test(sourceFilePath)) {
      return [];
    }

    const tempDir = path.join(path.dirname(sourceFilePath), `_pptx_meta_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    try {
      unzipPptx(sourceFilePath, tempDir);
      const { slidesDir, slideFiles } = readPptxStructure(tempDir);

      return slideFiles.map((slideFile, i) => {
        const slideXmlPath = path.join(slidesDir, slideFile);
        if (!fs.existsSync(slideXmlPath)) {
          return { slideIndex: i, title: `Diapositiva ${i + 1}`, text: '', notes: '' };
        }
        const xml = fs.readFileSync(slideXmlPath, 'utf8');
        const textBlocks = extractSlideTextBlocksFromXml(xml);

        const titleBlock = textBlocks.find(b => b.isTitle);
        let title = titleBlock ? titleBlock.text.replace(/\n+/g, ' ').trim() : '';
        const allTextBlocks = textBlocks.map(b => b.text).filter(Boolean);
        if (!title && allTextBlocks.length > 0) {
          title = allTextBlocks[0].split('\n')[0].trim();
        }
        if (!title) title = `Diapositiva ${i + 1}`;

        const bodyBlocks = allTextBlocks.filter((t, idx) => !(idx === 0 && t.replace(/\n+/g, ' ').trim() === title));
        const bodyText = bodyBlocks.join('\n\n');

        let notesText = '';
        const notesFile = path.join(tempDir, 'ppt', 'notesSlides', `notesSlide${i + 1}.xml`);
        if (fs.existsSync(notesFile)) {
          const notesXml = fs.readFileSync(notesFile, 'utf8');
          const nMatches = notesXml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g);
          const nPieces = [];
          for (const n of nMatches) nPieces.push(unescapeXml(n[1]));
          notesText = nPieces.join(' ').trim();
        }

        return {
          slideIndex: i,
          title,
          text: bodyText,
          notes: notesText || allTextBlocks.join('\n') || `Diapositiva ${i + 1}`
        };
      });
    } catch (err) {
      console.warn('[PresentationConverter] No se pudo extraer metadata OpenXML del PPTX:', err.message);
      return [];
    } finally {
      if (fs.existsSync(tempDir)) {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
      }
    }
  }

  /**
   * Extrae objetos editables reales de PowerPoint (.pptx) como escena vectorial 1920x1080 usando pptxtojson (MIT)
   */
  static async extractPptxScene(pptxPath, slideIndex = null) {
    const parsed = await parsePptxToEditorScene(pptxPath);
    if (typeof slideIndex === 'number' && slideIndex >= 0) {
      return {
        width: parsed.width,
        height: parsed.height,
        themeColors: parsed.themeColors,
        usedFonts: parsed.usedFonts,
        slideCount: parsed.slides.length,
        slide: parsed.slides[slideIndex] || null
      };
    }
    return parsed;
  }

  /**
   * Genera o sobrescribe un archivo .pptx real desde escenas vectoriales editadas usando PptxGenJS (MIT)
   */
  static async exportScenesToPptx(scenes, outPptxPath) {
    return await buildPptxFromEditorScenes(scenes, outPptxPath);
  }

  /**
   * Abre un archivo .pptx directamente en LibreOffice Impress (MPL 2.0) en Linux o Windows
   */
  static launchLibreOfficeImpress(pptxPath) {
    if (!pptxPath || !fs.existsSync(pptxPath)) {
      throw new Error('Archivo PowerPoint (.pptx) no encontrado.');
    }
    const loExec = PresentationConverter.findLibreOfficeExecutable();
    if (!loExec) {
      throw new Error(
        'LibreOffice Impress no está instalado en este equipo.\n\n' +
        'Puedes usar el editor integrado tipo PowerPoint dentro de IMA o instalar LibreOffice gratis (licencia MPL 2.0) desde libreoffice.org.'
      );
    }

    const args = ['--impress', '--norestore', pptxPath];
    let command = loExec;
    let spawnArgs = args;
    if (loExec.startsWith('flatpak run ')) {
      const parts = loExec.split(/\s+/);
      command = parts[0];
      spawnArgs = [...parts.slice(1), ...args];
    }

    const child = spawn(command, spawnArgs, {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
    return { launched: true, executable: loExec, pptxPath };
  }
}

PresentationConverter.generateSlideSvg = generateSlideSvg;

module.exports = PresentationConverter;
