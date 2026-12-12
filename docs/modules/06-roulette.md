# Módulo 6: Ruleta — Especificación Funcional

## 1. Objetivo y Problema que Resuelve
Proporcionar una dinámica visual interactiva, colorida, de alta visibilidad en televisores grandes (hasta 150") y transparente para sorteos, rifas pro-templo, dinámicas bíblicas en escuelas dominicales, campamentos, preguntas bíblicas y distribución de participaciones durante las actividades de la iglesia.
Permite proyectar el giro de la ruleta y el resultado ganador de manera sincronizada en la pantalla congregacional.

## 2. Gestión de Listas y Elementos (Edición y Eliminación Completa)
- **Creación y Edición de Listas:** Crear nuevas listas, renombrar listas existentes mediante modal seguro en DOM (`#modalRenameList`, compatible 100% con Electron en Windows y Linux sin diálogos bloqueantes `prompt()`) y eliminar listas completas (`#btnDeleteCurrentList`).
- **Edición de Valores y Colores (`updateItem` / `#modalEditItem`):** Cada valor en la lista permite hacer clic directo o presionar el botón **Editar** para modificar su texto y color del sector mediante selector o paleta predefinida, sincronizándose inmediatamente en el canvas local y en la pantalla de TV.
- **Eliminación Individual y Total:**
  - Eliminar un solo dato en 1 clic desde cada fila (`removeItem`) o desde el banner del ganador.
  - Vaciar todos los valores de la lista actual (`#btnClearAllItems` **Vaciar todo**) o eliminar la lista completa (`#btnDeleteCurrentList` **Eliminar lista**) mediante confirmación segura en DOM (`#modalConfirmAction`).
- **Carga Masiva y Mezcla:** Pegar listas múltiples por línea o comas (`#modalBatchAdd`) y reordenar aleatoriamente (`#btnShuffleItems`).

## 3. Alta Visibilidad, Escalado en Vivo y Física de Giro
- **Ruleta Más Grande y Contenido Legible (`wheel-renderer.js`):**
  - Canvas de alta definición (`1000×1000 px` en operador con contenedor adaptable `cqmin`; `1200×1200 px` en TV ocupando `76vh–86vh` de alto).
  - Ajuste inteligente del tamaño de fuente por rebanada (`computeWheelFontMetrics` / `fitWheelLabelText`) con contorno oscuro de alto contraste para legibilidad sobre cualquier color y sin recortes prematuros en 14 caracteres.
- **Letras del Ganador Ampliadas:** Banner ganador prominente en operador y pantalla pública (`clamp(3rem, 6.2vw, 6.4rem) * --proj-winner-font-scale`) con contraste adaptativo a temas claros/oscuros.
- **Controles de Escala en Vivo:** Botones `− / +` independientes para **Ruleta** (`70%–135%`), **Contenido** (`70%–180%`) y **Ganador** (`75%–180%`) persistidos en `localStorage` y aplicados en tiempo real sobre la TV.
- **Sincronización en Pantalla Pública:** Al presionar **[GIRAR]** o la barra espaciadora (cuando no hay modales ni campos enfocados), la pantalla pública gira en sincronía, dispara efectos de sonido/confeti y destaca el resultado ganador. Atajo de teclado: `Ctrl + R`.

