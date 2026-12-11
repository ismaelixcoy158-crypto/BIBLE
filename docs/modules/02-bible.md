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

### 3.1 Referencia Completa o Parcial (Detección Automática)
- **Solo libro o prefijo (sin capítulo ni versículo):** `Juan`, `hab`, `sa`, `1 Corintios`. Lista los libros coincidentes (`bible:find-books` / `BibleReferenceParser.findBookMatches`) y permite abrir el libro en las columnas **sin interrumpir la pantalla pública**. También incluye acceso rápido `"Buscar '...' como frase"` si se deseaba buscar esa palabra en versículos.
- **Libro + capítulo (sin versículo):** `Salmos 23`, `Juan 3:`, `Génesis 1`. Abre la lista de versículos del capítulo directamente en el desplegable flotante y navega al capítulo sin proyectar de golpe `1:1`.
- **Cita completa o rango:** `Juan 3:16`, `jn3.16`, `1co13:4-8`, `Romanos 8 28` (estilo Holyrics). Muestra vista previa con **Abrir** (`Clic`) y **▶ Proyectar** (`Enter` / `Shift+Enter`).

### 3.2 Frase o Palabras Recordadas (Modo Frase Automático FTS5)
Cuando el operador escribe palabras que no corresponden a un libro (ej. `"de tal manera amo"`, `"jehova es mi pastor"`, `"amor"`):
- El HUD entra automáticamente en **Frase automática** y despliega coincidencias en vivo sin necesidad de cambiar modo ni presionar `Enter` antes.
- Normalización Unicode segura que conserva tildes y `ñ` (`Jehová`, `Espíritu`, `niño`) y tolera búsquedas sin tildes (`jehova`, `espiritu`), priorizando la frase completa junto con resaltado visual (`<mark>`) insensible a tildes.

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

