#!/usr/bin/env bash
set -e

echo "=== Empaquetando IMA para Escritorio (Linux Portable) ==="
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist/bible-desktop-linux"
DOWNLOADS_DIR="$ROOT_DIR/src/main/services/downloads"
TAR_OUTPUT="$DOWNLOADS_DIR/bible-desktop-linux.tar.gz"

mkdir -p "$DIST_DIR/resources/app"
mkdir -p "$DOWNLOADS_DIR"

echo "1. Copiando motor de Electron precompilado..."
cp -r "$ROOT_DIR/node_modules/electron/dist/"* "$DIST_DIR/"
mv "$DIST_DIR/electron" "$DIST_DIR/bible-app" 2>/dev/null || true

echo "2. Copiando código fuente de la aplicación BIBLE..."
rm -rf "$DIST_DIR/resources/app/"*
cp -r "$ROOT_DIR/src" "$DIST_DIR/resources/app/"
rm -rf "$DIST_DIR/resources/app/src/main/services/downloads"
mkdir -p "$DIST_DIR/resources/app/src/main/services/downloads"
cp "$ROOT_DIR/package.json" "$DIST_DIR/resources/app/"
if [ -d "$ROOT_DIR/userData" ]; then
  cp -r "$ROOT_DIR/userData" "$DIST_DIR/resources/app/"
fi

echo "3. Copiando dependencias nativas de producción (SQLite y PptxGenJS MIT)..."
mkdir -p "$DIST_DIR/resources/app/node_modules"
for mod in better-sqlite3 bindings file-uri-to-path pptxgenjs jszip image-size lie pako readable-stream setimmediate queue immediate core-util-is inherits isarray process-nextick-args safe-buffer string_decoder util-deprecate; do
  if [ -d "$ROOT_DIR/node_modules/$mod" ]; then
    rm -rf "$DIST_DIR/resources/app/node_modules/$mod"
    cp -r "$ROOT_DIR/node_modules/$mod" "$DIST_DIR/resources/app/node_modules/"
  fi
done

echo "4. Creando scripts de inicio rápido..."
cat << 'EOF' > "$DIST_DIR/iniciar-bible.sh"
#!/usr/bin/env bash
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"
exec "$DIR/bible-app" --class=IMA --no-sandbox "$@"
EOF
chmod +x "$DIST_DIR/iniciar-bible.sh"
chmod +x "$DIST_DIR/bible-app"

cat << 'EOF' > "$DIST_DIR/IMA.desktop"
[Desktop Entry]
Name=IMA
GenericName=Sistema Multimedia y Proyección
Comment=Sistema Multimedia y Proyección para Iglesias
Keywords=IMA;BIBLE;Biblia;Iglesia;Proyeccion;Coros;
Exec=bash -c "cd $(dirname %k) && ./iniciar-bible.sh"
Icon=resources/app/src/renderer/shared/assets/ima-logo.png
Terminal=false
Type=Application
Categories=AudioVideo;Utility;
StartupNotify=true
StartupWMClass=IMA
EOF
chmod +x "$DIST_DIR/IMA.desktop"
rm -f "$DIST_DIR/BIBLE.desktop"

echo "5. Creando archivo comprimido portable (.tar.gz)..."
cd "$ROOT_DIR/dist"
tar -czf "$TAR_OUTPUT" bible-desktop-linux/

echo "=== Empaquetado completado exitosamente ==="
ls -lh "$TAR_OUTPUT"

