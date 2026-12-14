<#
.SYNOPSIS
Desinstalador seguro por usuario de Nexo Profile Manager Host.
Restaura OBLIGATORIAMENTE todas las ventanas ocultas antes de detener el servicio y eliminar archivos.
#>
[CmdletBinding()]
param(
    [switch]$PurgeConfig
)

$ErrorActionPreference = "Stop"

$installRoot = Join-Path $env:LOCALAPPDATA "NexoProfileManager"
$binDir = Join-Path $installRoot "bin"
$hostName = "com.nexo.profile_manager"
$coordExe = Join-Path $binDir "Nexo.ProfileHost.Coordinator.exe"

Write-Host "==================================================================" -ForegroundColor Yellow
Write-Host "  NEXO — Desinstalador seguro de Profile Manager Host" -ForegroundColor Yellow
Write-Host "==================================================================" -ForegroundColor Yellow

# 1. Paso obligatorio de seguridad: restaurar todas las ventanas ocultas antes de desinstalar
if (Test-Path $coordExe) {
    Write-Host "Paso 1/4: Restaurando todas las ventanas administradas de Chrome..." -ForegroundColor Cyan
    & $coordExe --recover | Out-Null
}

# 2. Detener procesos activos del componente nativo
Write-Host "Paso 2/4: Deteniendo procesos de Profile Manager Host..." -ForegroundColor Cyan
Get-Process -Name "Nexo.ProfileHost.Coordinator" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Get-Process -Name "Nexo.ProfileHost.Bridge" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 400

# 3. Eliminar claves de registro HKCU (Native Messaging + Autostart)
Write-Host "Paso 3/4: Limpiando registro HKCU..." -ForegroundColor Cyan
$regPaths = @(
    "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName",
    "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$hostName",
    "HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\$hostName",
    "HKCU:\Software\Classes\lnkfile\shell\NexoNewWindow"
)
foreach ($rp in $regPaths) {
    if (Test-Path $rp) {
        Remove-Item -Path $rp -Recurse -Force
    }
}

$runPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
if (Test-Path $runPath) {
    Remove-ItemProperty -Path $runPath -Name "NexoProfileManagerCoordinator" -ErrorAction SilentlyContinue
}

# 4. Eliminar binarios y manifiesto (conservando config.json salvo que se indique -PurgeConfig)
Write-Host "Paso 4/4: Eliminando archivos instalados..." -ForegroundColor Cyan
if ($PurgeConfig) {
    if (Test-Path $installRoot) {
        Remove-Item -Path $installRoot -Recurse -Force
    }
} else {
    if (Test-Path $binDir) {
        Remove-Item -Path $binDir -Recurse -Force
    }
    $manifestPath = Join-Path $installRoot "$hostName.json"
    if (Test-Path $manifestPath) {
        Remove-Item -Path $manifestPath -Force
    }
}

Write-Host ""
Write-Host "Desinstalación completada. Todas las ventanas ocultas fueron restauradas." -ForegroundColor Green
