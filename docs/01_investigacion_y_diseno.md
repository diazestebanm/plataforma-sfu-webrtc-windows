# Investigacion tecnica y decisiones de diseño

## 1. Por que WebRTC

WebRTC permite enviar audio, video y datos en tiempo real desde navegadores. En este proyecto se usa para capturar camara, microfono y pantalla, y para transportar esos flujos hacia un servidor SFU.

## 2. Por que mediasoup

mediasoup es una libreria SFU de bajo nivel. No impone señalizacion; por eso este proyecto usa Socket.IO para crear salas, transports, producers y consumers.

## 3. Por que Socket.IO

Socket.IO se usa para señalizacion y chat. No transporta el audio/video principal; eso lo hace WebRTC. Socket.IO solo coordina la sesion.

## 4. Por que HTTPS en LAN

Los navegadores modernos protegen camara, microfono y pantalla. Fuera de localhost, la pagina debe abrirse con HTTPS para ser considerada contexto seguro.

## 5. Pantalla con audio

La funcion `getDisplayMedia()` puede entregar video de pantalla y, si el navegador lo permite, una pista de audio. En este proyecto se publican como producers separados:

- `screen-video`: video de pantalla.
- `screen-audio`: audio de pantalla/sistema/pestaña.

Esto es mas limpio que mezclarlo con el microfono, porque cada flujo se controla y depura por separado.

## 6. Limitaciones honestas

- El audio de pantalla depende de Chrome/Edge, Windows y la superficie compartida.
- En algunos casos el navegador solo entrega audio de una pestaña.
- Para internet real harian falta TURN/coturn, dominio, HTTPS publico y autenticacion.
- Para produccion no debe usarse CORS abierto ni certificados generados localmente.

## 7. Fuentes recomendadas

- W3C WebRTC Specification: https://www.w3.org/TR/webrtc/
- W3C WebRTC Stats: https://www.w3.org/TR/webrtc-stats/
- MDN getDisplayMedia: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia
- MDN Screen Capture API: https://developer.mozilla.org/en-US/docs/Web/API/Screen_Capture_API
- mediasoup documentation: https://mediasoup.org/documentation/v3/
- mediasoup installation: https://mediasoup.org/documentation/v3/mediasoup/installation/
- mediasoup-client API: https://mediasoup.org/documentation/v3/mediasoup-client/api/
- Vite server options: https://vite.dev/config/server-options
