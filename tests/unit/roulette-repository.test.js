const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { DatabaseManager } = require('../../src/database/database.js');
const RouletteRepository = require('../../src/database/repositories/roulette.repository.js');

test('RouletteRepository - Listas de Ruleta y Elementos', async (t) => {
  const testDbDir = path.join(__dirname, '../fixtures');
  if (!fs.existsSync(testDbDir)) {
    fs.mkdirSync(testDbDir, { recursive: true });
  }
  const testDbPath = path.join(testDbDir, `test_roulette_${Date.now()}.db`);
  const manager = new DatabaseManager(testDbPath);
  const db = manager.init();
  const repo = new RouletteRepository(db);

  t.after(() => {
    manager.close();
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
    if (fs.existsSync(`${testDbPath}-wal`)) fs.unlinkSync(`${testDbPath}-wal`);
    if (fs.existsSync(`${testDbPath}-shm`)) fs.unlinkSync(`${testDbPath}-shm`);
  });

  await t.test('debe listar las listas predeterminadas sembradas', () => {
    const lists = repo.getAllLists();
    assert.ok(lists.length >= 2);
    const soc = lists.find(l => l.name.includes('Sociedades'));
    assert.ok(soc);
    assert.equal(soc.item_count, 6);
  });

  await t.test('debe obtener una lista con todos sus elementos ordenados', () => {
    const list = repo.getListById(1);
    assert.ok(list);
    assert.equal(list.items.length, 6);
    assert.equal(list.items[0].label, 'Jóvenes');
  });

  await t.test('debe crear una nueva lista y agregar elementos', () => {
    const creada = repo.createList('Preguntas Bíblicas', ['¿Quién construyó el arca?', '¿Quién abrió el mar?']);
    assert.ok(creada.id);
    assert.equal(creada.items.length, 2);

    const conNuevo = repo.addItem(creada.id, '¿Cuántos días llovió?');
    assert.equal(conNuevo.items.length, 3);
  });

  await t.test('debe agregar elementos en lote, vaciar y renombrar', () => {
    const lista = repo.createList('Participantes Culto', ['Juan']);
    assert.equal(lista.items.length, 1);

    const conLote = repo.addItemsBatch(lista.id, ['Pedro', 'María', 'Andrés', 'Lucas']);
    assert.equal(conLote.items.length, 5);
    assert.equal(conLote.items[1].label, 'Pedro');
    assert.equal(conLote.items[4].label, 'Lucas');

    const renombrada = repo.renameList(lista.id, 'Participantes Renovados');
    assert.equal(renombrada.name, 'Participantes Renovados');

    const vaciada = repo.clearItems(lista.id);
    assert.equal(vaciada.items.length, 0);

    repo.deleteList(lista.id);
  });

  await t.test('debe eliminar elementos y listas', () => {
    const lista = repo.createList('Lista temporal', ['Elemento 1', 'Elemento 2']);
    repo.removeItem(lista.items[0].id);

    const reloaded = repo.getListById(lista.id);
    assert.equal(reloaded.items.length, 1);

    repo.deleteList(lista.id);
    const busqueda = repo.getListById(lista.id);
    assert.equal(busqueda, null);
  });

  await t.test('debe editar el texto y color de un elemento existente sin afectar los demás', () => {
    const lista = repo.createList('Lista Editable', ['Juan', 'Pedro', 'Mateo']);
    const targetItem = lista.items[1];

    // Editar solo texto conservando color original
    const trasTexto = repo.updateItem(targetItem.id, 'Pedro Actualizado');
    const editado1 = trasTexto.items.find(i => i.id === targetItem.id);
    assert.equal(editado1.label, 'Pedro Actualizado');
    assert.equal(editado1.color, targetItem.color);
    assert.equal(trasTexto.items.length, 3);

    // Editar texto y color nuevo
    const trasColor = repo.updateItem(targetItem.id, 'Bernabé', '#16A34A');
    const editado2 = trasColor.items.find(i => i.id === targetItem.id);
    assert.equal(editado2.label, 'Bernabé');
    assert.equal(editado2.color, '#16A34A');

    // Validar rechazo de texto vacío o ID inexistente
    assert.throws(() => repo.updateItem(targetItem.id, '   '), /obligatorio/i);
    assert.throws(() => repo.updateItem(999999, 'Fantasma'), /no encontrado/i);

    repo.deleteList(lista.id);
  });
});

test('Roulette UI, IPC y Escalado de Ruleta / Ganador', async (t) => {
  const rootDir = path.join(__dirname, '../..');
  const ipcSrc = fs.readFileSync(path.join(rootDir, 'src/main/ipc/register-ipc-handlers.js'), 'utf8');
  const preloadSrc = fs.readFileSync(path.join(rootDir, 'src/preload/preload.js'), 'utf8');
  const rouletteHtml = fs.readFileSync(path.join(rootDir, 'src/renderer/modules/roulette/roulette.html'), 'utf8');
  const rouletteJs = fs.readFileSync(path.join(rootDir, 'src/renderer/modules/roulette/js/roulette.js'), 'utf8');
  const projectionCss = fs.readFileSync(path.join(rootDir, 'src/renderer/projection/css/projection.css'), 'utf8');
  const projectionJs = fs.readFileSync(path.join(rootDir, 'src/renderer/projection/js/projection.js'), 'utf8');

  await t.test('debe registrar roulette:update-item y reenviar escalas en proyección', () => {
    assert.ok(ipcSrc.includes("ipcMain.handle('roulette:update-item'"));
    assert.ok(ipcSrc.includes('wheelScale'));
    assert.ok(ipcSrc.includes('sliceFontScale'));
    assert.ok(ipcSrc.includes('winnerFontScale'));
    assert.ok(preloadSrc.includes('updateItem:'));
  });

  await t.test('debe usar modales en DOM en lugar de prompt()/confirm()/alert() en roulette.js', () => {
    assert.equal(/\b(prompt|confirm|alert)\s*\(/.test(rouletteJs), false);
    assert.ok(rouletteHtml.includes('id="modalRenameList"'));
    assert.ok(rouletteHtml.includes('id="modalEditItem"'));
    assert.ok(rouletteHtml.includes('id="modalConfirmAction"'));
    assert.ok(rouletteHtml.includes('id="btnClearAllItems"'));
    assert.ok(rouletteHtml.includes('id="btnDeleteCurrentList"'));
  });

  await t.test('debe incluir controles de escala y tipografía ampliada en operador y TV', () => {
    assert.ok(rouletteHtml.includes('id="btnWheelSizeUp"'));
    assert.ok(rouletteHtml.includes('id="btnSliceFontUp"'));
    assert.ok(rouletteHtml.includes('id="btnWinnerFontUp"'));
    assert.ok(projectionCss.includes('--proj-wheel-scale'));
    assert.ok(projectionCss.includes('--proj-winner-font-scale'));
    assert.ok(projectionJs.includes('drawRouletteWheel'));
  });

  await t.test('wheel-renderer debe calcular fuentes grandes y ajustar textos largos', async () => {
    const { pathToFileURL } = require('node:url');
    const renderer = await import(pathToFileURL(path.join(rootDir, 'src/renderer/shared/js/wheel-renderer.js')).href);

    const fewSlices = renderer.computeWheelFontMetrics({ radius: 570, numSlices: 4, sliceFontScale: 100 });
    const zoomedSlices = renderer.computeWheelFontMetrics({ radius: 570, numSlices: 4, sliceFontScale: 150 });
    assert.ok(fewSlices.idealFont >= 50, `Fuente base esperada >= 50px, fue ${fewSlices.idealFont}`);
    assert.ok(zoomedSlices.idealFont > fewSlices.idealFont);

    const fakeCtx = {
      font: '',
      measureText: (str) => ({ width: str.length * (parseInt(fakeCtx.font.match(/(\d+)px/)?.[1] || '20', 10) * 0.58) })
    };
    const shortFit = renderer.fitWheelLabelText(fakeCtx, 'Jóvenes', fewSlices.maxTextWidth, fewSlices.idealFont, fewSlices.minFont);
    assert.equal(shortFit.text, 'Jóvenes');

    const longFit = renderer.fitWheelLabelText(
      fakeCtx,
      'Texto sumamente largo para probar el ajuste automático dentro de una rebanada estrecha de ruleta',
      fewSlices.maxTextWidth,
      fewSlices.idealFont,
      fewSlices.minFont
    );
    assert.ok(longFit.text.endsWith('…'));
    assert.ok(longFit.text.length > 18);
  });
});

