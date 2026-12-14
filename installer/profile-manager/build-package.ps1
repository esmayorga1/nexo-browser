<#
.SYNOPSIS
Compila y empaqueta los binarios Release de Profile Manager Host para el instalador Windows.
#>
[CmdletBinding()]
param(
    [string]$Configuration = "Release",
    [switch]$SelfContained
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Resolve-Path (Join-Path $scriptDir "..\..")
$nativeRoot = Join-Path $repoRoot "native\profile-manager"
$outDir = Join-Path $scriptDir "dist"

if (Test-Path $outDir) {
    Remove-Item $outDir -Recurse -Force
}
New-Item -ItemType Directory -Path $outDir -Force | Out-Null

$projects = @(
    @{ Name = "Bridge"; Path = Join-Path $nativeRoot "Nexo.ProfileHost.Bridge\Nexo.ProfileHost.Bridge.csproj" },
    @{ Name = "Coordinator"; Path = Join-Path $nativeRoot "Nexo.ProfileHost.Coordinator\Nexo.ProfileHost.Coordinator.csproj" },
    @{ Name = "ChromeLauncher"; Path = Join-Path $nativeRoot "Nexo.ChromeLauncher\Nexo.ChromeLauncher.csproj" }
)

Write-Host "Compilando Profile Manager Host ($Configuration)..." -ForegroundColor Cyan

foreach ($proj in $projects) {
    $publishArgs = @(
        "publish", $proj.Path,
        "-c", $Configuration,
        "-o", $outDir,
        "-m:1",
        "--nologo"
    )
    if ($SelfContained) {
        $publishArgs += @("-r", "win-x64", "--self-contained", "true")
    }

    & dotnet @publishArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Error compilando $($proj.Name) (codigo $LASTEXITCODE)."
    }
}

Write-Host "Binarios empaquetados correctamente en: $outDir" -ForegroundColor Green
Get-ChildItem $outDir -Filter "Nexo.ProfileHost*.exe" | ForEach-Object {
    Write-Host "  - $($_.Name) ($([Math]::Round($_.Length / 1KB, 1)) KB)"
}
