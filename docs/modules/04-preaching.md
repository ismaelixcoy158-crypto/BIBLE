# Módulo 4: Predicación — Especificación Funcional

## 1. Objetivo y Problema que Resuelve
Permitir a pastores y predicadores proyectar sus sermones y presentaciones preparadas (PDF y PowerPoint), avanzando y retrocediendo diapositivas con fluidez, con la capacidad crítica de **alternar a la lectura bíblica en vivo (`Ctrl + T`) y regresar a la presentación exactamente en la misma diapositiva** sin que la congregación note la transición ni vea búsquedas.

## 2. Formatos Soportados y Canal de Conversión Multiplataforma

- **Imágenes Directas (Fidelidad 100%):**
  - Soporta importación individual o por lotes ordenada naturalmente: `.png`, `.jpg`, `.jpeg`, `.webp`, `.bmp`, `.gif`, `.jfif`, `.svg`, `.avif`, `.tif`, `.tiff`, `.ico`.
  - Mantiene colores, fondos y diseños originales intactos sin alterarlos.
- **Formato PDF (`.pdf`):**
  - **En Linux:** Renderizado mediante `pdftoppm` (Poppler) y extracción de texto con `pdftotext`.
  - **En Windows 10/11:** Si `pdftoppm` no está instalado, utiliza automáticamente la API nativa de Windows Runtime (`Windows.Data.Pdf.PdfDocument`) a `1920px` de ancho sin requerir programas externos.
- **Formato PowerPoint (`.pptx` / `.ppt`) — Pipeline en 3 Capas (`PresentationConverter`):**
  1. **Capa 1 — Microsoft PowerPoint COM Automation (Windows):** Si Office está instalado, exporta cada diapositiva de forma invisible en PNG `1920x1080` preservando diseño, tipografías, sombras y gráficos al 100%.
  2. **Capa 2 — LibreOffice Headless (Windows y Linux):** Si `libreoffice` / `soffice` está presente, convierte a PDF temporal aislado y luego a PNG de alta resolución. Incluye modal auxiliar en la UI con acceso directo de descarga si el operador desea instalar LibreOffice.
  3. **Capa 3 — Motor Nativo Autónomo BIBLE (`.pptx`, sin dependencias externas):** Extrae el archivo OpenXML internamente con `zlib` (o `.NET ZipFile` en Windows / `unzip` en Linux como respaldo), conserva imágenes/fondos originales incrustados en `media/` o genera diapositivas vectoriales Full HD (`1920x1080` SVG) respetando el color de fondo y contraste de texto, además de leer títulos y notas del orador.
- **Modo de Renderizado Configurable:** El operador puede alternar entre fidelidad gráfica de diapositiva y modos de visualización según las preferencias del culto (migración `016_preaching_fidelity_and_modes.sql`).

## 3. Integración Fluida con la Biblia (Bible Switch)
1. El predicador está en la diapositiva 12.
2. Dice: *"Hermanos, abramos nuestras Biblias en Romanos 8:28"*.
3. El operador pulsa `Ctrl + T` (la pantalla congregacional sigue mostrando la diapositiva 12).
4. El operador escribe `ro 8:28` y presiona `Enter`.
5. La pantalla congregacional pasa al versículo de Romanos 8:28.
6. El predicador termina de leer y continúa su sermón.
7. El operador regresa al módulo Predicación.
8. La presentación reanuda instantáneamente en la diapositiva 12 sin reiniciarse.

## 4. Funcionalidades del Operador
- Explorador e importador local de presentaciones.
- Mosaico de diapositivas con numeración y vista previa en miniatura.
- Controles de avance: `Flecha Derecha` (Siguiente), `Flecha Izquierda` (Anterior).
- **Selector de Animaciones al Cambiar de Diapositiva (`#selectPreachingTransition`):** Recicla `ProjectionToolbarController` con **7 animaciones a 60 FPS** (`Desvanecer`, `Deslizar`, `Subir Suave`, `Zoom Suave`, `Cortina`, `Difuminado` y **`Giro 3D` espacial `90°–90°` sin parpadeo ni recorte en esquinas**) además de `Sin Animación`. Se adapta automáticamente según el modo activo: doble buffer de imágenes (`#slideImgBack` + `#slideImg`) en *Mantener Original* y doble buffer de texto (`#contentLayerBack` + `#contentLayer`) en *Fondo del Culto*, manteniendo su ritmo propio (`460 ms` base / `1160 ms` en Giro 3D GPU puro) con emisión única por clic e incluso desde Control Remoto Móvil.
- **Editor Visual No Destructivo de Diapositivas en Vivo (`PreachingSlideEditorModal` — `#slideEditorModal`):**
  - Disponible desde el botón **Editar Diapositiva** (`#btnEditSlide`) o el ícono de lápiz en cada tarjeta de diapositiva sin interrumpir la proyección al aire cuando se corrige otra diapositiva.
  - **Parcheo OpenXML directo en PowerPoint (`.pptx`):** Extrae y conserva cuadros de texto originales (`ppt_shapes_json`) al importar y permite editar ortografía directamente en el XML (`<a:t>`) mediante `PresentationConverter.patchPptxSlideText` preservando fuentes, tamaños, alineación y colores, con re-renderizado de una sola diapositiva vía PowerPoint COM o LibreOffice.
  - **Edición Estilo Canva Directa en Lienzo (`1920x1080` Canvas):**
    - **Edición directa de texto (doble clic):** Haz doble clic sobre cualquier cuadro para escribir o corregir palabras directamente encima de la diapositiva.
    - **Arrastre fluido con guías magnéticas y 6 tiradores:** Mueve cuadros sin parpadeos con guías de centrado vertical/horizontal, escala texto + ancho desde las 4 esquinas, ajusta solo ancho desde los bordes laterales, usa alineación rápida (`Izquierda`, `Centro H`, `Derecha`, `Arriba`, `Centro V`, `Abajo`), campos numéricos (`X %`, `Y %`, `Ancho %`), flechas del teclado, **Duplicar (`Ctrl+D`)** y **Al frente**.
    - **Paleta de colores + Colores del Diseño + Opacidad:** Extrae automáticamente los colores dominantes de la diapositiva, incluye paleta rápida de 10 tonos, selector libre, sliders de **Opacidad (`0%–100%`)**, **Margen** y **Bordes**, más herramienta **Cuentagotas** con lupa hex en vivo (`getImageData`) para tapar errores y reescribir encima sin notar parches.
  - **Respaldo y Restauración Original (`Restaurar Original`):** Conserva intacta la ruta `base_image_path` (y `original.untouched.pptx` en `.pptx`) para revertir cualquier edición al diseño original del expositor. Si la diapositiva editada está actualmente al aire en TV, se actualiza en tiempo real sin sobrescribir la animación configurada.
- Indicador visual de diapositiva proyectada en vivo (`#1` verde/azul y etiqueta `Editada`).
- Pausa y reanudación de la presentación.

