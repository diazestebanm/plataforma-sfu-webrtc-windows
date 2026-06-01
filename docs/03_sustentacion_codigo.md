# Guia breve para sustentar el codigo

## Idea principal

El proyecto implementa una plataforma multimedia en tiempo real usando una arquitectura SFU. Los usuarios no se conectan directamente entre todos, sino que publican sus flujos hacia mediasoup y reciben flujos de otros usuarios mediante consumers.

## Flujo tecnico

```text
Cliente A
  camara/microfono/pantalla
        ↓ producer
Servidor mediasoup SFU
        ↓ consumer
Cliente B
```

## Archivos importantes

### server/config.js

Define IP anunciada, puertos RTC y codecs. La parte mas critica es `announcedIp`, porque en LAN debe ser una IP alcanzable desde el PC 2.

### server/index.js

Implementa salas, peers, transports, producers, consumers y chat. Socket.IO se usa para señalizacion; mediasoup maneja los medios.

### src/main.js

Implementa la logica del navegador: captura camara, microfono y pantalla; crea producers; consume producers remotos; pinta la interfaz.

### vite.config.js

Sirve el frontend en HTTPS y en `0.0.0.0` para que otros equipos de la LAN puedan acceder.

## Como explicar compartir pantalla con audio

La pantalla se captura con `navigator.mediaDevices.getDisplayMedia()`. Ese metodo puede devolver una pista de video y, si el navegador lo permite, una pista de audio. El proyecto no mezcla esos flujos: publica el video como `screen-video` y el audio como `screen-audio`. Esto facilita depuracion y control.

## Frase corta de defensa

La plataforma separa señalizacion y medios: Socket.IO coordina la sala, pero WebRTC transporta audio/video. mediasoup actua como SFU, recibiendo producers y creando consumers para reenviar selectivamente los flujos. La pantalla con audio se implementa como dos producers separados para mantener control y trazabilidad.
