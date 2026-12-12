const fs = require('fs');
const path = require('path');

const pahoPath = path.join(__dirname, '../src/renderer/shared/js/paho-mqtt.min.js');
let pahoCode = '';
if (fs.existsSync(pahoPath)) {
  pahoCode = fs.readFileSync(pahoPath, 'utf8');
} else {
  console.warn('Paho MQTT not found at', pahoPath);
}

const template = String.raw`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="theme-color" content="#0b1120">
  <link rel="manifest" href="manifest.json">
  <link rel="icon" type="image/png" href="icon.png">
  <link rel="apple-touch-icon" href="icon.png">
  <title>IMA</title>
  <style>
    :root {
      --bg-dark: #090e1a;
      --bg-card: #131c31;
      --bg-card-hover: #1e293b;
      --border-color: rgba(148, 163, 184, 0.16);
      --accent-blue: #38bdf8;
      --accent-blue-strong: #0284c7;
      --accent-green: #22c55e;
      --accent-red: #ef4444;
      --accent-amber: #f59e0b;
      --accent-purple: #a855f7;
      --text-main: #f8fafc;
      --text-muted: #94a3b8;
      --text-dim: #64748b;
      --safe-top: env(safe-area-inset-top, 0px);
      --safe-bottom: env(safe-area-inset-bottom, 0px);
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-tap-highlight-color: transparent;
      user-select: none;
      -webkit-user-select: none;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background-color: var(--bg-dark);
      color: var(--text-main);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      overflow-x: hidden;
      padding-top: var(--safe-top);
      padding-bottom: var(--safe-bottom);
    }

    .view-screen {
      display: none;
      flex-direction: column;
      flex: 1;
      width: 100%;
    }
    .view-screen.active {
      display: flex;
    }

    /* ============================================================
       PANTALLA DE ACCESO (PIN & SALA VINCULADA)
       ============================================================ */
    #pinScreen {
      align-items: center;
      justify-content: center;
      padding: 20px;
      min-height: 100vh;
      background: radial-gradient(circle at top center, rgba(2, 132, 199, 0.18) 0%, var(--bg-dark) 65%);
    }

    .pin-auth-card {
      width: 100%;
      max-width: 380px;
      background: var(--bg-card);
      border-radius: 24px;
      padding: 28px 24px;
      box-shadow: 0 24px 48px rgba(0, 0, 0, 0.65);
      border: 1px solid var(--border-color);
      text-align: center;
    }

    .pin-logo {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 68px;
      height: 68px;
      border-radius: 18px;
      background: linear-gradient(135deg, #1e3a8a 0%, #0284c7 100%);
      color: #fff;
      margin-bottom: 12px;
      box-shadow: 0 8px 24px rgba(2, 132, 199, 0.4);
      overflow: hidden;
      padding: 6px;
    }

    .pin-logo img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      border-radius: 12px;
    }

    .room-tag-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 14px;
      background: rgba(56, 189, 248, 0.12);
      border: 1px solid rgba(56, 189, 248, 0.35);
      border-radius: 9999px;
      color: var(--accent-blue);
      font-size: 0.82rem;
      font-weight: 800;
      letter-spacing: 1px;
      margin-bottom: 10px;
    }

    .pin-status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.74rem;
      font-weight: 700;
      color: var(--accent-amber);
      background: rgba(245, 158, 11, 0.14);
      border: 1px solid rgba(245, 158, 11, 0.35);
      padding: 4px 12px;
      border-radius: 9999px;
      margin-bottom: 12px;
      transition: all 0.25s ease;
    }

    .pin-title {
      font-size: 1.6rem;
      font-weight: 900;
      letter-spacing: 1.5px;
      color: var(--text-main);
      margin-bottom: 4px;
    }

    .pin-subtitle {
      font-size: 0.84rem;
      color: var(--text-muted);
      margin-bottom: 18px;
      line-height: 1.4;
    }

    .pin-unified-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      margin-bottom: 16px;
      background: rgba(9, 14, 26, 0.6);
      padding: 12px 16px;
      border-radius: 16px;
      border: 1px solid rgba(56, 189, 248, 0.2);
    }

    .pin-bib-prefix {
      font-size: 1.25rem;
      font-weight: 900;
      color: var(--accent-blue);
      letter-spacing: 1px;
    }

    .pin-display {
      display: flex;
      justify-content: center;
      gap: 12px;
    }

    .pin-dot {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      border: 2px solid rgba(148, 163, 184, 0.35);
      background: transparent;
      transition: all 0.15s ease;
    }

    .pin-dot.filled {
      background: var(--accent-blue);
      border-color: var(--accent-blue);
      box-shadow: 0 0 12px rgba(56, 189, 248, 0.7);
      transform: scale(1.1);
    }

    .pin-error-msg {
      font-size: 0.82rem;
      color: var(--accent-red);
      min-height: 20px;
      margin-bottom: 10px;
      opacity: 0;
      transition: opacity 0.2s ease;
      font-weight: 600;
    }
    .pin-error-msg.visible {
      opacity: 1;
    }

    .pin-keypad {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
    }

    .pin-key {
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid var(--border-color);
      border-radius: 14px;
      color: var(--text-main);
      font-size: 1.45rem;
      font-weight: 700;
      height: 56px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.1s ease;
    }
    .pin-key:active {
      background: var(--accent-blue);
      color: #090e1a;
      transform: scale(0.93);
    }
    .pin-key.key-action {
      font-size: 1.05rem;
      font-weight: 600;
      color: var(--text-muted);
    }

    .room-switch-link {
      background: transparent;
      border: none;
      color: var(--text-muted);
      font-size: 0.78rem;
      cursor: pointer;
      text-decoration: underline;
      margin-top: 14px;
      display: inline-block;
    }

    /* ============================================================
       CABECERA PRINCIPAL IMA (MÓDULO ÚNICO PREDICADOR)
       ============================================================ */
    .app-header {
      background: rgba(19, 28, 49, 0.96);
      backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--border-color);
      padding: 10px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      position: sticky;
      top: 0;
      z-index: 100;
    }

    .header-brand {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .header-status-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--accent-green);
      box-shadow: 0 0 8px var(--accent-green);
      flex-shrink: 0;
      animation: pulseGreen 2s infinite;
    }

    @keyframes pulseGreen {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.6; transform: scale(1.15); }
    }

    .header-title-wrap {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .header-title {
      font-size: 1rem;
      font-weight: 900;
      letter-spacing: 0.8px;
      color: var(--text-main);
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .header-room-badge {
      font-size: 0.7rem;
      font-weight: 800;
      padding: 2px 8px;
      border-radius: 6px;
      background: rgba(56, 189, 248, 0.14);
      color: var(--accent-blue);
      border: 1px solid rgba(56, 189, 248, 0.3);
      letter-spacing: 0.5px;
      cursor: pointer;
    }

    .header-subtitle {
      font-size: 0.7rem;
      color: var(--text-muted);
      font-weight: 600;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .btn-icon-subtle {
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid var(--border-color);
      color: var(--text-muted);
      border-radius: 10px;
      width: 36px;
      height: 36px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .btn-icon-subtle:active {
      background: rgba(255, 255, 255, 0.16);
      color: var(--text-main);
    }

    /* ============================================================
       CONTENIDO ÚNICO: PREDICADOR + PANTALLA MONITOR EN VIVO
       ============================================================ */
    .pulpit-workspace {
      display: flex;
      flex-direction: column;
      flex: 1;
      width: 100%;
      max-width: 680px;
      margin: 0 auto;
      padding: 12px 14px 18px;
      gap: 12px;
    }

    /* Pantalla Monitor 16:9 en Vivo */
    .tv-monitor-card {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 18px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.38);
    }

    .tv-monitor-viewport {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      background: #000000;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.12);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .monitor-live-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
      background: #000000;
    }

    .monitor-fallback-stage {
      width: 100%;
      height: 100%;
      padding: 28px 16px 14px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: 8px;
      background: radial-gradient(circle at center, #172554 0%, #050811 100%);
      color: #ffffff;
    }

    .monitor-fallback-ref {
      font-size: 0.78rem;
      font-weight: 800;
      color: #38bdf8;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      max-width: 92%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .monitor-fallback-text {
      font-size: clamp(0.85rem, 3.3vw, 1.15rem);
      font-weight: 700;
      line-height: 1.35;
      max-width: 94%;
      max-height: 75%;
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 5;
      -webkit-box-orient: vertical;
      text-shadow: 0 2px 8px rgba(0, 0, 0, 0.8);
    }

    .monitor-overlay-bar {
      position: absolute;
      top: 8px;
      left: 8px;
      right: 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      pointer-events: none;
      z-index: 5;
    }

    .monitor-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.66rem;
      font-weight: 800;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      background: rgba(9, 14, 26, 0.78);
      border: 1px solid rgba(255, 255, 255, 0.16);
      backdrop-filter: blur(6px);
      color: var(--accent-green);
    }

    .monitor-slide-pill {
      color: #e2e8f0;
    }

    .monitor-zoom-hint {
      position: absolute;
      bottom: 8px;
      right: 8px;
      padding: 3px 8px;
      border-radius: 8px;
      background: rgba(9, 14, 26, 0.75);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: #cbd5e1;
      font-size: 0.64rem;
      font-weight: 700;
      pointer-events: none;
      z-index: 5;
    }

    .monitor-context-bar {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 2px 4px;
    }

    .live-slide-title {
      font-size: 0.96rem;
      font-weight: 800;
      color: var(--text-main);
      line-height: 1.3;
    }

    .live-slide-snippet {
      font-size: 0.82rem;
      color: var(--text-muted);
      line-height: 1.4;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .next-slide-hint {
      margin-top: 2px;
      font-size: 0.74rem;
      font-weight: 600;
      color: var(--accent-blue);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Botones Principales Predicador */
    .pulpit-clicker-grid {
      display: grid;
      grid-template-columns: 1fr 1.6fr;
      gap: 10px;
    }

    .btn-pulpit {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      border-radius: 18px;
      border: 1px solid var(--border-color);
      cursor: pointer;
      transition: transform 0.1s ease, background 0.12s ease;
      touch-action: manipulation;
      min-height: 94px;
    }

    .btn-pulpit-prev {
      background: var(--bg-card);
      color: var(--text-main);
    }
    .btn-pulpit-prev:active {
      background: var(--bg-card-hover);
      transform: scale(0.96);
    }

    .btn-pulpit-next {
      background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
      color: #ffffff;
      border-color: rgba(56, 189, 248, 0.45);
      box-shadow: 0 10px 24px rgba(2, 132, 199, 0.4);
    }
    .btn-pulpit-next:active {
      background: #0284c7;
      transform: scale(0.96);
    }

    .pulpit-icon {
      width: 30px;
      height: 30px;
      stroke-width: 2.6;
      fill: none;
      stroke: currentColor;
    }

    .pulpit-label {
      font-size: 1.08rem;
      font-weight: 800;
      letter-spacing: 0.5px;
    }

    .pulpit-hint {
      font-size: 0.7rem;
      opacity: 0.85;
      font-weight: 500;
    }

    /* Cronómetro de Sermón */
    .sermon-timer-card {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 16px;
      padding: 12px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .timer-display-group {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .timer-clock {
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 1.45rem;
      font-weight: 800;
      color: var(--accent-blue);
      letter-spacing: 1px;
    }
    .timer-clock.warning { color: var(--accent-amber); }
    .timer-clock.danger {
      color: var(--accent-red);
      animation: pulseRed 1.5s infinite;
    }
    @keyframes pulseRed {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.5; }
    }

    .timer-label {
      font-size: 0.76rem;
      color: var(--text-muted);
      font-weight: 600;
    }

    .timer-controls {
      display: flex;
      gap: 6px;
    }

    .btn-timer {
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid var(--border-color);
      border-radius: 10px;
      color: var(--text-main);
      padding: 7px 12px;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-timer:active {
      background: rgba(255, 255, 255, 0.18);
    }

    /* Accesos Rápidos de Escenario */
    .pulpit-panic-bar {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
    }

    .btn-panic-pulpit {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 12px;
      color: var(--text-muted);
      padding: 9px 4px;
      font-size: 0.72rem;
      font-weight: 700;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      cursor: pointer;
    }
    .btn-panic-pulpit:active {
      background: var(--bg-card-hover);
      color: var(--text-main);
    }
    .btn-panic-pulpit.active-state {
      background: rgba(239, 68, 68, 0.2);
      border-color: var(--accent-red);
      color: #fca5a5;
    }

    /* Modales en DOM (Sin prompt / confirm nativos) */
    .ima-modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(5, 8, 17, 0.85);
      backdrop-filter: blur(6px);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 18px;
      z-index: 300;
    }
    .ima-modal-backdrop.open {
      display: flex;
    }

    .ima-modal-card {
      width: 100%;
      max-width: 360px;
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 20px;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      box-shadow: 0 24px 48px rgba(0, 0, 0, 0.75);
    }

    .ima-modal-title {
      font-size: 1rem;
      font-weight: 800;
      color: var(--text-main);
    }

    .ima-modal-desc {
      font-size: 0.84rem;
      color: var(--text-muted);
      line-height: 1.4;
    }

    .ima-modal-input {
      width: 100%;
      background: var(--bg-dark);
      border: 1px solid rgba(56, 189, 248, 0.35);
      border-radius: 12px;
      padding: 12px 14px;
      color: var(--text-main);
      font-size: 1rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 1px;
      outline: none;
      user-select: text;
      -webkit-user-select: text;
    }

    .ima-modal-actions {
      display: flex;
      gap: 10px;
      justify-content: flex-end;
    }

    .btn-modal {
      padding: 10px 16px;
      border-radius: 10px;
      border: 1px solid var(--border-color);
      background: rgba(255, 255, 255, 0.08);
      color: var(--text-main);
      font-size: 0.84rem;
      font-weight: 700;
      cursor: pointer;
    }
    .btn-modal-primary {
      background: var(--accent-blue-strong);
      border-color: var(--accent-blue);
      color: #ffffff;
    }

    /* Monitor Ampliado Pantalla Completa */
    .monitor-zoom-overlay {
      position: fixed;
      inset: 0;
      background: #02050b;
      display: none;
      flex-direction: column;
      justify-content: space-between;
      padding: 14px;
      z-index: 400;
    }
    .monitor-zoom-overlay.open {
      display: flex;
    }

    .monitor-zoom-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .monitor-zoom-stage {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 0;
      padding: 8px 0;
    }

    .monitor-zoom-stage .tv-monitor-viewport {
      max-height: 100%;
      width: 100%;
      max-width: 100%;
    }

    .monitor-zoom-nav {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }
    .monitor-zoom-nav .btn-pulpit {
      min-height: 58px;
      flex-direction: row;
    }
  </style>
</head>
<body>

  <!-- ============================================================
       PANTALLA DE ACCESO (PIN & SALA IMA)
       ============================================================ -->
  <div id="pinScreen" class="view-screen active">
    <div class="pin-auth-card">
      <div class="pin-logo">
        <img src="icon.png" alt="IMA" onerror="this.style.display='none';">
      </div>

      <div class="room-tag-pill" id="pinRoomTag">
        <span id="pinRoomLabel">SALA: BIB-7842</span>
      </div>

      <div id="pinConnectionBadge" class="pin-status-pill">
        <span id="pinStatusDot" style="width:7px; height:7px; border-radius:50%; background:currentColor; display:inline-block;"></span>
        <span id="pinConnectionLabel">Conectando con IMA...</span>
      </div>

      <h1 class="pin-title">IMA</h1>
      <p class="pin-subtitle" id="pinSubtitle">Ingresa el código de 4 dígitos de tu pantalla:</p>

      <div class="pin-unified-row">
        <span class="pin-bib-prefix">BIB -</span>
        <div class="pin-display">
          <div class="pin-dot" id="dot0"></div>
          <div class="pin-dot" id="dot1"></div>
          <div class="pin-dot" id="dot2"></div>
          <div class="pin-dot" id="dot3"></div>
        </div>
      </div>

      <div class="pin-error-msg" id="pinErrorMsg">PIN incorrecto. Intenta de nuevo.</div>

      <div class="pin-keypad">
        <button class="pin-key" data-num="1">1</button>
        <button class="pin-key" data-num="2">2</button>
        <button class="pin-key" data-num="3">3</button>
        <button class="pin-key" data-num="4">4</button>
        <button class="pin-key" data-num="5">5</button>
        <button class="pin-key" data-num="6">6</button>
        <button class="pin-key" data-num="7">7</button>
        <button class="pin-key" data-num="8">8</button>
        <button class="pin-key" data-num="9">9</button>
        <button class="pin-key key-action" id="btnPinClear">C</button>
        <button class="pin-key" data-num="0">0</button>
        <button class="pin-key key-action" id="btnPinDelete">⌫</button>
      </div>

      <button id="btnChangeRoom" class="room-switch-link" type="button">Cambiar Código de Sala</button>
    </div>
  </div>

  <!-- ============================================================
       INTERFAZ PRINCIPAL IMA — MÓDULO ÚNICO PREDICADOR
       ============================================================ -->
  <div id="mainScreen" class="view-screen">
    <header class="app-header">
      <div class="header-brand">
        <div class="header-status-dot"></div>
        <div class="header-title-wrap">
          <div class="header-title">
            <span>IMA</span>
            <span class="header-room-badge" id="headerRoomBadge" title="Cambiar código de sala">BIB-7842</span>
          </div>
          <span id="connectionStateLabel" class="header-subtitle">Predicador · En Línea</span>
        </div>
      </div>
      <div class="header-actions">
        <button id="btnExpandMonitor" class="btn-icon-subtle" title="Ampliar pantalla monitor">
          <svg style="width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2" viewBox="0 0 24 24">
            <polyline points="15 3 21 3 21 9"/>
            <polyline points="9 21 3 21 3 15"/>
            <line x1="21" y1="3" x2="14" y2="10"/>
            <line x1="3" y1="21" x2="10" y2="14"/>
          </svg>
        </button>
        <button id="btnLogout" class="btn-icon-subtle" title="Desconectar / Cambiar Sala">
          <svg style="width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2" viewBox="0 0 24 24">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
            <polyline points="16 17 21 12 16 7"/>
            <line x1="21" y1="12" x2="9" y2="12"/>
          </svg>
        </button>
      </div>
    </header>

    <main class="pulpit-workspace">
      <!-- Pantalla Monitor en Vivo (Muestra literalmente lo proyectado en el televisor) -->
      <section class="tv-monitor-card" aria-label="Pantalla Monitor en Vivo">
        <div id="monitorViewport" class="tv-monitor-viewport" title="Toca para ampliar el monitor">
          <div class="monitor-overlay-bar">
            <span id="monitorLiveBadge" class="monitor-pill">● EN VIVO</span>
            <span id="monitorSlideCounter" class="monitor-pill monitor-slide-pill">En Espera</span>
          </div>

          <img id="monitorLiveImg" class="monitor-live-img" alt="Pantalla en vivo" style="display: none;">

          <div id="monitorFallbackStage" class="monitor-fallback-stage">
            <div id="monitorFallbackRef" class="monitor-fallback-ref" style="display: none;"></div>
            <div id="monitorFallbackText" class="monitor-fallback-text">Sin emisión activa en pantalla</div>
          </div>

          <span class="monitor-zoom-hint">⤢ Ampliar</span>
        </div>

        <div class="monitor-context-bar">
          <div id="pulpitSlideTitle" class="live-slide-title">Sin emisión activa</div>
          <div id="pulpitSlideSnippet" class="live-slide-snippet">El contenido proyectado (diapositivas, versículos, coros o videos) aparecerá aquí en vivo.</div>
          <div id="pulpitNextHint" class="next-slide-hint" style="display: none;"></div>
        </div>
      </section>

      <!-- Navegación Táctil de Diapositivas / Textos -->
      <div class="pulpit-clicker-grid">
        <button id="btnPulpitPrev" class="btn-pulpit btn-pulpit-prev">
          <svg class="pulpit-icon" viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>
          <span class="pulpit-label">ANTERIOR</span>
          <span class="pulpit-hint">Retroceder</span>
        </button>
        <button id="btnPulpitNext" class="btn-pulpit btn-pulpit-next">
          <svg class="pulpit-icon" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
          <span class="pulpit-label">SIGUIENTE</span>
          <span class="pulpit-hint">Avanzar</span>
        </button>
      </div>

      <!-- Cronómetro del Predicador -->
      <div class="sermon-timer-card">
        <div class="timer-display-group">
          <div class="timer-clock" id="sermonTimerDisplay">00:00</div>
          <div>
            <div class="timer-label">Cronómetro Sermón</div>
            <div id="timerStatusLabel" style="font-size:0.68rem; color:var(--text-dim)">Pausado</div>
          </div>
        </div>
        <div class="timer-controls">
          <button id="btnTimerToggle" class="btn-timer">Iniciar</button>
          <button id="btnTimerReset" class="btn-timer">Reiniciar</button>
        </div>
      </div>

      <!-- Controles Rápidos de Escenario -->
      <div class="pulpit-panic-bar">
        <button id="pulpitPanicBlackout" class="btn-panic-pulpit">
          <span>⬛</span>
          <span>Negro</span>
        </button>
        <button id="pulpitPanicLogo" class="btn-panic-pulpit">
          <span>🏛️</span>
          <span>Logo</span>
        </button>
        <button id="pulpitPanicClear" class="btn-panic-pulpit">
          <span>🧹</span>
          <span>Limpiar</span>
        </button>
        <button id="pulpitPanicFreeze" class="btn-panic-pulpit">
          <span>❄️</span>
          <span>Congelar</span>
        </button>
      </div>
    </main>
  </div>

  <!-- Monitor Ampliado Pantalla Completa -->
  <div id="monitorZoomModal" class="monitor-zoom-overlay">
    <div class="monitor-zoom-topbar">
      <span id="zoomStatusBadge" class="monitor-pill">● MONITOR EN VIVO IMA</span>
      <button id="btnCloseMonitorZoom" class="btn-modal">✕ Cerrar</button>
    </div>
    <div class="monitor-zoom-stage">
      <div class="tv-monitor-viewport" style="cursor: default;">
        <img id="monitorZoomImg" class="monitor-live-img" alt="Monitor ampliado" style="display: none;">
        <div id="monitorZoomFallback" class="monitor-fallback-stage">
          <div id="monitorZoomRef" class="monitor-fallback-ref" style="display: none;"></div>
          <div id="monitorZoomText" class="monitor-fallback-text">Sin emisión activa</div>
        </div>
      </div>
    </div>
    <div class="monitor-zoom-nav">
      <button id="btnZoomPrev" class="btn-pulpit btn-pulpit-prev">
        <svg class="pulpit-icon" style="width:22px;height:22px;" viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>
        <span class="pulpit-label" style="font-size:0.95rem;">ANTERIOR</span>
      </button>
      <button id="btnZoomNext" class="btn-pulpit btn-pulpit-next">
        <span class="pulpit-label" style="font-size:0.95rem;">SIGUIENTE</span>
        <svg class="pulpit-icon" style="width:22px;height:22px;" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
    </div>
  </div>

  <!-- Modal Cambiar Sala (En DOM, sin prompt nativo) -->
  <div id="modalRoomSwitch" class="ima-modal-backdrop">
    <div class="ima-modal-card">
      <div class="ima-modal-title">Cambiar Código de Sala</div>
      <div class="ima-modal-desc">Ingresa el código que aparece en la pantalla principal de IMA (ejemplo: BIB-7842).</div>
      <input type="text" id="inputModalRoomCode" class="ima-modal-input" maxlength="16" placeholder="BIB-7842">
      <div class="ima-modal-actions">
        <button id="btnCancelRoomModal" class="btn-modal" type="button">Cancelar</button>
        <button id="btnConfirmRoomModal" class="btn-modal btn-modal-primary" type="button">Conectar</button>
      </div>
    </div>
  </div>

  <!-- Modal Confirmar Desconexión -->
  <div id="modalLogoutConfirm" class="ima-modal-backdrop">
    <div class="ima-modal-card">
      <div class="ima-modal-title">Desconectar Monitor IMA</div>
      <div class="ima-modal-desc">¿Deseas cerrar esta sesión para cambiar de sala o volver a ingresar el PIN?</div>
      <div class="ima-modal-actions">
        <button id="btnCancelLogoutModal" class="btn-modal" type="button">Cancelar</button>
        <button id="btnConfirmLogoutModal" class="btn-modal btn-modal-primary" type="button">Sí, salir</button>
      </div>
    </div>
  </div>

  <!-- Paho MQTT Library Bundle -->
  <script>
/*__PAHO_MQTT__*/
  </script>

  <!-- Lógica Central Web IMA (Predicador + Monitor en Vivo) -->
  <script>
    (function() {
      const urlParams = new URLSearchParams(window.location.search);
      const urlPin = urlParams.get('pin') || urlParams.get('p') || '';
      let currentRoomId = urlParams.get('room') || urlParams.get('r') || (window.location.hash ? window.location.hash.replace('#', '') : '') || localStorage.getItem('bible_remote_room') || '';
      currentRoomId = currentRoomId.trim().toUpperCase();

      if (urlPin && urlPin.length === 4 && /^[0-9]+$/.test(urlPin)) {
        currentRoomId = 'BIB-' + urlPin;
      }
      if (!currentRoomId) {
        currentRoomId = 'BIB-1234';
      }
      localStorage.setItem('bible_remote_room', currentRoomId);

      const pinRoomLabel = document.getElementById('pinRoomLabel');
      const headerRoomBadge = document.getElementById('headerRoomBadge');
      function updateRoomBadges() {
        if (pinRoomLabel) pinRoomLabel.textContent = 'SALA: ' + currentRoomId;
        if (headerRoomBadge) headerRoomBadge.textContent = currentRoomId;
      }
      updateRoomBadges();

      // Conexión HTTP local (para redes Wi-Fi privadas 127.0.0.1, 192.168.x, 10.x, 172.16-31.x)
      const localIpDirect = urlParams.get('ip') || '';
      const hostName = window.location.hostname || '';
      const isPrivateNetworkHost = window.location.protocol === 'http:' && (
        hostName === '127.0.0.1' ||
        hostName === 'localhost' ||
        /^192\.168\./.test(hostName) ||
        /^10\./.test(hostName) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(hostName)
      );
      const API_BASE = isPrivateNetworkHost
        ? (window.location.origin.startsWith('http') ? '' : 'http://127.0.0.1:4545')
        : (localIpDirect ? ('http://' + localIpDirect + ':4545') : '');

      let savedPin = localStorage.getItem('bible_remote_pin') || '';
      let enteredPin = '';
      let pollTimer = null;
      let sermonSeconds = 0;
      let sermonRunning = false;
      let sermonInterval = null;
      let lastProjection = null;

      const BROKERS = [
        { name: 'EMQX', host: 'broker.emqx.io', port: 8084, path: '/mqtt' },
        { name: 'HiveMQ', host: 'broker.hivemq.com', port: 8884, path: '/mqtt' }
      ];
      let activeBrokerIdx = 0;
      let mqttClient = null;
      let isMqttConnected = false;

      // Elementos DOM
      const pinScreen = document.getElementById('pinScreen');
      const mainScreen = document.getElementById('mainScreen');
      const pinDots = [
        document.getElementById('dot0'),
        document.getElementById('dot1'),
        document.getElementById('dot2'),
        document.getElementById('dot3')
      ];
      const pinSubtitle = document.getElementById('pinSubtitle');
      const pinErrorMsg = document.getElementById('pinErrorMsg');
      const btnLogout = document.getElementById('btnLogout');
      const btnChangeRoom = document.getElementById('btnChangeRoom');
      const connectionStateLabel = document.getElementById('connectionStateLabel');

      // Monitor en vivo y contexto del Predicador
      const monitorViewport = document.getElementById('monitorViewport');
      const monitorLiveBadge = document.getElementById('monitorLiveBadge');
      const monitorSlideCounter = document.getElementById('monitorSlideCounter');
      const monitorLiveImg = document.getElementById('monitorLiveImg');
      const monitorFallbackStage = document.getElementById('monitorFallbackStage');
      const monitorFallbackRef = document.getElementById('monitorFallbackRef');
      const monitorFallbackText = document.getElementById('monitorFallbackText');
      const pulpitSlideTitle = document.getElementById('pulpitSlideTitle');
      const pulpitSlideSnippet = document.getElementById('pulpitSlideSnippet');
      const pulpitNextHint = document.getElementById('pulpitNextHint');
      const btnPulpitNext = document.getElementById('btnPulpitNext');
      const btnPulpitPrev = document.getElementById('btnPulpitPrev');

      // Monitor Ampliado
      const btnExpandMonitor = document.getElementById('btnExpandMonitor');
      const monitorZoomModal = document.getElementById('monitorZoomModal');
      const btnCloseMonitorZoom = document.getElementById('btnCloseMonitorZoom');
      const zoomStatusBadge = document.getElementById('zoomStatusBadge');
      const monitorZoomImg = document.getElementById('monitorZoomImg');
      const monitorZoomFallback = document.getElementById('monitorZoomFallback');
      const monitorZoomRef = document.getElementById('monitorZoomRef');
      const monitorZoomText = document.getElementById('monitorZoomText');
      const btnZoomPrev = document.getElementById('btnZoomPrev');
      const btnZoomNext = document.getElementById('btnZoomNext');

      // Cronómetro
      const sermonTimerDisplay = document.getElementById('sermonTimerDisplay');
      const timerStatusLabel = document.getElementById('timerStatusLabel');
      const btnTimerToggle = document.getElementById('btnTimerToggle');
      const btnTimerReset = document.getElementById('btnTimerReset');

      // Controles de escenario
      const pulpitPanicBlackout = document.getElementById('pulpitPanicBlackout');
      const pulpitPanicLogo = document.getElementById('pulpitPanicLogo');
      const pulpitPanicClear = document.getElementById('pulpitPanicClear');
      const pulpitPanicFreeze = document.getElementById('pulpitPanicFreeze');

      // Modales
      const modalRoomSwitch = document.getElementById('modalRoomSwitch');
      const inputModalRoomCode = document.getElementById('inputModalRoomCode');
      const btnCancelRoomModal = document.getElementById('btnCancelRoomModal');
      const btnConfirmRoomModal = document.getElementById('btnConfirmRoomModal');

      const modalLogoutConfirm = document.getElementById('modalLogoutConfirm');
      const btnCancelLogoutModal = document.getElementById('btnCancelLogoutModal');
      const btnConfirmLogoutModal = document.getElementById('btnConfirmLogoutModal');

      function hapticVibrate(duration = 40) {
        if (window.navigator && window.navigator.vibrate) {
          try { window.navigator.vibrate(duration); } catch (e) {}
        }
      }

      // ---------------- CONEXIÓN CLOUD Y LOCAL ----------------
      function updatePinConnectionStatus(online, text) {
        const badge = document.getElementById('pinConnectionBadge');
        const dot = document.getElementById('pinStatusDot');
        const label = document.getElementById('pinConnectionLabel');
        if (!badge || !label) return;

        if (online) {
          badge.style.color = 'var(--accent-green)';
          badge.style.background = 'rgba(34, 197, 94, 0.15)';
          badge.style.borderColor = 'rgba(34, 197, 94, 0.35)';
          if (dot) dot.style.background = 'var(--accent-green)';
          label.textContent = text || 'Laptop IMA Conectada';
        } else {
          badge.style.color = 'var(--accent-amber)';
          badge.style.background = 'rgba(245, 158, 11, 0.15)';
          badge.style.borderColor = 'rgba(245, 158, 11, 0.35)';
          if (dot) dot.style.background = 'var(--accent-amber)';
          label.textContent = text || 'Buscando laptop IMA...';
        }
      }

      function updateConnectionBadge(connected, labelText) {
        if (!connectionStateLabel) return;
        if (connected) {
          connectionStateLabel.textContent = 'Predicador · ' + (labelText || 'En Línea');
          connectionStateLabel.style.color = 'var(--accent-blue)';
        } else {
          connectionStateLabel.textContent = labelText || 'Reconectando...';
          connectionStateLabel.style.color = 'var(--accent-amber)';
        }
      }

      function connectMqtt(onConnected) {
        if (!window.Paho || !window.Paho.MQTT) return;
        if (isMqttConnected && mqttClient) {
          if (typeof onConnected === 'function') onConnected();
          return;
        }
        const broker = BROKERS[activeBrokerIdx];
        const targetRoom = currentRoomId || 'BIB-1234';
        const clientId = 'ima-preacher-' + targetRoom + '-' + Math.random().toString(36).substring(2, 7);

        try {
          mqttClient = new window.Paho.MQTT.Client(broker.host, broker.port, broker.path, clientId);

          mqttClient.onConnectionLost = () => {
            isMqttConnected = false;
            updateConnectionBadge(false, isPrivateNetworkHost ? 'Wi-Fi Local' : 'Reconectando...');
            if (!isPrivateNetworkHost) {
              updatePinConnectionStatus(false, 'Reconectando con IMA...');
            }
            setTimeout(() => connectMqtt(), 3000);
          };

          mqttClient.onMessageArrived = (msg) => {
            try {
              const payload = JSON.parse(msg.payloadString);
              handleRelayMessage(payload);
            } catch (e) {}
          };

          mqttClient.connect({
            useSSL: true,
            timeout: 5,
            cleanSession: true,
            keepAliveInterval: 30,
            onSuccess: () => {
              isMqttConnected = true;
              updateConnectionBadge(true, 'En Línea (' + broker.name + ')');

              mqttClient.subscribe('bible/room/' + targetRoom + '/state', {
                qos: 0,
                onSuccess: () => {
                  sendRelayCmd({ action: 'ping' });
                  if (typeof onConnected === 'function') onConnected();
                }
              });

              if (savedPin) {
                sendRelayCmd({ action: 'auth', pin: savedPin });
              }
            },
            onFailure: () => {
              isMqttConnected = false;
              if (!isPrivateNetworkHost) {
                updatePinConnectionStatus(false, 'Reintentando enlace IMA...');
              }
              activeBrokerIdx = (activeBrokerIdx + 1) % BROKERS.length;
              setTimeout(() => connectMqtt(onConnected), 2500);
            }
          });
        } catch (err) {}
      }

      function sendRelayCmd(cmdObj) {
        if (!isMqttConnected || !mqttClient || !currentRoomId) return;
        try {
          const topic = 'bible/room/' + currentRoomId + '/cmd';
          const msg = new window.Paho.MQTT.Message(JSON.stringify(cmdObj));
          msg.destinationName = topic;
          msg.qos = 0;
          mqttClient.send(msg);
        } catch (err) {}
      }

      function handleRelayMessage(payload) {
        if (!payload) return;
        if (pinSubtitle) pinSubtitle.textContent = 'Ingresa el código de 4 dígitos de tu pantalla:';

        if (payload.type === 'pong' || payload.type === 'presence' || payload.type === 'state') {
          updatePinConnectionStatus(true, 'Laptop IMA Conectada');
        }

        if (payload.error) {
          hapticVibrate([60, 40, 60]);
          pinErrorMsg.textContent = payload.error;
          pinErrorMsg.classList.add('visible');
          enteredPin = '';
          updatePinDots();
          setTimeout(() => { pinErrorMsg.classList.remove('visible'); }, 4000);
          return;
        }

        if (payload.authenticated) {
          if (enteredPin) {
            savedPin = enteredPin;
          } else if (!savedPin && currentRoomId) {
            savedPin = currentRoomId.replace('BIB-', '');
          }
          if (savedPin) localStorage.setItem('bible_remote_pin', savedPin);
          enteredPin = '';
          updatePinDots();
          hapticVibrate(60);
          showMainScreen();
        }

        if (payload.projection) {
          applyState(payload.projection, payload);
        }
      }

      // ---------------- ACCESO Y PIN ----------------
      function updatePinDots() {
        pinDots.forEach((dot, idx) => {
          if (idx < enteredPin.length) dot.classList.add('filled');
          else dot.classList.remove('filled');
        });
      }

      async function authenticateLocalHttp(pin) {
        if (!API_BASE) return false;
        try {
          const res = await fetch(API_BASE + '/api/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pin })
          });
          const data = await res.json();
          if (res.ok && data && data.success && data.token) {
            localStorage.setItem('bible_remote_token', data.token);
            updateConnectionBadge(true, 'Wi-Fi Local');
            updatePinConnectionStatus(true, 'Laptop IMA (Wi-Fi Local)');
            return true;
          }
        } catch (_) {}
        return false;
      }

      async function enterRemote(pin) {
        if (!pin || pin.length !== 4) return;
        savedPin = pin;
        localStorage.setItem('bible_remote_pin', savedPin);
        currentRoomId = 'BIB-' + pin;
        localStorage.setItem('bible_remote_room', currentRoomId);
        updateRoomBadges();
        enteredPin = '';
        updatePinDots();
        showMainScreen();

        if (isPrivateNetworkHost || API_BASE) {
          await authenticateLocalHttp(savedPin);
          fetchStatus();
        }

        const subscribeAndSync = () => {
          if (!mqttClient || !isMqttConnected) return;
          try {
            mqttClient.subscribe('bible/room/' + currentRoomId + '/state', {
              qos: 0,
              onSuccess: () => sendRelayCmd({ action: 'auth', pin: savedPin })
            });
          } catch (e) {
            sendRelayCmd({ action: 'auth', pin: savedPin });
          }
        };

        if (isMqttConnected && mqttClient) {
          subscribeAndSync();
        } else {
          connectMqtt(subscribeAndSync);
        }
      }

      document.querySelectorAll('.pin-key[data-num]').forEach(key => {
        key.addEventListener('click', () => {
          hapticVibrate(25);
          if (enteredPin.length < 4) {
            enteredPin += key.dataset.num;
            updatePinDots();
            if (enteredPin.length === 4) {
              enterRemote(enteredPin);
            }
          }
        });
      });

      document.getElementById('btnPinDelete').addEventListener('click', () => {
        hapticVibrate(20);
        if (enteredPin.length > 0) {
          enteredPin = enteredPin.slice(0, -1);
          updatePinDots();
        }
      });

      document.getElementById('btnPinClear').addEventListener('click', () => {
        hapticVibrate(20);
        enteredPin = '';
        updatePinDots();
      });

      // Cambiar Sala (Modal limpio en DOM)
      function openRoomModal() {
        inputModalRoomCode.value = currentRoomId;
        modalRoomSwitch.classList.add('open');
        setTimeout(() => {
          inputModalRoomCode.focus();
          inputModalRoomCode.select();
        }, 40);
      }

      btnChangeRoom.addEventListener('click', openRoomModal);
      headerRoomBadge.addEventListener('click', openRoomModal);
      btnCancelRoomModal.addEventListener('click', () => modalRoomSwitch.classList.remove('open'));
      btnConfirmRoomModal.addEventListener('click', () => {
        const cleaned = inputModalRoomCode.value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
        if (cleaned.length < 4) return;
        currentRoomId = cleaned;
        localStorage.setItem('bible_remote_room', currentRoomId);
        updateRoomBadges();
        modalRoomSwitch.classList.remove('open');
        if (mqttClient) {
          try { mqttClient.disconnect(); } catch (e) {}
          isMqttConnected = false;
        }
        const tail = currentRoomId.match(/\d{4}$/)?.[0];
        if (tail) {
          enterRemote(tail);
        } else {
          connectMqtt();
        }
      });

      // Desconexión (Modal limpio en DOM)
      btnLogout.addEventListener('click', () => {
        hapticVibrate(30);
        modalLogoutConfirm.classList.add('open');
      });
      btnCancelLogoutModal.addEventListener('click', () => modalLogoutConfirm.classList.remove('open'));
      btnConfirmLogoutModal.addEventListener('click', () => {
        modalLogoutConfirm.classList.remove('open');
        localStorage.removeItem('bible_remote_pin');
        localStorage.removeItem('bible_remote_token');
        savedPin = '';
        enteredPin = '';
        updatePinDots();
        showPinScreen();
      });

      function showMainScreen() {
        pinScreen.classList.remove('active');
        mainScreen.classList.add('active');
        if (isPrivateNetworkHost || API_BASE) {
          startPolling();
        }
      }

      function showPinScreen() {
        stopPolling();
        monitorZoomModal.classList.remove('open');
        mainScreen.classList.remove('active');
        pinScreen.classList.add('active');
      }

      // ---------------- ACCIONES DEL PREDICADOR ----------------
      async function sendAction(action) {
        hapticVibrate(40);
        const activePin = savedPin || (currentRoomId ? currentRoomId.replace('BIB-', '') : '1234');

        if (isMqttConnected && mqttClient && currentRoomId) {
          sendRelayCmd({ action, pin: activePin, timestamp: Date.now() });
          if (!isPrivateNetworkHost) return;
        } else if (!isPrivateNetworkHost) {
          connectMqtt(() => sendRelayCmd({ action, pin: activePin, timestamp: Date.now() }));
        }

        if (window.location.protocol === 'http:' && API_BASE !== null) {
          let authToken = localStorage.getItem('bible_remote_token');
          if (!authToken) {
            await authenticateLocalHttp(activePin);
            authToken = localStorage.getItem('bible_remote_token');
          }
          try {
            const res = await fetch((API_BASE || '') + '/api/action', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Auth-Token': authToken || ''
              },
              body: JSON.stringify({ action, pin: activePin })
            });
            if (res.status === 401) {
              localStorage.removeItem('bible_remote_token');
              return;
            }
            const data = await res.json();
            if (data && data.state) {
              applyState(data.state);
            }
          } catch (err) {}
        }
      }

      btnPulpitNext.addEventListener('click', () => sendAction('next'));
      btnPulpitPrev.addEventListener('click', () => sendAction('prev'));
      btnZoomNext.addEventListener('click', () => sendAction('next'));
      btnZoomPrev.addEventListener('click', () => sendAction('prev'));

      pulpitPanicBlackout.addEventListener('click', () => sendAction('toggle-blackout'));
      pulpitPanicLogo.addEventListener('click', () => sendAction('toggle-logo'));
      pulpitPanicClear.addEventListener('click', () => sendAction('toggle-clear-text'));
      pulpitPanicFreeze.addEventListener('click', () => sendAction('toggle-freeze'));

      // Ampliar Monitor en Vivo
      function openMonitorZoom() {
        monitorZoomModal.classList.add('open');
        if (lastProjection) renderMonitorFrame(lastProjection);
      }
      monitorViewport.addEventListener('click', openMonitorZoom);
      btnExpandMonitor.addEventListener('click', openMonitorZoom);
      btnCloseMonitorZoom.addEventListener('click', () => monitorZoomModal.classList.remove('open'));

      // ---------------- CRONÓMETRO DE SERMÓN ----------------
      function formatTimerTime(secs) {
        const m = Math.floor(secs / 60);
        const s = secs % 60;
        return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
      }

      function updateTimerDisplay() {
        sermonTimerDisplay.textContent = formatTimerTime(sermonSeconds);
        if (sermonSeconds >= 3000) {
          sermonTimerDisplay.className = 'timer-clock danger';
        } else if (sermonSeconds >= 2400) {
          sermonTimerDisplay.className = 'timer-clock warning';
        } else {
          sermonTimerDisplay.className = 'timer-clock';
        }
      }

      btnTimerToggle.addEventListener('click', () => {
        hapticVibrate(30);
        if (sermonRunning) {
          sermonRunning = false;
          clearInterval(sermonInterval);
          btnTimerToggle.textContent = 'Reanudar';
          timerStatusLabel.textContent = 'Pausado';
        } else {
          sermonRunning = true;
          btnTimerToggle.textContent = 'Pausar';
          timerStatusLabel.textContent = 'En curso';
          sermonInterval = setInterval(() => {
            sermonSeconds++;
            updateTimerDisplay();
          }, 1000);
        }
      });

      btnTimerReset.addEventListener('click', () => {
        hapticVibrate(30);
        sermonRunning = false;
        clearInterval(sermonInterval);
        sermonSeconds = 0;
        updateTimerDisplay();
        btnTimerToggle.textContent = 'Iniciar';
        timerStatusLabel.textContent = 'Pausado';
      });

      // ---------------- PANTALLA MONITOR EN VIVO ----------------
      function applyFallbackStage(stageEl, refEl, textEl, data) {
        const content = data.activeContent || data;
        const mod = data.module || data.activeModule || content.module || '';
        const textColor = data.textColor === 'black' ? '#0f172a' : '#ffffff';
        const bgCss = (data.bgPreview && data.bgPreview.css)
          ? data.bgPreview.css
          : 'radial-gradient(circle at center, #172554 0%, #050811 100%)';

        if (data.isBlackout) {
          stageEl.style.background = '#000000';
          stageEl.style.color = '#ef4444';
          refEl.style.display = 'block';
          refEl.style.color = '#ef4444';
          refEl.textContent = 'PANTALLA EN NEGRO (F1)';
          textEl.textContent = 'La salida hacia el público está oculta.';
          return;
        }

        if (data.isLogo) {
          stageEl.style.background = 'radial-gradient(circle at center, #0f172a 0%, #000000 100%)';
          stageEl.style.color = '#ffffff';
          refEl.style.display = 'block';
          refEl.style.color = '#38bdf8';
          refEl.textContent = 'LOGOTIPO EN PANTALLA (F2)';
          textEl.textContent = (data.churchIdentity && data.churchIdentity.name) || 'Identidad de la Iglesia';
          return;
        }

        stageEl.style.background = bgCss;
        stageEl.style.color = textColor;
        refEl.style.color = data.textColor === 'black' ? '#1e3a8a' : '#7dd3fc';

        if (data.isClearText) {
          refEl.style.display = 'none';
          textEl.textContent = '';
          return;
        }

        const refText = content.reference || data.reference || '';
        const bodyText = content.text || data.text || content.title || data.title || '';

        if (refText) {
          refEl.style.display = 'block';
          refEl.textContent = refText;
          refEl.style.order = (content.refPosition || data.refPosition) === 'top' ? '-1' : '1';
        } else {
          refEl.style.display = 'none';
        }

        if (mod === 'roulette' && data.winnerLabel) {
          textEl.textContent = '🏆 ' + data.winnerLabel;
        } else if (mod === 'spots' && !bodyText) {
          textEl.textContent = '🎬 ' + (content.title || 'Reproduciendo video / imagen');
        } else {
          textEl.textContent = bodyText || 'Sin emisión activa en pantalla';
        }
      }

      function renderMonitorFrame(state) {
        const content = state.activeContent || state;
        const frameUrl = state.monitorFrame || state.fallbackImage || content.monitorFrame || null;

        if (frameUrl) {
          monitorLiveImg.src = frameUrl;
          monitorLiveImg.style.display = 'block';
          monitorFallbackStage.style.display = 'none';
          if (monitorZoomModal.classList.contains('open')) {
            monitorZoomImg.src = frameUrl;
            monitorZoomImg.style.display = 'block';
            monitorZoomFallback.style.display = 'none';
          }
        } else {
          monitorLiveImg.style.display = 'none';
          monitorFallbackStage.style.display = 'flex';
          applyFallbackStage(monitorFallbackStage, monitorFallbackRef, monitorFallbackText, state);
          if (monitorZoomModal.classList.contains('open')) {
            monitorZoomImg.style.display = 'none';
            monitorZoomFallback.style.display = 'flex';
            applyFallbackStage(monitorZoomFallback, monitorZoomRef, monitorZoomText, state);
          }
        }
      }

      function applyState(state, info) {
        if (!state) return;
        lastProjection = state;

        pulpitPanicBlackout.classList.toggle('active-state', Boolean(state.isBlackout));
        pulpitPanicLogo.classList.toggle('active-state', Boolean(state.isLogo));
        pulpitPanicClear.classList.toggle('active-state', Boolean(state.isClearText));
        pulpitPanicFreeze.classList.toggle('active-state', Boolean(state.isFrozen));

        let badgeText = '● EN VIVO';
        let badgeColor = 'var(--accent-green)';
        if (state.isBlackout) {
          badgeText = '● EN NEGRO';
          badgeColor = 'var(--accent-red)';
        } else if (state.isLogo) {
          badgeText = '● LOGO';
          badgeColor = 'var(--accent-blue)';
        } else if (state.isFrozen) {
          badgeText = '● CONGELADO';
          badgeColor = 'var(--accent-purple)';
        } else if (state.isClearText) {
          badgeText = '● SOLO FONDO';
          badgeColor = 'var(--accent-amber)';
        }
        monitorLiveBadge.textContent = badgeText;
        monitorLiveBadge.style.color = badgeColor;
        zoomStatusBadge.textContent = badgeText + ' · IMA';
        zoomStatusBadge.style.color = badgeColor;

        renderMonitorFrame(state);

        const content = state.activeContent || state;
        const mod = state.module || state.activeModule || content.module || '';
        const title = state.title || content.slideTitle || content.title || content.reference || 'En Espera';
        const text = state.text !== undefined ? state.text : (content.text || content.notes || '');

        pulpitSlideTitle.textContent = title;
        pulpitSlideSnippet.textContent = text || (mod ? 'Proyección activa en pantalla.' : 'Sin emisión activa.');

        if (state.currentSlide && state.totalSlides) {
          monitorSlideCounter.textContent = 'Diap. ' + state.currentSlide + ' / ' + state.totalSlides;
        } else if (content.currentSlide && content.totalSlides) {
          monitorSlideCounter.textContent = 'Diap. ' + content.currentSlide + ' / ' + content.totalSlides;
        } else if (mod === 'bible') {
          monitorSlideCounter.textContent = 'Biblia · ' + (state.reference || content.reference || 'En Vivo');
        } else if (mod === 'choruses') {
          monitorSlideCounter.textContent = 'Alabanzas / Coros';
        } else if (mod === 'countdown') {
          monitorSlideCounter.textContent = 'Cuenta Regresiva';
        } else if (mod === 'roulette') {
          monitorSlideCounter.textContent = 'Ruleta Dinámica';
        } else if (mod === 'spots') {
          monitorSlideCounter.textContent = 'Multimedia en TV';
        } else {
          monitorSlideCounter.textContent = 'Pantalla IMA';
        }

        if (state.nextSlideHint && state.nextSlideHint.label) {
          pulpitNextHint.style.display = 'block';
          pulpitNextHint.textContent = 'Siguiente (Diap. ' + state.nextSlideHint.slideNumber + '): ' + state.nextSlideHint.label;
        } else {
          pulpitNextHint.style.display = 'none';
        }

        if (info && info.ip && !isMqttConnected) {
          updateConnectionBadge(true, 'Wi-Fi Local');
        }
      }

      async function fetchStatus() {
        const authToken = localStorage.getItem('bible_remote_token');
        try {
          const res = await fetch((API_BASE || '') + '/api/status', {
            headers: authToken ? { 'X-Auth-Token': authToken } : {}
          });
          if (res.ok) {
            const data = await res.json();
            updatePinConnectionStatus(true, 'Laptop IMA (Wi-Fi Local)');
            if (data.projection) applyState(data.projection, data);
          }
        } catch (err) {}
      }

      function startPolling() {
        stopPolling();
        fetchStatus();
        pollTimer = setInterval(fetchStatus, 950);
      }

      function stopPolling() {
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
      }

      connectMqtt();

      if (urlPin && urlPin.length === 4 && /^[0-9]+$/.test(urlPin)) {
        enterRemote(urlPin);
      } else if (savedPin && savedPin.length === 4) {
        enterRemote(savedPin);
      } else {
        showPinScreen();
      }
    })();
  </script>
</body>
</html>`;

const html = template.replace('/*__PAHO_MQTT__*/', () => pahoCode);

// Destinos HTML
const targets = [
  path.join(__dirname, '../src/main/services/remote-client.html'),
  path.join(__dirname, '../docs/remote/index.html'),
  path.join(__dirname, '../docs/index.html')
];

targets.forEach((targetPath) => {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, html, 'utf8');
  console.log('Generado:', targetPath, '(' + Buffer.byteLength(html) + ' bytes)');
});

// Sincronizar manifest.json e icon.png para Firebase Hosting (docs/ y docs/remote/)
const manifestObj = {
  name: 'IMA',
  short_name: 'IMA',
  description: 'Monitor y consola de púlpito IMA',
  start_url: '/',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#090e1a',
  theme_color: '#090e1a',
  icons: [
    {
      src: 'icon.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any maskable'
    }
  ]
};

const iconSrc = path.join(__dirname, '../src/renderer/shared/assets/ima-logo.png');
const webDirs = [
  path.join(__dirname, '../docs'),
  path.join(__dirname, '../docs/remote')
];

webDirs.forEach((dir) => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifestObj, null, 2), 'utf8');
  if (fs.existsSync(iconSrc)) {
    fs.copyFileSync(iconSrc, path.join(dir, 'icon.png'));
  }
});
