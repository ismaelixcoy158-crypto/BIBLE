const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { DatabaseManager } = require('../../src/database/database.js');
const PreachingRepository = require('../../src/database/repositories/preaching.repository.js');
const PresentationConverter = require('../../src/main/services/presentation-converter.js');
const projectionService = require('../../src/main/services/projection-service.js');
const { PreachingService } = require('../../src/main/services/preaching-service.js');

const TINY_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC';

test('Preaching Slide Editor — Migración 018, Parcheo OpenXML PPTX y Edición No Destructiva', async (t) => {
  const fixtureDir = path.join(__dirname, '../fixtures', `test_preach_editor_${Date.now()}`);
  fs.mkdirSync(fixtureDir, { recursive: true });
  const testDbPath = path.join(fixtureDir, 'editor_test.db');
  const mediaDir = path.join(fixtureDir, 'media', 'preachings');
  fs.mkdirSync(mediaDir, { recursive: true });

  const dbManager = new DatabaseManager(testDbPath);
  const db = dbManager.init();
  const repo = new PreachingRepository(db);
  const service = new PreachingService({ db, mediaDir });

  // Guardar estado previo de projectionService para restaurar al finalizar
  const prevStateSnapshot = JSON.parse(JSON.stringify(projectionService.getState()));

  t.after(() => {
    projectionService.state = prevStateSnapshot;
    dbManager.close();
    if (fs.existsSync(fixtureDir)) {
      try { fs.rmSync(fixtureDir, { recursive: true, force: true }); } catch {}
    }
  });

  await t.test('migración 018 agrega base_image_path, overlays_json y ppt_shapes_json con backfill seguro', () => {
    const sample = repo.getById(1);
    assert.ok(sample);
    assert.ok(sample.slides.length >= 1);
    assert.equal(sample.slides[0].base_image_path, sample.slides[0].slide_image_path);
    assert.deepEqual(sample.slides[0].overlays, []);
    assert.equal(sample.slides[0].isEdited, false);
  });

  await t.test('PresentationConverter extrae metadata y parchea <a:t> en PPTX preservando estilos OpenXML', async () => {
    const { execSync } = require('child_process');
    const pptxSrcDir = path.join(fixtureDir, 'pptx_src');
    fs.mkdirSync(path.join(pptxSrcDir, 'ppt', 'slides'), { recursive: true });
    fs.mkdirSync(path.join(pptxSrcDir, 'ppt', '_rels'), { recursive: true });

    fs.writeFileSync(path.join(pptxSrcDir, '[Content_Types].xml'), `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
</Types>`);

    fs.writeFileSync(path.join(pptxSrcDir, 'ppt', 'presentation.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst>
    <p:sldId id="256" r:id="rId2"/>
    <p:sldId id="257" r:id="rId3"/>
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
</p:presentation>`);

    fs.writeFileSync(path.join(pptxSrcDir, 'ppt', '_rels', 'presentation.xml.rels'), `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
</Relationships>`);

    fs.writeFileSync(path.join(pptxSrcDir, 'ppt', 'slides', 'slide1.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Título Principal"/><p:cNvSpPr/><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="1219200" y="685800"/><a:ext cx="9753600" cy="1371600"/></a:xfrm></p:spPr>
        <p:txBody>
          <a:bodyPr/><a:lstStyle/>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="es-GT" sz="4800" b="1"><a:solidFill><a:srgbClr val="FACC15"/></a:solidFill></a:rPr><a:t>Dios es Amro</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Cita Bíblica"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:txBody>
          <a:bodyPr/><a:lstStyle/>
          <a:p><a:r><a:t>1 Juan 4:8 &amp; Salmos</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`);

    fs.writeFileSync(path.join(pptxSrcDir, 'ppt', 'slides', 'slide2.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree><p:sp><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Segunda Diapositiva Intacta</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
</p:sld>`);

    const testPptxPath = path.join(fixtureDir, 'sermon_test.pptx');
    execSync(`zip -q -r "${testPptxPath}" .`, { cwd: pptxSrcDir });

    const meta = PresentationConverter.extractPptxMetadata(testPptxPath);
    assert.equal(meta.length, 2);
    assert.equal(meta[0].title, 'Dios es Amro');
    assert.equal(meta[0].pptShapes.length, 2);
    assert.equal(meta[0].pptShapes[0].xPct, 10);
    assert.equal(meta[0].pptShapes[0].fontColor, '#FACC15');
    assert.equal(meta[0].pptShapes[1].text, '1 Juan 4:8 & Salmos');

    const patchedPath = path.join(fixtureDir, 'sermon_patched.pptx');
    const result = PresentationConverter.patchPptxSlideText(
      testPptxPath,
      0,
      [{ shapeIndex: 0, text: 'Dios es Amor\nVerdadero' }],
      patchedPath
    );

    assert.equal(result.title, 'Dios es Amor Verdadero');
    assert.equal(result.pptShapes[0].text, 'Dios es Amor\nVerdadero');
    assert.equal(result.pptShapes[0].fontColor, '#FACC15', 'Debe preservar el color original de la fuente');
    assert.equal(result.pptShapes[1].text, '1 Juan 4:8 & Salmos', 'La otra forma de texto debe permanecer intacta');

    // Verificar que la diapositiva 2 no sufrió cambios
    const metaAfter = PresentationConverter.extractPptxMetadata(patchedPath);
    assert.equal(metaAfter[1].pptShapes[0].text, 'Segunda Diapositiva Intacta');
  });

  await t.test('PreachingService.updateSlide guarda overlay PNG no destructivo y refresca TV en vivo sin sobrescribir transición 3D', async () => {
    const presFolder = 'pres_editor_live_1';
    const absPresFolder = path.join(mediaDir, presFolder);
    fs.mkdirSync(absPresFolder, { recursive: true });

    const origFile = 'slide-001.svg';
    fs.writeFileSync(path.join(absPresFolder, origFile), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><rect width="1920" height="1080" fill="#111827"/></svg>');

    const created = repo.create({
      title: 'Sermón Editable en Vivo',
      original_filename: 'sermon.pptx',
      file_type: 'pptx',
      slides: [
        {
          imagePath: `${presFolder}/${origFile}`,
          baseImagePath: `${presFolder}/${origFile}`,
          title: 'Título con errror',
          text: 'Texto con errror',
          notes: 'Nota inicial',
          pptShapes: [{ shapeIndex: 0, name: 'Título', isTitle: true, text: 'Título con errror' }]
        }
      ]
    });

    // Activar transición 3D ('flip') y proyectar diapositiva 0
    projectionService.updateSlideTransition('flip', 'preaching');
    service.setSlideTransition('flip');
    service.projectSlide(created.id, 0);

    const liveBefore = projectionService.getState();
    assert.equal(liveBefore.moduleTransitions.preaching, 'flip');

    const overlays = [
      { id: 'ov_1', text: 'Título Corregido', xPct: 12, yPct: 30, wPct: 76, bgMode: 'solid', bgColor: '#111827' }
    ];

    const updatedRes = await service.updateSlide({
      preachingId: created.id,
      slideIndex: 0,
      slideTitle: 'Título Corregido',
      slideText: 'Texto Corregido',
      notes: 'Nota corregida',
      overlays,
      pptShapes: [{ shapeIndex: 0, name: 'Título', isTitle: true, text: 'Título Corregido' }],
      patchPptx: false,
      compositePngBase64: TINY_PNG_BASE64
    });

    assert.equal(updatedRes.slide.isEdited, true);
    assert.equal(updatedRes.slide.base_image_path, `${presFolder}/${origFile}`, 'Nunca debe perder base_image_path original');
    assert.match(updatedRes.slide.slide_image_path, /slide-001-edit-\d+\.png$/);
    assert.ok(fs.existsSync(path.join(mediaDir, updatedRes.slide.slide_image_path)));
    assert.equal(updatedRes.slide.overlays.length, 1);

    // La proyección en vivo debió actualizar slideUrl suavemente (suppressTransition: true) SIN borrar 'flip' de moduleTransitions
    const liveAfterEdit = projectionService.getState();
    assert.equal(liveAfterEdit.activeContent.slideTransition, 'none');
    assert.equal(liveAfterEdit.moduleTransitions.preaching, 'flip');
    assert.ok(liveAfterEdit.activeContent.slideUrl.includes('slide-001-edit-'));

    // Restaurar original debe eliminar la imagen temporal y recuperar exactamente base_image_path y proyección original
    const editDiskPath = path.join(mediaDir, updatedRes.slide.slide_image_path);
    const restoredRes = service.restoreSlideOriginal(created.id, 0);
    assert.equal(restoredRes.slide.isEdited, false);
    assert.equal(restoredRes.slide.slide_image_path, `${presFolder}/${origFile}`);
    assert.deepEqual(restoredRes.slide.overlays, []);
    assert.equal(fs.existsSync(editDiskPath), false, 'Debe limpiar archivo temporal *-edit-*.png al restaurar');

    const liveAfterRestore = projectionService.getState();
    assert.ok(liveAfterRestore.activeContent.slideUrl.endsWith(`/${origFile}`));
  });

  await t.test('PresentationConverter.extractPptxScene y exportScenesToPptx funcionan de punta a punta (pptxtojson + PptxGenJS MIT)', async () => {
    const PptxGenJS = require('pptxgenjs');
    const pptxFile = path.join(fixtureDir, 'real_scene.pptx');
    const pres = new PptxGenJS();
    pres.layout = 'LAYOUT_WIDE';
    const s = pres.addSlide();
    s.background = { color: '0F172A' };
    s.addShape(pres.ShapeType.roundRect, { x: 1, y: 1, w: 6, h: 1.8, fill: { color: '1D4ED8' } });
    s.addText('Texto Editable Pptx', { x: 1.2, y: 1.2, w: 5.6, h: 1.4, fontSize: 42, bold: true, color: 'FACC15', align: 'center' });
    await pres.writeFile({ fileName: pptxFile });

    const extracted = await PresentationConverter.extractPptxScene(pptxFile, 0);
    assert.equal(extracted.width, 1920);
    assert.equal(extracted.height, 1080);
    assert.equal(extracted.slide.fill.color, '#0F172A');
    assert.ok(extracted.slide.objects.some(o => o.kind === 'shape' && o.shapType === 'roundRect'));
    const txtObj = extracted.slide.objects.find(o => o.kind === 'textbox');
    assert.ok(txtObj);
    assert.equal(txtObj.text, 'Texto Editable Pptx');
    assert.equal(txtObj.color, '#FACC15');

    // Crear presentación con original.pptx y probar getSlideEditorScene + updateSlide({ exportToPptx: true })
    const presFolder = 'pres_scene_fabric_1';
    const absFolder = path.join(mediaDir, presFolder);
    fs.mkdirSync(absFolder, { recursive: true });
    fs.copyFileSync(pptxFile, path.join(absFolder, 'original.pptx'));
    fs.writeFileSync(path.join(absFolder, 'slide-001.png'), 'dummy-base');

    const created = repo.create({
      title: 'Sermón PPTX Vectorial',
      original_filename: 'real_scene.pptx',
      file_type: 'pptx',
      slides: [{ imagePath: `${presFolder}/slide-001.png`, baseImagePath: `${presFolder}/slide-001.png`, title: 'Texto Editable Pptx' }]
    });

    const sceneInfo = await service.getSlideEditorScene(created.id, 0);
    assert.equal(sceneInfo.mode, 'pptx-scene');
    assert.equal(sceneInfo.hasPptxFile, true);
    assert.equal(sceneInfo.scene.engine, 'fabric-v1');
    assert.ok(sceneInfo.scene.objects.some(o => o.kind === 'textbox' && o.text === 'Texto Editable Pptx'));

    const editedScene = {
      engine: 'fabric-v1',
      width: 1920,
      height: 1080,
      fill: { type: 'color', color: '#1E293B' },
      objects: [
        { kind: 'shape', shapType: 'roundRect', left: 200, top: 200, width: 1520, height: 220, fill: { type: 'color', color: '#2563EB' }, borderWidth: 0 },
        { kind: 'textbox', left: 240, top: 230, width: 1440, height: 160, text: 'Dios es Fiel en Todo', fontSize: 68, fontFamily: 'Segoe UI', fontWeight: 'bold', color: '#FFFFFF', textAlign: 'center' }
      ],
      fabricJson: { version: '7.4.0', objects: [] }
    };

    const updatedRes = await service.updateSlide({
      preachingId: created.id,
      slideIndex: 0,
      slideTitle: 'Dios es Fiel en Todo',
      sceneData: editedScene,
      compositePngBase64: TINY_PNG_BASE64,
      exportToPptx: true
    });

    assert.equal(updatedRes.slide.isEdited, true);
    assert.equal(updatedRes.slide.editorScene.engine, 'fabric-v1');
    assert.ok(fs.existsSync(path.join(absFolder, 'original.untouched.pptx')), 'Debe respaldar original.untouched.pptx');

    // Re-leer el original.pptx exportado con PptxGenJS para comprobar que el cambio quedó guardado en PowerPoint real
    const reRead = await PresentationConverter.extractPptxScene(path.join(absFolder, 'original.pptx'), 0);
    assert.equal(reRead.slide.fill.color, '#1E293B');
    assert.ok(reRead.slide.objects.some(o => o.kind === 'textbox' && o.text === 'Dios es Fiel en Todo'));
  });

  await t.test('Preload e IPC handlers exponen getEditorScene, pickEditorImage, Impress sync, updateSlide y restoreSlide', () => {
    const preloadSrc = fs.readFileSync(path.join(__dirname, '../../src/preload/preload.js'), 'utf8');
    const ipcSrc = fs.readFileSync(path.join(__dirname, '../../src/main/ipc/register-ipc-handlers.js'), 'utf8');
    assert.match(preloadSrc, /getEditorScene:.*preaching:get-editor-scene/);
    assert.match(preloadSrc, /pickEditorImage:.*preaching:pick-editor-image/);
    assert.match(preloadSrc, /openInImpress:.*preaching:open-impress/);
    assert.match(preloadSrc, /syncFromImpress:.*preaching:sync-impress/);
    assert.match(preloadSrc, /updateSlide:\s*\(payload\)\s*=>\s*ipcRenderer\.invoke\('preaching:update-slide'/);
    assert.match(preloadSrc, /restoreSlide:\s*\(preachingId,\s*slideIndex\)\s*=>\s*ipcRenderer\.invoke\('preaching:restore-slide'/);
    assert.match(ipcSrc, /ipcMain\.handle\('preaching:get-editor-scene'/);
    assert.match(ipcSrc, /ipcMain\.handle\('preaching:open-impress'/);
    assert.match(ipcSrc, /ipcMain\.handle\('preaching:update-slide'/);
    assert.match(ipcSrc, /ipcMain\.handle\('preaching:restore-slide'/);
  });
});

