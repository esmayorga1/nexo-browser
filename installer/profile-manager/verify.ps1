<#
.SYNOPSIS
Verifica la integridad de la instalación de Nexo Profile Manager Host:
manifiesto Native Messaging, registro HKCU, binarios y respuesta PONG por Named Pipe seguro.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

$installRoot = Join-Path $env:LOCALAPPDATA "NexoProfileManager"
$binDir = Join-Path $installRoot "bin"
$hostName = "com.nexo.profile_manager"
$manifestPath = Join-Path $installRoot "$hostName.json"
$bridgeExe = Join-Path $binDir "Nexo.ProfileHost.Bridge.exe"
$coordExe = Join-Path $binDir "Nexo.ProfileHost.Coordinator.exe"
$chromeRegPath = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName"

$ok = $true

Write-Host "Verificando instalación de Nexo Profile Manager Host..." -ForegroundColor Cyan

if (Test-Path $bridgeExe) {
    Write-Host "  [OK] Bridge instalado: $bridgeExe" -ForegroundColor Green
} else {
    Write-Host "  [ERROR] Falta $bridgeExe" -ForegroundColor Red
    $ok = $false
}

if (Test-Path $coordExe) {
    Write-Host "  [OK] Coordinator instalado: $coordExe" -ForegroundColor Green
} else {
    Write-Host "  [ERROR] Falta $coordExe" -ForegroundColor Red
    $ok = $false
}

if (Test-Path $manifestPath) {
    $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
    Write-Host "  [OK] Manifiesto Native Messaging válido (orígenes: $($manifest.allowed_origins.Count))" -ForegroundColor Green
} else {
    Write-Host "  [ERROR] Falta manifiesto $manifestPath" -ForegroundColor Red
    $ok = $false
}

if (Test-Path $chromeRegPath) {
    $regVal = (Get-ItemProperty -Path $chromeRegPath).'(default)'
    if ($regVal -eq $manifestPath) {
        Write-Host "  [OK] Registro HKCU de Chrome apunta al manifiesto correcto." -ForegroundColor Green
    } else {
        Write-Host "  [ERROR] Registro HKCU apunta a ruta inesperada: $regVal" -ForegroundColor Red
        $ok = $false
    }
} else {
    Write-Host "  [ERROR] No existe la clave $chromeRegPath" -ForegroundColor Red
    $ok = $false
}

if (Test-Path $coordExe) {
    & $coordExe --healthcheck
    if ($LASTEXITCODE -eq 0) {
        Write-Host "  [OK] Named Pipe seguro operativo (respuesta PONG verificada)." -ForegroundColor Green
    } else {
        Write-Host "  [AVISO] El Coordinador no respondió al healthcheck (código $LASTEXITCODE). Inicia el Coordinador o abre Chrome." -ForegroundColor Yellow
        $ok = $false
    }
}

if (-not $ok) {
    exit 1
}

Write-Host "Verificación finalizada con éxito." -ForegroundColor Green
exit 0
