<#
.SYNOPSIS
  Compila Kerno y genera los instaladores nativos de Windows 11 (.exe NSIS y .msi).
.DESCRIPTION
  Requisitos en Windows 11:
  - Node.js 20+ (https://nodejs.org)
  - Rust + MSVC Build Tools (https://rustup.rs y Visual Studio Build Tools C++)
  - WebView2 Runtime (preinstalado en Windows 11)
#>

$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

Write-Host "==> Verificando herramientas..." -ForegroundColor Cyan
node -v
cargo -V

Write-Host "==> Instalando dependencias frontend..." -ForegroundColor Cyan
npm install

Write-Host "==> Verificando TypeScript..." -ForegroundColor Cyan
npm run typecheck

Write-Host "==> Compilando Kerno (Release + instaladores .exe / .msi)..." -ForegroundColor Cyan
npx tauri build --bundles nsis,msi

Write-Host ""
Write-Host "Compilacion completada. Instaladores generados en:" -ForegroundColor Green
Get-ChildItem "src-tauri\target\release\bundle\nsis\*.exe", "src-tauri\target\release\bundle\msi\*.msi" -ErrorAction SilentlyContinue |
  ForEach-Object { Write-Host "  - $($_.FullName)" -ForegroundColor White }
