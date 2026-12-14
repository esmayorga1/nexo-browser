<#
.SYNOPSIS
Sincroniza las ramas locales 'main' y 'dev' con GitHub (origin) y deja el repositorio en 'dev'.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = (Resolve-Path (Join-Path $scriptDir "..\..")).Path

function Invoke-Git([string[]]$GitArgs) {
    & git -C $repoRoot @GitArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Error ejecutando: git $($GitArgs -join ' ')"
    }
}

$dirty = & git -C $repoRoot status --porcelain
if (-not [string]::IsNullOrWhiteSpace(($dirty -join ""))) {
    throw "Hay cambios sin guardar (commit). Guarda o descarta tus cambios antes de sincronizar las ramas."
}

Write-Host "1/4 Descargando referencias actualizadas de GitHub (origin)..." -ForegroundColor Cyan
Invoke-Git @("fetch", "--prune", "origin")

Write-Host "2/4 Actualizando rama estable 'main'..." -ForegroundColor Cyan
Invoke-Git @("checkout", "main")
Invoke-Git @("pull", "--ff-only", "origin", "main")

Write-Host "3/4 Actualizando rama de desarrollo 'dev'..." -ForegroundColor Cyan
Invoke-Git @("checkout", "dev")
Invoke-Git @("pull", "--ff-only", "origin", "dev")

Write-Host "4/4 Verificando que 'dev' incluya todos los cambios de 'main'..." -ForegroundColor Cyan
Invoke-Git @("merge", "--no-edit", "main")
Invoke-Git @("push", "origin", "dev")

Write-Host ""
Write-Host "Sincronización completada. Estás listo para desarrollar en la rama 'dev'." -ForegroundColor Green
