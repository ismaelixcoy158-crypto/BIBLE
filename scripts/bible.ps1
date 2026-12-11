# BIBLE — Wrapper de terminal PowerShell
param(
    [Parameter(Position=0)]
    [string]$Command = "start",
    [Parameter(ValueFromRemainingArguments=$true)]
    [string[]]$RemainingArgs
)

$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path

switch ($Command.ToLower()) {
    "update" {
        & "$AppDir\bible-update.ps1" @RemainingArgs
    }
    "-u" {
        & "$AppDir\bible-update.ps1" @RemainingArgs
    }
    "--update" {
        & "$AppDir\bible-update.ps1" @RemainingArgs
    }
    "check" {
        & "$AppDir\bible-update.ps1" -Check @RemainingArgs
    }
    "--check" {
        & "$AppDir\bible-update.ps1" -Check @RemainingArgs
    }
    "version" {
        & "$AppDir\bible-update.ps1" -VersionOnly
    }
    "-v" {
        & "$AppDir\bible-update.ps1" -VersionOnly
    }
    "--version" {
        & "$AppDir\bible-update.ps1" -VersionOnly
    }
    "help" {
        Write-Host "============================================================" -ForegroundColor Cyan
        Write-Host "  BIBLE CLI - Sistema Multimedia y Proyeccion" -ForegroundColor White
        Write-Host "============================================================" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "Comandos disponibles:" -ForegroundColor Yellow
        Write-Host "  bible           Inicia la aplicacion BIBLE"
        Write-Host "  bible update    Busca, descarga e instala actualizaciones"
        Write-Host "  bible check     Verifica si existe una actualizacion pendiente"
        Write-Host "  bible version   Muestra la version actual instalada"
        Write-Host "  bible help      Muestra este mensaje de ayuda"
        Write-Host ""
    }
    "-h" {
        & $MyInvocation.MyCommand.Path help
    }
    "--help" {
        & $MyInvocation.MyCommand.Path help
    }
    default {
        # Si se paso un comando que no coincide, o "start", iniciar BIBLE
        if ($Command -eq "start") {
            Start-Process -FilePath "$AppDir\BIBLE.exe" -ArgumentList $RemainingArgs
        } else {
            Start-Process -FilePath "$AppDir\BIBLE.exe" -ArgumentList @($Command) + $RemainingArgs
        }
    }
}

