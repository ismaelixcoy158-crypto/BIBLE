# Módulo 2: Biblia — Especificación Funcional

## 1. Objetivo y Problema que Resuelve
Facilitar la lectura, búsqueda ultrarrápida y proyección de las Sagradas Escrituras durante el servicio de predicación, lectura bíblica y momentos de adoración en la iglesia.
Permite al operador localizar cualquier referencia en segundos mientras escribe, sin interrumpir jamás la pantalla pública hasta que el versículo es confirmado.

## 2. Traducción Base y Versiones Disponibles
- **Versiones integradas:** **Reina-Valera 1909 (`RV1909`)** y **Reina-Valera Gómez (`RVG`)**.
- **Estatus Legal:** 100% disponibles en base de datos local SQLite + índice **FTS5** sin requerir conexión a Internet durante el servicio.
- **Alcance:** 66 libros canónicos (39 Antiguo Testamento, 27 Nuevo Testamento, 31,102 versículos por versión).

## 3. Búsqueda Inteligente por Teclado Directo (Sin barra ni botones extra)
El espacio de trabajo mantiene sus 3 columnas limpias (*Libros · Capítulos · Versículos*). Basta con comenzar a escribir directamente en el teclado para que el HUD flotante inteligente (`#bibleFloatingQuickCite`) detecte automáticamente qué busca el operador:

### 3.1 Referencia Completa o Parcial (Detección e Intuición Ortográfica)
- **Solo libro o prefijo (sin capítulo ni versículo):** `Juan`, `hab`, `sa`, `1 Corintios`, `primera de juan`. Lista los libros coincidentes (`bible:find-books` / `BibleReferenceParser.findBookMatches`) y permite abrir el libro en las columnas **sin interrumpir la pantalla pública**. También incluye acceso rápido `"Buscar '...' como frase"` si se deseaba buscar esa palabra en versículos.
- **Libro + capítulo (sin versículo):** `Salmos 23`, `Juan 3:`, `Génesis 1`. Abre la lista de versículos del capítulo directamente en el desplegable flotante y navega al capítulo sin proyectar de golpe `1:1`.
- **Cita completa o rango:** `Juan 3:16`, `jn3.16`, `1co13:4-8`, `Romanos 8 28` (estilo Holyrics). Muestra vista previa con **Abrir** (`Clic`) y **▶ Proyectar** (`Enter` / `Shift+Enter`).
- **Intuición de faltas de ortografía y prefijos ordinales:** reconoce errores comunes en español como `ebreos`, `jenesis`, `probervios`, `filipences`, `esequiel`, `lebitico`, `abacuk`, además de formatos hablados (`primera de corintios 13 4`, `2da de timoteo 1 7`).

### 3.2 Frase o Palabras Recordadas (Índice en RAM y Tolerancia Ortográfica)
Cuando el operador escribe palabras que no corresponden a un libro (ej. `"de tal manera amo"`, `"jeoba es mi pastor"`, `"en el principio creo dios"`, `"fortaleze"`):
- El HUD captura cada tecla en **`0 ms`** sin bloquear la escritura y ejecuta la consulta de forma asíncrona agrupada (`85 ms`) para que nunca se trabe al teclear rápido.
- Respaldo en 3 niveles (`SQLite FTS5` -> índice fonético en RAM `spanish-text-helper.js` -> similitud Levenshtein sobre vocabulario único) que intuye faltas como `jeoba` / `geova` (`Jehová`), `creo` (`crió`), `fortaleze` (`fortalece`), `salbasion` (`salvación`), resaltando (`<mark>`) incluso la palabra corregida en el resultado.

### 3.3 Borrado Inteligente con el Teclado (Sin usar el mouse)
El operador puede corregir o eliminar cualquier búsqueda sin mover el ratón:
- `Backspace` (`⌫`): borra letra por letra manteniendo el HUD visible y actualizando los resultados en tiempo real (tanto hacia adelante como hacia atrás).
- `Ctrl + Backspace` (o `Alt + Backspace`): borra la última palabra completa escrita.
- `Delete` (`Supr`): limpia instantáneamente todo el texto escrito (HUD + resultados) o limpia el filtro rápido de libros si estaba activo sin foco.
- `Esc`: cierra HUD y desplegable flotante en una sola pulsación.
- `↓` / `↑` + `Enter` (`Shift+Enter` para proyectar): navega y abre resultados directamente desde el teclado.

**Regla de Emisión:** Escribir, buscar libros, abrir capítulos o revisar coincidencias de frase es una operación segura del operador. La congregación conserva la proyección actual intacta hasta que el operador confirma con **▶ Proyectar**, `Shift+Enter`, o `Enter` sobre una cita completa / versículo enfocado.

## 4. Navegación Ágil por Teclado
- `Flecha Derecha` (`ArrowRight`): Avanza al siguiente versículo. Si está proyectando, actualiza la proyección al instante.
- `Flecha Izquierda` (`ArrowLeft`): Retrocede al versículo anterior.
- `Enter`: Proyecta de inmediato la referencia o versículo enfocado.
- `Ctrl + T`: Atajo global para abrir o enfocar la Biblia desde cualquier módulo.
- Selector rápido de Capítulos y Versículos mediante cuadrícula numérica táctil o por teclado.

## 5. Proyección y Personalización Visual
- Modalidades de Proyección:
  - Un versículo único.
  - Varios versículos continuos en una misma diapositiva o paginados dinámicamente si el texto es extenso.
- Opciones de Referencia / Título:
  - Mostrar referencia arriba (`pos-top`) o abajo (`pos-bottom`).
  - Mostrar u ocultar la etiqueta de traducción (`RV1909` / `RVG`).
  - **Tamaño independiente de Cita / Título (`Cita - 100% +`):** escala de `60%` a `260%` en tiempo real tanto en la pantalla pública (hasta 150") como en el mini-monitor de vista previa, persistido en `localStorage` y `ProjectionService.updateRefFontSize`.
- Estilos Tipográficos y Transición:
  - Familia de fuentes (`Moderna Sans`, `Clásica Bíblica`, `Impacto Bold`, `Condensada`).
  - **Animación de Transición entre Versículos (`#selectBibleTransition`):** Reutiliza `ProjectionToolbarController` con **7 animaciones + corte** (`Desvanecer`, `Deslizar`, `Subir Suave`, `Zoom Suave`, `Cortina`, `Difuminado`, **`Giro 3D` espacial real** y `Sin Animación`), doble buffer de texto `#contentLayerBack` + `#contentLayer` a `400 ms` base (`1060 ms` en Giro 3D GPU puro sin parpadeos) sin reiniciar video/fondo, y dirección automática según orden de capítulo/versículo.
  - Tamaño ajustable del texto principal (`A- / A+`, escala de `60%` a `220%`).
  - Negrita, cursiva, mayúsculas sostenidas.
  - Color de texto y color de resaltado de referencia.
  - Fondos predeterminados y fondos fotográficos personalizados.
  - Persistencia local de todas las preferencias en SQLite.

