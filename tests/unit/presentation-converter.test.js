const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const PresentationConverter = require('../../src/main/services/presentation-converter.js');

test('PresentationConverter - Detección de LibreOffice y Conversor de Diapositivas', async (t) => {
  const tempDir = path.join(__dirname, '../fixtures', `test_pres_conv_${Date.now()}`);
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  t.after(() => {
    if (fs.existsSync(tempDir)) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {}
    }
  });

  await t.test('debe detectar la disponibilidad de LibreOffice con findLibreOfficeExecutable', () => {
    const loExec = PresentationConverter.findLibreOfficeExecutable();
    // En este entorno de desarrollo Linux Mint está instalado libreoffice
    if (process.platform === 'linux') {
      assert.ok(loExec === 'libreoffice' || loExec === 'soffice' || typeof loExec === 'string');
    }
  });

  await t.test('debe importar lotes de imágenes existentes ordenándolas naturalmente', () => {
    const img1 = path.join(tempDir, 'slide_b.png');
    const img2 = path.join(tempDir, 'slide_a.png');
    const img3 = path.join(tempDir, 'slide_10.jpg');
    fs.writeFileSync(img1, 'fake-png-1');
    fs.writeFileSync(img2, 'fake-png-2');
    fs.writeFileSync(img3, 'fake-jpg-3');

    const targetSlidesDir = path.join(tempDir, 'imported_slides');
    const slides = PresentationConverter.importImageFiles([img1, img2, img3], targetSlidesDir);

    assert.equal(slides.length, 3);
    assert.equal(slides[0].imagePath, 'slide-001.jpg');
    assert.equal(slides[0].title, 'slide_10'); // Orden natural alfabético/numérico
    assert.equal(slides[1].imagePath, 'slide-002.png');
    assert.equal(slides[1].title, 'slide_a');
    assert.equal(slides[2].imagePath, 'slide-003.png');
    assert.equal(slides[2].title, 'slide_b');
  });

  await t.test('debe fallar limpiamente con archivo inexistente', async () => {
    await assert.rejects(
      async () => {
        await PresentationConverter.convertToSlides('/ruta/inexistente/presentacion.pptx', tempDir);
      },
      /Archivo no encontrado/
    );
  });

  await t.test('debe extraer y procesar diapositivas PPTX de forma nativa sin requerir librerías externas', async () => {
    const { execSync } = require('child_process');
    const pptxDir = path.join(tempDir, 'sample_pptx_struct');
    fs.mkdirSync(path.join(pptxDir, 'ppt', 'slides'), { recursive: true });
    fs.mkdirSync(path.join(pptxDir, 'ppt', '_rels'), { recursive: true });
    fs.mkdirSync(path.join(pptxDir, 'ppt', 'slides', '_rels'), { recursive: true });

    fs.writeFileSync(path.join(pptxDir, 'ppt', 'presentation.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst>
    <p:sldId id="256" r:id="rId2"/>
    <p:sldId id="257" r:id="rId3"/>
  </p:sldIdLst>
</p:presentation>`);

    fs.writeFileSync(path.join(pptxDir, 'ppt', '_rels', 'presentation.xml.rels'), `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
</Relationships>`);

    fs.writeFileSync(path.join(pptxDir, 'ppt', 'slides', 'slide1.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:txBody>
          <a:p><a:r><a:t>Jesucristo es el Señor</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:txBody>
          <a:p><a:r><a:t>Filipenses 2:11</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`);

    fs.writeFileSync(path.join(pptxDir, 'ppt', 'slides', 'slide2.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:txBody>
          <a:p><a:r><a:t>Punto 2: La Esperanza</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:txBody>
          <a:p><a:r><a:t>Permaneced firmes en la fe.</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`);

    const pptxFile = path.join(tempDir, 'test_native.pptx');
    execSync(`cd "${pptxDir}" && zip -r "${pptxFile}" .`, { stdio: 'pipe' });

    const targetDeckDir = path.join(tempDir, 'output_native_deck');
    const slides = await PresentationConverter.extractPptxNative(pptxFile, targetDeckDir);

    assert.equal(slides.length, 2);
    assert.equal(slides[0].title, 'Jesucristo es el Señor');
    assert.ok(slides[0].text.includes('Filipenses 2:11'));
    assert.ok(fs.existsSync(path.join(targetDeckDir, slides[0].imagePath)));

    assert.equal(slides[1].title, 'Punto 2: La Esperanza');
    assert.ok(slides[1].text.includes('Permaneced firmes en la fe.'));
    assert.ok(fs.existsSync(path.join(targetDeckDir, slides[1].imagePath)));
  });
});
