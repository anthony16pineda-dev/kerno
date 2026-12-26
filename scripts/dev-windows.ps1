<#
.SYNOPSIS
  Ejecuta Kerno en modo desarrollo con recarga en caliente en Windows 11.
#>

$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

if (-not (Test-Path "node_modules")) {
    npm install
}

npx tauri dev
