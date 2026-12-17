# Módulo 9: Introducción Minimalista Startup IXCOY (Adaptativa al Tema) y Términos Únicos

## 1. Identidad Visual y Composición Minimalista
La bienvenida al abrir **IMA** (en **Windows 10/11** y **Linux**) prioriza el minimalismo puro de alto impacto visual sin textos ni bloques innecesarios, mostrando exclusivamente:
1. **Logotipo oficial de IMA en gran formato protagónico** (`ima-logo.png`, `1024×1024` RGBA transparente de alta nitidez) escalado de forma responsiva (`clamp(235px, 40vmin, 400px)`, `object-fit: contain`) con `drop-shadow`, aros concéntricos (`intro-glass-ring--outer`) y respiración sutil (`introLogoBreath`).
2. **Marca exclusiva y limpia:** **`STARTUP IXCOY`** (tipografía bicolor con degradado de acento, sin subtítulos extra).
3. **Versión activa de la aplicación** (`v0.2.44`) en píldora discreta.
4. **Línea fina de carga paralela** (`~750 ms`) que habilita el botón **`Iniciar`** con destello luminoso (`introBtnSheen`) y una coreografía de ingreso cinematográfica (`480 ms`) donde el logo se eleva, los aros se expanden y el panel principal entra suavemente (`body.intro-entering .app-container`).

---

## 2. Adaptación Automática al Modo / Tema Elegido (`variables.css` + `theme-preload.js`)

- **Adaptación Nativa a los 8 Temas de IMA:**
  - En [intro.css](../../src/renderer/shared/css/intro.css), el fondo, resplandor, tipografía, bordes y botón `Iniciar` consumen directamente las variables CSS del tema activo (`--bg-app`, `--bg-primary`, `--bg-surface`, `--text-primary`, `--accent-primary`, `--accent-hover`, `--text-inverse`, `--accent-glow`).
  - Se adapta automáticamente tanto a los modos claros pastel (*Warm Cream*, *Sage*, *Lavender*, *Peach*, *Sky*, *Rose*) como a los modos oscuros (*Dark Elegant*, *Dark Blue*).
- **Cero Parpadeos desde el Primer Fotograma (`theme-preload.js`):**
  - [theme-preload.js](../../src/renderer/shared/js/theme-preload.js) restaura síncronamente en `<head>` el tema guardado en `bible_app_theme_cache` antes de pintar, y [shell.js](../../src/renderer/shared/js/shell.js) mantiene sincronizado ese caché cada vez que cambia `app_theme`.
- **Aislamiento del Proyector:** `projection.html` (`PublicWindow`) nunca renderiza pantallas promocionales en la TV/proyector.

---

## 3. Aceptación Única de Términos y Ficha Técnica

- **Persistencia Única (`shell.js`):** `initTermsAndConditions()` consulta y guarda `'terms_accepted'` en SQLite (`window.bibleAPI.db`) y `localStorage`, solicitando aceptación una sola vez tras instalar.
- **Metadatos (`src/main/services/app-info-service.js`):** `getAppInfo()` provee `name: 'IMA'`, `brand: 'IXCOY'`, `brandFullName: 'Startup IXCOY'`, `tagline: 'Tecnología que avanza'` y la versión viva de `package.json`.
