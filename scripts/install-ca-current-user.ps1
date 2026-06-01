# scripts/install-ca-current-user.ps1
# -----------------------------------------------------------------------------
# Instala la CA local de desarrollo en el almacen del usuario actual.
#
# NO instala el certificado del servidor lan.crt. Lo correcto es instalar la CA
# sfu-dev-ca.crt como raiz de confianza para que Windows/Chrome/Edge confien en
# el certificado usado por Vite.
#
# Ejecutar desde PowerShell en la raiz del proyecto:
#   powershell -ExecutionPolicy Bypass -File scripts\install-ca-current-user.ps1
# -----------------------------------------------------------------------------

$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$CaPath = Join-Path $ProjectRoot "certs\sfu-dev-ca.crt"

if (-Not (Test-Path $CaPath)) {
  Write-Host "No existe $CaPath" -ForegroundColor Red
  Write-Host "Primero ejecuta: npm run cert" -ForegroundColor Yellow
  exit 1
}

Write-Host "Instalando CA local en Cert:\CurrentUser\Root ..." -ForegroundColor Cyan
Import-Certificate -FilePath $CaPath -CertStoreLocation Cert:\CurrentUser\Root | Out-Null
Write-Host "CA instalada correctamente. Cierra y vuelve a abrir Chrome/Edge." -ForegroundColor Green
