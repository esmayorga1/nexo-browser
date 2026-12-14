<#
.SYNOPSIS
Compila/instala Nexo.ChromeLauncher.exe y crea el acceso directo "Nexo Chrome" en Escritorio y Menú Inicio
con el icono oficial de Nexo. Al abrirlo, entra directo a tu perfil de Chrome y abre automáticamente la barra lateral Nexo.
#>
[CmdletBinding()]
param(
    [string]$ProfileDirectory = "Default",
    [string]$ShortcutName = "Nexo Chrome",
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = (Resolve-Path (Join-Path $scriptDir "..\..")).Path
$launcherProj = Join-Path $repoRoot "native\profile-manager\Nexo.ChromeLauncher\Nexo.ChromeLauncher.csproj"
$sourceIcon = Join-Path $repoRoot "resources\icon.ico"

if (-not (Test-Path $sourceIcon)) {
    throw "No se encontró el icono oficial de Nexo en: $sourceIcon"
}

$dataDir = Join-Path $env:LOCALAPPDATA "NexoProfileManager"
$binDir = Join-Path $dataDir "bin"
New-Item -ItemType Directory -Path $binDir -Force | Out-Null

$installedIcon = Join-Path $dataDir "nexo.ico"
Copy-Item -Path $sourceIcon -Destination $installedIcon -Force

$launcherInstalledExe = Join-Path $binDir "Nexo.ChromeLauncher.exe"

if (-not $SkipBuild -or -not (Test-Path $launcherInstalledExe)) {
    Write-Host "Compilando e instalando Nexo.ChromeLauncher.exe..." -ForegroundColor Cyan
    & dotnet publish $launcherProj -c Release -o $binDir -m:1 --nologo
    if ($LASTEXITCODE -ne 0) {
        throw "Error compilando Nexo.ChromeLauncher (código $LASTEXITCODE)."
    }
}

if (-not (Test-Path $launcherInstalledExe)) {
    throw "No se encontró $launcherInstalledExe después de compilar."
}

$desktopDir = [Environment]::GetFolderPath("Desktop")
$startMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$targets = @(
    (Join-Path $desktopDir "$ShortcutName.lnk"),
    (Join-Path $startMenuDir "$ShortcutName.lnk")
)

$shell = New-Object -ComObject WScript.Shell
foreach ($lnkPath in $targets) {
    $shortcut = $shell.CreateShortcut($lnkPath)
    $shortcut.TargetPath = $launcherInstalledExe
    $shortcut.Arguments = "--profile `"$ProfileDirectory`""
    $shortcut.WorkingDirectory = $binDir
    $shortcut.IconLocation = "$installedIcon,0"
    $shortcut.Description = "Abrir Google Chrome ($ProfileDirectory) con la barra lateral Nexo abierta automáticamente"
    $shortcut.Save()
    Write-Host "[OK] Acceso directo actualizado: $lnkPath" -ForegroundColor Green
}

Write-Host ""
Write-Host "Listo: al abrir '$ShortcutName', Chrome abrirá tu perfil '$ProfileDirectory' y mostrará la barra lateral Nexo automáticamente." -ForegroundColor Cyan
Write-Host "Si ya lo habías anclado a la barra de tareas, desánclalo y vuelve a anclarlo desde el Escritorio para tomar el nuevo lanzador." -ForegroundColor Yellow
