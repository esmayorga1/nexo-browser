<#
.SYNOPSIS
Instalador y actualizador por usuario (sin permisos de administrador) de Nexo Profile Manager Host.
Registra Native Messaging en HKCU, configura permisos locales, valida la conexión y activa la bandeja.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [string]$ExtensionId,

    [switch]$IncludeEdgeAndBrave,
    [switch]$EnableAutostart,
    [switch]$SkipBuild,
    [switch]$SkipStart
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$distDir = Join-Path $scriptDir "dist"
$installRoot = Join-Path $env:LOCALAPPDATA "NexoProfileManager"
$binDir = Join-Path $installRoot "bin"
$hostName = "com.nexo.profile_manager"
$manifestPath = Join-Path $installRoot "$hostName.json"
$authorizedExtensionsPath = Join-Path $installRoot "authorized-extensions.json"

function Assert-ValidChromeExtensionId([string]$Id) {
    if ([string]::IsNullOrWhiteSpace($Id) -or ($Id -notmatch '^[a-p]{32}$')) {
        throw "El ID de extensión de Chrome debe tener exactamente 32 letras minúsculas entre 'a' y 'p'. Puedes copiarlo desde Nexo -> Menú -> Gestor de perfiles -> Copiar ID."
    }
}

Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host "  NEXO — Instalador de Profile Manager Host (Instalación usuario)" -ForegroundColor Cyan
Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host ""

if ([string]::IsNullOrWhiteSpace($ExtensionId)) {
    Write-Host "Abre Chrome -> Extensión Nexo -> Menú (...) -> Gestor de perfiles y copia el ID de la extensión."
    $ExtensionId = (Read-Host "Ingresa el ID de extensión de Chrome (32 caracteres a-p)").Trim()
}

Assert-ValidChromeExtensionId $ExtensionId

# 1. Compilar binarios si no están empaquetados o si no se indicó -SkipBuild
if (-not $SkipBuild -or -not (Test-Path (Join-Path $distDir "Nexo.ProfileHost.Bridge.exe"))) {
    & (Join-Path $scriptDir "build-package.ps1")
}

$bridgeSource = Join-Path $distDir "Nexo.ProfileHost.Bridge.exe"
$coordSource = Join-Path $distDir "Nexo.ProfileHost.Coordinator.exe"
if (-not (Test-Path $bridgeSource) -or -not (Test-Path $coordSource)) {
    throw "No se encontraron los ejecutables compilados en $distDir."
}

# 2. Actualización segura: si ya hay un Coordinador corriendo, restaurar todas las ventanas antes de actualizar
$existingCoordExe = Join-Path $binDir "Nexo.ProfileHost.Coordinator.exe"
if (Test-Path $existingCoordExe) {
    Write-Host "Actualización detectada: restaurando ventanas administradas antes de reemplazar binarios..." -ForegroundColor Yellow
    & $existingCoordExe --recover | Out-Null
    Get-Process -Name "Nexo.ProfileHost.Coordinator" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 400
}

# 3. Copiar binarios al directorio de usuario (%LOCALAPPDATA%\NexoProfileManager\bin)
New-Item -ItemType Directory -Path $installRoot -Force | Out-Null
New-Item -ItemType Directory -Path $binDir -Force | Out-Null
Copy-Item -Path (Join-Path $distDir "*") -Destination $binDir -Recurse -Force

# 4. Aplicar permisos NTFS estrictos al usuario actual en %LOCALAPPDATA%\NexoProfileManager
try {
    $currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $acl = Get-Acl $installRoot
    $acl.SetAccessRuleProtection($true, $false)
    $rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
        $currentUser,
        "FullControl",
        "ContainerInherit,ObjectInherit",
        "None",
        "Allow"
    )
    $acl.SetAccessRule($rule)
    Set-Acl -Path $installRoot -AclObject $acl
    Write-Host "Permisos NTFS restringidos al usuario actual ($currentUser)." -ForegroundColor Green
}
catch {
    Write-Warning "No se pudo ajustar ACL personalizada (se mantienen los permisos por defecto de %LOCALAPPDATA%): $($_.Exception.Message)"
}

# 5. Actualizar lista blanca de extensiones autorizadas (conservando las previas)
$authorizedList = New-Object System.Collections.Generic.List[string]
if (Test-Path $authorizedExtensionsPath) {
    try {
        $existingIds = Get-Content $authorizedExtensionsPath -Raw | ConvertFrom-Json
        foreach ($id in $existingIds) {
            if ($id -and ($id -match '^[a-p]{32}$') -and -not $authorizedList.Contains($id)) {
                $authorizedList.Add($id)
            }
        }
    }
    catch {
        # Ignorar archivo previo corrupto
    }
}
if (-not $authorizedList.Contains($ExtensionId)) {
    $authorizedList.Add($ExtensionId)
}
ConvertTo-Json -InputObject @($authorizedList) | Set-Content -Path $authorizedExtensionsPath -Encoding UTF8

# 6. Generar manifiesto oficial de Chrome Native Messaging
$bridgeInstalledPath = Join-Path $binDir "Nexo.ProfileHost.Bridge.exe"
$allowedOrigins = @()
foreach ($id in $authorizedList) {
    $allowedOrigins += "chrome-extension://$id/"
}

$manifestObj = [ordered]@{
    name            = $hostName
    description     = "Nexo Profile Manager Host — Coordinador local de perfiles de Chrome"
    path            = $bridgeInstalledPath
    type            = "stdio"
    allowed_origins = $allowedOrigins
}
$manifestObj | ConvertTo-Json -Depth 4 | Set-Content -Path $manifestPath -Encoding UTF8

# 7. Registrar Native Messaging en HKCU (sin privilegios de administrador)
$registryTargets = @(
    "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName"
)
if ($IncludeEdgeAndBrave) {
    $registryTargets += "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$hostName"
    $registryTargets += "HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\$hostName"
}

foreach ($regPath in $registryTargets) {
    New-Item -Path $regPath -Force | Out-Null
    Set-ItemProperty -Path $regPath -Name "(default)" -Value $manifestPath
    Write-Host "Registrado Native Messaging en: $regPath" -ForegroundColor Green
}

# 8. Configurar inicio automático opcional con Windows (HKCU\...\Run)
$coordInstalledPath = Join-Path $binDir "Nexo.ProfileHost.Coordinator.exe"
if ($EnableAutostart) {
    $runPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
    New-Item -Path $runPath -Force | Out-Null
    Set-ItemProperty -Path $runPath -Name "NexoProfileManagerCoordinator" -Value "`"$coordInstalledPath`" --tray"
    Write-Host "Inicio automático con Windows habilitado (HKCU)." -ForegroundColor Green
}

# 9. Iniciar Coordinador y verificar salud del Named Pipe
if (-not $SkipStart) {
    Start-Process -FilePath $coordInstalledPath -ArgumentList "--tray" -WorkingDirectory $binDir -WindowStyle Hidden
    Start-Sleep -Milliseconds 900

    & (Join-Path $scriptDir "verify.ps1")
}

Write-Host ""
Write-Host "Instalación completada correctamente." -ForegroundColor Green
Write-Host "Recarga la extensión Nexo en cada perfil de Chrome o haz clic en 'Reconectar' en Gestor de perfiles." -ForegroundColor Cyan
