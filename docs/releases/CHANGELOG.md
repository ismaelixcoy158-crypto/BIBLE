# Registro de Cambios y Versiones (CHANGELOG)

Todos los cambios relevantes de IMA (antes BIBLE) se documentan en este archivo por versión y plataforma (**Windows 10/11** y **Linux**).

---

## [0.2.48] — 2026-12-18 (Editor de Diapositivas en Vivo para PowerPoint, PDF e Imágenes)

### Editor Profesional Estilo PowerPoint (Licencias Oficiales MIT + LibreOffice Impress MPL 2.0)
- **Motor PowerPoint Completo Sin Parches (`slide-editor.js`, `pptx-scene-parser.js`, `fabric.min.mjs`, `pptxtojson.cjs`, `pptxgenjs`):**
  - **Descomposición Vectorial Real de `.pptx` (`pptxtojson` MIT):** Carga cada diapositiva `.pptx` como objetos reales independientes (fondo sólido/degradado/imagen, formas vectoriales, imágenes incrustadas y cuadros de texto enriquecidos) dentro de un lienzo interactivo `1920x1080` con **Fabric.js 7.4.0 (MIT)**.
  - **Herramientas Completas de Edición Libre:** Doble clic para editar texto directo en pantalla, tipografías, tamaños, colores (paleta rápida + colores del tema del PowerPoint), negrita, cursiva, subrayado, sombra, inserción de formas (`rectángulo`, `redondeado`, `círculo`, `triángulo`, `línea`) e imágenes desde el equipo, rotación, guías magnéticas de centrado, historial **Deshacer/Rehacer (`Ctrl+Z / Ctrl+Y`)**, **Duplicar (`Ctrl+D`)**, orden de capas y re-exportación a archivo `.pptx` real con **PptxGenJS (MIT)**.
- **Integración Directa con LibreOffice Impress (`MPL 2.0` en Linux y Windows):**
  - Botón **Abrir en LibreOffice Impress** desde el editor (`preaching-service.js`, `presentation-converter.js`) con detector automático de cambios que re-renderiza y actualiza miniaturas, Mini-Monitor y TV en cuanto el usuario presiona `Ctrl+S`.
- **Respaldo Original y Actualización en Vivo (`preaching-service.js`, `projection-service.js`):**
  - Mantiene intacto el archivo original (`base_image_path` y `original.untouched.pptx`) permitiendo revertir cambios en un clic (**Restaurar Original**), y refresca suavemente la pantalla en vivo (`suppressTransition`) sin interrumpir ni sobrescribir transiciones activas como **Giro 3D**.

## [0.2.47] — 2026-12-17 (Giro 3D y Transiciones Reales en Laptop sin TV / Monitor En Vivo Compartido)

### Arquitectura Compartida entre Ventana Pública y Monitor En Vivo (`slide-transitions.css`, `slide-transition-engine.js`, `shell.js`, `window-manager.js`)
- **Monitor *PROGRAMA EN VIVO* con Doble Buffer y Giro 3D Real (`shell.html`, `shell.css`, `shell.js`):**
  - El mini-monitor `#previewMonitorScreen` del panel del operador ahora reutiliza exactamente la misma hoja [slide-transitions.css](../../src/renderer/shared/css/slide-transitions.css) y motor [SlideTransitionEngine](../../src/renderer/shared/js/slide-transition-engine.js) que la pantalla de TV, proyectando tanto texto en doble buffer (`#previewTextStage`) como diapositivas originales reales (`#previewSlideLayer`) con perspectiva proporcional (`syncStagePerspectiveVars`) visible desde la laptop incluso sin conectar televisor HDMI.
- **Botón *Pantalla Pública* Flotante en Modo 1 Monitor (`window-manager.js`):**
  - En computadoras con 1 sola pantalla (`!secondaryDisplay`), pulsar **Pantalla Pública** trae la ventana de proyección al frente flotante (`setAlwaysOnTop(true, 'floating')`) sin quedar enterrada tras la ventana maximizada del operador, y un segundo clic la oculta de nuevo manteniendo intacto el comportamiento HDMI multi-monitor en Windows y Linux.

## [0.2.46] — 2026-12-17 (Fluidez 60 FPS en GPU y Cero Parpadeo en Giro 3D)

### Corrección de Parpadeo, Doble Emisión por Clic y Ritmo en `Giro 3D` (`projection.css`, `projection.js`, `preaching.js`, `choruses.js`, `bible.js`)
- **Eliminación del Parpadeo por Doble Envío al Hacer Clic (`preaching.js`, `choruses.js`, `bible.js`):**
  - Al hacer clic en una diapositiva o versículo mientras ya se estaba proyectando en vivo, `selectSlide` / `selectSlideByIndex` ya emitía la proyección y el listener del clic volvía a emitirla segundos milisegundos después (`slideChangeToken` incremental), cancelando su propia animación y generando un parpadeo instantáneo. Ahora cada clic normal o doble clic emite una única transición limpia.
- **Animación GPU Pura a 60 FPS (`transform` + `opacity` desacoplados, cero `filter:`):**
  - Eliminado `filter: brightness(...)` de los `@keyframes` de `Giro 3D` (que forzaba re-rasterización por cuadro) y separados `transform` (`imaFlip*Transform`) de `opacity` (`imaFlipOutOpacity` / `imaFlipInOpacity`) para conservar una curva angular ininterrumpida sin destellos negros intermedios ni texto fantasma traslúcido.
  - Ampliado el tiempo real del giro a **`960 ms`** (Coros), **`1060 ms`** (Biblia) y **`1160 ms`** (Predicación) con par de arranque inmediato (`cubic-bezier(0.40, 0.16, 0.74, 0.56)`), y bloqueado visualmente el buffer entrante con `visibility: hidden` hasta completar `waitForImageReady(..., 180)`.

## [0.2.45] — 2026-12-17 (Reingeniería del Giro 3D Profesional Unificado)

### Mejora Integral de Animación #1: `Giro 3D` (`flip`) en Todo el Sistema (`projection.css`, `projection.js`, `preaching.css`)
- **Rotación Espacial Real de 90°–90° con Profundidad Z Responsiva (`vw`):**
  - Reemplazada la inclinación plana anterior (`±10°` / `1400–1600px`) por perspectiva adaptativa por ancho de pantalla (`perspective: 110vw` en `#textStage` y `145vw` en `#slideLayer`) válida desde monitores HD hasta televisores Hisense 4K de 100"–150".
  - Configurada rotación limpia de doble fase (`0° → ±88°` saliente con retroceso `translateZ(-36vw) scale(0.76)` y sombreado sutil `brightness(0.56)` seguida de cruce exacto a `±88° → 0°` entrante) que elimina cualquier recorte en esquinas, reflejos invertidos o traslape entre diapositivas y textos.
- **Entrada Inicial Inmediata (`slide-enter-flip-solo-*`) y Sincronización Exacta:**
  - Agregada entrada directa (`imaFlipSoloRightIn` / `imaFlipSoloLeftIn`) al proyectar desde reposo para evitar demoras visuales al inicio de versículos, coros o diapositivas.
  - Sincronizado `--ima-trans-flip-ms` (`640 ms` Biblia/Coros, `718 ms` Predicación) con los temporizadores de limpieza en `projection.js`, además de vista previa 3D (`prePreviewFlip`) coherente en miniaturas de Predicación.

## [0.2.44] — 2026-12-17 (Animaciones Cinematográficas Recicladas y Adaptadas a Biblia, Coros, Predicación y Temas)

### Reingeniería Visual Una por Una + Reciclaje en `ProjectionToolbarController`
- **7 Animaciones Pulidas de Calidad Profesional (`projection.css` + `projection.js`):**
  - **Desvanecer (`fade`):** disolución cruzada pura sin deformación ni escalado de letras.
  - **Deslizar (`slide`):** adaptado por modo — empuje limpio completo (`100% ↔ 0%`) en imágenes originales y deslizamiento sereno (`±5.5vw`) con crossfade en versículos y coros.
  - **Subir Suave (`push-up`):** elevación delicada (`±3.2vh`) para lectura bíblica, estrofas y bosquejos.
  - **Zoom Suave (`zoom`):** acercamiento óptico sutil (`0.965 → 1.0`) sin distorsión de fuente.
  - **Cortina (`wipe`):** nueva transición por revelado limpio con `clip-path: inset(...)` direccional.
  - **Difuminado (`blur`):** enfoque óptico fino (`4px → 0`) sin manchas lentas.
  - **Giro 3D (`flip`):** transición secuencial en 2 tiempos para evitar colisión de textos superpuestos.
- **Doble Buffer Real de Texto (`#textStage` + `#contentLayerBack`) en Todos los Módulos:**
  - Biblia (`400 ms`), Coritos (`320 ms`, más ágil al ritmo del canto) y Predicación (`460 ms`, en *Mantener Original* o *Fondo del Culto*) realizan transición cruzada limpia sin detener videos o fondos del culto ni animar ticks de cuenta regresiva.
- **Control Reciclado y Adaptado al Tema (`ProjectionToolbarController`, `components.css`, `variables.css`):**
  - Unificado `#selectBibleTransition`, `#selectChorusTransition` y `#selectPreachingTransition` en `ProjectionToolbarController` (`projection:update-slide-transition`), con persistencia independiente por módulo en SQLite (`settings: slide_transition_<module>`), soporte nativo `color-scheme: light/dark` para todos los temas de IMA y detección automática de dirección en versículos y diapositivas.

## [0.2.43] — 2026-12-17 (Transiciones Animadas en Diapositivas de Predicación)

### Motor de Transiciones 60 FPS para Predicación (`preaching-service.js`, `projection.js`, `projection.css`, `preaching.html`, `preaching.js`)
- **Selector con 6 Animaciones Elegibles + Corte Directo (`#selectPreachingTransition`):**
  - El operador puede elegir entre **Desvanecer** (`fade`, por defecto), **Deslizar Lateral** (`slide`), **Zoom Suave** (`zoom`), **Subir Suave** (`push-up`), **Enfoque Difuminado** (`blur`), **Giro 3D** (`flip`) y **Sin Animación** (`none`), con persistencia en SQLite (`settings: preaching_slide_transition`) y vista previa discreta en la tarjeta activa del operador.
- **Doble Buffer Sin Parpadeo Negro en Pantalla Pública (`#slideLayer`):**
  - Implementado intercambio con doble imagen (`#slideImgBack` saliente + `#slideImg` entrante) y pre-decodificación GPU para transicionar suavemente en modo *Mantener Original* (Imágenes, PDF, PPTX) y animación limpia de contenido sobre *Fondo del Culto* sin interrumpir videos de fondo.
  - Detecta dirección automática adelante (`transitionDirection: 1`) y atrás (`-1`) tanto desde teclado/ratón como desde Control Remoto Móvil (`nextSlide()` / `prevSlide()`).

## [0.2.42] — 2026-12-17 (Alabanzas Web Siempre Visibles y Exclusivas en Español)

### Idioma Español Estricto y Visibilidad Permanente de Internet (`christian-music-filter.js`, `choruses.repository.js`, `choruses.js`, `choruses.html`, `choruses.css`)
- **Filtro Estricto Exclusivo de Español (`isSpanishWorshipText`):**
  - Verifica al pre-filtrar candidatos (`fetchLetrasSolrCandidates`, `pushCandidate`, `fetchLetrasFallback`) y al validar letras descargadas (`isVerifiedChristianSong`) que la alabanza esté cantada en español, descartando inglés, portugués (`[ãõçêôà]`, `não`, `você`, `louvor`, `coração`, artistas brasileños), francés, alemán, italiano y alfabetos no latinos.
  - Conserva traducciones en español con título internacional/bilingüe (ej. *Way Maker* con letra *«Aquí estás, te vemos mover...»*) y expande consultas sin términos españoles con `español` / `en español` en Letras.com Solr, LRCLIB, iTunes y YouTube.
- **Resultados de Internet Siempre Visibles con Opción `🌐 Web` (`#btnAlwaysShowOnline`):**
  - Incorporado botón de alternancia `🌐 Web` (activado por defecto y persistente en `localStorage`) en la barra de búsqueda de Coros para controlar si siempre se muestran sugerencias de Internet junto a las referencias locales.
  - Reorganizado `renderOnlineSectionInMainList` y `#pickChorusModal` (`appendPickModalOnlineResults`) para no enterrar los resultados web debajo de 50 referencias locales: cuando la consulta coincide parcialmente o de forma dispersa se colocan al **inicio** de la lista, y cuando hay más de 3 coincidencias locales sólidas se insertan inmediatamente **después del top 3 local** en orden sincronizado 1:1 con el teclado.
  - Si la búsqueda coincide fuertemente con un coro local guardado y no contiene términos seculares (`local_christian_match`), también habilita la consulta web con verificación cristiana estricta en español.

## [0.2.41] — 2026-12-17 (Búsqueda Real de Letras en Vivo con Letras Solr, Cláusulas y Limpieza de Artistas)

### Descubrimiento Web por Fragmento y Título (`choruses.repository.js`, `christian-music-filter.js`)
- **Índice Real de Letras Completas (`fetchLetrasSolrCandidates` + `fetchLetrasDirectSong`):**
  - Integrado el buscador Solr de Letras.com (`solr.sscdn.co/letras/m1/`) con detección directa de género `Gospel/Religioso`, subcláusulas (`buildLyricClauseWindows`) y respaldo por títulos en YouTube (`fetchYouTubeWorshipCandidates`) cuando DuckDuckGo/Genius bloquean peticiones automatizadas.
- **Fusión Inteligente de Versiones y Limpieza de Artistas:**
  - `searchOnline` conserva la versión con letra más completa coincidente con el fragmento buscado (reemplazando intros habladas incompletas en LRCLIB) y evita que encabezados de sitio (`LETRAS.COM`) reemplacen el nombre real del ministerio/autor.
  - Ampliado `christian-music-filter.js` con verbos devocionales en pretérito (`-aste` / `-iste`), términos como `amaste`, `merezco`, `cuerdas`, `higuera`, `abrazaste` y rechazo de homónimos seculares adicionales.

## [0.2.40] — 2026-12-17 (Búsqueda Ampliada por Título y Fragmentos de Letra — Local y en Internet)

### Búsqueda Unificada por Nombre y Letra (`christian-music-filter.js`, `choruses.repository.js`, `choruses.js`)
- **Coros Locales / Escritos (`searchSpontaneous` + `ensureSearchIndex`):**
  - Reemplazado el bloqueo temprano de orden FTS5 por un ranking unificado en RAM sobre título normalizado, coincidencia exacta/parcial dentro de una misma línea de letra, bigramas de palabras consecutivas y tolerancia fonética/ortográfica sin tildes.
  - Limpieza automática de frases conversacionales (`stripConversationalLyricPrefix`: *«la que dice...»*, *«como se llama el coro que dice...»*) y resaltado prioritario de la línea coincidente exacta (`buildHighlightedSnippet`).
- **Búsqueda Cristiana Amplia por Letra Sin Saber el Nombre (`searchOnline`):**
  - Ampliado `christian-music-filter.js` con catálogo devocional amplio, verbos con pronombres enclíticos (`expandSpanishWorshipStemCandidates` ej. *alabarte*, *lléname*) y vocabulario de letras locales (`localLyricTokenSet`) manteniendo rechazo estricto post-descarga contra homónimos seculares.
  - Añadidas subconsultas paralelas núcleo (`buildFocusedFragmentSubquery`), extracción mejorada en `letras.com` / `letras.mus.br` / `lacuerda.net` / `musica.com`, hidratación paralela de hasta 8 candidatos (priorizando secciones `lyric` de Genius) y hasta 20 resultados cristianos rankeados por título y línea de letra.
  - Ajustado `hasStrongLocalMatch` en `choruses.js` para verificar coincidencia real en título o en una sola línea antes de postergar resultados web.

## [0.2.39] — 2026-12-17 (Búsqueda Web Exclusiva y Amplia de Música Cristiana)

### Filtro Cristiano Inteligente y Ampliación de Descubrimiento (`christian-music-filter.js`, `choruses.repository.js`, `choruses.js`)
- **Cero Consultas Web si la Búsqueda No es Cristiana (`analyzeChristianQuery` + `choruses:is-christian-query`):**
  - Verificación previa en RAM (< 1 ms) que bloquea artistas seculares, géneros no cristianos sin contexto evangélico y búsquedas ajenas antes de ejecutar cualquier petición HTTP (`0` llamadas a `fetch`), informando limpiamente en el panel lateral y `#pickChorusModal`.
- **Búsqueda Súper Amplia en el Término Cristiano y Rápida:**
  - Reconocimiento amplio de coritos pentecostales, adoración, himnos, alabanzas bilingües, ministerios cristianos y estilos con contexto explícito (`cumbia cristiana`, `rap cristiano`, `rock cristiano`), con expansión paralela en iTunes/LRCLIB/Genius para términos cortos como `"fuego"`.
- **Priorización y Verificación Estricta de Resultados (`scoreCandidateChristianAffinity` + `isVerifiedChristianSong`):**
  - Prioriza candidatos de ministerios/temas cristianos antes de hidratar letras, amplía el respaldo web a `letras.com`, `letras.mus.br` y `lacuerda.net`, y descarta cualquier homónimo secular antes de mostrar resultados o guardar en caché.

## [0.2.38] — 2026-12-16 (Búsqueda Web de Coros Ultra-Rápida, Fragmentos y Tolerancia Ortográfica)

### Motor de Búsqueda Web en Coritos (`choruses.repository.js`, `choruses.js`)
- **Búsqueda en Paralelo, Caché en RAM y Tolerancia a Errores (`ChorusesRepository.searchOnline`):**
  - Agregada corrección ortográfica/fonética previa (`suggestCorrectedOnlineQuery` + `ensureOnlineLexicon`) que corrige errores frecuentes (`ermoso erres`, `alavansa corason`, `espritu`) conservando intactas palabras válidas fuera del vocabulario local.
  - Descubrimiento paralelo con timeouts acotados (`fetchLrclibSearch`, `fetchGeniusCandidates`, `fetchItunesCandidates`, `fetchLetrasFallback`) e hidratación concurrente (`hydrateCandidateTrack` vía LRCLIB, `lyrics.ovh` y extracción HTML en Genius) para encontrar alabanzas aunque solo se escriba un **fragmento de la letra** o el **título aproximado**.
  - Agregado ranking unificado por coincidencia de título o fragmento (`scoreAndFormatOnlineResults` + `match_snippet` resaltado) y caché en RAM (`10 min`, 100 consultas) con deduplicación `_onlineInFlight`.
- **Escritura Fluida en Vivo sin Parpadeos (`ChorusesController`):**
  - Reducidos los retardos de entrada (`45 ms` local y `85–175 ms` web en buscador principal, HUD rápido y selector `#pickChorusModal`).
  - Renderizado continuo con `renderOnlineSectionInMainList` y `lastOnlineResultsCache` que mantiene visibles los resultados web previos bajo `.online-loading-status` mientras llegan las nuevas sugerencias al seguir escribiendo.

## [0.2.37] — 2026-12-16 (Sección de Coros Favoritos con Corazón ♥ y Búsqueda Dedicada)

### Favoritos en Coritos (`017_chorus_favorites.sql`, `choruses.repository.js`, `choruses/`)
- **Botón de Corazón ♥ al Buscar y Visualizar Coros:**
  - Agregado el botón interactivo **♥ / Favorito** tanto en cada tarjeta de coro (resultados locales, resultados de Internet y listas de repertorio) como en el encabezado de vista previa (`#btnToggleFavoriteCurrentChorus`).
  - Si el operador pulsa el corazón ♥ sobre un canto encontrado en **Internet**, IMA lo guarda automáticamente en la biblioteca SQLite (`is_favorite = 1`) sin duplicados.
- **Nueva Pestaña y Buscador Exclusivo «Favoritos» (`#tabCatFavorites`):**
  - Agregada la sección **`Favoritos`** con contador en vivo (`#favoritesCountPill`), persistencia en SQLite (`is_favorite`) y búsqueda rápida dentro de esa misma sección (`favoritesOnly: true`) usando FTS5, `LIKE` e intuición fonética/ortográfica sin mezclar resultados externos ni eliminar coros de la biblioteca al desmarcar el corazón.
  - Mejorado el ajuste del encabezado de detalle en Coritos (`.detail-header` con altura adaptable y contraste por variables `--text-primary`).
- **Pruebas y Documentación:** ampliada la suite en `tests/unit/choruses-repository.test.js` y actualizado [docs/modules/03-choruses.md](../modules/03-choruses.md).

---

## [0.2.36] — 2026-12-14 (Retiro del Módulo de Transmisiones y Enfoque en Módulos Principales)

### Limpieza Arquitectónica (`shell.*`, `projection.*`, `cloud-remote-relay.js`, `register-ipc-handlers.js`, `preload.js`, `firebase.json`)
- **Eliminación completa del módulo de Transmisiones y Cámara en Vivo:**
  - Removidos el servicio de principal ([transmission-service.js](../../src/main/services/transmission-service.js)), el motor WebRTC persistente (`transmission-engine.js`), la vista/controlador (`src/renderer/modules/transmissions/`), el botón rápido **Cámara → TV** en la barra superior, el acceso lateral **Transmisiones**, los canales IPC `transmission:*` / `window.bibleAPI.transmission`, la capa `#cameraTvLayer` de `projection.*`, las reglas `/camara` de `firebase.json` y el cliente web `docs/camara.html`.
- **Conservación íntegra del sistema principal:**
  - Se mantienen intactos todos los módulos estables de IMA: **Biblia**, **Coritos**, **Predicación**, **Spots y Videos**, **Ruleta Dinámica**, **Cuenta Regresiva**, **Control Remoto (`docs/index.html` / `/remote`)**, **Identidad de Iglesia**, **Actualizador integrado** e **Introducción Startup IXCOY**.

---

## [0.2.35] — 2026-12-14 (Optimización de Espacio y Pantalla Completa en Transmisiones y Móvil)

### Optimización de Pantalla y Cero Desbordamientos (`transmissions.css`, `transmissions.html`, `camara.html`)
- **Corrección de Scroll Bloqueado y CSS Roto:**
  - Agregados `height: 100%; max-height: 100%; overflow-y: auto; overflow-x: hidden;` en `.trans-container` (compatible con `.workspace-area { overflow: hidden; }` de `shell.css`) y reparado un bloque CSS huérfano que desalineaba `.trans-grid`.
- **Eliminación de Desbordamiento Horizontal (+242 px):**
  - Aplicados `minmax(0, 1fr)` en `.trans-dual-tuning-row` y `min-width: 0; max-width: 100%;` en `.trans-select` / `.trans-form-block` para evitar que etiquetas largas empujen la columna derecha fuera de pantalla.
- **Distribución Compacta Verificada en `1366×768` y `1280×720`:**
  - Encabezado en una sola fila, pestañas en una sola línea, monitor principal (`clamp(145px, 24vh, 265px)`) y tarjetas duales proporcionadas (`clamp(58px, 10vh, 112px)`), logrando que todo el módulo quepa visible sin recortes en pantallas de laptop usando `@container` según el ancho real del área de trabajo.
  - Añadido `max-height: 92dvh; overflow-y: auto;` al modal de conexión móvil en [docs/camara.html](../../docs/camara.html) para que no se corte en teléfonos horizontales.

---

## [0.2.34] — 2026-12-14 (Estabilidad Reforzada + Verificación Técnica en Vivo y E2E Automática)

### Correcciones Críticas de Persistencia, Puente TV y Recuperación (`transmission-service.js`, `transmission-engine.js`, `cloud-remote-relay.js`, `projection.js`, `camara.html`)
- **Persistencia Real SQLite Corregida (`dbManager.db` + Arranque Diferido):**
  - Corregido `getSafeDb()` para usar `dbManager.db` real (en lugar de `getDb()`, inexistente en `DatabaseManager`) y movida la lectura inicial fuera del constructor para no abrir SQLite antes de `dbManager.init()` en `main.js`.
- **Puente Laptop → TV Recuperable y Sin Eco (`tv-need-offer`):**
  - Corregido `handleTvSignal` para atender `tv-need-offer` aun cuando `this._tvPc` sea `null` (ej. reconexión de HDMI o apertura tardía de ventana pública), con bitrate inicial optimizado (`10 Mbps`), límite anti-rebote (`1200 ms`) y auto-recuperación de ICE en TV.
- **Señalización Confiable `QoS 1` + Watchdog Anti-Congelamiento:**
  - Enlaces críticos (`cam-hello`, `cam-accept`, `cam-offer`, `cam-answer`, `cam-reconnect`) enviados con **MQTT `QoS 1`** tanto en laptop como en móvil (`camara.html`), respaldo STUN ampliado (`stun.cloudflare.com`), failover de broker más rápido (`4s` / `1.2s`), auto-renegociación en móvil al caer ICE y perro guardián de `framesDecoded` en `TransmissionEngine`.

### Verificabilidad Dentro de la App y Script Reproducible (`transmissions/`, `scripts/verify-transmissions.js`)
- Agregado indicador **`Relay: EMQX / HiveMQ ✓`** (`#transRelayBadge`) y panel **`Verificar`** (`#btnRunTransDiag` + `runDiagnostics()`) que audita en vivo códigos únicos, señalización MQTT, códec, FPS, `%` pérdida, ruta LAN/STUN y puente TV.
- Agregado comando oficial **`npm run verify:transmissions`** ([scripts/verify-transmissions.js](../../scripts/verify-transmissions.js)) con 5 fases reales en Electron/Chromium.

---

## [0.2.33] — 2026-12-12 (Verificación End-to-End en Chromium, Persistencia DB en Arranque y Reconexión Segura)

### Estabilidad de Arranque y Reconexión (`transmission-service.js`, `transmission-engine.js`, `camara.html`)
- **Sincronización SQLite Tras `dbManager.init()` (`_dbLoaded`):**
  - Resuelto el fallo donde `TransmissionService` se instanciaba antes de inicializar SQLite en `main.js` y conservaba códigos temporales en memoria ignorando los códigos y resoluciones (`transmission_cam1_*` / `transmission_cam2_*`) persistidos en base de datos.
- **Limpieza de Pistas Obsoletas e Inicialización Perezosa (`_ensureSlotCredsReady`):**
  - `TransmissionEngine` limpia pistas `'ended'` en reconexiones y sincroniza credenciales antes de validar el primer paquete para evitar carreras en los primeros milisegundos tras abrir la app.
- **Móvil `camara.html` Blindado y Validación Real WebRTC:**
  - Serialización de captura (`captureQueue`), actualización en caliente por `applyConstraints`, auto-normalización de código (`CAM14821` → `CAM1-4821`), memoria separada en `localStorage` por cámara (`ima_cam_code_cam1` / `cam2`) y validación real en Electron/Chromium con dos instancias de `docs/camara.html` en vivo.

---

## [0.2.32] — 2026-12-12 (Código Único por Cámara, Canales MQTT Aislados y Más Resolución 1080p)

### Aislamiento Dual y Máxima Nitidez (`transmission-service.js`, `cloud-remote-relay.js`, `transmission-engine.js`, `camara.html`, `transmissions/`)
- **Código y PIN Independientes por Cámara (`CAM1-XXXX` y `CAM2-YYYY`):**
  - Cámara 1 y Cámara 2 generan, persisten y muestran su propio código, PIN y botón **`Nuevo código`** (`transmission:regenerate-code`) para conectar o regenerar una cámara sin interrumpir la otra ni tocar la sala del Control del Predicador (`BIB-XXXX`).
  - `camara.html` auto-detecta el rol de cámara al ingresar o escanear el código (`code=CAM1-...` / `CAM2-...`).
- **Canales de Señalización MQTT Completamente Aislados:**
  - `CloudRemoteRelay` suscribe y enruta `bible/cam/<camCode>/from-phone` y `bible/cam/<camCode>/to-phone` por separado para evitar colisiones WebRTC cuando dos teléfonos negocian a la vez.
- **Más Resolución Real Sin Pixelado (`1080p · 8.0 Mbps` + `maintain-resolution`):**
  - Cada cámara controla independientemente su propia resolución (`slotId + quality`), subiendo los techos de bitrate reales en SDP (`480p 2.5 Mbps`, `720p 4.5 Mbps`, `1080p 8.0 Mbps`, `1080p60 10.0 Mbps`) e inyectando parámetros únicamente en códecs de video reales (sin `rtx`).
  - Predeterminado **Doble HD Independiente (`dual-video`)** con `degradationPreference: 'maintain-resolution'`, `scaleResolutionDownBy = 1.0`, códec **Automático Óptimo (H.264/VP8 Hardware)** y guardia `lastAppliedEncodingKey` para no reiniciar el codificador Android en cada latido de estado.

---

## [0.2.31] — 2026-12-12 (Modo Turbo P2P para Cámara 2, Colas ICE Estrictas y SDP Anti-Pixelado)

### Diagnóstico y Corrección Definitiva (`transmission-service.js`, `transmission-engine.js`, `camara.html`, `projection.js`, `transmissions/`)
- **Cola de Candidatos ICE Estricta (`_slotPendingIce`, `pendingIce`, `tvPendingIce`):**
  - Resuelto el fallo donde candidatos ICE locales llegados antes de concluir `setRemoteDescription` se descartaban silenciosamente, causa directa de que **Cámara 2** no apareciera.
  - Si solo se conecta **Cámara 2** estando libre Cámara 1, ahora se promueve automáticamente al monitor principal.
- **Modo Turbo Dual por `RTCDataChannel` P2P (`turbo-preview`, predeterminado):**
  - Eliminada la saturación de 2 decodificadores hardware y 2 streams RTP simultáneos: la cámara **En Espera** envía vista previa ligera (`~4 FPS` JPEG `426×240` con control `bufferedAmount` vía `RTCDataChannel` no bloqueante) mientras pausa temporalmente su video RTP (sin usar `scaleResolutionDownBy: 2.0`, que congelaba encoders Android), reservando casi todo el Wi-Fi y la GPU de la laptop exclusivamente para la cámara **Al Aire**.
- **Anti-Pixelado Real (`tuneSdpVideo` + VP8 predeterminado):**
  - Inyección en SDP de `b=AS:`, `x-google-min-bitrate`, `x-google-start-bitrate` y `x-google-max-bitrate` para impedir que WebRTC arranque en `300 kbps`, más selector de códec (`VP8 Fluido` / `H.264` / `Automático`) y perfil **Largo Alcance `480p · 2.0 Mbps`**.
- **Pruebas y Documentación:** ampliada la verificación en `tests/unit/transmission-service.test.js` y [docs/modules/10-transmissions.md](../modules/10-transmissions.md).

---

## [0.2.30] — 2026-12-12 (Corrección Definitiva de Pantalla Negra y Congelamiento con 2 Cámaras)

### Estabilidad WebRTC Multicámara (`transmission-engine.js`, `camara.html`, `projection.js`, `transmissions.js`)
- **Eliminación de Bucle Glare (`cam-hello` ↔ `cam-accept`):**
  - Agregado `sessionId` único por pestaña móvil y bloqueo de re-ofertas mientras el `RTCPeerConnection` está en estado `'checking'`, `'connected'` o `'completed'`.
  - Corregido `_scheduleSlotReconnect(slotId)` para incluir `targetSlot: slotId`, evitando que la reconexión de un teléfono reinicie el otro.
- **Eliminación de Pantalla Negra por Pistas Pendientes / Decodificadores Duplicados:**
  - Removidos los `<video>` ocultos duplicados fuera de pantalla en `TransmissionEngine`; ahora las vistas previas y `cameraTvLayer` enlazan eventos `onloadedmetadata` + `track.onunmute` para reproducir inmediatamente al recibir el primer fotograma.
- **Video Fluido sin Retrasos de Sincronización A/V:**
  - Predeterminado **`Solo Video`** (`audio: false` hasta que el camarógrafo active el micrófono si lo necesita) para eliminar atascos del búfer de audio NetEQ en Wi-Fi, junto con perfil inicial balanceado **`720p · 2.8 Mbps`** y vista previa en espera de **`0.65 Mbps`**.
- **Pruebas:** ampliada la verificación anti-glare y aislamiento por slot en `tests/unit/transmission-service.test.js`.

---

## [0.2.29] — 2026-12-12 (Optimización Anti-Tirones y Anti-Pixelado para Doble Cámara Inalámbrica)

### Rendimiento Wi-Fi y GPU (`transmission-service.js`, `transmission-engine.js`, `camara.html`)
- **Prioridad Dual Inteligente de Ancho de Banda (`dualActive`):**
  - Cuando **Cámara 1** y **Cámara 2** están conectadas al mismo tiempo, la cámara **Al Aire** mantiene prioridad HD completa (`3.0 / 5.0 / 6.5 Mbps`, `scaleResolutionDownBy: 1.0`, `30/60 fps`), mientras la cámara **En Espera** se ajusta dinámicamente vía `RTCRtpSender.setParameters()` a vista previa ligera (`0.9 Mbps`, `15 fps`, `scaleResolutionDownBy: 2.0`), evitando saturar el Wi-Fi del templo con doble flujo Full HD simultáneo.
  - Al pulsar **Cambiar a Cámara 2** (o regresar a **1**), la cámara entrante sube a nitidez HD al instante sobre el mismo túnel WebRTC sin congelamientos.
- **Eliminación de Bloqueos GPU en Laptop y Encodificado Balanceado:**
  - Eliminada la lectura periódica de Canvas (`captureSlotFrame` / `toDataURL`) cada `1.5s` durante transmisión sana (capturando únicamente si hay pérdida de señal).
  - Cambiado `degradationPreference` a `'balanced'`, calibrados los perfiles a `3.0 / 5.0 / 6.5 Mbps` con tope de audio Opus (`64 kbps`) y desactivado `echoCancellation` en móviles para evitar distorsión acústica y sobrecarga de CPU.
- **Pruebas y Documentación:** actualizadas las pruebas en `tests/unit/transmission-service.test.js` y [docs/modules/10-transmissions.md](../modules/10-transmissions.md).

---

## [0.2.28] — 2026-12-12 (Doble Cámara Inalámbrica con Vista Previa en Vivo, Tally Móvil y Rotación)

### Multicámara 1 & 2 sin Cortes (`transmission-service.js`, `transmission-engine.js`, `transmissions/`, `camara.html`)
- **Dos Teléfonos Inalámbricos Simultáneos (`cam1` y `cam2`):**
  - El panel muestra códigos QR separados para **Teléfono 1** y **Teléfono 2**, con doble tarjeta de vista previa en vivo (`#previewSlotCam1` y `#previewSlotCam2`) para observar cómo la segunda cámara busca un mejor ángulo antes de ponerla al aire.
  - Conmutación instantánea **sin pantalla negra ni cortes** en la TV del templo usando **`RTCRtpSender.replaceTrack()`** sobre el túnel WebRTC existente.
  - **Tally en tiempo real en los celulares (`cam-tally`):** indica al camarógrafo **`AL AIRE EN TV` / `CÁMARA ACTIVA`** o **`EN ESPERA · Busca tu ángulo`**.
  - **Rotación automática opcional** (`10s` a `60s`) que solo alterna cuando ambas cámaras están activas sin reconexión pendiente.
- **Pruebas y Documentación:** ampliada la suite en `tests/unit/transmission-service.test.js` y actualizado [docs/modules/10-transmissions.md](../modules/10-transmissions.md).

---

## [0.2.27] — 2026-12-12 (Nuevo Módulo «Transmisiones» Fase 1: Cámara Inalámbrica Pro por QR y Envío en Vivo a la TV)

### Módulo Reutilizable y Motor Persistente (`transmission-service.js`, `transmission-engine.js`, `transmissions/`)
- **Cámara del Teléfono sin Cables en Alta Calidad (`docs/camara.html`, `/camara`):**
  - Reutiliza la Sala/PIN oficial, `QRCode` (`qrcode-generator.js`) y `CloudRemoteRelay` (MQTT WSS) para emparejar mediante código QR el cliente seguro HTTPS en `https://bible-remote-ixcoy.web.app/camara`.
  - Transmite video **WebRTC P2P directo por la red local** con prioridad **H.264 por hardware**, `maintain-resolution`, presets de `4 / 8 / 10 Mbps` (`720p`, `1080p`, `1080p60`), enfoque/exposición continuos, cambio de lente, zoom, linterna, `WakeLock`, candado anti-toques y recuperación automática con último fotograma sin pantalla negra.
  - Soporta también entrada directa de cámara **USB / Capturadora HDMI** compartiendo la misma salida persistente aunque el operador navegue por Biblia o Coros.
- **Puente en Vivo a la TV del Templo (`projection.html`, `projection.js`, `projection-service.js`):**
  - Túnel WebRTC local entre ventanas (`transmission:tv-signal`) con audio estrictamente silenciado (`muted = true`, `volume = 0`) en la TV para cero eco/chillido con el sonido del templo.
  - Incluye botón rápido **Cámara → TV** en la barra superior, modos *Cámara de Fondo + Versículos/Coros* y *Solo Cámara Limpia*, más ajuste de encuadre (`cover` / `contain`) y espejo.
- **Pruebas y Documentación:** agregada suite en `tests/unit/transmission-service.test.js` y documentación en [docs/modules/10-transmissions.md](../modules/10-transmissions.md).

---

## [0.2.26] — 2026-12-12 (Entrada Minimalista «STARTUP IXCOY» y Coreografía Animada al Ingresar)

### Diseño y Transición Mejorados (`shell.html`, `intro.css`, `startup-intro.js`, `app-info-service.js`)
- **Identidad Limpia «STARTUP IXCOY»:** Eliminada la frase *"Tecnología que avanza"* de la bienvenida y del pie lateral, dejando únicamente la firma limpia **`STARTUP IXCOY`** en formato protagonista bicolor (degradado de acento sobre `IXCOY`) bajo el logotipo gigante (`clamp(235px, 40vmin, 400px)`).
- **Animación de Ingreso Cinematográfica (`480 ms`):**
  - Agregado doble aro concéntrico luminoso (`.intro-glass-ring--outer`), flotación suave en reposo (`introLogoBreath`) y destello en el botón **`Iniciar`** cuando finaliza la carga (`introBtnSheen`).
  - Al pulsar **`Iniciar`** o `Enter`, los aros y el aura se expanden hacia afuera, el logo se eleva disolviéndose con suavidad y el panel principal (`.app-container`) ingresa desde una ligera profundidad (`body.intro-active` -> `body.intro-entering`) en sincronía.
- **Pruebas y Documentación:** ampliada la suite en `tests/unit/startup-intro.test.js` y actualizado [docs/modules/09-brand-intro.md](../modules/09-brand-intro.md).

---

## [0.2.25] — 2026-12-12 (Entrada Principal con Logotipo IMA en Gran Formato Protagonista)

### Bienvenida Visual Mejorada (`intro.css`, `shell.html`)
- **Logo IMA Ampliado y Protagonista:** Incrementado `.intro-logo-pedestal` de `140×140 px` a **`clamp(230px, 38vmin, 390px)`** (con ajuste responsivo adicional para pantallas compactas `@media (max-height: 680px)`), aprovechando el activo `ima-logo.png` (`1024×1024` RGBA) para dominar visualmente la pantalla de entrada.
- **Sombra Orgánica y Proporciones Cinematográficas:** Sustituido el marco/sombra rectangular del contenedor por `filter: drop-shadow(...)` directamente sobre la silueta del logo y ampliados el aura radial (`.intro-soft-aura`) y el anillo sutil (`.intro-glass-ring`) equilibrando tipografía y controles debajo.
- **Pruebas y Documentación:** ampliada la suite en `tests/unit/startup-intro.test.js` y actualizado [docs/modules/09-brand-intro.md](../modules/09-brand-intro.md).

---

## [0.2.24] — 2026-12-12 (Actualizador de IMA en Un Clic desde Identidad de la Iglesia para Windows y Linux)

### Actualizador Nativo Dentro de la App (`app-updater-service.js`, `register-ipc-handlers.js`, `preload.js`)
- **Sin Terminal ni Descargas Manuales:**
  - Nuevo servicio `AppUpdaterService` (`src/main/services/app-updater-service.js`) que consulta en línea la versión más reciente en la rama `main` del repositorio oficial, descarga el paquete `.tar.gz`, lo extrae en Node puro (soporte completo USTAR y encabezados PAX UTF-8), verifica integridad estructural y actualiza `src/`, `package.json`, `scripts/` (y wrappers `cli/` en Windows cuando aplican).
  - Respaldo temporal automático con **rollback inmediato** si ocurre algún fallo al copiar archivos, protegiendo al 100% la base de datos (`userData/database/bible.db`), logotipos, coros, predicaciones, fondos y `node_modules`.
  - Nuevos canales IPC `system:check-updates`, `system:apply-update`, `system:relaunch-app` y evento en vivo `system:update-progress`.

### Interfaz en Identidad de la Iglesia (`church-identity.html`, `church-identity.css`, `church-identity.js`)
- **Sección «Actualizaciones del Sistema IMA» (`#appUpdaterSection`):**
  - Muestra la versión instalada y la plataforma activa, realiza verificación silenciosa al abrir el módulo y ofrece botones claros para **Actualizar IMA**, **Buscar Actualizaciones**, barra de progreso en tiempo real y botón **Reiniciar IMA Ahora** al completar.
- **Pruebas y Documentación:** ampliada la suite en `tests/unit/update-system.test.js` y actualizados [docs/modules/01-church-identity.md](../modules/01-church-identity.md), [docs/modules/08-control-and-updater.md](../modules/08-control-and-updater.md) y [docs/modules/09-brand-intro.md](../modules/09-brand-intro.md).

---

## [0.2.23] — 2026-12-11 (Sitio Web Reestructurado como "IMA" — Módulo Único Predicador con Pantalla Monitor en Vivo)

### Reestructuración Completa Web y Relé (`scripts/generate-web-remote.js`, `docs/`, `remote-control-service.js`, `cloud-remote-relay.js`)
- **Identidad Única `IMA` y Eliminación de Multimedia:**
  - Renombrada la web, el manifiesto PWA (`manifest.json`), títulos, pantallas de acceso y estado en vivo a **IMA**.
  - Eliminada por completo la pestaña **Multimedia**, dejando una experiencia enfocada en un solo módulo: **Predicador**.
- **Pantalla Monitor 16:9 en Vivo (Lo que está en pantalla en tiempo real):**
  - Implementada captura visual de `publicWindow` (`captureLiveScreenFrame` en `RemoteControlService.getLiveStatus()`) más resumen estructurado (`buildProjectionSummary` y miniaturas locales de respaldo) para reflejar en el celular del predicador **literalmente todo lo que se proyecta en pantalla**: diapositivas de PowerPoint/PDF, versículos bíblicos, coros, cuentas regresivas, ruleta, logo, pantalla negra o multimedia en TV.
  - Vista ampliada tocando el monitor (`#monitorZoomModal`) ideal para lectura horizontal en el púlpito y sugerencia de la siguiente diapositiva (`nextSlideHint`).
- **Corrección de Relé Cloud MQTT y Recursos Firebase Hosting:**
  - Corregido `CloudRemoteRelay.broadcastCurrentState()` para leer `activeContent` y enviar `monitorFrame`, `bgPreview`, `textColor`, `reference` y estado real de emisión por EMQX/HiveMQ.
  - Sincronizados [docs/index.html](../../docs/index.html), [docs/remote/index.html](../../docs/remote/index.html), `docs/manifest.json`, `docs/icon.png` y [remote-client.html](../../src/main/services/remote-client.html) mediante `generate-web-remote.js`.
- **Pruebas y Documentación:** ampliada la suite en `tests/unit/remote-control-service.test.js` y actualizado [docs/modules/08-control-and-updater.md](../modules/08-control-and-updater.md).

---

## [0.2.22] — 2026-12-11 (Identidad de la Iglesia Enfocada en Logotipo Propio sin Emblemas Predeterminados)

### Cambios en Identidad de la Iglesia (`church-identity.html`, `church-identity.css`, `church-identity.js`)
- **Eliminación de Emblemas Predeterminados:** Removida la sección *"O elige un emblema institucional predeterminado"* (`.sample-emblems-box`, `.btn-sample-emblem`, `SAMPLE_EMBLEMS` y `applySampleEmblem`) para que cada congregación cree, suba, pegue (`Ctrl+V`), arrastre o descargue libremente su propio logotipo personalizado.
- **Pruebas y Documentación:** agregada verificación unitaria en `tests/unit/church-service.test.js` y actualizado [docs/modules/01-church-identity.md](../modules/01-church-identity.md).

---

## [0.2.21] — 2026-12-11 (Reloj Limpio sin Ceros de Hora, Segundos Editables y Tamaños de Título/Finalización)

### Mejoras en Cuenta Regresiva (`countdown-service.js`, `countdown.html`, `countdown.css`, `countdown.js`, `projection.js`)
- **Formato Inteligente de Reloj (`MM:SS` vs `H:MM:SS`):**
  - `CountdownService.formatTime()` omite los ceros de hora (`05:00`, `00:45`, `00:00`) cuando el tiempo restante es menor a 1 hora para una estética más limpia y permite que la pantalla pública (`projection.js`) muestre esos dígitos aún más grandes; muestra las horas automáticamente cuando se configuran valores `>= 1 hora` (`1:05:00`).
- **Edición Limpia de Horas, Minutos y Segundos sin Bugs:**
  - Reemplazados los `<input type="number">` con flechas encimadas por campos limpios `inputmode="numeric"` de 2 dígitos (`00–23` h, `00–59` min, `00–59` seg), soporte de `Enter` y `↑/↓`, botones rápidos `-15 seg` / `+15 seg` y protección `timeInputsDirty` para que el sondeo cada `500ms` nunca sobrescriba lo que el operador escribe.
- **Tamaños Independientes para Título y Mensaje Final + Edición en Vivo sin Cortes:**
  - Agregados controles `A- / A+` para **Título Superior** (`60%–260%`) y **Mensaje al Finalizar** (`60%–280%` con base ampliada en TV y botón **Vista Final** en operador).
  - Nuevo método IPC `countdown:update-settings` (`updateSettings`) para editar títulos, mensaje final y tamaños sin detener ni reiniciar un reloj en marcha.
- **Pruebas y Documentación:** ampliada la suite en `tests/unit/countdown-service.test.js` y actualizado [docs/modules/07-countdown.md](../modules/07-countdown.md).

---

## [0.2.20] — 2026-12-11 (Ruleta Más Grande, Letras Ampliadas, Ganador Destacado, Edición Real y Eliminación Completa)

### Mejoras Visuales y de Escalado en Ruleta (`wheel-renderer.js`, `roulette.css`, `projection.css`, `projection.js`)
- **Ruleta Más Grande y Nítida (Operador y TV):**
  - Elevada la resolución del canvas de la ruleta a `1000×1000` en operador (con escalado responsivo `cqmin` libre de recortes) y `1200×1200` en proyección TV (ampliado de `66vh` a `76vh–86vh`).
  - Extraído el motor compartido [wheel-renderer.js](../../src/renderer/shared/js/wheel-renderer.js) con cálculo dinámico de fuente (`computeWheelFontMetrics` / `fitWheelLabelText`) y contorno oscuro para lectura clara a gran distancia sin cortes prematuros.
- **Anuncio de Ganador Más Grande:** Ampliado sustancialmente el banner ganador tanto en operador como en la pantalla pública (`clamp(3rem, 6.2vw, 6.4rem)`) y corregido el color adaptativo (`var(--text-primary)`) para temas claros.
- **Controles de Escala en Vivo:** Agregados botones `− / +` para ajustar independientemente **Ruleta** (`70%–135%`), **Contenido** (`70%–180%`) y **Ganador** (`75%–180%`) con sincronización en vivo hacia la TV.

### Edición Real y Eliminación Segura (`roulette.repository.js`, `roulette.js`, `register-ipc-handlers.js`, `preload.js`)
- **Edición de Valores Individuales y Listas:**
  - Implementado `RouletteRepository.updateItem(itemId, label, color)` con IPC `roulette:update-item`, modal `#modalEditItem` con editor de texto y paleta de colores, más edición directa al pulsar cualquier valor.
  - Reemplazado `prompt()` (incompatible con Electron) por el modal en DOM `#modalRenameList` para renombrar listas sin fallos.
- **Eliminación de Un Dato o Todo Completo:** Modales seguros en DOM (`#modalConfirmAction`) para eliminar un solo elemento, vaciar todos los valores (`Vaciar todo`) o borrar la lista completa (`Eliminar lista`), actualizando la TV al instante.
- **Pruebas y Documentación:** ampliada la suite en `tests/unit/roulette-repository.test.js` y actualizado [docs/modules/06-roulette.md](../modules/06-roulette.md).

---

## [0.2.19] — 2026-12-11 (Eliminación Reversible de Coro Individual y Borrado Directo de Repertorio Completo)

### Mejoras en Gestión de Repertorios (`choruses.html`, `choruses.css`, `choruses.js`)
- **Quitar un Coro del Repertorio en Todos los Flujos (sin Borrarlo de la Biblioteca):**
  - En `#pickChorusModal` (*Añadir Cantos al Culto*) y en la búsqueda rápida dentro de Repertorio, los cantos añadidos ya no quedan deshabilitados: muestran **`En lista (#N) · Quitar`** mediante `attachPickItemToggle()` para añadir o quitar ese coro en 1 clic sin cerrar el diálogo.
  - Agregado el botón contextual `#btnRemoveFromActivePlaylist` (**Quitar**) en el encabezado de detalle al ver un coro dentro de un repertorio y mejorada la visibilidad de `.btn-remove-repertoire` en las tarjetas.
- **Borrar el Repertorio Completo Fácilmente:**
  - Etiquetado explícitamente el botón `#btnDeleteCurrentPlaylist` (**Borrar**) en la barra del repertorio y agregado `#btnDeletePlaylistFromPick` (**Borrar repertorio**) dentro de `#pickChorusModal` para eliminar todo el repertorio manteniendo intactos todos los coros de la biblioteca.
- **Pruebas y Documentación:** agregada verificación integral SQLite + UI en `tests/unit/choruses-repository.test.js` y actualizado [docs/modules/03-choruses.md](../modules/03-choruses.md).

---

## [0.2.18] — 2026-12-11 (Blindaje SQLite por Título Único, Repertorio Automático y Prueba Real Integrada)

### Correcciones Adicionales (`choruses.repository.js`, `choruses.js`)
- **Protección contra `UNIQUE` y Claves Foráneas en `ChorusesRepository.create`:**
  - Agregado `returnExisting: true` para reutilizar automáticamente cualquier alabanza ya guardada con igual título (`COLLATE NOCASE`, `idx_choruses_title_unique`) al guardar desde resultados web (`Guardar`, `+ Añadir y Guardar`, `+ Repertorio` y `ensureCurrentChorusPersisted`).
  - Validación segura de `category_id` frente a `chorus_categories` antes de insertar.
- **Repertorio del Día Automático (`addCurrentChorusToPlaylistAndSync`):**
  - Unificado el guardado y sincronización con `addCurrentChorusToPlaylistAndSync()`; si el usuario aún no había creado ningún repertorio y pulsa `+ Repertorio`, crea automáticamente la lista del día y agrega la alabanza en un solo paso.
- **Pruebas:** agregado flujo real completo conectado a `DatabaseManager` y `ChorusesRepository` SQLite en `tests/unit/choruses-repository.test.js`.

---

## [0.2.17] — 2026-12-11 (Guardado Automático de Alabanzas de Internet al Añadir al Repertorio)

### Corrección en Coros y Repertorio (`choruses.js`, `choruses.repository.js`)
- **Solución a `SqliteError: NOT NULL constraint failed: chorus_playlist_items.chorus_id`:**
  - Agregado `ensureCurrentChorusPersisted()` en `ChorusesController`: al pulsar `+ Repertorio` (con repertorio activo o mediante el selector modal `confirmAddToPlaylist`) sobre un canto encontrado en Internet (`id = null`), lo guarda primero automáticamente en la tabla `choruses` (reutilizando si ya existía por título), actualiza la tarjeta visible a `Guardado` y luego ejecuta `addToPlaylist(playlistId, chorusId)` sin errores ni duplicados.
  - Agregada validación explícita de enteros positivos en `ChorusesRepository.addChorusToPlaylist()` y protección al intentar eliminar un resultado web no guardado.
- **Pruebas y Documentación:** añadidas pruebas unitarias para el flujo directo y modal en `tests/unit/choruses-repository.test.js` y actualizado [docs/modules/03-choruses.md](../modules/03-choruses.md).

---

## [0.2.16] — 2026-12-11 (Simplificación de Coros a Solo **Coros** y **Repertorio** + Optimización de Carga)

### Simplificación de Interfaz y Optimización (`choruses.html`, `choruses.css`, `choruses.js`)
- **Solo 2 Pestañas Principales (`Coros` y `Repertorio`):**
  - Eliminadas las pestañas por secciones/categorías (*Todos*, *Coritos Pentecostales*, *Coros de Adoración*) tanto en `#categoryFilterTabs` como en el modal `#chorusEditorModal`, dejando dos pestañas de ancho equilibrado (`50 % / 50 %`) sin barra de desplazamiento horizontal.
  - Omitido el selector de categoría en creación/edición (conservando internamente `category_id` en SQLite para compatibilidad retroactiva) y retiradas las etiquetas de sección en cada tarjeta de la lista.
- **Optimización de Arranque y Renderizado:**
  - Arranque en paralelo (`Promise.all`) de la barra inferior y la carga de coros sin consulta IPC previa de categorías.
  - Caché en memoria de `loadChoruses()` al alternar entre `Repertorio` y `Coros` o limpiar búsquedas (con refresco forzado al crear/editar/eliminar).
  - Renderizado por lotes con `DocumentFragment` y `requestAnimationFrame` (`60` elementos iniciales + bloques de `140`) con cancelación por secuencia (`renderListSeq`) para evitar bloqueos con bibliotecas de `800+` coros.
- **Pruebas y Documentación:** agregada verificación de pestañas simplificadas y caché/renderizado en `tests/unit/choruses-repository.test.js` y actualizado [docs/modules/03-choruses.md](../modules/03-choruses.md).

---

## [0.2.15] — 2026-12-11 (Búsqueda Directa en Internet con `Enter` y Consultas Paralelas más Rápidas en Coros)

### Corrección de `Enter` y Prioridad Web en Coros (`choruses.js`, `choruses.repository.js`)
- **Ejecución Inmediata y Sin Pérdida de Resultados al Pulsar `Enter` (`handleSearchEnterAction`, `ensureMainSearchReadyForEnter`):**
  - Al pulsar `Enter` en `#inputChorusFilter` o en el HUD mientras la búsqueda web está pendiente o en curso (`pendingOnlineSearch`), espera o dispara de inmediato `searchOnline` sin duplicar ni cancelar la petición.
  - Si el primer `Enter` carga resultados nuevos desde Internet, los muestra y abre la vista previa del primer canto conservando la lista web intacta (evitando que `resetChorusSearchView` los borre); al volver a pulsar `Enter` proyecta la diapositiva manteniendo visibles las versiones en línea.
- **Evita Falsos Positivos Difusos (`hasStrongLocalMatch`) y Soporte Completo en Modal de Repertorio (`handlePickModalEnterAction`):**
  - Si la coincidencia local es solo un acierto parcial difuso (sin todas las palabras buscadas), `Enter` prioriza y consulta Internet de inmediato seleccionando la alabanza web exacta.
  - Al pulsar `Enter` en `#inputPickChorusSearch` sin coincidencias locales cargadas, espera o dispara automáticamente `searchOnline` para mostrar los resultados web listos para guardar y añadir con `Enter`.
- **Menor Latencia en `ChorusesRepository.searchOnline`:**
  - Paralelizadas con `Promise.allSettled` las consultas de candidatos Genius→LRCLIB y páginas de respaldo `Letras.com`.
- **Pruebas y Documentación:** agregadas pruebas automatizadas para todos los flujos de `Enter` + Internet en `tests/unit/choruses-repository.test.js` y actualizado [docs/modules/03-choruses.md](../modules/03-choruses.md).

---

## [0.2.14] — 2026-12-11 (Búsqueda Directa Automática en Internet sin Botones que Obstaculicen en Coros)

### Búsqueda Web Integrada y Limpia (`choruses.html`, `choruses.js`)
- **Eliminación de Tarjetas y Botones que Obstaculizaban:**
  - Retirados los banners `#cardSearchInternetPrompt`, `#pickModalInternetPrompt` y el botón `#btnSearchInternetSidebar` para que la lista de cantos permanezca limpia y sin saltos visuales al escribir.
- **Búsqueda Automática Directa (`fetchAndAppendOnlineResults`, `appendPickModalOnlineResults`):**
  - Al escribir 3 o más caracteres en el buscador principal o en el selector de repertorio (`#inputPickChorusSearch`), el sistema consulta automáticamente `searchOnline` sin necesidad de presionar botones extra (ni al escribir ni al presionar `Enter` inmediato cuando no hay coincidencias locales).
  - Deduplica los cantos locales y muestra los resultados web directamente dentro de la misma lista, permitiendo vista previa, guardado y proyección directa con `Enter` mediante `activateChorusSearchItem`.
- **Pruebas y Documentación:** actualizada la verificación automática en `tests/unit/choruses-repository.test.js` y documentado en [docs/modules/03-choruses.md](../modules/03-choruses.md).

---

## [0.2.13] — 2026-12-11 (Búsqueda Fluida, Borrado Inteligente con `Delete`/`Supr` e Intuición Ortográfica en Coros)

### Módulo de Coros (`choruses.repository.js`, `choruses.js`, `choruses.html`, `choruses.css`)
- **Borrado Inteligente (`smartDeleteChorusSearch`) y Navegación sin Ratón:**
  - Habilitado `Delete` / `Supr` (y `Ctrl+Delete` / `Esc`) para limpiar al instante toda la búsqueda tanto en escritura libre (HUD) como desde `#inputChorusFilter` y `#inputPickChorusSearch`, además de `Ctrl+Backspace` / `Alt+Backspace` por palabra y `Backspace` carácter a carácter, sin saltar ni perder el corito actualmente proyectado (`preserveSelection: true`).
  - Navegación directa por resultados con `↓` / `↑` (`.keyboard-selected`) y proyección inmediata con `Enter`, más píldora indicadora `<kbd>⌫</kbd> / <kbd>Supr</kbd> Borrar` en el HUD flotante adaptable a todos los temas.
- **Cero Trabas al Escribir y Tolerancia Fonética/Ortográfica:**
  - Debounce (`65–75 ms`) y guarda secuencial (`searchRequestSeq`) para evitar bloqueos o respuestas desfasadas al teclear rápido.
  - Índice fonético y de tildes en `ChorusesRepository.searchSpontaneous` reutilizando `spanish-text-helper.js` (intuye omisión de tildes, `b/v`, `c/s/z`, `h` muda y errores de dedo por distancia Levenshtein) con resaltado de fragmentos en tarjeta.
- **Pruebas y Documentación:** ampliadas pruebas unitarias en `tests/unit/choruses-repository.test.js` y documentado en [docs/modules/03-choruses.md](../modules/03-choruses.md).

---

## [0.2.12] — 2026-12-11 (Limpieza de Buscador y Lanzadores Heredados de `BIBLE` a **`IMA`**)

### Registro Único de Buscador y Escritorio (`Linux Mint` y `Windows 10/11`)
- **Identidad de Proceso sin Pérdida de Datos (`src/main/main.js`, `scripts/start.js`):**
  - Configurado `app.setName('IMA')` y `app.setAppUserModelId('com.ixcoy.ima')` preservando explícitamente `app.getPath('appData') + '/bible-church-media-system'` para mantener intactos `bibleAPI.db`, coros y fondos.
  - Agregado `--class=IMA` al arranque en Linux (`start.js` e `iniciar-bible.sh`) para emparejar las ventanas con `StartupWMClass=IMA`.
- **Eliminación de Entradas Duplicadas de `BIBLE` y Reemplazo de Ícono Legado:**
  - Actualizados [scripts/instalar-en-este-equipo-linux.sh](../../scripts/instalar-en-este-equipo-linux.sh), [scripts/package-desktop.sh](../../scripts/package-desktop.sh), [instalar.ps1](../../instalar.ps1), [instalar-acceso-directo-windows.bat](../../instalar-acceso-directo-windows.bat), [scripts/build-windows-portable.sh](../../scripts/build-windows-portable.sh) y [scripts/build-windows-exe-installer.sh](../../scripts/build-windows-exe-installer.sh) para borrar accesos anteriores (`bible.desktop`, `BIBLE.desktop`, `BIBLE.lnk`, `Actualizar BIBLE.lnk`), registrar `IMA` con palabras clave (`Keywords=IMA;BIBLE;Biblia;...`) y refrescar las cachés de íconos del sistema.
  - Sincronizados `src/renderer/shared/assets/bible-logo.png` y `src/assets/icons/bible-logo.png` con el nuevo `ima-logo.png` para evitar que accesos cacheados muestren el gráfico anterior.

---

## [0.2.11] — 2026-12-11 (Nuevo Logotipo Minimalista Oficial de **IMA** desde `LOGO.jpeg`)

### Nuevo Emblema Minimalista de Alta Visibilidad en Escritorio (`Windows 10/11`, `Linux` y `Android`)
- **Acabado Flagship de Escritorio (`ima-logo.png`, `icon.ico`, `ic_launcher.png`):**
  - Integrado el nuevo diseño minimalista (`LOGO.jpeg`) con suavizado subpíxel 2× libre de compresión JPEG, color teal enriquecido (`#035266`) y encuadre ampliado (`876 px`) sobre tarjeta porcelana redondeada con sombra suave y borde definido para lograr máxima calidad y visibilidad a `32 px`, `48 px`, `64 px` y `256 px` sobre cualquier fondo de escritorio claro u oscuro.
  - Generadas las 7 resoluciones de `src/renderer/shared/assets/icon.ico` (`256` a `16 px`) con nitidez optimizada por nivel para barra de tareas y accesos directos de Windows, además de `src/assets/icons/ima-logo.png` e íconos Android `mipmap-*`.
  - Limpiados los marcos duplicados en `.intro-logo-pedestal` (`intro.css`) y `.brand-logo-mark` (`shell.css`).

---

## [0.2.10] — 2026-12-11 (Logotipo **IMA** Transparente sin Fondo Negro y Mayor Tamaño en Escritorio)

### Logotipo Oficial sin Fondo Negro y Encuadre Completo (`Windows 10/11`, `Linux` y `Android`)
- **Extracción Transparente y Recorte Ajustado (`ima-logo.png`, `icon.ico`, `ic_launcher.png`):**
  - Eliminado por completo el fondo negro de `LOGO_IMA.jpeg` mediante recorte limpio con alfa suavizado (`RGBA`), ocupando el emblema **~99 %** del ancho útil (`1012×762` dentro de `1024×1024`) para que en accesos directos de escritorio, barra de tareas y menú resalte el logotipo y no un recuadro negro.
  - Regenerado `src/renderer/shared/assets/icon.ico` con 7 tamaños (`16×16` a `256×256`) en canal alfa nativo para Windows 10/11 y actualizado el paquete Android (`mipmap-*`).
- **Presentación Más Amplia en Interfaz y Refresco de Caché:**
  - Ampliados `.intro-logo-pedestal` (`intro.css`) a `138×138 px` y `.brand-logo-mark` (`shell.css`) a `40×40 px` usando `object-fit: contain` sin recorte de puntas.
  - Refresco de accesos directos y caché de íconos agregado al flujo de actualización (`scripts/bible-update.ps1` con `ie4uinit.exe -show` y `scripts/instalar-en-este-equipo-linux.sh`).

---

## [0.2.9] — 2026-12-11 (Cambio Oficial de Nombre y Logotipo a **IMA**)

### Identidad Oficial de Aplicación (**IMA** · Desarrollado por **Startup IXCOY**)
- **Nuevo Logotipo Oficial (`LOGO_IMA.jpeg` -> `ima-logo.png` e `icon.ico`):**
  - Generados en cuadrado de alta resolución (`1024×1024`) `src/renderer/shared/assets/ima-logo.png`, `src/assets/icons/ima-logo.png`, el ícono multiresolución de Windows `src/renderer/shared/assets/icon.ico` (`16px` a `256px`) y los íconos adaptados `mipmap-*` de Android (`android-build/app/res/`).
- **Cambio Completo de Nombre a `IMA` en UI, Ventanas y Móvil (`Windows 10/11` y `Linux`):**
  - `src/main/services/app-info-service.js`: `name: 'IMA'` manteniendo `brandFullName: 'Startup IXCOY'` y `tagline: 'Tecnología que avanza'`.
  - Actualizados títulos de ventanas en `window-manager.js`, barra principal e intro en `shell.html` / `shell.js` / `startup-intro.js`, ventana pública `projection.html` / `projection.js`, módulo de identidad (`church-identity.html` / `church-identity.js`), Control Remoto y Centro de Descargas (`remote-control-service.js`, `remote-client.html`, `download-center.html`) y nombre Android (`strings.xml`: `IMA Control`).
- **Instaladores y Accesos Directos (`package-desktop.sh`, `build-windows-portable.sh`, `build-windows-exe-installer.sh`, `instalar-en-este-equipo-linux.sh`):**
  - Accesos directos actualizados a **`IMA.desktop`** (Linux) e **`IMA.lnk`** / **`IMA.ico`** / **`Instalador IMA`** (Windows), conservando rutas y comandos de compatibilidad (`bible update`) para actualizaciones sin interrupciones.
- **Pruebas y Documentación:** actualizadas pruebas en `tests/unit/startup-intro.test.js` y `tests/unit/remote-control-service.test.js`, más documentación en [docs/modules/09-brand-intro.md](../modules/09-brand-intro.md).

---

## [0.2.8] — 2026-12-11 (Control Independiente de Tamaño para Cita Bíblica y Título en Pantalla)

### Control en Tiempo Real de Tamaño para Cita / Título (`Windows 10/11` y `Linux`)
- **Nuevo Selector `Cita - 100% +` y `Título - 100% +` (`bible.html`, `choruses.html`, `preaching.html`, `projection-toolbar.js`):**
  - Agregado control independiente justo al lado del tamaño de letra principal (`A- / A+`) para agrandar o reducir el tamaño de la cita bíblica o el título mostrado en pantalla entre **`60%` y `260%`** en tiempo real, conservando la preferencia entre sesiones en `localStorage`.
  - Ampliado igualmente el rango del tamaño de letra principal en la barra (`60%–220%`) para alinearse con `ProjectionService`.
- **Renderizado en Ventana Pública y Mini-Monitor (`projection-service.js`, `projection.js`, `projection.css`, `shell.js`):**
  - Nuevo estado `currentRefFontSize` y canal IPC `projection:update-ref-font-size` en `register-ipc-handlers.js` y `preload.js`.
  - Escala responsiva en `#refTop` y `#refBottom` (`calc(clamp(1.4rem, 2.6vw, 5rem) * scale)`) con salto de línea seguro para evitar desbordes al agrandar citas largas, sincronizado también en el mini-monitor lateral (`#previewTitle`).
- **Pruebas y Documentación:** ampliadas pruebas en `tests/unit/projection-service.test.js` y documentado en [docs/modules/02-bible.md](../modules/02-bible.md).

---

## [0.2.7] — 2026-12-11 (Módulo Biblia: Escritura Fluida Sin Trabas + Intuición de Faltas de Ortografía)

### Rendimiento Instantáneo al Teclado y Tolerancia Ortográfica Inteligente (`Windows 10/11` y `Linux`)
- **Cero Bloqueos al Escribir (`bible.js`, `bible.repository.js`):**
  - Corregida la causa principal de lentitud al teclear: el manejador de teclado ahora actualiza el buffer visual al instante (`0 ms`) sin esperar respuestas IPC/SQLite en cada tecla (`scheduleQuickCiteUpdate` con agrupamiento de `85 ms`), garantizando que pulsar `Enter` tras escribir rápido ejecute la referencia completa sin esperas ni pérdidas de teclas.
  - Eliminados los escaneos bloqueantes de 31,102 versículos en SQLite reemplazándolos por un índice fonético invertido en caché de memoria (`ensureVersionIndex`), logrando respuestas promedio `< 50 ms` incluso con errores de escritura.
- **Intuición Ortográfica y Fonética en Español (`src/main/services/spanish-text-helper.js`):**
  - Reconocimiento fonético (`h` muda, `b/v`, `c/s/z`, `g/j`, `qu/k`, `ll/y`, letras repetidas, `ps -> s`) y distancia Levenshtein temprana tanto para libros (`ebreos`, `jenesis`, `probervios`, `filipences`, `esequiel`, `lebitico`, `primera de corintios`, `2da de timoteo`) como para frases bíblicas (`jeoba es mi pastor`, `geova es mi pastor`, `en el principio creo dios` -> `crió`, `fortaleze` -> `fortalece`, `salbasion`).
  - Resaltado visual (`<mark>`) también en coincidencias fonéticas (`jeoba` resalta **`Jehová`**).
- **Pruebas y Documentación:** ampliada verificación de velocidad y ortografía en `tests/unit/bible-dual-search.test.js` y especificación en [docs/modules/02-bible.md](../modules/02-bible.md).

---

## [0.2.6] — 2026-12-11 (Módulo Biblia: Búsqueda Inteligente por Teclado Directo y Borrado con `Delete` / `Backspace`)

### Simplificación de Interfaz y Flujo 100% por Teclado (`Windows 10/11` y `Linux`)
- **Interfaz Limpia Sin Buscador Superior ni Botones de Modo (`bible.html`, `shell.js`):**
  - Eliminada la barra superior `#bibleSearchHeader` y los botones manuales *Por Referencia / Por Frase* para conservar intacto el espacio de las 3 columnas bíblicas.
  - Al iniciar o cerrar modales en `shell.js`, el foco queda libre para que escribir directamente en el teclado active de inmediato la búsqueda inteligente.
- **Detección Automática en el HUD Flotante (`bible.js`):**
  - El HUD `#bibleFloatingQuickCite` y el desplegable flotante `#ftsSearchResults` detectan automáticamente si el operador escribe un **número de versículo**, un **libro solo o prefijo** (`Juan`, `hab`, `sa`), **libro + capítulo** (`Salmos 23`), una **cita completa** (`Juan 3:16`) o una **frase recordada** (`"de tal manera amo"`, `"jehova es mi pastor"`), actualizando los resultados en vivo sin botones adicionales.
- **Borrado Inteligente con el Teclado (`smartDeleteQuickCite`):**
  - **`Backspace` (`⌫`):** borra carácter por carácter en vivo manteniendo visible el HUD y actualizando los resultados instantáneamente.
  - **`Ctrl + Backspace` (`Alt + Backspace`):** borra la última palabra completa escrita.
  - **`Delete` (`Supr`):** limpia todo el texto buscado (o el filtro rápido de libros en Columna 1) sin tener que mover el ratón hacia ningún campo ni botón.
  - **`↓` / `↑` + `Enter` (`Shift + Enter` para proyectar):** navegación directa en el desplegable flotante.
- **Contraste Adaptable (`bible.css`):** unificados los colores del HUD flotante (`.hud-capsule`, `.hud-key-pill`, `.hud-segment-*`) y del desplegable `#ftsSearchResults` con variables semánticas para los 8 temas claros y oscuros.
- **Pruebas y Documentación:** actualizadas pruebas en `tests/unit/bible-dual-search.test.js` y documentación en [docs/modules/02-bible.md](../modules/02-bible.md).

---

## [0.2.5] — 2026-12-11 (Módulo Biblia: Búsqueda Dual por Referencia Parcial/Completa y por Frase Conocida)

### Mejoras en el Módulo de Biblia (`Windows 10/11` y `Linux`)
- **Dos Modos Explícitos de Búsqueda en la Barra Superior (`bible.html`, `bible.js`, `bible.css`):**
  - **Por Referencia:** admite tanto citas completas (`Juan 3:16`, `Salmos 23:1-6`) como referencias parciales sin versículo (`Salmos 23`, `Juan 3:`) e incluso solo el nombre o prefijo del libro sin capítulo ni versículo (`Juan`, `hab`, `sa`), mostrando libros coincidentes o los versículos del capítulo para abrir sin interrumpir accidentalmente la proyección en vivo.
  - **Por Frase / Lo que sabe:** búsqueda concordante FTS5 con filtro opcional por libro específico (`#selectSearchBookScope`), tolerancia bidireccional a tildes y `ñ` (`Jehová` / `jehova`), ordenamiento priorizado de frases completas, resaltado seguro de palabras coincidentes y botones independientes **Abrir** y **▶ Proyectar**.
- **Correcciones en Motor de Búsqueda y Contraste Visual:**
  - `src/database/repositories/bible.repository.js`: corregida la normalización Unicode para preservar tildes y `ñ` durante búsquedas FTS5/fallback, devueltos capítulos completos en `searchReference` cuando no se especifica versículo y añadido `findBookMatches()` + filtro opcional `{ bookId }` en `searchByText()`.
  - `src/main/services/bible-reference-parser.js`: añadida coincidencia de múltiples libros (`findBookMatches` incluyendo palabras internas de libros numerados como *Samuel*) y restringida la tolerancia Levenshtein a términos de `>= 5` letras para evitar que palabras comunes en español como `"amor"` se confundan con libros cortos (`"Amós"`).
  - `src/renderer/modules/bible/css/bible.css`: corregido contraste de `.fts-book-name` y elementos del desplegable para los 8 temas claros y oscuros mediante variables semánticas (`--text-primary`, `--bg-surface`, `--accent-primary`).
- **IPC y Preload (`register-ipc-handlers.js`, `preload.js`):** nuevo canal `bible:find-books` y soporte de `bookId` opcional en `bible:search-text`.
- **Pruebas y Documentación:** ampliada verificación en `tests/unit/bible-dual-search.test.js` y documentado en [docs/modules/02-bible.md](../modules/02-bible.md).

---

## [0.2.4] — 2026-12-11 (Intro Ultra-Minimalista "Startup IXCOY · Tecnología que avanza" Adaptativa al Tema)

### Rediseño Visual Puro y Sincronización con Temas del Desarrollador/Operador
- **Adaptación Total a los 8 Temas (`src/renderer/shared/css/intro.css`, `js/theme-preload.js`):** la pantalla de bienvenida ahora hereda dinámicamente `--bg-app`, `--bg-primary`, `--bg-surface`, `--accent-primary`, `--text-primary` y `--text-inverse`, viéndose integrada y natural tanto en *Warm Cream*, *Sage*, *Lavender*, *Peach*, *Sky*, *Rose* como en *Dark Elegant* y *Dark Blue*, sin destellos iniciales gracias a `theme-preload.js`.
- **Minimalismo Puro (`src/renderer/shared/shell.html`, `startup-intro.js`, `app-info-service.js`):** eliminados textos secundarios y detalles innecesarios para destacar exclusivamente el **logo de BIBLE**, el esquema **`STARTUP IXCOY` · `Tecnología que avanza`**, la **versión actual** (`v0.2.4`) y el botón **`Iniciar`**.
- **Verificación y Documentación:** actualizadas pruebas en `tests/unit/startup-intro.test.js` (**128/128 aprobadas**) y documentación en [docs/modules/09-brand-intro.md](../modules/09-brand-intro.md).

---

## [0.2.3] — 2026-12-11 (Identidad Minimalista "Startup IXCOY — Hacemos tecnología para la iglesia")

### Rediseño Minimalista y Marca Oficial de la Startup
- **Nueva Identidad de Marca (`app-info-service.js`, `shell.html`, `startup-intro.js`):** adoptado oficialmente el nombre **`Startup IXCOY`** junto al lema central **"Hacemos tecnología para la iglesia."**, reflejado tanto en la intro inicial como en el pie de la barra lateral y en el modal de Términos y Reglas.
- **Estética Minimalista Abierta (`src/renderer/shared/css/intro.css`):** eliminados los recuadros, bordes pesados y grillas secundarias en favor de una composición panorámica limpia con amplio espacio negativo, halo respiratorio sutil, anillo arquitectónico delgado, emblema flotante, línea de progreso minimalista (`2px`) y botón píldora dorado **`Iniciar`**.
- **Verificación y Documentación:** actualizadas pruebas en `tests/unit/startup-intro.test.js` (**128/128 aprobadas**) y documentación en [docs/modules/09-brand-intro.md](../modules/09-brand-intro.md).

---

## [0.2.2] — 2026-12-11 (Botón "Iniciar" en Intro IXCOYDEV y Términos de Aceptación Única)

### Intro de Marca Mejorada y Flujo de Inicio
- **Rediseño Panorámico de Estudio (`src/renderer/shared/css/intro.css`, `shell.html`):** textura geométrica sutil, foco luminoso cálido, aura dorada del logotipo `bible-logo.png`, tarjeta destacada **IXCOYDEV** y cuadrícula visual de capacidades con íconos (*Biblia Rápida*, *Coritos en Vivo*, *Predicación*, *Spots & Remoto*).
- **Carga Rápida -> Botón `Iniciar` (`src/renderer/shared/js/startup-intro.js`):** la barra de carga se completa en ~850 ms mientras inicializa la app y habilita el botón dorado **`Iniciar`** (`Enter` / `Espacio` / clic), esperando la confirmación del operador para que siempre sea visible la marca antes de entrar.
- **Aceptación Única Real de Términos y Condiciones (`src/renderer/shared/js/shell.js`):** corregido bug previo que intentaba escribir en `window.electronAPI` inexistente; ahora consulta y persiste `'terms_accepted'` directamente en **SQLite** (`window.bibleAPI.db`) y `localStorage`, evitando que vuelva a aparecer después de aceptarse una vez tras descargar/actualizar.
- **Pruebas y Documentación:** ampliada suite `tests/unit/startup-intro.test.js` (**128/128 pruebas aprobadas**) y actualizado [docs/modules/09-brand-intro.md](../modules/09-brand-intro.md).

---

## [0.2.1] — 2026-12-11 (Intro de Bienvenida y Visibilidad de Marca IXCOYDEV)

### Experiencia de Arranque y Promoción de Marca (`Ixcoydev`)
- **Bienvenida Visual de Marca al Abrir BIBLE (`src/renderer/shared/shell.html`, `css/intro.css`, `js/startup-intro.js`):**
  - Muestra cada vez que se inicia BIBLE (tanto en **Windows 10/11** como en **Linux**) una intro profesional de **~2.1 segundos** en paralelo con la carga real de módulos, armonizada con los colores del logotipo oficial (`bible-logo.png`) destacando **IXCOYDEV**, el carácter 100% gratuito sin fines de lucro, las capacidades principales del sistema, el nombre de la iglesia configurada, la versión y el sistema operativo.
  - Incluye salto instantáneo (`Entrar ahora` o teclas `Esc` / `Enter` / `Espacio`) y respeto automático por `prefers-reduced-motion`.
  - Aislada exclusivamente en la ventana del operador (`operatorWindow`), garantizando que la pantalla del televisor/proyector (`publicWindow`) permanezca intacta.
- **Sello Discreto en Barra Lateral (`#sidebarBrandFooter`):** acceso directo a la información/reglas de **IXCOYDEV** y botón **Intro** para re-reproducir la bienvenida bajo demanda.
- **Servicio de Metadatos de Marca (`src/main/services/app-info-service.js`):** nuevo canal IPC `system:get-app-info` expuesto vía `window.bibleAPI.system.getAppInfo()` en `preload.js`.
- **Calidad y Documentación:** agregada suite `tests/unit/startup-intro.test.js` (**127/127 pruebas aprobadas**) y especificación funcional en [docs/modules/09-brand-intro.md](../modules/09-brand-intro.md).

---

## [0.2.0] — 2026-12-11 (Consolidación Multiplataforma Windows 10/11 y Linux)

### Ventanas, Proyección Multi-Monitor y Televisores Gigantes
- **Proyección independiente sin barra de tareas en Windows 10/11:** `WindowManager` aplica `thickFrame: false`, `roundedCorners: false`, `hasShadow: false`, `setFullScreen(true)`, `setKiosk(true)`, z-order `'screen-saver'` y desactivación automática de barra en pantallas secundarias (`MMTaskbarEnabled = 0`) mediante aislación condicional (`process.platform === 'win32'`).
- **Preservación de Linux Mint / X11:** Se aislaron los hacks específicos de Windows (`kiosk`, `screen-saver`, `thickFrame`) para mantener intacta la estabilidad nativa en Linux Mint.
- **No robo de foco (`showInactive` + `focusOperator`):** Minimizar o restaurar la ventana del operador o reconectar el televisor HDMI ya no roba el foco si el operador está trabajando en otra aplicación (Chrome, YouTube, escritorio).
- **Escalado 4K y Pantallas 100"-150":** Activado `high-dpi-support=1` y ajuste tipográfico responsivo (`clamp` y área segura para televisores Hisense y proyectores de gran formato) en `projection.css` y `projection.js`.

### Videos y Protocolo Multimedia (`bible-media://`)
- **Streaming de Video por Rangos (HTTP 206 Partial Content):** `SecurityConfig.apply()` atiende encabezados `Range` y responde `206 Partial Content` para `.mp4`, `.webm`, `.mkv`, `.avi`, `.mov`, `.m4v`, evitando bloqueos y congelamientos.
- **Aceleración GPU en Chromium:** Añadidos flags `disable-background-media-suspend`, `ignore-gpu-blocklist`, `enable-gpu-rasterization`, `enable-zero-copy`, `enable-accelerated-video-decode` y `enable-hardware-overlays` en `src/main/main.js`.

### Módulo de Predicación (`PresentationConverter`)
- **Conversor PowerPoint en 3 Capas (`src/main/services/presentation-converter.js`):**
  1. PowerPoint COM Automation (en Windows con Office instalado).
  2. LibreOffice Headless (Windows y Linux) con modal de guía/descarga en `preaching.html`.
  3. Motor Nativo Autónomo PPTX (`zlib` + `.NET ZipFile` en Windows / `unzip` en Linux + protección *zip-slip* + renderizador vectorial SVG `1920x1080` y extracción de medios incrustados).
- **PDF Nativo en Windows 10/11:** Uso de `Windows.Data.Pdf.PdfDocument` cuando `pdftoppm` no está disponible en Windows.
- **Soporte ampliado de imágenes:** `.png`, `.jpg`, `.jpeg`, `.webp`, `.bmp`, `.gif`, `.jfif`, `.svg`, `.avif`, `.tif`, `.tiff`, `.ico`.

### Sistema de Actualizaciones CLI (Windows 10/11) y Empaquetado
- Nuevos comandos globales CLI en Windows: `bible`, `bible update`, `bible check`, `bible version`, `bible help` (`scripts/bible.cmd`, `scripts/bible.ps1`, `scripts/bible-update.cmd`, `scripts/bible-update.ps1`).
- Verificación criptográfica `SHA-256`, respaldo temporal `.bak` con rollback automático, compatibilidad TLS 1.2 para Windows 10/11 y soporte de flags tanto PowerShell (`-Force`) como CLI (`--force`).
- Generación automática de `src/main/services/downloads/version.json` en `scripts/build-windows-exe-installer.sh` y exclusión de descargas recursivas dentro de `scripts/package-desktop.sh`.
- Servidor independiente de descargas mejorado en `scripts/serve-downloads.js` con soporte `Range` / HTTP 206.

### Calidad y Pruebas
- Agregadas pruebas unitarias en `tests/unit/window-manager.test.js`, `tests/unit/update-system.test.js` y `tests/unit/presentation-converter.test.js`.
- **Suite completa verificada:** **123/123 pruebas unitarias aprobadas**.

---

## [1.0.0] / [0.1.0] — Noviembre 2026 (Base Inicial)
- Arquitectura base Electron + SQLite WAL + 7 módulos operacionales + Control Remoto Wi-Fi / Cloud Relay (`307dbe4`).

