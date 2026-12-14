<#
.SYNOPSIS
Promueve cambios verificados desde la rama 'dev' hacia la rama estable 'main'.
Ejecuta todas las verificaciones antes de fusionar, publica en GitHub y vuelve automáticamente a 'dev'.
#>
[CmdletBinding()]
param(
    [switch]$SkipChecks,
    [string]$ReleaseMessage = "release: promover cambios verificados desde dev a main"
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = (Resolve-Path (Join-Path $scriptDir "..\..")).Path

function Invoke-Git([string[]]$GitArgs) {
    & git -C $repoRoot @GitArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Error ejecutando: git $($GitArgs -join ' ')"
    }
}

$currentBranch = (& git -C $repoRoot rev-parse --abbrev-ref HEAD).Trim()
if ($currentBranch -ne "dev") {
    throw "Debes ejecutar la promoción desde la rama 'dev' (rama actual: '$currentBranch'). Ejecuta 'git checkout dev' primero."
}

$dirty = & git -C $repoRoot status --porcelain
if (-not [string]::IsNullOrWhiteSpace(($dirty -join ""))) {
    throw "Hay cambios sin guardar en 'dev'. Haz commit antes de promover a 'main'."
}

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  NEXO — Promoción segura de 'dev' hacia 'main' (estable)" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

if (-not $SkipChecks) {
    Write-Host "1/5 Ejecutando verificaciones obligatorias en 'dev'..." -ForegroundColor Cyan
    Push-Location $repoRoot
    try {
        & npm run typecheck
        if ($LASTEXITCODE -ne 0) { throw "Falló npm run typecheck." }

        & npm run ext:typecheck
        if ($LASTEXITCODE -ne 0) { throw "Falló npm run ext:typecheck." }

        & npm run ext:build
        if ($LASTEXITCODE -ne 0) { throw "Falló npm run ext:build." }

        & npm test
        if ($LASTEXITCODE -ne 0) { throw "Fallaron las pruebas unitarias Vitest." }

        & npm run profile-host:test
        if ($LASTEXITCODE -ne 0) { throw "Fallaron las pruebas .NET del Profile Manager Host." }
    }
    finally {
        Pop-Location
    }
    Write-Host "  [OK] Todas las verificaciones pasaron correctamente." -ForegroundColor Green
} else {
    Write-Warning "Se omitieron las verificaciones automáticas (-SkipChecks)."
}

Write-Host "2/5 Sincronizando con GitHub (origin)..." -ForegroundColor Cyan
Invoke-Git @("fetch", "--prune", "origin")
Invoke-Git @("push", "-u", "origin", "dev")

Write-Host "3/5 Fusionando 'dev' en 'main' (versión estable)..." -ForegroundColor Cyan
Invoke-Git @("checkout", "main")
Invoke-Git @("pull", "--ff-only", "origin", "main")
Invoke-Git @("merge", "--no-ff", "dev", "-m", $ReleaseMessage)

Write-Host "4/5 Publicando rama estable 'main' en GitHub..." -ForegroundColor Cyan
Invoke-Git @("push", "origin", "main")

Write-Host "5/5 Regresando a la rama de desarrollo 'dev' y sincronizando..." -ForegroundColor Cyan
Invoke-Git @("checkout", "dev")
Invoke-Git @("merge", "--ff-only", "main")
Invoke-Git @("push", "origin", "dev")

Write-Host ""
Write-Host "Promoción completada con éxito: 'main' actualizada en GitHub y entorno de vuelta en 'dev'." -ForegroundColor Green
