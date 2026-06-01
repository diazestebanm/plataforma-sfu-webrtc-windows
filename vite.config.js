// vite.config.js
// -----------------------------------------------------------------------------
// Configuracion del servidor de desarrollo de Vite.
//
// En esta actividad usamos Vite como servidor HTTPS del frontend. Esto es clave
// porque navegadores modernos solo permiten camara, microfono y compartir pantalla
// en contextos seguros: localhost o HTTPS.
//
// En LAN NO conviene depender de localhost, porque el PC 2 debe abrir la pagina
// usando la IP del PC 1. Por eso Vite escucha en 0.0.0.0.
// -----------------------------------------------------------------------------

import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();

// Activamos HTTPS solo cuando se ejecuta npm run client:https.
// El script usa cross-env para que funcione igual en Windows PowerShell/CMD.
const useHttps = process.env.VITE_HTTPS === '1';

// Certificado local generado por scripts/generate-cert.js.
const keyPath = process.env.VITE_HTTPS_KEY || path.join(projectRoot, 'certs', 'lan.key');
const certPath = process.env.VITE_HTTPS_CERT || path.join(projectRoot, 'certs', 'lan.crt');

const httpsConfig = useHttps
  ? {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath)
    }
  : undefined;

export default defineConfig({
  server: {
    // 0.0.0.0 permite conexiones desde otros equipos de la misma red LAN.
    host: '0.0.0.0',
    port: Number(process.env.VITE_PORT || 5173),
    strictPort: true,

    // En HTTPS Vite omite parte de la validacion de allowedHosts, pero lo dejamos
    // en true para facilitar pruebas con IPs LAN distintas.
    allowedHosts: true,

    // HTTPS es necesario para getUserMedia/getDisplayMedia fuera de localhost.
    https: httpsConfig,

    // El cliente usa /socket.io en el mismo origen HTTPS.
    // Vite reenvia esa señalizacion al servidor Node interno en HTTP:3000.
    proxy: {
      '/socket.io': {
        target: `http://127.0.0.1:${process.env.HTTP_PORT || 3000}`,
        ws: true
      }
    }
  }
});
