#!/usr/bin/env bash
set -e

echo "========================================================"
echo "     Instalando IMA en este computador (Linux Mint)    "
echo "========================================================"

APP_DIR="/home/ismadev/Escritorio/BIBLE"
ICON_PATH="$APP_DIR/src/renderer/shared/assets/ima-logo.png"
NODE_BIN_DIR="/home/ismadev/.nvm/versions/node/v20.20.2/bin"

mkdir -p "$HOME/.local/bin"
mkdir -p "$HOME/.local/share/applications"
mkdir -p "$HOME/.local/share/icons/hicolor/512x512/apps"
mkdir -p "$HOME/Escritorio"

echo "0. Limpiando accesos directos heredados de BIBLE..."
rm -f "$HOME/.local/share/applications/bible.desktop" \
      "$HOME/.local/share/applications/BIBLE.desktop" \
      "$HOME/Escritorio/BIBLE.desktop" \
      "$HOME/Escritorio/bible.desktop" \
      "$HOME/.local/share/icons/hicolor/256x256/apps/bible.png" \
      "$HOME/.local/share/icons/hicolor/512x512/apps/bible.png"
cp -f "$ICON_PATH" "$HOME/.local/share/icons/hicolor/512x512/apps/ima.png"

echo "1. Creando comando ejecutable 'bible'..."
cat << EOF > "$HOME/.local/bin/bible"
#!/usr/bin/env bash
export PATH="$NODE_BIN_DIR:\$PATH"
cd "$APP_DIR" || exit 1
exec npm start "\$@"
EOF
chmod +x "$HOME/.local/bin/bible"

echo "2. Creando soporte para el comando 'start bible'..."
cat << 'EOF' > "$HOME/.local/bin/start"
#!/usr/bin/env bash
if [ "$1" = "bible" ] || [ "$1" = "BIBLE" ]; then
    shift
    exec "$HOME/.local/bin/bible" "$@"
elif [ -n "$1" ]; then
    exec xdg-open "$@"
else
    echo "Uso: start bible"
fi
EOF
chmod +x "$HOME/.local/bin/start"

echo "3. Creando lanzador para el Menú de Aplicaciones..."
cat << EOF > "$HOME/.local/share/applications/ima.desktop"
[Desktop Entry]
Version=1.0
Type=Application
Name=IMA
GenericName=Sistema Multimedia y Proyección
Comment=Sistema Multimedia y Proyección para Iglesias
Keywords=IMA;BIBLE;Biblia;Iglesia;Proyeccion;Coros;
Exec=$HOME/.local/bin/bible
Icon=$ICON_PATH
Path=$APP_DIR
Terminal=false
Categories=AudioVideo;Audio;Video;Utility;
StartupNotify=true
StartupWMClass=IMA
EOF
chmod +x "$HOME/.local/share/applications/ima.desktop"

echo "4. Creando acceso directo en el Escritorio..."
cp "$HOME/.local/share/applications/ima.desktop" "$HOME/Escritorio/IMA.desktop"
chmod +x "$HOME/Escritorio/IMA.desktop"
ln -sf "$HOME/.local/bin/bible" "$HOME/.local/bin/ima"

if command -v gio >/dev/null 2>&1; then
    gio set "$HOME/Escritorio/IMA.desktop" metadata::trusted true 2>/dev/null || true
fi
touch "$HOME/.local/share/applications/ima.desktop" "$HOME/Escritorio/IMA.desktop" 2>/dev/null || true
if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
    gtk-update-icon-cache -f -t "$HOME/.local/share/icons/hicolor" 2>/dev/null || true
fi

echo "========================================================"
echo "    ¡IMA instalado con éxito en este computador!        "
echo "                                                        "
echo "  • Icono en el Escritorio: Haz doble clic en IMA       "
echo "  • En el Menú de Linux Mint: Búscalo como 'IMA'        "
echo "  • En la Terminal: Escribe 'ima' o 'bible'             "
echo "========================================================"

