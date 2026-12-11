@echo off
setlocal
set "SCRIPT_DIR=%~dp0"

:: Optimizar Windows para pantalla de proyección profesional (ocultar barra en monitor secundario)
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced" /v MMTaskbarEnabled /t REG_DWORD /d 0 /f >nul 2>&1

:: Manejo de comandos
if /i "%~1"=="update" goto do_update
if /i "%~1"=="--update" goto do_update
if /i "%~1"=="-u" goto do_update
if /i "%~1"=="check" goto do_check
if /i "%~1"=="--check" goto do_check
if /i "%~1"=="version" goto do_version
if /i "%~1"=="--version" goto do_version
if /i "%~1"=="-v" goto do_version
if /i "%~1"=="help" goto do_help
if /i "%~1"=="--help" goto do_help
if /i "%~1"=="-h" goto do_help

:: Si no se pasó argumento o se pasó "start", iniciar BIBLE
start "" "%SCRIPT_DIR%BIBLE.exe" %*
exit /b 0

:do_update
shift
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT_DIR%bible-update.ps1" %*
exit /b %ERRORLEVEL%

:do_check
shift
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT_DIR%bible-update.ps1" -Check %*
exit /b %ERRORLEVEL%

:do_version
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT_DIR%bible-update.ps1" -VersionOnly
exit /b %ERRORLEVEL%

:do_help
echo ============================================================
echo   BIBLE CLI - Sistema Multimedia y Proyeccion
echo ============================================================
echo.
echo Comandos disponibles:
echo   bible                Inicia la aplicacion BIBLE
echo   bible update         Busca, descarga e instala actualizaciones
echo   bible check          Verifica si existe una actualizacion pendiente
echo   bible version        Muestra la version actual instalada
echo   bible help           Muestra este mensaje de ayuda
echo.
exit /b 0

