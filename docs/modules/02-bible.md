# Módulo 2: Biblia — Especificación Funcional

## 1. Objetivo y Problema que Resuelve
Facilitar la lectura, búsqueda ultrarrápida y proyección de las Sagradas Escrituras durante el servicio de predicación, lectura bíblica y momentos de adoración en la iglesia.
Permite al operador localizar cualquier referencia en segundos mientras escribe, sin interrumpir jamás la pantalla pública hasta que el versículo es confirmado.

## 2. Traducción Base y Versiones Disponibles
- **Versiones integradas:** **Reina-Valera 1909 (`RV1909`)** y **Reina-Valera Gómez (`RVG`)**.
- **Estatus Legal:** 100% disponibles en base de datos local SQLite + índice **FTS5** sin requerir conexión a Internet durante el servicio.
- **Alcance:** 66 libros canónicos (39 Antiguo Testamento, 27 Nuevo Testamento, 31,102 versículos por versión).

## 3. Barra Dual de Búsqueda (`Por Referencia` vs `Por Frase / Lo que sabe`)
En la parte superior del módulo (`#bibleSearchHeader`, enfocable con `Ctrl+F` / `Cmd+F`), el operador puede elegir explícitamente entre dos modos de búsqueda:

### 3.1 Modo **Por Referencia** (Completa o Parcial)
Permite ubicar un pasaje aunque no se recuerde el capítulo o el versículo exacto:
- **Solo libro o prefijo (sin capítulo ni versículo):** `Juan`, `hab`, `sa`, `1 Corintios`. Muestra la lista de libros coincidentes (`bible:find-books` / `BibleReferenceParser.findBookMatches`) y abre el libro seleccionado en la columna de libros y capítulos **sin interrumpir la pantalla pública**.
- **Libro + capítulo (sin versículo):** `Salmos 23`, `Juan 3:`, `Génesis 1`. Abre el capítulo completo con vista previa de sus versículos para elegir manualmente o proyectar uno específico.
- **Cita completa o rango:** `Juan 3:16`, `jn3.16`, `1co13:4-8`, `Romanos 8 28` (estilo Holyrics). Muestra vista previa inmediata con botones **Abrir** y **▶ Proyectar**.
- **Sugerencia cruzada:** Si el usuario escribe palabras sin libro coincidente (ej. `"amor"` ya no se confunde con `"Amós"`), ofrece resultados por palabras con opción 1-clic para cambiar a modo frase.

### 3.2 Modo **Por Frase / Lo que sabe** (Concordancia Bíblica FTS5)
Pensado para cuando la persona recuerda palabras sueltas o una frase del versículo sin saber la cita:
- Normalización Unicode segura que conserva tildes y `ñ` (`Jehová`, `Espíritu`, `niño`) y tolera búsquedas sin tildes (`jehova`, `espiritu`).
- Rankeo que prioriza versículos donde la frase completa aparece unida, con resaltado visual (`<mark>`) insensible a tildes en los resultados.
- **Filtro opcional por libro** (`#selectSearchBookScope`): permite buscar en **Toda la Biblia** o acotar la frase a un libro específico (`San Juan`, `Salmos`, etc.), con botón rápido para ampliar a toda la Biblia si no hubo coincidencias en ese libro.

### 3.3 Escritura Directa en Pantalla (`HUD Cita Rápida`)
Sin importar en qué columna esté mirando, escribir directamente fuera de campos de texto sigue abriendo el HUD flotante estilo Holyrics (`juan 3 16` + `Enter`). Si la referencia escrita es parcial (`Juan` o `Salmos 23` sin versículo), navega al libro o capítulo en el panel del operador sin proyectar de golpe `1:1` al televisor.

**Regla de Emisión:** Escribir, buscar libros, abrir capítulos o revisar coincidencias de frase es una operación segura del operador. La congregación conserva la proyección actual intacta hasta que el operador confirma con **▶ Proyectar**, `Shift+Enter` o `Enter` sobre el versículo en pantalla.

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
- Opciones de Referencia:
  - Mostrar referencia arriba (`pos-top`) o abajo (`pos-bottom`).
  - Mostrar u ocultar la etiqueta de traducción (`RV1909`).
- Estilos Tipográficos:
  - Familia de fuentes (serif / sans-serif legibles).
  - Tamaño ajustable (desde 2.2rem hasta 5rem responsivo con `clamp`).
  - Negrita, cursiva, mayúsculas sostenidas.
  - Color de texto y color de resaltado de referencia.
  - Fondos predeterminados y fondos fotográficos personalizados.
  - Persistencia local de todas las preferencias en SQLite.

