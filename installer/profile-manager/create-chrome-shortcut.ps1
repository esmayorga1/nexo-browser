<#
.SYNOPSIS
Compila/instala Nexo.ChromeLauncher.exe, crea el acceso directo "Nexo Chrome" en Escritorio y Menú Inicio
con el icono oficial de Nexo y configura el menú contextual / Jump List "Nuevo Nexo".
- Clic normal en "Nexo Chrome": si tu perfil ya está abierto, trae al frente la ventana activa sin abrir ventanas nuevas;
  si está cerrado, abre Chrome en tu perfil y despliega la barra lateral Nexo automáticamente.
- Clic derecho -> "Nuevo Nexo": abre explícitamente una nueva ventana independiente de Nexo Chrome.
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

# 1. Crear accesos directos (.lnk con AppUserModelID) y registrar Jump List ("Nuevo Nexo" en clic derecho de barra de tareas)
Write-Host "Creando accesos directos y registrando Jump List 'Nuevo Nexo'..." -ForegroundColor Cyan
$setupProc = Start-Process -FilePath $launcherInstalledExe `
    -ArgumentList @("--setup-shortcut", "--profile", "`"$ProfileDirectory`"", "--name", "`"$ShortcutName`"", "--icon", "`"$installedIcon`"") `
    -Wait -PassThru -NoNewWindow
if ($setupProc.ExitCode -ne 0) {
    throw "Error configurando el acceso directo y la Jump List (código $($setupProc.ExitCode))."
}

# 2. Registrar acción de clic derecho "Nuevo Nexo" en el Explorador EXCLUSIVAMENTE para el archivo "<ShortcutName>.lnk"
$shellKey = "HKCU:\Software\Classes\lnkfile\shell\NexoNewWindow"
$cmdKey = Join-Path $shellKey "command"
New-Item -Path $cmdKey -Force | Out-Null
Set-ItemProperty -Path $shellKey -Name "(Default)" -Value "Nuevo Nexo"
Set-ItemProperty -Path $shellKey -Name "Icon" -Value $installedIcon
Set-ItemProperty -Path $shellKey -Name "AppliesTo" -Value "System.FileName:=`"$ShortcutName.lnk`""
Set-ItemProperty -Path $cmdKey -Name "(Default)" -Value "`"$launcherInstalledExe`" --profile `"$ProfileDirectory`" --new-window"

$desktopLnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "$ShortcutName.lnk"
$startMenuLnk = Join-Path (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs") "$ShortcutName.lnk"

Write-Host "[OK] Acceso directo actualizado: $desktopLnk" -ForegroundColor Green
Write-Host "[OK] Acceso directo actualizado: $startMenuLnk" -ForegroundColor Green
Write-Host "[OK] Opción 'Nuevo Nexo' registrada en Jump List (barra de tareas) y menú contextual del acceso directo." -ForegroundColor Green
Write-Host ""
Write-Host "Listo:" -ForegroundColor Cyan
Write-Host "  - Clic normal en '$ShortcutName': si ya está abierto, enfoca tu ventana activa sin duplicarla; si está cerrado, abre Chrome y la barra Nexo." -ForegroundColor Gray
Write-Host "  - Clic derecho -> 'Nuevo Nexo': abre una ventana nueva adicional del mismo perfil." -ForegroundColor Gray
Write-Host "Si ya habías anclado '$ShortcutName' a la barra de tareas, desánclalo y vuelve a anclarlo desde el Escritorio para activar la Jump List." -ForegroundColor Yellow
