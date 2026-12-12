#!/usr/bin/env bash
set -e

echo "=== Creando Instalador Ejecutable Oficial (.exe) para Windows ==="
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD_DIR="$ROOT_DIR/dist/windows-portable-build"
SOURCE_DIR="$BUILD_DIR/BIBLE"
DOWNLOADS_DIR="$ROOT_DIR/src/main/services/downloads"
OUTPUT_EXE="$DOWNLOADS_DIR/BIBLE-Instalador-Windows.exe"

if [ ! -d "$SOURCE_DIR" ]; then
  echo "Error: Primero se debe construir el directorio BIBLE con build-windows-portable.sh"
  exit 1
fi

echo "1. Creando script de configuración e instalación rápida con VBScript nativo..."
cat << 'EOF' > "$SOURCE_DIR/make-shortcuts.vbs"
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

' Agregar la ruta al PATH del usuario para que "bible.exe" tambien funcione directamente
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

cat << 'EOF' > "$SOURCE_DIR/setup-install.bat"
@echo off
setlocal
cd /d "%~dp0"
cscript //nologo make-shortcuts.vbs
start "" "%~dp0BIBLE.exe"
exit
EOF

echo "2. Creando archivo comprimido 7z..."
cd "$SOURCE_DIR"
rm -f "$BUILD_DIR/app.7z"
7z a -mx=5 -ms=on "$BUILD_DIR/app.7z" *

echo "3. Creando archivo de configuración SFX..."
cat << 'EOF' > "$BUILD_DIR/sfx-config.txt"
;!@Install@!UTF-8!
Title="Instalador IMA"
BeginPrompt="¿Desea instalar IMA en esta computadora?"
ExtractDialogText="Instalando IMA en su equipo..."
ExtractTitle="Instalando IMA..."
InstallPath="%LOCALAPPDATA%\\Programs\\BIBLE"
OverwriteMode="0"
RunProgram="setup-install.bat"
;!@InstallEnd@!
EOF

echo "4. Obteniendo módulo GUI SFX de 7-Zip..."
SFX_BIN="$BUILD_DIR/7zSD.sfx"
if [ ! -f "$SFX_BIN" ]; then
  if [ -f "/tmp/sfx/7zSD.sfx" ]; then
    cp "/tmp/sfx/7zSD.sfx" "$SFX_BIN"
  else
    echo "Descargando 7zSD.sfx oficial..."
    curl -sL "https://www.7-zip.org/a/7z920_extra.7z" -o "$BUILD_DIR/7z_extra.7z"
    7z e -y "$BUILD_DIR/7z_extra.7z" 7zSD.sfx -o"$BUILD_DIR" > /dev/null
  fi
fi

echo "5. Uniendo módulo SFX ejecutable con el archivo 7z..."
cat "$SFX_BIN" "$BUILD_DIR/sfx-config.txt" "$BUILD_DIR/app.7z" > "$OUTPUT_EXE"
chmod +x "$OUTPUT_EXE"

echo "=== Instalador creado exitosamente ==="
ls -lh "$OUTPUT_EXE"
file "$OUTPUT_EXE"

echo "6. Generando archivo de metadatos de versión (version.json)..."
VERSION=$(node -p "require('$ROOT_DIR/package.json').version")
SHA256_EXE=$(sha256sum "$OUTPUT_EXE" | awk '{print $1}')
SHA256_ZIP=$(sha256sum "$DOWNLOADS_DIR/BIBLE-Windows-Portable.zip" 2>/dev/null | awk '{print $1}' || echo "")
SIZE_EXE=$(stat -c%s "$OUTPUT_EXE")
SIZE_ZIP=$(stat -c%s "$DOWNLOADS_DIR/BIBLE-Windows-Portable.zip" 2>/dev/null || echo 0)

cat << EOF > "$DOWNLOADS_DIR/version.json"
{
  "version": "$VERSION",
  "name": "IMA",
  "releaseDate": "$(date -u +'%Y-%m-%d')",
  "files": {
    "installer": {
      "filename": "BIBLE-Instalador-Windows.exe",
      "url": "/download/BIBLE-Instalador-Windows.exe",
      "sha256": "$SHA256_EXE",
      "size": $SIZE_EXE
    },
    "portable": {
      "filename": "BIBLE-Windows-Portable.zip",
      "url": "/download/BIBLE-Windows-Portable.zip",
      "sha256": "$SHA256_ZIP",
      "size": $SIZE_ZIP
    }
  },
  "github": {
    "owner": "ismaelixcoy158-crypto",
    "repo": "BIBLE"
  }
}
EOF
echo "version.json generado correctamente en $DOWNLOADS_DIR/version.json"
cat "$DOWNLOADS_DIR/version.json"
