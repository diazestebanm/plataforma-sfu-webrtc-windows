# scripts/uninstall-ca-current-user.ps1
# -----------------------------------------------------------------------------
# Elimina la CA local de desarrollo del almacen del usuario actual.
# Usalo solo si ya no quieres confiar en los certificados de esta demo.
# -----------------------------------------------------------------------------

$ErrorActionPreference = "Stop"

$Store = New-Object System.Security.Cryptography.X509Certificates.X509Store("Root", "CurrentUser")
$Store.Open("ReadWrite")
$Certs = $Store.Certificates | Where-Object { $_.Subject -like "*SFU WebRTC Dev Root CA*" }

foreach ($Cert in $Certs) {
  Write-Host "Eliminando certificado: $($Cert.Subject)" -ForegroundColor Yellow
  $Store.Remove($Cert)
}

$Store.Close()
Write-Host "Proceso terminado." -ForegroundColor Green
