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

test('Preaching Slide Editor — Motor PowerPoint MIT (Fabric.js + pptxtojson + PptxGenJS) y Edición No Destructiva', async (t) => {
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

  await t.test('migración 018 agrega base_image_path y editorScene vacío por defecto', () => {
    const sample = repo.getById(1);
    assert.ok(sample);
    assert.ok(sample.slides.length >= 1);
    assert.equal(sample.slides[0].base_image_path, sample.slides[0].slide_image_path);
    assert.equal(sample.slides[0].editorScene, null);
    assert.equal(sample.slides[0].isEdited, false);
  });

  await t.test('PresentationConverter.extractPptxScene y exportScenesToPptx editan y exportan PPTX multi-diapositiva real sin aplastar otras diapositivas', async () => {
    const PptxGenJS = require('pptxgenjs');
    const pptxFile = path.join(fixtureDir, 'real_scene.pptx');
    const pres = new PptxGenJS();
    pres.layout = 'LAYOUT_WIDE';
    const s = pres.addSlide();
    s.background = { color: '0F172A' };
    s.addShape(pres.ShapeType.roundRect, { x: 1, y: 1, w: 6, h: 1.8, fill: { color: '1D4ED8', transparency: 30 } });
    s.addText('Texto Editable Pptx', { x: 1.2, y: 1.2, w: 5.6, h: 1.4, fontSize: 42, bold: true, color: 'FACC15', align: 'center', valign: 'middle' });
    s.addShape(pres.ShapeType.line, { x: 1, y: 3.4, w: 5, h: 1.2, line: { color: '38BDF8', width: 4 } });
    s.addTable([
      [{ text: 'Libro', options: { bold: true, fill: '1E293B', color: 'FFFFFF' } }, { text: 'Cita', options: { bold: true, fill: '1E293B', color: 'FFFFFF' } }],
      ['Salmos', '23:1']
    ], { x: 1, y: 5.0, w: 6, h: 1.4 });

    const s2 = pres.addSlide();
    s2.background = { color: '1E1B4B' };
    s2.addText('Diapositiva 2 Intacta Editable', { x: 1, y: 2, w: 10, h: 1.5, fontSize: 40, bold: true, color: 'FFFFFF', align: 'center' });
    await pres.writeFile({ fileName: pptxFile });

    const meta = PresentationConverter.extractPptxMetadata(pptxFile);
    assert.equal(meta.length, 2);
    assert.equal(meta[0].title, 'Texto Editable Pptx');

    const extracted = await PresentationConverter.extractPptxScene(pptxFile, 0);
    assert.equal(extracted.width, 1920);
    assert.equal(extracted.height, 1080);
    assert.equal(extracted.slide.fill.color, '#0F172A');
    const roundRectObj = extracted.slide.objects.find(o => o.kind === 'shape' && o.shapType === 'roundRect');
    assert.ok(roundRectObj);
    assert.ok(roundRectObj.opacity < 0.8 && roundRectObj.opacity > 0.6, 'Debe conservar transparencia RGBA del relleno');
    assert.ok(extracted.slide.objects.some(o => o.kind === 'shape' && o.shapType === 'line' && o.path), 'Debe conservar línea diagonal con path vectorial');
    assert.ok(extracted.slide.objects.some(o => o.kind === 'textbox' && o.text === 'Salmos'), 'Debe extraer celdas de tabla como objetos editables');

    const txtObj = extracted.slide.objects.find(o => o.kind === 'textbox' && o.text === 'Texto Editable Pptx');
    assert.ok(txtObj);
    assert.equal(txtObj.color, '#FACC15');
    assert.equal(txtObj.stylesByChar, null, 'Textos uniformes no deben arrastrar overrides por carácter que bloqueen negrita/tamaño');
    assert.ok(txtObj.top > 180, 'Debe respetar vAlign=middle centrando verticalmente el texto dentro de la caja');

    const presFolder = 'pres_scene_fabric_1';
    const absFolder = path.join(mediaDir, presFolder);
    fs.mkdirSync(absFolder, { recursive: true });
    fs.copyFileSync(pptxFile, path.join(absFolder, 'original.pptx'));
    fs.writeFileSync(path.join(absFolder, 'slide-001.png'), 'dummy-base-1');
    fs.writeFileSync(path.join(absFolder, 'slide-002.png'), 'dummy-base-2');

    const created = repo.create({
      title: 'Sermón PPTX Vectorial',
      original_filename: 'real_scene.pptx',
      file_type: 'pptx',
      slides: [
        { imagePath: `${presFolder}/slide-001.png`, baseImagePath: `${presFolder}/slide-001.png`, title: 'Texto Editable Pptx' },
        { imagePath: `${presFolder}/slide-002.png`, baseImagePath: `${presFolder}/slide-002.png`, title: 'Diapositiva 2 Intacta Editable' }
      ]
    });

    // Activar transición 3D ('flip') y proyectar diapositiva 0
    projectionService.updateSlideTransition('flip', 'preaching');
    service.setSlideTransition('flip');
    service.projectSlide(created.id, 0);
    assert.equal(projectionService.getState().moduleTransitions.preaching, 'flip');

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
      notes: 'Nota actualizada',
      sceneData: editedScene,
      compositePngBase64: TINY_PNG_BASE64,
      exportToPptx: true
    });

    assert.equal(updatedRes.slide.isEdited, true);
    assert.equal(updatedRes.slide.base_image_path, `${presFolder}/slide-001.png`, 'Nunca debe perder base_image_path original');
    assert.match(updatedRes.slide.slide_image_path, /slide-001-edit-\d+\.png$/);
    assert.ok(fs.existsSync(path.join(mediaDir, updatedRes.slide.slide_image_path)));
    assert.equal(updatedRes.slide.editorScene.engine, 'fabric-v1');
    assert.ok(fs.existsSync(path.join(absFolder, 'original.untouched.pptx')), 'Debe respaldar original.untouched.pptx');

    // La proyección en vivo actualiza suavemente sin destruir la transición 'flip'
    const liveAfterEdit = projectionService.getState();
    assert.equal(liveAfterEdit.activeContent.slideTransition, 'none');
    assert.equal(liveAfterEdit.moduleTransitions.preaching, 'flip');
    assert.ok(liveAfterEdit.activeContent.slideUrl.includes('slide-001-edit-'));

    // Re-leer el original.pptx exportado con PptxGenJS (tanto D1 editada como D2 intacta editable)
    const reRead = await PresentationConverter.extractPptxScene(path.join(absFolder, 'original.pptx'));
    assert.equal(reRead.slides[0].fill.color, '#1E293B');
    assert.ok(reRead.slides[0].objects.some(o => o.kind === 'textbox' && o.text === 'Dios es Fiel en Todo'));
    assert.ok(
      reRead.slides[1].objects.some(o => o.kind === 'textbox' && o.text === 'Diapositiva 2 Intacta Editable'),
      'La diapositiva 2 no editada debe seguir siendo PowerPoint editable y no aplastarse como PNG'
    );

    // Restaurar original limpia temporal y recupera escena intacta desde original.untouched.pptx
    const editDiskPath = path.join(mediaDir, updatedRes.slide.slide_image_path);
    const restoredRes = service.restoreSlideOriginal(created.id, 0);
    assert.equal(restoredRes.slide.isEdited, false);
    assert.equal(restoredRes.slide.slide_image_path, `${presFolder}/slide-001.png`);
    assert.equal(restoredRes.slide.editorScene, null);
    assert.equal(fs.existsSync(editDiskPath), false, 'Debe limpiar archivo temporal *-edit-*.png al restaurar');

    const sceneAfterRestore = await service.getSlideEditorScene(created.id, 0);
    assert.equal(sceneAfterRestore.mode, 'pptx-scene');
    assert.ok(sceneAfterRestore.scene.objects.some(o => o.kind === 'textbox' && o.text === 'Texto Editable Pptx'));
    assert.ok(projectionService.getState().activeContent.slideUrl.endsWith('/slide-001.png'));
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

  await t.test('Editor visual garantiza edición directa de texto, passthrough en marcos huecos y + Tapa y Texto', () => {
    const htmlSrc = fs.readFileSync(path.join(__dirname, '../../src/renderer/modules/preaching/preaching.html'), 'utf8');
    const cssSrc = fs.readFileSync(path.join(__dirname, '../../src/renderer/modules/preaching/css/preaching.css'), 'utf8');
    const editorSrc = fs.readFileSync(path.join(__dirname, '../../src/renderer/modules/preaching/js/slide-editor.js'), 'utf8');

    assert.match(htmlSrc, /id="btnEditorCoverAndText"/);
    assert.match(htmlSrc, /class="editor-section-block editor-advanced-notes"/);
    assert.doesNotMatch(htmlSrc, /<details[^>]*open[^>]*class="[^"]*editor-advanced-notes/);

    assert.match(cssSrc, /#btnEditorCoverAndText\.active/);
    assert.match(cssSrc, /\.editor-flat-image-notice/);
    assert.match(cssSrc, /\.editor-advanced-notes/);

    assert.match(editorSrc, /cornerSize:\s*14/);
    assert.match(editorSrc, /setControlsVisibility\(\{\s*mt:\s*false,\s*mb:\s*false\s*\}\)/);
    assert.match(editorSrc, /perPixelTargetFind:\s*isHollow/);
    assert.match(editorSrc, /this\.canvas\.on\('mouse:dblclick'/);
    assert.match(editorSrc, /this\.canvas\.on\('text:editing:entered'/);
    assert.match(editorSrc, /enterTextboxInlineEdit\(/);
    assert.match(editorSrc, /toggleCoverPatchMode\(/);
    assert.match(editorSrc, /placeCoverPatchAndText\(/);
    assert.match(editorSrc, /calcOffset\(\)/);
    assert.match(editorSrc, /firstTextbox\s*=\s*canvasObjs\.find/);
    assert.match(editorSrc, /captureTextFragmentSelection\(/);
    assert.match(editorSrc, /getActiveTextFragmentRange\(/);
    assert.match(editorSrc, /stylesByChar:/);
    assert.match(htmlSrc, /id="editorFragmentStatus"/);
    assert.match(htmlSrc, /id="btnEditorClearTextFragment"/);
    assert.match(cssSrc, /\.presentation-card-title/);
    assert.match(cssSrc, /\.preaching-info-title[\s\S]*overflow:\s*hidden/);
    assert.match(cssSrc, /\.slide-editor-inspector-col[\s\S]*overflow-y:\s*auto/);
  });

  await t.test('Exportación PPTX conserva letras y palabras combinadas con diferentes colores (stylesByChar)', async () => {
    const { buildPptxFromEditorScenes } = require('../../src/main/services/pptx-scene-parser.js');
    const outPptx = path.join(fixtureDir, 'multicolor_roundtrip.pptx');

    await buildPptxFromEditorScenes([
      {
        width: 1920,
        height: 1080,
        fill: { type: 'color', color: '#03221A' },
        objects: [
          {
            kind: 'textbox',
            left: 160,
            top: 140,
            width: 1600,
            height: 400,
            text: 'CON LO POCO,\nDIOS LLENA HOY',
            fontSize: 96,
            fontFamily: 'Georgia',
            fontWeight: 'bold',
            color: '#FFFFFF',
            textAlign: 'center',
            stylesByChar: {
              1: {
                0: { fill: '#FACC15' },
                1: { fill: '#FACC15' },
                2: { fill: '#FACC15' },
                3: { fill: '#FACC15' },
                5: { fill: '#38BDF8' },
                6: { fill: '#38BDF8' },
                7: { fill: '#38BDF8' },
                8: { fill: '#38BDF8' },
                9: { fill: '#38BDF8' }
              }
            }
          }
        ]
      }
    ], outPptx);

    const parsedBack = await PresentationConverter.extractPptxScene(outPptx);
    const tb = parsedBack.slides[0].objects.find(o => o.kind === 'textbox');
    assert.ok(tb);
    assert.equal(tb.text, 'CON LO POCO,\nDIOS LLENA HOY');
    assert.equal(tb.color, '#FFFFFF');
    assert.ok(tb.stylesByChar && tb.stylesByChar[1], 'La línea 2 debe conservar colores combinados');
    assert.equal(tb.stylesByChar[1][0]?.fill, '#FACC15');
    assert.equal(tb.stylesByChar[1][5]?.fill, '#38BDF8');
  });

  await t.test('Duplicación de diapositiva conserva archivos, orden PPTX, source_slide_index y controles A+/A-', async () => {
    const { buildPptxFromEditorScenes } = require('../../src/main/services/pptx-scene-parser.js');
    const presFolder = `pres_dup_${Date.now()}`;
    const absFolder = path.join(mediaDir, presFolder);
    fs.mkdirSync(absFolder, { recursive: true });
    fs.writeFileSync(path.join(absFolder, 'slide-001.png'), Buffer.from(TINY_PNG_BASE64.split(',')[1], 'base64'));
    fs.writeFileSync(path.join(absFolder, 'slide-002.png'), Buffer.from(TINY_PNG_BASE64.split(',')[1], 'base64'));

    await buildPptxFromEditorScenes([
      {
        fill: { type: 'color', color: '#0F172A' },
        objects: [{ kind: 'textbox', left: 100, top: 100, width: 1400, height: 200, text: 'Primera Diapositiva', fontSize: 64, color: '#FFFFFF' }]
      },
      {
        fill: { type: 'color', color: '#1E293B' },
        objects: [{ kind: 'textbox', left: 100, top: 100, width: 1400, height: 200, text: 'Segunda Diapositiva Original', fontSize: 64, color: '#FACC15' }]
      }
    ], path.join(absFolder, 'original.pptx'));

    const created = repo.create({
      title: 'Prueba Duplicar',
      original_filename: 'dup.pptx',
      file_type: 'pptx',
      slides: [
        { imagePath: `${presFolder}/slide-001.png`, title: 'Primera Diapositiva', text: 'Uno' },
        { imagePath: `${presFolder}/slide-002.png`, title: 'Segunda Diapositiva', text: 'Dos' }
      ]
    });

    const dupRes = await service.duplicateSlide(created.id, 0);
    assert.equal(dupRes.slideIndex, 1);
    assert.equal(dupRes.presentation.slide_count, 3);
    assert.equal(dupRes.presentation.slides.length, 3);
    assert.notEqual(
      dupRes.presentation.slides[0].slide_image_path,
      dupRes.presentation.slides[1].slide_image_path,
      'La copia debe tener su propio archivo de imagen independiente en disco'
    );
    assert.equal(dupRes.presentation.slides[1].source_slide_index, 0);
    assert.equal(dupRes.presentation.slides[2].source_slide_index, 1, 'La diapositiva posterior desplazada conserva su índice origen');

    // Al abrir el editor en la diapositiva desplazada #3 (index 2), debe extraer "Segunda Diapositiva Original"
    const shiftedScene = await service.getSlideEditorScene(created.id, 2);
    assert.ok(shiftedScene.scene.objects.some(o => o.kind === 'textbox' && o.text === 'Segunda Diapositiva Original'));

    // Y el original.pptx exportado ahora debe tener 3 diapositivas con copia insertada en medio
    const reReadPptx = await PresentationConverter.extractPptxScene(path.join(absFolder, 'original.pptx'));
    assert.equal(reReadPptx.slides.length, 3);
    assert.ok(reReadPptx.slides[1].objects.some(o => o.kind === 'textbox' && o.text === 'Primera Diapositiva'));
    assert.ok(reReadPptx.slides[2].objects.some(o => o.kind === 'textbox' && o.text === 'Segunda Diapositiva Original'));

    // Validar UI / Preload / IPC para A+/A- y Duplicar Diapositiva
    const htmlSrc = fs.readFileSync(path.join(__dirname, '../../src/renderer/modules/preaching/preaching.html'), 'utf8');
    const preloadSrc = fs.readFileSync(path.join(__dirname, '../../src/preload/preload.js'), 'utf8');
    const ipcSrc = fs.readFileSync(path.join(__dirname, '../../src/main/ipc/register-ipc-handlers.js'), 'utf8');
    const editorSrc = fs.readFileSync(path.join(__dirname, '../../src/renderer/modules/preaching/js/slide-editor.js'), 'utf8');
    assert.match(htmlSrc, /id="btnEditorFontInc"/);
    assert.match(htmlSrc, /id="btnEditorFontDec"/);
    assert.match(htmlSrc, /id="btnEditorDuplicateSlide"/);
    assert.match(htmlSrc, /id="btnDuplicateSlide"/);
    assert.match(preloadSrc, /duplicateSlide:.*preaching:duplicate-slide/);
    assert.match(ipcSrc, /ipcMain\.handle\('preaching:duplicate-slide'/);
    assert.match(editorSrc, /duplicateCurrentSlide\(/);
    assert.match(editorSrc, /Math\.min\(420/);
  });
});
