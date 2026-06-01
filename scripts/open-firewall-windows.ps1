# scripts/open-firewall-windows.ps1
# -----------------------------------------------------------------------------
# Abre reglas de firewall para pruebas LAN en Windows.
#
# Ejecutar PowerShell COMO ADMINISTRADOR desde la raiz del proyecto:
#   powershell -ExecutionPolicy Bypass -File scripts\open-firewall-windows.ps1
#
# Si Windows Defender ya te pregunto y diste "Permitir acceso", puede que no sea
# necesario ejecutar este script. Se incluye para laboratorios donde el PC 2 no
# logra conectarse al PC servidor.
# -----------------------------------------------------------------------------

$ErrorActionPreference = "Stop"

Write-Host "Creando reglas de firewall para la demo WebRTC SFU..." -ForegroundColor Cyan

# Frontend Vite HTTPS
New-NetFirewallRule -DisplayName "SFU Demo Vite HTTPS 5173" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 5173 -ErrorAction SilentlyContinue | Out-Null

# Backend Node/Socket.IO, util si se prueba directo sin proxy
New-NetFirewallRule -DisplayName "SFU Demo Backend 3000" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3000 -ErrorAction SilentlyContinue | Out-Null

# Rango de puertos WebRTC/mediasoup. UDP es el mas importante; TCP queda como respaldo.
New-NetFirewallRule -DisplayName "SFU Demo RTC UDP 40000-49999" -Direction Inbound -Action Allow -Protocol UDP -LocalPort 40000-49999 -ErrorAction SilentlyContinue | Out-Null
New-NetFirewallRule -DisplayName "SFU Demo RTC TCP 40000-49999" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 40000-49999 -ErrorAction SilentlyContinue | Out-Null

Write-Host "Reglas creadas. Si aun falla, verifica que ambos PCs esten en la misma red y sin aislamiento WiFi." -ForegroundColor Green
