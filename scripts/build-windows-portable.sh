#!/usr/bin/env bash
set -e

echo "=== Construyendo BIBLE Portable para Windows (Sin dependencias ni Node) ==="
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD_DIR="$ROOT_DIR/dist/windows-portable-build"
OUT_DIR="$BUILD_DIR/BIBLE"
DOWNLOADS_DIR="$ROOT_DIR/src/main/services/downloads"
ZIP_OUTPUT="$DOWNLOADS_DIR/BIBLE-Windows-Portable.zip"

mkdir -p "$BUILD_DIR"
mkdir -p "$DOWNLOADS_DIR"
rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"

ELECTRON_URL="https://github.com/electron/electron/releases/download/v33.4.11/electron-v33.4.11-win32-x64.zip"
SQLITE_URL="https://github.com/WiseLibs/better-sqlite3/releases/download/v11.10.0/better-sqlite3-v11.10.0-electron-v130-win32-x64.tar.gz"

echo "1. Descargando Electron para Windows (x64)..."
if [ ! -f "$BUILD_DIR/electron-win32.zip" ]; then
  curl -L -o "$BUILD_DIR/electron-win32.zip" "$ELECTRON_URL"
fi

echo "2. Descargando better-sqlite3 compilado para Windows Electron 130..."
if [ ! -f "$BUILD_DIR/sqlite-win32.tar.gz" ]; then
  curl -L -o "$BUILD_DIR/sqlite-win32.tar.gz" "$SQLITE_URL"
fi

echo "3. Descomprimiendo Electron Windows..."
unzip -q "$BUILD_DIR/electron-win32.zip" -d "$OUT_DIR"
mv "$OUT_DIR/electron.exe" "$OUT_DIR/BIBLE.exe" 2>/dev/null || true

echo "4. Preparando resources/app..."
APP_DIR="$OUT_DIR/resources/app"
mkdir -p "$APP_DIR"
cp -r "$ROOT_DIR/src" "$APP_DIR/"
rm -rf "$APP_DIR/src/main/services/downloads"
mkdir -p "$APP_DIR/src/main/services/downloads"
cp "$ROOT_DIR/package.json" "$APP_DIR/"
if [ -d "$ROOT_DIR/userData" ]; then
  cp -r "$ROOT_DIR/userData" "$APP_DIR/"
fi

# Copiar dependencias de node_modules requeridas
mkdir -p "$APP_DIR/node_modules/better-sqlite3/build/Release"
mkdir -p "$APP_DIR/node_modules/bindings"
mkdir -p "$APP_DIR/node_modules/file-uri-to-path"

# Descomprimir binario de better_sqlite3.node para Windows
tar -xzf "$BUILD_DIR/sqlite-win32.tar.gz" -C "$BUILD_DIR"
cp "$BUILD_DIR/build/Release/better_sqlite3.node" "$APP_DIR/node_modules/better-sqlite3/build/Release/"
cp -r "$ROOT_DIR/node_modules/better-sqlite3/lib" "$APP_DIR/node_modules/better-sqlite3/"
cp "$ROOT_DIR/node_modules/better-sqlite3/package.json" "$APP_DIR/node_modules/better-sqlite3/"

cp -r "$ROOT_DIR/node_modules/bindings/"* "$APP_DIR/node_modules/bindings/"
cp -r "$ROOT_DIR/node_modules/file-uri-to-path/"* "$APP_DIR/node_modules/file-uri-to-path/"

# Copiar PptxGenJS (MIT) y sus dependencias JS puras para exportar .pptx en Windows
for mod in pptxgenjs jszip image-size lie pako readable-stream setimmediate queue immediate core-util-is inherits isarray process-nextick-args safe-buffer string_decoder util-deprecate; do
  if [ -d "$ROOT_DIR/node_modules/$mod" ]; then
    mkdir -p "$APP_DIR/node_modules/$mod"
    cp -r "$ROOT_DIR/node_modules/$mod/"* "$APP_DIR/node_modules/$mod/"
  fi
done

# Copiar icono oficial de IMA
cp "$ROOT_DIR/src/renderer/shared/assets/icon.ico" "$OUT_DIR/IMA.ico"
cp "$ROOT_DIR/src/renderer/shared/assets/icon.ico" "$OUT_DIR/BIBLE.ico"

# Copiar scripts CLI de terminal y actualización ("bible" y "bible update")
cp "$ROOT_DIR/scripts/bible.cmd" "$OUT_DIR/bible.cmd"
cp "$ROOT_DIR/scripts/bible.cmd" "$OUT_DIR/bible.bat"
cp "$ROOT_DIR/scripts/bible.ps1" "$OUT_DIR/bible.ps1"
cp "$ROOT_DIR/scripts/bible-update.cmd" "$OUT_DIR/bible-update.cmd"
cp "$ROOT_DIR/scripts/bible-update.cmd" "$OUT_DIR/bible-update.bat"
cp "$ROOT_DIR/scripts/bible-update.ps1" "$OUT_DIR/bible-update.ps1"

echo "5. Creando instalador de acceso directo para Windows con VBScript nativo..."
cat << 'EOF' > "$OUT_DIR/make-shortcuts.vbs"
Option Explicit
Dim oWS, sDesktop, sPrograms, sAppDir, oLink, fso
Set oWS = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
sAppDir = fso.GetParentFolderName(WScript.ScriptFullName)
sDesktop = oWS.SpecialFolders("Desktop")
sPrograms = oWS.SpecialFolders("Programs")

' Crear acceso directo en el Escritorio (reemplazando acceso directo previo si existia)
On Error Resume Next
If fso.FileExists(sDesktop & "\BIBLE.lnk") Then fso.DeleteFile sDesktop & "\BIBLE.lnk", True
Set oLink = oWS.CreateShortcut(sDesktop & "\IMA.lnk")
oLink.TargetPath = sAppDir & "\BIBLE.exe"
oLink.WorkingDirectory = sAppDir
oLink.IconLocation = sAppDir & "\IMA.ico,0"
oLink.Description = "IMA - Sistema Multimedia y Proyeccion"
oLink.Save

' Crear acceso directo en el Menú Inicio (Programas) y eliminar accesos previos de BIBLE
If fso.FileExists(sPrograms & "\BIBLE.lnk") Then fso.DeleteFile sPrograms & "\BIBLE.lnk", True
If fso.FileExists(sPrograms & "\Actualizar BIBLE.lnk") Then fso.DeleteFile sPrograms & "\Actualizar BIBLE.lnk", True
Set oLink = oWS.CreateShortcut(sPrograms & "\IMA.lnk")
oLink.TargetPath = sAppDir & "\BIBLE.exe"
oLink.WorkingDirectory = sAppDir
oLink.IconLocation = sAppDir & "\IMA.ico,0"
oLink.Description = "IMA - Sistema Multimedia y Proyeccion"
oLink.Save
oWS.Run "ie4uinit.exe -show", 0, False

' Habilitar comandos de terminal globales: "bible" y "bible update" desde cualquier CMD o PowerShell
Dim sWindowsApps, oFile
sWindowsApps = oWS.ExpandEnvironmentStrings("%LOCALAPPDATA%\Microsoft\WindowsApps")
If fso.FolderExists(sWindowsApps) Then
    ' bible.cmd
    Set oFile = fso.CreateTextFile(sWindowsApps & "\bible.cmd", True)
    oFile.WriteLine "@echo off"
    oFile.WriteLine "call """ & sAppDir & "\bible.cmd"" %*"
    oFile.Close

    ' bible.bat
    Set oFile = fso.CreateTextFile(sWindowsApps & "\bible.bat", True)
    oFile.WriteLine "@echo off"
    oFile.WriteLine "call """ & sAppDir & "\bible.cmd"" %*"
    oFile.Close

    ' bible.ps1
    Set oFile = fso.CreateTextFile(sWindowsApps & "\bible.ps1", True)
    oFile.WriteLine "& """ & sAppDir & "\bible.ps1"" @args"
    oFile.Close

    ' bible-update.cmd
    Set oFile = fso.CreateTextFile(sWindowsApps & "\bible-update.cmd", True)
    oFile.WriteLine "@echo off"
    oFile.WriteLine "call """ & sAppDir & "\bible-update.cmd"" %*"
    oFile.Close

    ' bible-update.bat
    Set oFile = fso.CreateTextFile(sWindowsApps & "\bible-update.bat", True)
    oFile.WriteLine "@echo off"
    oFile.WriteLine "call """ & sAppDir & "\bible-update.cmd"" %*"
    oFile.Close

    ' bible-update.ps1
    Set oFile = fso.CreateTextFile(sWindowsApps & "\bible-update.ps1", True)
    oFile.WriteLine "& """ & sAppDir & "\bible-update.ps1"" @args"
    oFile.Close
End If

' Agregar la ruta al PATH del usuario para que "bible" funcione directamente en cualquier consola
Dim userPath
userPath = ""
On Error Resume Next
userPath = oWS.RegRead("HKCU\Environment\Path")
On Error GoTo 0
If InStr(1, userPath, sAppDir, vbTextCompare) = 0 Then
    If Len(userPath) > 0 Then
        oWS.RegWrite "HKCU\Environment\Path", userPath & ";" & sAppDir, "REG_EXPAND_SZ"
    Else
        oWS.RegWrite "HKCU\Environment\Path", sAppDir, "REG_EXPAND_SZ"
    End If
End If

' Optimizar Windows para proyeccion profesional (ocultar barra de tareas en monitores secundarios estilo Holyrics)
On Error Resume Next
oWS.RegWrite "HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced\MMTaskbarEnabled", 0, "REG_DWORD"
On Error GoTo 0
EOF

cat << 'EOF' > "$OUT_DIR/Crear-Acceso-Directo.bat"
@echo off
setlocal
chcp 65001 > nul
cd /d "%~dp0"
cscript //nologo make-shortcuts.vbs
echo ========================================================
echo   Icono de IMA creado en tu Escritorio y Menu Inicio
echo ========================================================
pause
EOF

echo "6. Empaquetando en ZIP para distribución..."
rm -f "$ZIP_OUTPUT"
cd "$BUILD_DIR"
zip -q -r "$ZIP_OUTPUT" BIBLE/

echo "=== Empaquetado exitoso ==="
ls -lh "$ZIP_OUTPUT"

