// server/config.js
// -----------------------------------------------------------------------------
// Archivo central de configuracion del servidor.
// La idea de separar esta configuracion es que puedas cambiar puertos, IPs,
// codecs o reglas CORS sin tocar la logica principal del servidor.
// -----------------------------------------------------------------------------

import os from 'node:os';

/**
 * Devuelve una lista de direcciones IPv4 privadas utiles para LAN.
 *
 * En Windows normalmente pueden aparecer varias interfaces:
 * - WiFi o Ethernet real: esta es la que nos interesa para los dos PCs.
 * - VirtualBox, VMware, Hyper-V, WSL, VPN: pueden aparecer, pero no siempre sirven.
 *
 * Por eso esta funcion no intenta ser perfecta; solo ayuda a elegir una IP por
 * defecto. Si se equivoca, se puede forzar con la variable ANNOUNCED_IP.
 */
export function getPrivateIpv4Candidates() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family !== 'IPv4') continue;
      if (entry.internal) continue;

      candidates.push({
        name,
        address: entry.address
      });
    }
  }

  return candidates;
}

/**
 * Escoge una IP LAN probable.
 *
 * Preferimos redes tipicas de casa/laboratorio: 192.168.x.x, 10.x.x.x,
 * 172.16-31.x.x. Si no hay ninguna, se usa 127.0.0.1 para que al menos
 * funcione localmente en el mismo PC.
 */
export function guessLanIp() {
  const candidates = getPrivateIpv4Candidates();
  const preferred = candidates.find(({ address }) =>
    address.startsWith('192.168.') ||
    address.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(address)
  );

  return preferred?.address || candidates[0]?.address || '127.0.0.1';
}

/**
 * Configuracion exportada.
 *
 * Notas clave para sustentar:
 * - HTTP_PORT: puerto del servidor Node/Socket.IO.
 * - announcedIp: IP que mediasoup anuncia a los navegadores para el trafico RTP.
 *   En dos PCs debe ser la IP LAN real del PC servidor, no localhost.
 * - RTC_MIN_PORT / RTC_MAX_PORT: rango usado por mediasoup para audio/video.
 */
export const config = {
  httpPort: Number(process.env.HTTP_PORT || 3000),

  // Si ANNOUNCED_IP esta definida, se respeta. Si no, se intenta detectar.
  announcedIp: process.env.ANNOUNCED_IP || guessLanIp(),

  // Rango de puertos RTC. Es amplio para evitar choques, pero se puede reducir.
  rtcMinPort: Number(process.env.RTC_MIN_PORT || 40000),
  rtcMaxPort: Number(process.env.RTC_MAX_PORT || 49999),

  // Para la demo academica se permite cualquier origen.
  // En produccion real se debe limitar al dominio de la aplicacion.
  corsOrigin: process.env.CORS_ORIGIN || '*',

  // Codecs soportados por la sala.
  // Opus es el codec comun de audio en WebRTC.
  // VP8 se usa como codec principal de video por compatibilidad amplia.
  // H264 queda como alternativa para navegadores/casos donde se negocie mejor.
  mediaCodecs: [
    {
      kind: 'audio',
      mimeType: 'audio/opus',
      clockRate: 48000,
      channels: 2
    },
    {
      kind: 'video',
      mimeType: 'video/VP8',
      clockRate: 90000,
      parameters: {
        'x-google-start-bitrate': 1000
      }
    },
    {
      kind: 'video',
      mimeType: 'video/H264',
      clockRate: 90000,
      parameters: {
        'level-asymmetry-allowed': 1,
        'packetization-mode': 1,
        'profile-level-id': '42e01f'
      }
    }
  ]
};
