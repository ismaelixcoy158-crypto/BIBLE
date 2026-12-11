# Módulo 9: Introducción, Bienvenida de Marca (IXCOYDEV) y Términos Únicos

## 1. Objetivo y Problema que Resuelve
Fortalecer la identidad y visibilidad de la marca **Ixcoydev** cada vez que se inicia BIBLE (tanto en **Windows 10/11** como en **Linux**), con una presentación elegante y rápida que carga en paralelo, habilita el botón **Iniciar** y garantiza que los **Términos y Condiciones** se soliciten únicamente **una sola vez** al estrenar la instalación.

---

## 2. Arquitectura y Flujo de Arranque (`StartupIntroController`)

- **Presentación Panorámica desde el Primer Fotograma (`shell.html` + `intro.css`):**
  - El escenario `#startupIntroOverlay` combina fondo oscuro-zafiro (`#040712` -> `#081024`), textura geométrica sutil, foco de luz cálido y aura dorada alrededor del logotipo oficial (`bible-logo.png`).
  - Destaca en primer plano el sello **IXCOYDEV · MINISTERIO DIGITAL**, la ficha ministerial **100% Gratuito · Sin Fines de Lucro** y la cuadrícula visual de 4 capacidades principales (*Biblia Rápida*, *Coritos en Vivo*, *Predicación*, *Spots & Remoto*).
  - **Aislamiento Total del Proyector:** Se muestra exclusivamente en la ventana de control del operador (`operatorWindow`); `projection.html` (`PublicWindow`) permanece libre de pantallas promocionales al iniciar.
- **Carga Veloz + Botón "Iniciar" (`startup-intro.js`):**
  - Mientras `coreReadyPromise` inicializa temas, SQLite y módulo Biblia en paralelo (`DEFAULT_INTRO_LOAD_MS = 850`), el botón muestra `Cargando...`.
  - Al finalizar la carga (~850 ms), el botón se ilumina en tono dorado champagne activo con la etiqueta **`Iniciar`** (atajos `Enter`, `Espacio` o `Esc`) y **permanece en pantalla hasta que el usuario pulsa Iniciar**, asegurando que el operador y presentes aprecien claramente la marca **IXCOYDEV**.
- **Sello y Re-reproducción Permanente (`#sidebarBrandFooter`):**
  - En la base de la barra lateral izquierda se muestra el sello **IXCOYDEV** con la versión activa y el botón **Intro** (`#btnReplayIntro`) para volver a mostrar la bienvenida bajo demanda.

---

## 3. Aceptación Única de Términos y Ficha de Marca

- **Persistencia Doble SQLite + `localStorage` (`shell.js`):**
  - `initTermsAndConditions()` consulta y guarda `'terms_accepted'` tanto en **SQLite** (`window.bibleAPI.db.getSetting('terms_accepted')` / `setSetting('terms_accepted', true)` dentro de `userData/bible.db`) como en `localStorage` (`bible_terms_accepted_v1`).
  - Tras aceptar la primera vez después de descargar/instalar BIBLE, las reglas **no vuelven a interrumpir** futuras aperturas ni actualizaciones mediante `bible update` (solo quedan disponibles en modo lectura en *Identidad Iglesia* o haciendo clic en *IXCOYDEV* en la barra lateral).
- **Servicio de Metadatos (`src/main/services/app-info-service.js`):**
  - `getAppInfo()` lee dinámicamente la versión de `package.json`, identifica la marca **IXCOYDEV** y traduce el entorno (`Windows 10 / 11` o `Linux Escritorio`) vía IPC `system:get-app-info`.
