# Windows bootstrap. Usage: powershell -ExecutionPolicy Bypass -File scriptsootstrap.ps1
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
if (Get-Command corepack -ErrorAction SilentlyContinue) { corepack enable }
node scripts/bootstrap.mjs @args
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
