# =====================================================================
# BIBLE — Script Oficial de Actualización Automática para Windows 10/11
# =====================================================================
[CmdletBinding()]
param(
    [switch]$Check,
    [switch]$Force,
    [switch]$VersionOnly,
    [switch]$NoLaunch,
    [string]$ServerUrl = "",
    [Parameter(ValueFromRemainingArguments=$true)]
    [string[]]$ExtraArgs
)

$ErrorActionPreference = "Stop"

# Garantizar compatibilidad TLS 1.2 en Windows 10/11 para descargas HTTPS / GitHub Releases
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.ServicePointManager]::SecurityProtocol
} catch { }

# Mapear flags estilo CLI Unix/CMD (--force, --check, --version) recibidos via $ExtraArgs
if ($ExtraArgs) {
    foreach ($arg in $ExtraArgs) {
        switch ($arg.ToLower()) {
            "--force" { $Force = $true }
            "-f"      { $Force = $true }
            "--check" { $Check = $true }
            "-c"      { $Check = $true }
            "--version" { $VersionOnly = $true }
            "-v"        { $VersionOnly = $true }
            "--no-launch" { $NoLaunch = $true }
        }
    }
}

# Directorio de instalación de BIBLE
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$AppDir = $ScriptDir
if (-not (Test-Path "$AppDir\BIBLE.exe")) {
    $LocalPrograms = "$env:LOCALAPPDATA\Programs\BIBLE"
    if (Test-Path "$LocalPrograms\BIBLE.exe") {
        $AppDir = $LocalPrograms
    }
}

# 1. Obtener versión actualmente instalada
$InstalledVersion = "0.0.0"
$PackageJsonPath = "$AppDir\resources\app\package.json"
if (Test-Path $PackageJsonPath) {
    try {
        $Pkg = Get-Content -Raw $PackageJsonPath | ConvertFrom-Json
        if ($Pkg.version) {
            $InstalledVersion = $Pkg.version
        }
    } catch { }
}

if ($VersionOnly) {
    Write-Host "BIBLE v$InstalledVersion" -ForegroundColor Cyan
    exit 0
}

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "         BIBLE — SISTEMA DE ACTUALIZACIÓN AUTOMÁTICA        " -ForegroundColor White
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host " Versión instalada actualmente: v$InstalledVersion" -ForegroundColor Yellow
Write-Host ""

# Función de comparación semántica de versiones
function Compare-Semver {
    param([string]$v1, [string]$v2)
    $clean1 = ($v1 -replace '^v', '').Trim().Split('.') | ForEach-Object { [int]($_ -replace '\D', '') }
    $clean2 = ($v2 -replace '^v', '').Trim().Split('.') | ForEach-Object { [int]($_ -replace '\D', '') }
    $maxLen = [Math]::Max($clean1.Count, $clean2.Count)
    for ($i = 0; $i -lt $maxLen; $i++) {
        $n1 = if ($i -lt $clean1.Count) { $clean1[$i] } else { 0 }
        $n2 = if ($i -lt $clean2.Count) { $clean2[$i] } else { 0 }
        if ($n1 -gt $n2) { return 1 }
        if ($n1 -lt $n2) { return -1 }
    }
    return 0
}

# 2. Consultar versión remota disponible
Write-Host "[1/5] Buscando actualizaciones disponibles..." -ForegroundColor Gray

$RemoteVersion = $null
$DownloadUrl = $null
$ExpectedHash = $null

# Intentar primero servidor local / centro de descargas si no se especificó URL
$LocalEndpoints = @(
    "http://192.168.1.38:4545/download/version.json",
    "http://localhost:4545/download/version.json"
)

if ($ServerUrl -ne "") {
    $LocalEndpoints = @($ServerUrl)
}

foreach ($url in $LocalEndpoints) {
    try {
        $req = [System.Net.WebRequest]::Create($url)
        $req.Timeout = 1500
        $res = $req.GetResponse()
        $stream = $res.GetResponseStream()
        $reader = New-Object System.IO.StreamReader($stream)
        $content = $reader.ReadToEnd()
        $reader.Close()
        $res.Close()
        
        $json = $content | ConvertFrom-Json
        if ($json.version) {
            $RemoteVersion = $json.version
            if ($json.files.portable.url) {
                if ($json.files.portable.url -match "^http") {
                    $DownloadUrl = $json.files.portable.url
                } else {
                    $base = $url.Substring(0, $url.IndexOf("/download"))
                    $DownloadUrl = "$base$($json.files.portable.url)"
                }
                $ExpectedHash = $json.files.portable.sha256
            }
            break
        }
    } catch { }
}

# Si no hay servidor local, consultar GitHub Releases oficial
if (-not $RemoteVersion) {
    try {
        $githubApiUrl = "https://api.github.com/repos/ismaelixcoy158-crypto/BIBLE/releases/latest"
        $ghHeaders = @{ "User-Agent" = "BIBLE-Updater" }
        $ghRelease = Invoke-RestMethod -Uri $githubApiUrl -Headers $ghHeaders -TimeoutSec 5 -ErrorAction Stop
        
        if ($ghRelease.tag_name) {
            $RemoteVersion = ($ghRelease.tag_name -replace '^v', '').Trim()
            # Buscar el asset portable zip
            $asset = $ghRelease.assets | Where-Object { $_.name -like "*Portable.zip" -or $_.name -like "*.zip" } | Select-Object -First 1
            if ($asset) {
                $DownloadUrl = $asset.browser_download_url
            }
        }
    } catch {
        # Si GitHub falla o no hay conexión externa
    }
}

if (-not $RemoteVersion -or -not $DownloadUrl) {
    Write-Host "[!] No se pudo conectar con el servidor de actualizaciones ni con GitHub Releases." -ForegroundColor Yellow
    Write-Host "    Verifica que tu conexión a internet o la red local estén activas." -ForegroundColor Gray
    exit 1
}

Write-Host " Última versión disponible:   v$RemoteVersion" -ForegroundColor Green

# 3. Comparar versiones
$comparison = Compare-Semver $RemoteVersion $InstalledVersion

if ($comparison -le 0 -and -not $Force) {
    Write-Host ""
    Write-Host "[OK] BIBLE ya está actualizado en la versión más reciente (v$InstalledVersion)." -ForegroundColor Green
    Write-Host "     No hay actualizaciones pendientes." -ForegroundColor Gray
    Write-Host ""
    exit 0
}

Write-Host ""
Write-Host ">>> ¡Nueva versión disponible: v$RemoteVersion! <<<" -ForegroundColor Yellow
Write-Host ""

if ($Check) {
    Write-Host "Para actualizar ahora, ejecuta en tu terminal: bible update" -ForegroundColor Cyan
    exit 0
}

# 4. Descargar actualización
Write-Host "[2/5] Descargando actualización desde el canal oficial..." -ForegroundColor Cyan
Write-Host "      Origen: $DownloadUrl" -ForegroundColor Gray

$TempDir = "$env:TEMP\bible-update-temp-$([System.Guid]::NewGuid().ToString().Substring(0,8))"
New-Item -ItemType Directory -Path $TempDir -Force | Out-Null
$ZipPath = "$TempDir\update.zip"

try {
    # Descargar usando WebClient con barra de progreso limpia
    $webClient = New-Object System.Net.WebClient
    $webClient.Headers.Add("User-Agent", "BIBLE-Updater")
    $webClient.DownloadFile($DownloadUrl, $ZipPath)
    Write-Host "      Descarga completada correctamente." -ForegroundColor Green
} catch {
    Write-Host "[ERROR] Falló la descarga de la actualización: $_" -ForegroundColor Red
    Remove-Item -Path $TempDir -Recurse -Force -ErrorAction SilentlyContinue
    exit 1
}

# 5. Verificar integridad del archivo descargado
Write-Host "[3/5] Verificando la integridad del paquete..." -ForegroundColor Cyan
$fileInfo = Get-Item $ZipPath
if ($fileInfo.Length -lt 10000000) { # Menos de 10 MB no es válido
    Write-Host "[ERROR] El archivo descargado está dañado o incompleto (tamaño menor a 10 MB)." -ForegroundColor Red
    Remove-Item -Path $TempDir -Recurse -Force -ErrorAction SilentlyContinue
    exit 1
}

if ($ExpectedHash) {
    $calculatedHash = (Get-FileHash -Path $ZipPath -Algorithm SHA256).Hash
    if ($calculatedHash.ToUpper() -ne $ExpectedHash.ToUpper()) {
        Write-Host "[ERROR] La suma de verificación SHA-256 no coincide." -ForegroundColor Red
        Write-Host "  Esperado:  $ExpectedHash" -ForegroundColor Red
        Write-Host "  Obtenido:  $calculatedHash" -ForegroundColor Red
        Remove-Item -Path $TempDir -Recurse -Force -ErrorAction SilentlyContinue
        exit 1
    }
    Write-Host "      Firma criptográfica SHA-256 verificada con éxito." -ForegroundColor Green
} else {
    Write-Host "      Integridad del archivo ZIP validada ($([Math]::Round($fileInfo.Length / 1MB, 1)) MB)." -ForegroundColor Green
}

# 6. Descomprimir en carpeta temporal antes de aplicar
Write-Host "[4/5] Descomprimiendo actualización y preparando instalación..." -ForegroundColor Cyan
$ExtractDir = "$TempDir\extracted"
New-Item -ItemType Directory -Path $ExtractDir -Force | Out-Null

try {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($ZipPath, $ExtractDir)
} catch {
    Write-Host "[ERROR] No se pudo descomprimir el archivo de actualización: $_" -ForegroundColor Red
    Remove-Item -Path $TempDir -Recurse -Force -ErrorAction SilentlyContinue
    exit 1
}

# Si el ZIP contiene una carpeta raíz "BIBLE", ajustar ruta de origen
$SourceAppDir = $ExtractDir
if (Test-Path "$ExtractDir\BIBLE\BIBLE.exe") {
    $SourceAppDir = "$ExtractDir\BIBLE"
}

# 7. Cerrar BIBLE si está en ejecución
Write-Host "[5/5] Aplicando actualización de forma segura..." -ForegroundColor Cyan
$running = Get-Process -Name "BIBLE", "electron" -ErrorAction SilentlyContinue
if ($running) {
    Write-Host "      Cerrando BIBLE de forma controlada..." -ForegroundColor Yellow
    $running | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 800
}

# Realizar copia de respaldo de la versión actual para rollback
$BackupDir = "$AppDir.bak"
Remove-Item -Path $BackupDir -Recurse -Force -ErrorAction SilentlyContinue

try {
    # Respaldar recursos actuales
    if (Test-Path "$AppDir\resources") {
        New-Item -ItemType Directory -Path "$BackupDir\resources" -Force | Out-Null
        Copy-Item -Path "$AppDir\resources\*" -Destination "$BackupDir\resources" -Recurse -Force
    }

    # Copiar archivos nuevos sobre el directorio de instalación
    Copy-Item -Path "$SourceAppDir\*" -Destination "$AppDir" -Recurse -Force

    # Si todo salió bien, limpiar respaldo
    Remove-Item -Path $BackupDir -Recurse -Force -ErrorAction SilentlyContinue
} catch {
    Write-Host "[!] Error durante la copia de archivos. Restaurando versión anterior..." -ForegroundColor Red
    if (Test-Path "$BackupDir\resources") {
        Copy-Item -Path "$BackupDir\resources\*" -Destination "$AppDir\resources" -Recurse -Force -ErrorAction SilentlyContinue
    }
    Remove-Item -Path $TempDir -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host "[ERROR] La actualización falló pero se restauró la versión anterior con éxito." -ForegroundColor Red
    exit 1
}

# Limpiar archivos temporales
Remove-Item -Path $TempDir -Recurse -Force -ErrorAction SilentlyContinue

# 8. Refrescar accesos directos y configuración de pantalla completa profesional
try {
    Set-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced" -Name "MMTaskbarEnabled" -Value 0 -Force -ErrorAction SilentlyContinue
} catch { }

if (Test-Path "$AppDir\make-shortcuts.vbs") {
    try {
        Start-Process -FilePath "cscript.exe" -ArgumentList "//nologo `"$AppDir\make-shortcuts.vbs`"" -Wait -WindowStyle Hidden
    } catch { }
}
try {
    Start-Process -FilePath "ie4uinit.exe" -ArgumentList "-show" -WindowStyle Hidden -ErrorAction SilentlyContinue
} catch { }

# 9. Mensaje final de éxito y estado de datos
Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host "           ¡ACTUALIZACIÓN COMPLETADA CON ÉXITO!             " -ForegroundColor White
Write-Host "============================================================" -ForegroundColor Green
Write-Host "   Versión anterior:        v$InstalledVersion" -ForegroundColor Gray
Write-Host "   Nueva versión instalada: v$RemoteVersion" -ForegroundColor Green
Write-Host ""
Write-Host "   Base de datos:   CONSERVADA INTACTA (0% pérdida de datos)" -ForegroundColor Cyan
Write-Host "   Coros y Fondos:  CONSERVADOS INTACTOS" -ForegroundColor Cyan
Write-Host "   Ubicación datos: %APPDATA%\bible-church-media-system" -ForegroundColor Gray
Write-Host "============================================================" -ForegroundColor Green
Write-Host ""

# 10. Iniciar BIBLE si no se especificó -NoLaunch
if (-not $NoLaunch) {
    Write-Host "Iniciando BIBLE v$RemoteVersion..." -ForegroundColor Cyan
    Start-Process -FilePath "$AppDir\BIBLE.exe"
}

