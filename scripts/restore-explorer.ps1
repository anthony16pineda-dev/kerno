<#
.SYNOPSIS
  Script independiente de rescate para restaurar explorer.exe y eliminar la tarea de arranque Shell de Kerno si fuera necesario.
#>

Write-Host "Restaurando escritorio de Windows (explorer.exe)..." -ForegroundColor Cyan
if (-not (Get-Process explorer -ErrorAction SilentlyContinue)) {
    Start-Process "$env:WINDIR\explorer.exe"
}

Write-Host "Comprobando tarea programada KernoStartupShell..." -ForegroundColor Cyan
schtasks /Delete /TN "KernoStartupShell" /F 2>$null | Out-Null

Write-Host "Listo. El escritorio normal de Windows 11 esta activo." -ForegroundColor Green
