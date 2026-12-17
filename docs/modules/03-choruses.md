# Módulo 3: Coritos — Especificación Funcional

## 1. Objetivo y Problema que Resuelve
Adaptar el sistema **IMA** a la dinámica viva, rápida y espontánea de los cultos pentecostales.
Permite gestionar cientos de coritos (600+), organizarlos por categorías (*Coritos Pentecostales* y *Coros de Adoración*), crear repertorios para el culto y, sobre todo, **localizar y proyectar en segundos un corito espontáneo** cuando la congregación o un hermano comienza a cantar sin previo aviso, sin que la congregación vea búsquedas ni errores en pantalla.

## 2. Vista Simplificada: Coros, Favoritos y Repertorio
- **Tres pestañas directas y sin secciones intermedias:** La barra superior (`#categoryFilterTabs`) organiza el módulo en **`Coros`** (biblioteca completa unificada), **`Favoritos`** (coros guardados con el corazón ♥ y contador `#favoritesCountPill`) y **`Repertorio`** (listas/repositorios de culto).
- **Coros Favoritos con Corazón ♥ (`017_chorus_favorites.sql`):**
  - Cada tarjeta de coro (local, búsqueda web o repertorio) y el encabezado de detalle (`#btnToggleFavoriteCurrentChorus`) incluyen el botón **corazón / Favorito** para guardar o quitar de Favoritos en un clic (`choruses:toggle-favorite`).
  - Al pulsar ♥ sobre un resultado encontrado en **Internet**, IMA lo guarda automáticamente en SQLite con `is_favorite = 1` sin duplicados.
  - Al entrar a la sección **`Favoritos`**, la barra de búsqueda y el teclado rápido filtran exclusivamente entre los **coros guardados como favoritos** (`favoritesOnly: true` con FTS5, `LIKE` e intuición fonética), sin mezclar resultados externos ni borrar el coro de la biblioteca general si se desmarca el corazón.
- **Optimización de carga y renderizado (`ChorusesController`):** Caché en memoria de `choruses.getAll()` entre cambios de pestaña o limpiezas de búsqueda (`forceRefresh` al crear/editar/eliminar), tarjetas ligeras sin etiquetas de sección y renderizado progresivo por lotes mediante `DocumentFragment` + `requestAnimationFrame`.

## 3. Modo Espontáneo (Búsqueda Instantánea, Fonética y Borrado Inteligente)
- **Búsqueda reactiva sin trabas mientras se escribe:**
  - Actualización visual inmediata (`0 ms`) con debounce rápido (`45 ms` local / `85–175 ms` web) y control de concurrencia (`searchRequestSeq`) en escritura libre o desde `#inputChorusFilter`.
  - **Opción «🌐 Web» siempre visible junto a referencias locales (`#btnAlwaysShowOnline` + `ima_choruses_always_online`):** Activada por defecto para que, aunque la búsqueda coincida con referencias locales, los resultados de Internet permanezcan visibles en pantalla sin quedar enterrados al final de 50 tarjetas (al inicio cuando no hay coincidencia local exacta en título/misma línea, o justo después de las primeras 3 referencias locales cuando sí hay coincidencia local múltiple); el operador puede activarla/desactivarla en 1 clic sin perder el texto escrito. También aplica al selector `#pickChorusModal`.
  - Búsqueda unificada por **nombre/título** o por **fragmento de la letra** (cuando no se recuerda el título) en coritos locales guardados («en escrito», `searchSpontaneous`): combina pistas FTS5 con índice prenormalizado por líneas en RAM (`ensureSearchIndex`), limpia muletillas conversacionales (`stripConversationalLyricPrefix` ej. *«la que dice...»*, *«como se llama el coro que dice...»*), detecta coincidencias exactas/parciales dentro de una misma línea, bigramas consecutivos y errores fonéticos o de tildes (`cantico` → `Cántico`, `corason` → `corazón`).
  - **Búsqueda automática en Internet estrictamente cristiana, exclusiva en español y veloz (`ChorusesRepository.searchOnline` + `christian-music-filter.js`):** Al escribir 3 o más caracteres, evalúa la consulta mediante `analyzeChristianQuery` (`choruses:is-christian-query`) y, si coincide fuertemente con coros cristianos locales (`allowViaLocalMatch` / `local_christian_match`) sin tener señales seculares, también permite ampliar resultados web:
    - **Cero peticiones HTTP si no es cristiano:** Si el término corresponde a artistas, géneros o temas seculares/ajenos al ámbito cristiano, retorna vacío de inmediato sin consultar Internet y muestra un aviso limpio en el buscador principal y `#pickChorusModal`.
    - **Filtro estricto de idioma español (`isSpanishWorshipText` + expansión `español`):** Descarta canciones con letra en inglés, portugués (`[ãõçêôà]`, `não`, `você`, `louvor`, `coração`), francés, alemán, italiano o alfabetos no latinos antes de hidratar letras y antes de entregar resultados; conserva alabanzas de título internacional/bilingüe cuya letra esté en español (ej. *Way Maker* → *Aquí estás te vemos mover*) y añade automáticamente el contexto `español` cuando la consulta carece de términos en español.
    - **Cobertura amplia por título y por letra sin saber el nombre:** Reconoce más de 80 títulos/fragmentos devocionales frecuentes, ministerios globales/hispanos, terminaciones verbales españolas con pronombres enclíticos y pretérito devocional (`expandSpanishWorshipStemCandidates`: *alabarte*, *lléname*, *amaste*, *abrazaste*), palabras de coros locales (`localLyricTokenSet`) y estilos explícitamente cristianos (`cumbia cristiana`, `rap cristiano`), enviando en paralelo subconsultas núcleo (`buildFocusedFragmentSubquery`), subcláusulas (`buildLyricClauseWindows`) y respaldo exacto para fragmentos largos.
    - **Corrección ortográfica, prioridad cristiana y verificación post-descarga:** Corrige errores fonéticos (`suggestCorrectedOnlineQuery` ej. `mresco` → `merezco`), descubre e hidrata hasta 9 candidatos en paralelo entre **Letras.com Solr** (`fetchLetrasSolrCandidates` con género `Gospel/Religioso`), **LRCLIB**, **YouTube** (`fetchYouTubeWorshipCandidates`), **Genius**, **iTunes Search**, **lyrics.ovh** y cancioneros web (`letras.com`, `lacuerda.net`, `musica.com`), reemplaza intros habladas por la letra completa coincidente (`collectedByKey`), rankea arriba coincidencias de título o misma línea de letra (hasta `20` resultados) y descarta cualquier tema secular o en otro idioma mediante `isSpanishWorshipText` e `isVerifiedChristianSong`.
    - **Caché y escritura sin parpadeo:** Caché en RAM (`10 min`, hasta 100 consultas), deduplicación `_onlineInFlight` y conservación visual (`renderOnlineSectionInMainList` / `lastOnlineResultsCache`) mientras se sigue tecleando, permitiendo proyectar o guardar en 1 clic.
  - Resaltado seguro del fragmento coincidente en los resultados.
- **Borrado inteligente y navegación directa por teclado:**
  - `Backspace`: borra la última letra tanto en el HUD libre como al editar.
  - `Ctrl + Backspace` / `Alt + Backspace`: borra la última palabra completa sin usar el ratón.
  - `Delete` (`Supr`) / `Esc`: limpia toda la búsqueda activa (desde el teclado libre o al final del cuadro de búsqueda) y restaura la biblioteca manteniendo seleccionado el corito actual.
  - `↓` / `↑` y `Enter`: recorre las coincidencias mostradas y proyecta directamente la diapositiva seleccionada.
- **Regla de Proyección:** El tecleo y la exploración son 100% privados para el operador. La pantalla pública solo se actualiza al presionar `Enter` sobre el resultado o hacer clic en "Proyectar".

## 4. Partición en Diapositivas (Slides)
- **División Automática:**
  - Divide las estrofas largas en bloques de 2 a 4 líneas por diapositiva para asegurar legibilidad a más de 30 metros.
- **División Manual:**
  - El usuario puede definir o ajustar los cortes de diapositiva utilizando saltos dobles de línea o editando las diapositivas individualmente.
- **Navegación en Culto:**
  - `Flecha Abajo` / `Flecha Arriba`: Avanza o retrocede de diapositiva en el corito activo.

## 5. Modo Repertorio (Listas de Culto)
- Creación de listas para el día (ej. *Culto Domingo Mañana*, *Vigilia de Oración*).
- Agregar, reordenar (subir/bajar) y quitar coros individuales del repertorio (desde cada tarjeta `.btn-remove-repertoire`, la barra superior `#btnRemoveFromActivePlaylist` o directamente alternando **`En lista · Quitar`** dentro del selector `#pickChorusModal` y búsqueda rápida sin eliminar el coro de la biblioteca).
- Eliminar el repertorio completo desde `#btnDeleteCurrentPlaylist` (**Borrar**) o directamente dentro del selector `#pickChorusModal` con `#btnDeletePlaylistFromPick` (**Borrar repertorio**), conservando todos los coros en la biblioteca general.
- **Guardado automático desde Internet:** Al pulsar `+ Repertorio` sobre un canto web aún no guardado (`id = null`), `ensureCurrentChorusPersisted()` lo guarda automáticamente en SQLite reutilizando coincidencias existentes por título (`returnExisting: true`, evitando errores `UNIQUE` o `NOT NULL`), crea el repertorio del día si aún no existía ninguno y añade el canto mediante `addCurrentChorusToPlaylistAndSync()`.
- Selección en un solo clic del siguiente corito planificado.

## 6. Fondos, Animaciones y Personalización
- 5 fondos predeterminados incluidos.
- Asignación de fondo individual por corito o uso del fondo global.
- **Animación Ágil entre Estrofas (`#selectChorusTransition`):** Recicla `ProjectionToolbarController` con ritmo adaptado a coritos (`320 ms` base / `960 ms` en **`Giro 3D` espacial GPU puro**) y doble buffer de texto `#contentLayerBack` + `#contentLayer` con dirección automática por índice de diapositiva y emisión única por clic.
- Persistencia completa en SQLite.

