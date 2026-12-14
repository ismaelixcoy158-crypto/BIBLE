/**
 * BIBLE — CloudRemoteRelay
 * Conexión en tiempo real vía WebSockets seguros (WSS / MQTT) para control remoto universal.
 * Permite que cualquier celular (Android o iPhone) controle la proyección desde el púlpito
 * sin requerir la misma red Wi-Fi y asegurado mediante Código de Sala (Room ID) único.
 */

export class CloudRemoteRelay {
  constructor() {
    this.client = null;
    this.roomId = null;
    this.pin = '1234';
    this.isConnected = false;
    this.isConnecting = false;
    this.activeBrokerName = '';
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
    this.broadcastDebounceTimer = null;
    this.lastClientActivityAt = 0;
    this.lastState = null;
    this._camSignalHandlers = new Set();
    this.cameraCodes = { cam1: '', cam2: '' };
    this._subscribedCamTopics = new Set();

    // Brokers públicos de alta disponibilidad WSS (HTTPS WebSockets)
    // Prioridad EMQX (conexión ultrarrápida sin problemas de enrutamiento IPv6)
    this.brokers = [
      { name: 'EMQX', host: 'broker.emqx.io', port: 8084, path: '/mqtt' },
      { name: 'HiveMQ', host: 'broker.hivemq.com', port: 8884, path: '/mqtt' }
    ];
    this.currentBrokerIdx = 0;
  }

  scheduleBroadcast(delayMs = 140) {
    if (!this.isConnected) return;
    if (this.broadcastDebounceTimer) clearTimeout(this.broadcastDebounceTimer);
    this.broadcastDebounceTimer = setTimeout(() => {
      this.broadcastDebounceTimer = null;
      this.broadcastCurrentState();
    }, delayMs);
  }

  /**
   * Inicializa la conexión en la nube para la laptop
   */
  async init() {
    if (!window.Paho || !window.Paho.MQTT) {
      console.warn('[CloudRemoteRelay] Librería Paho MQTT no disponible en window.');
      return;
    }

    try {
      const status = await window.bibleAPI.control.getStatus();
      if (status) {
        this.roomId = status.roomId || 'BIB-7842';
        this.pin = status.pin || '1234';
      }
    } catch (err) {
      console.warn('[CloudRemoteRelay] Error al consultar status inicial:', err);
      this.roomId = 'BIB-7842';
    }

    try {
      const transState = await window.bibleAPI?.transmission?.getState?.();
      if (transState?.slots) {
        this.cameraCodes = {
          cam1: String(transState.slots.cam1?.camCode || '').trim().toUpperCase(),
          cam2: String(transState.slots.cam2?.camCode || '').trim().toUpperCase()
        };
      }
    } catch (_err) {}

    if (window.bibleAPI?.transmission?.onStateUpdate) {
      window.bibleAPI.transmission.onStateUpdate((nextState) => {
        const c1 = String(nextState?.slots?.cam1?.camCode || '').trim().toUpperCase();
        const c2 = String(nextState?.slots?.cam2?.camCode || '').trim().toUpperCase();
        if (c1 !== this.cameraCodes.cam1 || c2 !== this.cameraCodes.cam2) {
          this.cameraCodes = { cam1: c1, cam2: c2 };
          this.subscribeCameraChannels();
        }
      });
    }

    // Escuchar actualizaciones de PIN o Sala en caliente
    window.addEventListener('control:pin-updated', (e) => {
      if (e.detail?.pin) this.pin = String(e.detail.pin).trim();
    });

    window.addEventListener('control:room-updated', async (e) => {
      if (e.detail?.roomId) {
        this.roomId = String(e.detail.roomId).trim().toUpperCase();
      }
      if (e.detail?.pin) {
        this.pin = String(e.detail.pin).trim();
      }
      this.reconnect();
    });

    // Escuchar cambios de proyección para sincronizar la pantalla monitor del celular (con breve retardo para capturar frame pintado)
    if (window.bibleAPI?.projection?.onPreviewUpdate) {
      window.bibleAPI.projection.onPreviewUpdate((state) => {
        this.lastState = state;
        if (this.isConnected) {
          this.scheduleBroadcast(150);
        }
      });
    }

    this.connect();
  }

  /**
   * Conecta con el broker activo
   */
  connect() {
    if (this.isConnected || this.isConnecting) return;
    if (!this.roomId) return;

    this.isConnecting = true;
    const broker = this.brokers[this.currentBrokerIdx];
    const clientId = `bible-laptop-${this.roomId}-${Math.random().toString(36).substring(2, 6)}`;

    try {
      this.client = new window.Paho.MQTT.Client(broker.host, broker.port, broker.path, clientId);

      this.client.onConnectionLost = (resp) => {
        console.warn(`[CloudRemoteRelay] Conexión perdida con ${broker.name}:`, resp.errorMessage);
        this.isConnected = false;
        this.isConnecting = false;
        this._subscribedCamTopics.clear();
        this.notifyStatus(false);
        this.scheduleReconnect();
      };

      this.client.onMessageArrived = (msg) => {
        const dest = String(msg?.destinationName || '');
        const camFromTopic = `bible/room/${this.roomId}/cam-from-phone`;
        const dedicatedMatch = dest.match(/^bible\/cam\/([^/]+)\/from-phone$/);
        if (dest === camFromTopic || dedicatedMatch) {
          this.handleIncomingCameraSignal(msg.payloadString, dedicatedMatch ? dedicatedMatch[1] : '');
          return;
        }
        this.handleIncomingCommand(msg.payloadString);
      };

      this.client.connect({
        useSSL: true,
        timeout: 6,
        cleanSession: true,
        keepAliveInterval: 30,
        onSuccess: () => {
          this.isConnected = true;
          this.isConnecting = false;
          this.activeBrokerName = broker.name;
          this._subscribedCamTopics.clear();
          console.log(`[CloudRemoteRelay] Conectado exitosamente a ${broker.name} WSS (Sala: ${this.roomId})`);
          this.notifyStatus(true, broker.name);

          // Suscribirse a órdenes remotas y canales independientes de cada cámara
          const cmdTopic = `bible/room/${this.roomId}/cmd`;
          const camFromTopic = `bible/room/${this.roomId}/cam-from-phone`;
          this.client.subscribe(cmdTopic, { qos: 0 });
          this.client.subscribe(camFromTopic, { qos: 0 });
          this.subscribeCameraChannels();

          // Anunciar presencia inmediata de la laptop en la sala
          this.publishResponse({
            type: 'presence',
            roomId: this.roomId,
            online: true,
            timestamp: Date.now()
          });

          // Transmitir estado actual inicial de la laptop
          this.broadcastCurrentState();

          // Iniciar latido periódico cada 12s
          this.startHeartbeat();
        },
        onFailure: (err) => {
          console.warn(`[CloudRemoteRelay] Falló conexión con ${broker.name}:`, err?.errorMessage || err);
          this.isConnected = false;
          this.isConnecting = false;
          this.notifyStatus(false);
          // Alternar al siguiente broker (ej. EMQX si falla HiveMQ)
          this.currentBrokerIdx = (this.currentBrokerIdx + 1) % this.brokers.length;
          this.scheduleReconnect(3000);
        }
      });
    } catch (err) {
      console.warn('[CloudRemoteRelay] Error al instanciar cliente MQTT:', err);
      this.isConnecting = false;
      this.scheduleReconnect(5000);
    }
  }

  scheduleReconnect(delay = 4000) {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delay);
  }

  reconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.client) {
      try {
        this.client.disconnect();
      } catch (e) {}
      this.client = null;
    }
    this.isConnected = false;
    this.isConnecting = false;
    this.connect();
  }

  startHeartbeat() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    let tickCount = 0;
    this.heartbeatTimer = setInterval(() => {
      if (!this.isConnected) return;
      tickCount += 1;
      const mod = this.lastState?.activeContent?.module;
      const isDynamic = mod === 'countdown' || mod === 'roulette' || mod === 'spots';
      const hasRecentPhone = (Date.now() - this.lastClientActivityAt) < 90000;
      if (isDynamic || hasRecentPhone || (tickCount % 4 === 0)) {
        this.broadcastCurrentState();
      }
    }, 2500);
  }

  /**
   * Procesa comandos recibidos desde el celular del predicador
   */
  async handleIncomingCommand(rawPayload) {
    let data = null;
    try {
      data = JSON.parse(rawPayload);
    } catch (e) {
      console.warn('[CloudRemoteRelay] Payload no es JSON válido:', rawPayload);
      return;
    }

    if (!data || !data.action) return;
    this.lastClientActivityAt = Date.now();

    // Acción 'ping' para detección de laptop en vivo (no requiere PIN)
    if (data.action === 'ping') {
      console.log(`[CloudRemoteRelay] Ping recibido desde celular para sala: ${this.roomId}`);
      this.publishResponse({
        type: 'pong',
        roomId: this.roomId,
        online: true,
        timestamp: Date.now()
      });
      return;
    }

    // Verificar PIN de seguridad para todas las acciones protegidas
    const inputPin = String(data.pin || '').trim();
    let activePin = String(this.pin || '').trim();

    if (inputPin !== activePin) {
      try {
        const freshStatus = await window.bibleAPI.control.getStatus();
        if (freshStatus && freshStatus.pin) {
          this.pin = String(freshStatus.pin).trim();
          this.roomId = freshStatus.roomId || `BIB-${this.pin}`;
          activePin = this.pin;
        }
      } catch (e) {}
    }

    if (inputPin !== activePin) {
      console.warn('[CloudRemoteRelay] Intento de acceso remoto con PIN inválido:', inputPin, 'esperado:', activePin);
      this.publishResponse({
        type: 'auth_response',
        success: false,
        authenticated: false,
        error: 'PIN incorrecto. Verifica el PIN en la pantalla de la laptop.',
        timestamp: Date.now()
      });
      return;
    }

    // Acción especial 'auth': Solo autentica y devuelve el estado actual con captura en vivo
    if (data.action === 'auth') {
      console.log('[CloudRemoteRelay] Celular autenticado con éxito en Sala:', this.roomId);
      await this.broadcastCurrentState({ authenticated: true });
      return;
    }

    // Acción 'sync': Solicitud explícita de refresco de monitor desde el celular
    if (data.action === 'sync') {
      await this.broadcastCurrentState();
      return;
    }

    // Ejecutar acción en IMA (avanzar, retroceder, pánico)
    console.log('[CloudRemoteRelay] Ejecutando orden remota:', data.action);
    try {
      if (window.bibleAPI?.control?.executeAction) {
        await window.bibleAPI.control.executeAction(data.action);
      }
    } catch (err) {
      console.warn('[CloudRemoteRelay] Error al ejecutar acción remota:', err);
    }

    // Emitir estado actualizado con captura visual de la pantalla pública
    this.scheduleBroadcast(150);
  }

  /**
   * Transmite el estado actual completo y monitor en vivo hacia la sala
   */
  async broadcastCurrentState(extra = {}) {
    if (!this.isConnected || !this.client || !this.roomId) return;

    let status = null;
    try {
      status = await window.bibleAPI.control.getStatus();
    } catch (e) {}

    const proj = status?.projection || this.lastState || {};
    const active = proj.activeContent || {};
    const moduleName = proj.module || proj.activeModule || active.module || null;
    const isActive = Boolean(proj.active || active.module || proj.isBlackout || proj.isLogo);

    const payload = {
      type: 'state',
      roomId: this.roomId,
      timestamp: Date.now(),
      projection: {
        active: isActive,
        module: moduleName,
        activeModule: moduleName,
        title: proj.title || active.slideTitle || active.title || active.reference || '',
        slideTitle: proj.slideTitle || active.slideTitle || '',
        text: proj.text ?? active.text ?? '',
        reference: proj.reference || active.reference || '',
        refPosition: proj.refPosition || active.refPosition || 'bottom',
        currentSlide: proj.currentSlide || active.currentSlide || null,
        totalSlides: proj.totalSlides || active.totalSlides || null,
        textColor: proj.textColor || proj.currentTextColor || active.textColor || 'white',
        renderMode: proj.renderMode || active.renderMode || 'original',
        bgPreview: proj.bgPreview || null,
        monitorFrame: proj.monitorFrame || proj.fallbackImage || null,
        nextSlideHint: proj.nextSlideHint || null,
        winnerLabel: proj.winnerLabel || active.winnerLabel || null,
        countdown: proj.countdown || active.countdown || null,
        isBlackout: Boolean(proj.isBlackout),
        isLogo: Boolean(proj.isLogo),
        isFrozen: Boolean(proj.isFrozen),
        isClearText: Boolean(proj.isClearText)
      },
      preaching: status?.preaching?.activePreaching || null,
      ...extra
    };

    this.publishResponse(payload);
  }

  publishResponse(payloadObj) {
    if (!this.isConnected || !this.client || !this.roomId) return;
    try {
      const topic = `bible/room/${this.roomId}/state`;
      const msg = new window.Paho.MQTT.Message(JSON.stringify(payloadObj));
      msg.destinationName = topic;
      msg.qos = 0;
      this.client.send(msg);
    } catch (err) {
      console.warn('[CloudRemoteRelay] Error al publicar respuesta:', err);
    }
  }

  subscribeCameraChannels() {
    if (!this.isConnected || !this.client) return;
    for (const key of ['cam1', 'cam2']) {
      const code = String(this.cameraCodes[key] || '').trim().toUpperCase();
      if (!code) continue;
      const topic = `bible/cam/${code}/from-phone`;
      if (this._subscribedCamTopics.has(topic)) continue;
      try {
        this.client.subscribe(topic, { qos: 0 });
        this._subscribedCamTopics.add(topic);
      } catch (_err) {}
    }
  }

  onCameraSignal(handler) {
    if (typeof handler !== 'function') return () => {};
    this._camSignalHandlers.add(handler);
    return () => this._camSignalHandlers.delete(handler);
  }

  handleIncomingCameraSignal(rawPayload, topicCode = '') {
    let data = null;
    try {
      data = JSON.parse(rawPayload);
    } catch (_err) {
      return;
    }
    if (!data || !data.type) return;
    const enriched = topicCode ? { ...data, _topicCode: topicCode.toUpperCase() } : data;
    this._camSignalHandlers.forEach((cb) => {
      try {
        cb(enriched);
      } catch (err) {
        console.warn('[CloudRemoteRelay] Error en handler de cámara:', err);
      }
    });
  }

  sendCameraSignal(payloadObj) {
    if (!this.isConnected || !this.client || !this.roomId) return false;
    try {
      const targetCode = String(payloadObj?.targetCode || '').trim().toUpperCase();
      const topic = targetCode
        ? `bible/cam/${targetCode}/to-phone`
        : `bible/room/${this.roomId}/cam-to-phone`;
      const criticalTypes = ['cam-accept', 'cam-answer', 'cam-offer', 'cam-reconnect', 'cam-set-quality'];
      const qos = criticalTypes.includes(payloadObj?.type) ? 1 : 0;
      const msg = new window.Paho.MQTT.Message(JSON.stringify({
        roomId: this.roomId,
        timestamp: Date.now(),
        ...payloadObj
      }));
      msg.destinationName = topic;
      msg.qos = qos;
      this.client.send(msg);
      return true;
    } catch (err) {
      console.warn('[CloudRemoteRelay] Error al publicar señal de cámara:', err);
      return false;
    }
  }

  notifyStatus(connected, brokerName = '') {
    window.dispatchEvent(new CustomEvent('cloud-relay:status', {
      detail: {
        connected,
        broker: brokerName || (this.brokers[this.currentBrokerIdx]?.name || 'Cloud Relay'),
        roomId: this.roomId
      }
    }));
  }
}

// Instancia única exportada
export const cloudRemoteRelay = new CloudRemoteRelay();

