<#
.SYNOPSIS
Crea un acceso directo en el Escritorio y Menú Inicio para abrir directamente
un perfil específico de Google Chrome usando el icono oficial de Nexo.
#>
[CmdletBinding()]
param(
    [string]$ProfileDirectory = "Default",
    [string]$ShortcutName = "Nexo Chrome"
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = (Resolve-Path (Join-Path $scriptDir "..\..")).Path
$sourceIcon = Join-Path $repoRoot "resources\icon.ico"

if (-not (Test-Path $sourceIcon)) {
    throw "No se encontró el icono oficial de Nexo en: $sourceIcon"
}

$chromeCandidates = @(
    (Join-Path $env:ProgramFiles "Google\Chrome\Application\chrome.exe"),
    (Join-Path ${env:ProgramFiles(x86)} "Google\Chrome\Application\chrome.exe"),
    (Join-Path $env:LOCALAPPDATA "Google\Chrome\Application\chrome.exe")
)
$chromeExe = $chromeCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $chromeExe) {
    throw "No se encontró chrome.exe en las rutas estándar de Windows."
}

$dataDir = Join-Path $env:LOCALAPPDATA "NexoProfileManager"
New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
$installedIcon = Join-Path $dataDir "nexo.ico"
Copy-Item -Path $sourceIcon -Destination $installedIcon -Force

$desktopDir = [Environment]::GetFolderPath("Desktop")
$startMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$targets = @(
    (Join-Path $desktopDir "$ShortcutName.lnk"),
    (Join-Path $startMenuDir "$ShortcutName.lnk")
)

$shell = New-Object -ComObject WScript.Shell
foreach ($lnkPath in $targets) {
    $shortcut = $shell.CreateShortcut($lnkPath)
    $shortcut.TargetPath = $chromeExe
    $shortcut.Arguments = "--profile-directory=`"$ProfileDirectory`""
    $shortcut.WorkingDirectory = Split-Path -Parent $chromeExe
    $shortcut.IconLocation = "$installedIcon,0"
    $shortcut.Description = "Abrir Google Chrome ($ProfileDirectory) con Nexo"
    $shortcut.Save()
    Write-Host "[OK] Acceso directo creado: $lnkPath" -ForegroundColor Green
}

Write-Host ""
Write-Host "Puedes hacer clic derecho sobre '$ShortcutName' en el Escritorio y elegir 'Anclar a la barra de tareas'." -ForegroundColor Cyan
