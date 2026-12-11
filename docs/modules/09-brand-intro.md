# Módulo 9: Introducción y Bienvenida de Marca (IXCOYDEV)

## 1. Objetivo y Problema que Resuelve
Fortalecer la identidad y visibilidad de la marca **Ixcoydev** cada vez que se inicia BIBLE (tanto en **Windows 10/11** como en **Linux**), mediante una bienvenida profesional, elegante y veloz que muestra el propósito ministerial gratuito del sistema, sus capacidades principales y la versión instalada **sin retrasar el arranque ni afectar la pantalla del proyector/TV**.

---

## 2. Arquitectura y Flujo de Arranque (`StartupIntroController`)

- **Presentación Instantánea sin Parpadeos (`shell.html` + `intro.css`):**
  - El contenedor `#startupIntroOverlay` forma parte del primer pintado del Panel del Operador (`operatorWindow`), cubriendo la transición inicial mientras los repositorios SQLite, temas (`initAppTheme`) y el módulo inicial (`Biblia`) se cargan en paralelo (`coreReadyPromise`).
  - **Aislamiento Total del Proyector:** La bienvenida se muestra exclusivamente en la pantalla de control del operador; `projection.html` (`PublicWindow`) jamás muestra pantallas promocionales al iniciar.
- **Duración Breve y Control Inmediato (`startup-intro.js`):**
  - Duración objetivo ágil de **`2100ms`** (`DEFAULT_INTRO_DURATION_MS`) con disolución suave (`280ms`).
  - Botón directo **Entrar ahora** (`#btnSkipStartupIntro`) y atajos `Escape`, `Enter` o `Espacio` para omitir al instante ante emergencias de culto, respetando también `prefers-reduced-motion: reduce`.
  - Si es la primera ejecución sin términos aceptados (`bible_terms_accepted_v1`), abre el modal de Reglas y Condiciones justo al terminar la intro.
- **Presencia Continua y Re-reproducción Discreta:**
  - En la base de la barra lateral izquierda (`#sidebarBrandFooter`), se incluye un sello **IXCOYDEV** con la versión viva y un botón **Intro** (`#btnReplayIntro`) para volver a mostrar la bienvenida o consultar la ficha del proyecto.

---

## 3. Ficha Técnica de Marca e IPC (`AppInfoService`)

- **Servicio Central (`src/main/services/app-info-service.js`):**
  - `getAppInfo()` lee dinámicamente la versión de `package.json`, devuelve los datos oficiales (`name: 'BIBLE'`, `brand: 'IXCOYDEV'`, `brandFullName: 'Ixcoydev Studio'`, `mission`) y traduce el sistema operativo activo (`Windows 10 / 11` o `Linux Escritorio`).
- **Canal Seguro:**
  - `register-ipc-handlers.js` expone `system:get-app-info`.
  - `preload.js` expone `window.bibleAPI.system.getAppInfo()`.
  - Muestra también el nombre de la congregación configurada (`church.getIdentity()`) cuando ya fue personalizada.

