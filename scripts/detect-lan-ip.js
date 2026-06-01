// scripts/detect-lan-ip.js
// -----------------------------------------------------------------------------
// Muestra las IPs IPv4 disponibles en Windows.
//
// Uso:
//   npm run ip
//
// Sirve para identificar la IP que deben abrir los otros PCs:
//   https://IP_DEL_PC_SERVIDOR:5173/?roomId=demo
// -----------------------------------------------------------------------------

import os from 'node:os';

const interfaces = os.networkInterfaces();
const rows = [];

for (const [name, entries] of Object.entries(interfaces)) {
  for (const entry of entries ?? []) {
    if (entry.family !== 'IPv4') continue;
    if (entry.internal) continue;

    rows.push({
      interfaz: name,
      ip: entry.address,
      mac: entry.mac
    });
  }
}

console.log('\nIPs IPv4 detectadas en este PC:\n');

if (!rows.length) {
  console.log('No se detectaron IPs LAN. Revisa que estes conectado a WiFi/Ethernet.');
  process.exit(0);
}

for (const row of rows) {
  console.log(`- ${row.ip}  (${row.interfaz})`);
}

console.log('\nUsa la IP de tu WiFi/Ethernet real, no la de VPN/VirtualBox/WSL si aparece.');
console.log('URL esperada para los dos PCs: https://IP_ELEGIDA:5173/?roomId=demo\n');
