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

  await t.test('PresentationConverter.extractPptxScene y exportScenesToPptx editan y exportan PPTX real sin parches', async () => {
    const PptxGenJS = require('pptxgenjs');
    const pptxFile = path.join(fixtureDir, 'real_scene.pptx');
    const pres = new PptxGenJS();
    pres.layout = 'LAYOUT_WIDE';
    const s = pres.addSlide();
    s.background = { color: '0F172A' };
    s.addShape(pres.ShapeType.roundRect, { x: 1, y: 1, w: 6, h: 1.8, fill: { color: '1D4ED8' } });
    s.addText('Texto Editable Pptx', { x: 1.2, y: 1.2, w: 5.6, h: 1.4, fontSize: 42, bold: true, color: 'FACC15', align: 'center' });
    await pres.writeFile({ fileName: pptxFile });

    const meta = PresentationConverter.extractPptxMetadata(pptxFile);
    assert.equal(meta.length, 1);
    assert.equal(meta[0].title, 'Texto Editable Pptx');

    const extracted = await PresentationConverter.extractPptxScene(pptxFile, 0);
    assert.equal(extracted.width, 1920);
    assert.equal(extracted.height, 1080);
    assert.equal(extracted.slide.fill.color, '#0F172A');
    assert.ok(extracted.slide.objects.some(o => o.kind === 'shape' && o.shapType === 'roundRect'));
    const txtObj = extracted.slide.objects.find(o => o.kind === 'textbox');
    assert.ok(txtObj);
    assert.equal(txtObj.text, 'Texto Editable Pptx');
    assert.equal(txtObj.color, '#FACC15');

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

    // Re-leer el original.pptx exportado con PptxGenJS
    const reRead = await PresentationConverter.extractPptxScene(path.join(absFolder, 'original.pptx'), 0);
    assert.equal(reRead.slide.fill.color, '#1E293B');
    assert.ok(reRead.slide.objects.some(o => o.kind === 'textbox' && o.text === 'Dios es Fiel en Todo'));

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
});
