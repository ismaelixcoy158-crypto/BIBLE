# Módulo 9: Introducción Minimalista Startup IXCOY y Términos Únicos

## 1. Identidad y Propósito
La pantalla de bienvenida al abrir BIBLE transmite de forma inmediata e inolvidable la marca y visión de la startup creadora:
- **Startup:** **Startup IXCOY**
- **Propósito:** **"Hacemos tecnología para la iglesia."**
- **Alcance:** Multiplataforma nativa para **Windows 10/11** y **Linux** sin retrasar el arranque del culto ni interferir jamás con la salida del proyector/TV.

---

## 2. Estética Minimalista y Flujo de Inicio (`StartupIntroController`)

- **Lienzo Abierto de Estudio (`shell.html` + `intro.css`):**
  - Prescinde de recuadros recargados o rejillas múltiples para dar protagonismo absoluto al espacio libre, un halo atmosférico suave, un anillo arquitectónico delgado y el emblema oficial (`bible-logo.png`).
  - Jerarquía tipográfica limpia:
    1. Emblema flotante de BIBLE.
    2. Firma flanqueada por líneas finas: **`STARTUP IXCOY`**.
    3. Manifiesto principal: **`Hacemos tecnología para la iglesia.`**
    4. Identidad sobria del producto: `BIBLE · Presentación y multimedia gratuita` (junto al nombre de la congregación si está configurada).
- **Carga Veloz + Botón `Iniciar` (`startup-intro.js`):**
  - La línea de progreso sutil (`2px`) carga en ~800 ms en paralelo con la app (`coreReadyPromise`) mientras el botón tipo píldora muestra `Cargando...`.
  - Al estar listo, ilumina el botón **`Iniciar`** (`Enter`, `Espacio` o clic) y **espera la acción del operador** para asegurar que quienes abran BIBLE vean y reconozcan a **Startup IXCOY** antes de entrar.
- **Presencia Discreta en Cabina (`#sidebarBrandFooter`):**
  - Pie fijo discreto en la barra lateral izquierda con la insignia **STARTUP IXCOY**, versión en vivo y botón **Intro** para re-reproducir la bienvenida bajo demanda.
- **Aislamiento del Proyector:** `projection.html` (`PublicWindow`) nunca renderiza pantallas promocionales durante el arranque.

---

## 3. Aceptación Única de Términos y Ficha de Marca

- **Persistencia en SQLite + `localStorage` (`shell.js`):**
  - `initTermsAndConditions()` lee y persiste `'terms_accepted'` tanto en SQLite (`window.bibleAPI.db`) como en `localStorage`, garantizando que tras aceptar una vez al descargar/instalar no vuelva a solicitarse en aperturas o actualizaciones futuras.
- **Servicio de Metadatos (`src/main/services/app-info-service.js`):**
  - `getAppInfo()` expone `brand: 'IXCOY'`, `brandFullName: 'Startup IXCOY'`, `tagline: 'Hacemos tecnología para la iglesia'`, la versión de `package.json` y el sistema operativo vía `system:get-app-info`.
