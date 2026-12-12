/**
 * BIBLE — ChurchIdentityController
 * Gestión completa y robusta de la identidad congregacional:
 * - Nombre oficial personalizado con guardado automático y tecla Enter.
 * - Logotipo o imagen oficial propia:
 *   * Explorador local nativo o selector HTML directo.
 *   * Arrastrar y Soltar (Drag & Drop) sobre el recuadro.
 *   * Pegar desde el portapapeles (Ctrl+V).
 *   * Descarga desde enlace web HTTP/HTTPS.
 * - Proyección directa en pantalla pública (Atajo F2 / Botón con estado Tally).
 */

export class ChurchIdentityController {
  constructor() {
    this.cacheElements();
    this.init();
  }

  cacheElements() {
    // Nombre
    this.nameInput = document.getElementById('churchNameInput');
    this.btnSaveName = document.getElementById('btnSaveChurchName');
    this.txtBtnSaveName = document.getElementById('txtBtnSaveName');

    // Logo
    this.fileLogoDirect = document.getElementById('fileLogoDirect');
    this.logoPreviewBox = document.getElementById('logoPreviewBox');
    this.logoPreviewImg = document.getElementById('logoPreviewImg');
    this.logoPlaceholder = document.getElementById('logoPlaceholder');
    this.logoSourceBadge = document.getElementById('logoSourceBadge');
    this.btnSelectLocal = document.getElementById('btnSelectLocalLogo');
    this.btnPasteClipboard = document.getElementById('btnPasteClipboardLogo');
    this.urlInput = document.getElementById('logoUrlInput');
    this.btnDownloadUrl = document.getElementById('btnDownloadUrlLogo');
    this.btnDeleteLogo = document.getElementById('btnDeleteLogo');
    this.btnTestProject = document.getElementById('btnTestProjectLogo');
    this.txtBtnProjectLogo = document.getElementById('txtBtnProjectLogo');

    // Restablecer & Alertas
    this.btnResetIdentity = document.getElementById('btnResetIdentity');
    this.alertBox = document.getElementById('identityAlert');

    // Temas y Apariencia
    this.themeCards = document.querySelectorAll('.theme-card');
    this.btnResetTheme = document.getElementById('btnResetDefaultTheme');

    // Términos y Proyecto Ixcoydev
    this.btnOpenTermsModal = document.getElementById('btnOpenTermsModal');
  }

  async init() {
    this.bindEvents();
    this.updateActiveThemeCard();
    window.addEventListener('app-theme-changed', (e) => {
      this.updateActiveThemeCard(e.detail?.theme);
    });
    await this.loadCurrentIdentity();
    await this.syncProjectionState();

    // Escuchar actualizaciones de emisión en tiempo real
    if (window.bibleAPI?.projection?.onPreviewUpdate) {
      window.bibleAPI.projection.onPreviewUpdate((state) => {
        this.updateProjectButtonState(state);
      });
    }
  }

  showAlert(message, type = 'success') {
    if (!this.alertBox) return;
    this.alertBox.className = `identity-alert ${type}`;
    this.alertBox.textContent = message;
    this.alertBox.style.display = 'block';

    if (this._alertTimeout) clearTimeout(this._alertTimeout);
    this._alertTimeout = setTimeout(() => {
      this.alertBox.style.display = 'none';
      this.alertBox.className = 'identity-alert';
    }, 4500);
  }

  async loadCurrentIdentity() {
    try {
      const identity = await window.bibleAPI.church.getIdentity();
      this.renderIdentity(identity);
    } catch (err) {
      console.error('[ChurchIdentity] Error al cargar identidad:', err);
      this.showAlert('Error al cargar la identidad de la iglesia', 'error');
    }
  }

  async syncProjectionState() {
    try {
      if (window.bibleAPI?.projection?.getState) {
        const state = await window.bibleAPI.projection.getState();
        this.updateProjectButtonState(state);
      }
    } catch (e) {
      console.warn('[ChurchIdentity] No se pudo sincronizar estado de proyección:', e);
    }
  }

  updateProjectButtonState(state) {
    if (!this.btnTestProject) return;
    const isLogoActive = Boolean(state?.isLogo && !state?.isBlackout);

    if (isLogoActive) {
      this.btnTestProject.classList.remove('btn-primary');
      this.btnTestProject.classList.add('btn-danger');
      if (this.txtBtnProjectLogo) {
        this.txtBtnProjectLogo.textContent = 'Dejar de Proyectar Logo (F2)';
      }
    } else {
      this.btnTestProject.classList.remove('btn-danger');
      this.btnTestProject.classList.add('btn-primary');
      if (this.txtBtnProjectLogo) {
        this.txtBtnProjectLogo.textContent = 'Proyectar Logo en Pantalla (F2)';
      }
    }
  }

  renderIdentity(identity) {
    if (!identity) return;

    if (this.nameInput && document.activeElement !== this.nameInput) {
      this.nameInput.value = identity.name || '';
    }

    // Actualizar nombre en el encabezado general del sistema
    const shellChurchNameTag = document.getElementById('shellChurchNameTag');
    if (shellChurchNameTag) {
      if (identity.name && identity.name !== 'Mi Iglesia') {
        shellChurchNameTag.textContent = identity.name;
        shellChurchNameTag.title = identity.name;
      } else {
        shellChurchNameTag.textContent = 'CHURCH MEDIA SYSTEM';
      }
    }

    if (identity.logoUrl) {
      if (this.logoPreviewImg) {
        this.logoPreviewImg.src = identity.logoUrl;
        this.logoPreviewImg.style.display = 'block';
      }
      if (this.logoPlaceholder) this.logoPlaceholder.style.display = 'none';
      if (this.logoPreviewBox) this.logoPreviewBox.classList.add('has-logo');
      if (this.btnDeleteLogo) this.btnDeleteLogo.style.display = 'inline-flex';

      const originLabel = identity.logoSourceType === 'url' ? 'Descarga web' : 'Archivo local';
      if (this.logoSourceBadge) {
        this.logoSourceBadge.textContent = `Logotipo activo (${originLabel})`;
        this.logoSourceBadge.style.color = 'var(--status-live)';
      }
    } else {
      if (this.logoPreviewImg) {
        this.logoPreviewImg.style.display = 'none';
        this.logoPreviewImg.src = '';
      }
      if (this.logoPlaceholder) this.logoPlaceholder.style.display = 'flex';
      if (this.logoPreviewBox) this.logoPreviewBox.classList.remove('has-logo');
      if (this.btnDeleteLogo) this.btnDeleteLogo.style.display = 'none';

      if (this.logoSourceBadge) {
        this.logoSourceBadge.textContent = 'Sin logotipo cargado';
        this.logoSourceBadge.style.color = 'var(--text-muted)';
      }
    }
  }

  async saveName() {
    const newName = this.nameInput?.value.trim();
    if (!newName) {
      this.showAlert('El nombre de la congregación no puede estar vacío', 'error');
      return;
    }
    try {
      if (this.txtBtnSaveName) this.txtBtnSaveName.textContent = 'Guardando...';
      const updated = await window.bibleAPI.church.updateName(newName);
      this.renderIdentity(updated);
      this.showAlert('¡Nombre de la congregación guardado con éxito!');
    } catch (err) {
      this.showAlert(err.message, 'error');
    } finally {
      if (this.txtBtnSaveName) this.txtBtnSaveName.textContent = 'Guardar Nombre';
    }
  }

  async uploadFileDirect(file) {
    if (!file) return;
    if (!file.type.startsWith('image/') && !file.name.match(/\.(png|jpe?g|webp|svg|gif)$/i)) {
      this.showAlert('Por favor selecciona un archivo de imagen válido (PNG, JPG, WEBP, SVG, GIF)', 'error');
      return;
    }

    try {
      this.showAlert('Procesando imagen...', 'success');
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const base64Data = e.target.result;
          const updated = await window.bibleAPI.church.uploadLogoBase64({
            base64Data,
            filename: file.name
          });
          this.renderIdentity(updated);
          this.showAlert('¡Logotipo importado y guardado correctamente!');
        } catch (err) {
          this.showAlert(err.message, 'error');
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      this.showAlert(err.message, 'error');
    }
  }

  bindEvents() {
    // 1. Guardar Nombre (Botón + Tecla Enter + Auto-guardado en Blur)
    this.btnSaveName?.addEventListener('click', () => this.saveName());

    this.nameInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.saveName();
      }
    });

    this.nameInput?.addEventListener('change', () => this.saveName());

    // 2. Selección de Archivo Local
    this.btnSelectLocal?.addEventListener('click', async () => {
      try {
        const updated = await window.bibleAPI.church.selectLocalLogo();
        if (updated) {
          this.renderIdentity(updated);
          this.showAlert('Logotipo local importado y guardado correctamente');
        }
      } catch (err) {
        // Si el diálogo nativo falla, abrir fallback input file
        this.fileLogoDirect?.click();
      }
    });

    // Clic en la caja de previsualización abre el selector
    this.logoPreviewBox?.addEventListener('click', (e) => {
      if (e.target !== this.logoPreviewImg) {
        this.btnSelectLocal?.click();
      }
    });

    // Input file HTML directo
    this.fileLogoDirect?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) {
        this.uploadFileDirect(file);
      }
    });

    // 3. Arrastrar y Soltar (Drag & Drop) sobre la caja de previsualización
    if (this.logoPreviewBox) {
      ['dragenter', 'dragover'].forEach(eventName => {
        this.logoPreviewBox.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.logoPreviewBox.classList.add('dragover');
        });
      });

      ['dragleave', 'drop'].forEach(eventName => {
        this.logoPreviewBox.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.logoPreviewBox.classList.remove('dragover');
        });
      });

      this.logoPreviewBox.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const file = dt?.files?.[0];
        if (file) {
          this.uploadFileDirect(file);
        }
      });
    }

    // 4. Pegar imagen desde el portapapeles (Ctrl+V)
    const handlePaste = (e) => {
      // Si el foco está en un input de texto para escribir URL o nombre, no interceptar
      if (document.activeElement === this.nameInput || document.activeElement === this.urlInput) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            this.uploadFileDirect(file);
            break;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);

    this.btnPasteClipboard?.addEventListener('click', async () => {
      try {
        if (navigator.clipboard?.read) {
          const clipboardItems = await navigator.clipboard.read();
          for (const item of clipboardItems) {
            const imageType = item.types.find(t => t.startsWith('image/'));
            if (imageType) {
              const blob = await item.getType(imageType);
              const file = new File([blob], 'clipboard_logo.png', { type: imageType });
              this.uploadFileDirect(file);
              return;
            }
          }
        }
        this.showAlert('Presiona Ctrl+V con una imagen copiada en tu portapapeles', 'success');
      } catch (err) {
        this.showAlert('Usa Ctrl+V directamente en esta ventana para pegar la imagen copiada', 'success');
      }
    });

    // 5. Descargar desde URL
    this.btnDownloadUrl?.addEventListener('click', async () => {
      const url = this.urlInput?.value.trim();
      if (!url) {
        this.showAlert('Por favor introduce una dirección URL válida', 'error');
        return;
      }
      try {
        this.showAlert('Descargando imagen...', 'success');
        const updated = await window.bibleAPI.church.downloadLogoUrl(url);
        if (this.urlInput) this.urlInput.value = '';
        this.renderIdentity(updated);
        this.showAlert('¡Logotipo descargado y guardado localmente con éxito!');
      } catch (err) {
        this.showAlert(err.message, 'error');
      }
    });

    this.urlInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.btnDownloadUrl?.click();
      }
    });

    // 6. Eliminar solo logo
    this.btnDeleteLogo?.addEventListener('click', async () => {
      if (!confirm('¿Deseas quitar el logotipo actual?')) return;
      try {
        const updated = await window.bibleAPI.church.deleteLogo();
        this.renderIdentity(updated);
        this.showAlert('Logotipo eliminado correctamente');
      } catch (err) {
        this.showAlert(err.message, 'error');
      }
    });

    // 8. Restablecer toda la identidad
    this.btnResetIdentity?.addEventListener('click', async () => {
      if (!confirm('¿Estás seguro de restablecer el nombre y quitar el logo a los valores por defecto?')) return;
      try {
        const updated = await window.bibleAPI.church.reset();
        this.renderIdentity(updated);
        this.showAlert('Identidad restablecida a los valores iniciales ("Mi Iglesia")');
      } catch (err) {
        this.showAlert(err.message, 'error');
      }
    });

    // 10. Selección Interactiva de Temas Dinámicos
    this.themeCards?.forEach(card => {
      card.addEventListener('click', () => {
        const themeId = card.dataset.themeId;
        if (themeId && window.setAppTheme) {
          window.setAppTheme(themeId, true);
          this.updateActiveThemeCard(themeId);
          const name = card.querySelector('.theme-name')?.textContent || themeId;
          this.showAlert(`Tema «${name}» aplicado correctamente.`);
        }
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          card.click();
        }
      });
    });

    // 11. Restablecer Tema Predeterminado
    this.btnResetTheme?.addEventListener('click', () => {
      if (window.setAppTheme) {
        window.setAppTheme('warm-cream', true);
        this.updateActiveThemeCard('warm-cream');
        this.showAlert('Tema predeterminado «Warm Cream» restaurado con éxito.');
      }
    });

    // 12. Modal de Términos, Reglas y Proyecto Ixcoydev
    this.btnOpenTermsModal?.addEventListener('click', () => {
      if (typeof window.openTermsModal === 'function') {
        window.openTermsModal(true);
      }
    });
  }

  updateActiveThemeCard(themeId) {
    const activeId = themeId || window.getCurrentAppTheme?.() || 'warm-cream';
    this.themeCards?.forEach(card => {
      if (card.dataset.themeId === activeId) {
        card.classList.add('active');
        card.setAttribute('aria-selected', 'true');
      } else {
        card.classList.remove('active');
        card.removeAttribute('aria-selected');
      }
    });
  }
}
