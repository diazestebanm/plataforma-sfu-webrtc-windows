// server/index.js
// -----------------------------------------------------------------------------
// Servidor principal de la plataforma.
//
// Este archivo cumple dos funciones:
// 1. Señalizacion: usa Socket.IO para que los navegadores negocien transportes,
//    productores y consumidores. mediasoup NO trae un protocolo de señalizacion
//    propio; la aplicacion debe implementarlo.
// 2. SFU: usa mediasoup para recibir flujos WebRTC y reenviarlos selectivamente.
//
// En esta demo cada usuario puede publicar:
// - audio de microfono
// - video de camara
// - video de pantalla
// - audio de pantalla/sistema/pestaña, si el navegador lo entrega
// -----------------------------------------------------------------------------

import express from 'express';
import http from 'node:http';
import { Server } from 'socket.io';
import mediasoup from 'mediasoup';
import { config } from './config.js';

// Express se usa como servidor HTTP base.
// En este proyecto el frontend lo sirve Vite, pero dejamos /health para pruebas.
const app = express();
const httpServer = http.createServer(app);

// Socket.IO maneja la señalizacion entre navegador y servidor.
// En desarrollo/LAN permitimos CORS abierto. En produccion se debe restringir.
const io = new Server(httpServer, {
  cors: {
    origin: config.corsOrigin
  }
});

// Endpoint simple para comprobar que el servidor esta vivo.
app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'plataforma-sfu-webrtc-windows-final',
    mode: 'windows-lan-screen-audio',
    announcedIp: config.announcedIp,
    rtcPorts: `${config.rtcMinPort}-${config.rtcMaxPort}`
  });
});

// mediasoup usa un worker nativo para procesar RTP/RTCP.
let worker;

// Mapa global de salas. La llave es el roomId limpio.
// room = { id, router, peers, createdAt }
const rooms = new Map();

/**
 * Devuelve solo los parametros que necesita el navegador para crear su transport.
 *
 * Nunca se envia el objeto transport completo, porque contiene metodos y estado
 * interno del servidor. El cliente solo necesita ICE, DTLS y SCTP.
 */
function publicTransportOptions(transport) {
  return {
    id: transport.id,
    iceParameters: transport.iceParameters,
    iceCandidates: transport.iceCandidates,
    dtlsParameters: transport.dtlsParameters,
    sctpParameters: transport.sctpParameters
  };
}

/**
 * Limpia el roomId para evitar valores raros en el servidor.
 *
 * Se aceptan letras, numeros, guion y guion bajo. Esto evita nombres excesivos,
 * espacios, caracteres especiales y posibles problemas de identificacion.
 */
function cleanRoomId(rawRoomId) {
  const value = String(rawRoomId || 'demo').trim().toLowerCase();
  return value.replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'demo';
}

/**
 * Limpia el nombre visible del usuario.
 * Si el usuario no escribe nombre, se genera uno corto con el socket.id.
 */
function cleanDisplayName(rawName, socketId) {
  const value = String(rawName || '').trim().slice(0, 40);
  return value || `Usuario-${socketId.slice(0, 4)}`;
}

/**
 * Limpia texto de chat.
 * Es una validacion basica para la demo: elimina espacios excesivos y limita tamaño.
 */
function cleanChatText(rawText) {
  return String(rawText || '').trim().replace(/\s+/g, ' ').slice(0, 240);
}

/**
 * Crea el worker de mediasoup.
 *
 * Si el worker muere, el estado de WebRTC queda inconsistente. Por eso cerramos
 * el proceso para que el estudiante vea el error y vuelva a levantar el servidor.
 */
async function createWorker() {
  worker = await mediasoup.createWorker({
    rtcMinPort: config.rtcMinPort,
    rtcMaxPort: config.rtcMaxPort,
    logLevel: 'warn'
  });

  worker.on('died', () => {
    console.error('El worker de mediasoup murio. Cerrando proceso para evitar estado inconsistente.');
    setTimeout(() => process.exit(1), 1500);
  });

  console.log('mediasoup worker creado correctamente');
}

/**
 * Obtiene una sala existente o crea una nueva.
 *
 * En mediasoup cada sala tiene un Router. El Router conoce los codecs disponibles
 * y permite crear transports, producers y consumers dentro de esa sala.
 */
async function getOrCreateRoom(roomId) {
  if (rooms.has(roomId)) return rooms.get(roomId);

  const router = await worker.createRouter({ mediaCodecs: config.mediaCodecs });
  const room = {
    id: roomId,
    router,
    peers: new Map(),
    createdAt: Date.now()
  };

  rooms.set(roomId, room);
  console.log(`Sala creada: ${roomId}`);
  return room;
}

/**
 * Crea un transporte WebRTC en el servidor.
 *
 * Punto clave para LAN:
 * - ip: 0.0.0.0 permite escuchar en todas las interfaces del PC servidor.
 * - announcedAddress debe ser la IP LAN real que los otros PCs pueden alcanzar.
 *   Si se anuncia 127.0.0.1, el PC remoto intentara conectarse a si mismo y fallara.
 */
async function createWebRtcTransport(router) {
  const announcedAddress = config.announcedIp;

  const transport = await router.createWebRtcTransport({
    listenInfos: [
      {
        protocol: 'udp',
        ip: '0.0.0.0',
        announcedAddress,
        portRange: { min: config.rtcMinPort, max: config.rtcMaxPort }
      },
      {
        protocol: 'tcp',
        ip: '0.0.0.0',
        announcedAddress,
        portRange: { min: config.rtcMinPort, max: config.rtcMaxPort }
      }
    ],
    enableUdp: true,
    enableTcp: true,
    preferUdp: true,
    initialAvailableOutgoingBitrate: 1500000
  });

  // Si DTLS se cierra, cerramos el transporte para liberar recursos.
  transport.on('dtlsstatechange', (state) => {
    if (state === 'closed') transport.close();
  });

  return transport;
}

/**
 * Obtiene la sala y el peer asociados al socket actual.
 * Centralizar esto evita repetir validaciones en cada evento.
 */
function getPeer(socket) {
  if (!socket.data.roomId) throw new Error('El usuario no ha entrado a una sala');

  const room = rooms.get(socket.data.roomId);
  if (!room) throw new Error('Sala no encontrada');

  const peer = room.peers.get(socket.id);
  if (!peer) throw new Error('Peer no encontrado');

  return { room, peer };
}

/**
 * Convierte un producer de mediasoup en un objeto seguro para enviar al cliente.
 */
function serializeProducer(producer) {
  return {
    producerId: producer.id,
    kind: producer.kind,
    paused: producer.paused,
    appData: producer.appData ?? {}
  };
}

/**
 * Lista los producers remotos que un usuario nuevo debe consumir al entrar.
 */
function listRemoteProducers(room, socketId) {
  const producers = [];

  for (const [peerId, peer] of room.peers) {
    if (peerId === socketId) continue;

    for (const producer of peer.producers.values()) {
      producers.push({
        ...serializeProducer(producer),
        peerId
      });
    }
  }

  return producers;
}

/**
 * Construye la lista de participantes para mostrarla en la interfaz.
 */
function getParticipants(room) {
  return [...room.peers.values()].map((peer) => ({
    peerId: peer.id,
    displayName: peer.displayName,
    producers: [...peer.producers.values()].map(serializeProducer),
    producerCount: peer.producers.size,
    consumerCount: peer.consumers.size
  }));
}

/**
 * Envia a todos los usuarios de la sala el estado actualizado de participantes.
 */
function emitParticipantList(room) {
  io.to(room.id).emit('participantList', {
    roomId: room.id,
    participants: getParticipants(room)
  });
}

/**
 * Saca un socket de la sala, cerrando producers, consumers y transports.
 *
 * Esto es importante: WebRTC consume recursos. Si no se cierran, quedan objetos
 * vivos en memoria y el servidor puede volverse inestable con muchas pruebas.
 */
function leaveRoom(socket) {
  const roomId = socket.data.roomId;
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) return;

  const peer = room.peers.get(socket.id);
  if (!peer) return;

  // Avisamos a los demas que estos flujos ya no existen.
  for (const producer of peer.producers.values()) {
    socket.to(roomId).emit('producerClosed', { producerId: producer.id });
    producer.close();
  }

  // Cerramos recursos del usuario que sale.
  for (const consumer of peer.consumers.values()) consumer.close();
  for (const transport of peer.transports.values()) transport.close();

  const displayName = peer.displayName;
  room.peers.delete(socket.id);
  socket.leave(roomId);
  socket.data.roomId = undefined;

  socket.to(roomId).emit('peerLeft', { peerId: socket.id, displayName });

  // Si la sala queda vacia, se destruye el router para liberar recursos.
  if (room.peers.size === 0) {
    room.router.close();
    rooms.delete(roomId);
    console.log(`Sala eliminada: ${roomId}`);
  } else {
    emitParticipantList(room);
  }
}

/**
 * Respuesta estandar para callbacks Socket.IO exitosos.
 */
function ackOk(callback, payload = {}) {
  if (typeof callback === 'function') callback({ ok: true, ...payload });
}

/**
 * Respuesta estandar para errores de callbacks Socket.IO.
 */
function ackError(callback, error) {
  console.error(error);
  if (typeof callback === 'function') {
    callback({ ok: false, error: error?.message || String(error) });
  }
}

// -----------------------------------------------------------------------------
// Eventos Socket.IO
// -----------------------------------------------------------------------------

io.on('connection', (socket) => {
  console.log(`Cliente conectado: ${socket.id}`);

  /**
   * joinRoom
   * El cliente pide entrar a una sala. El servidor responde con:
   * - rtpCapabilities del router, necesarias para inicializar mediasoup-client.
   * - existingProducers, para consumir flujos que ya estaban publicados.
   * - participants, para pintar la lista de usuarios.
   */
  socket.on('joinRoom', async ({ roomId, displayName } = {}, callback) => {
    try {
      const id = cleanRoomId(roomId);
      const name = cleanDisplayName(displayName, socket.id);
      const room = await getOrCreateRoom(id);

      if (socket.data.roomId && socket.data.roomId !== id) leaveRoom(socket);

      socket.data.roomId = id;
      socket.join(id);

      room.peers.set(socket.id, {
        id: socket.id,
        displayName: name,
        transports: new Map(),
        producers: new Map(),
        consumers: new Map(),
        joinedAt: Date.now()
      });

      ackOk(callback, {
        roomId: id,
        peerId: socket.id,
        rtpCapabilities: room.router.rtpCapabilities,
        existingProducers: listRemoteProducers(room, socket.id),
        participants: getParticipants(room)
      });

      socket.to(id).emit('peerJoined', { peerId: socket.id, displayName: name });
      emitParticipantList(room);
      console.log(`${name} entro a la sala ${id}`);
    } catch (error) {
      ackError(callback, error);
    }
  });

  /**
   * createWebRtcTransport
   * Crea un transporte de envio o recepcion. El servidor no necesita saber aun
   * la direccion; el cliente decide si lo usara para producir o consumir.
   */
  socket.on('createWebRtcTransport', async (_data, callback) => {
    try {
      const { room, peer } = getPeer(socket);
      const transport = await createWebRtcTransport(room.router);
      peer.transports.set(transport.id, transport);
      ackOk(callback, { transport: publicTransportOptions(transport) });
    } catch (error) {
      ackError(callback, error);
    }
  });

  /**
   * connectTransport
   * Completa la negociacion DTLS del transporte. Esto conecta el objeto del
   * navegador con el objeto del servidor.
   */
  socket.on('connectTransport', async ({ transportId, dtlsParameters } = {}, callback) => {
    try {
      const { peer } = getPeer(socket);
      const transport = peer.transports.get(transportId);
      if (!transport) throw new Error('Transport no encontrado');

      await transport.connect({ dtlsParameters });
      ackOk(callback);
    } catch (error) {
      ackError(callback, error);
    }
  });

  /**
   * produce
   * El cliente envia un track local al servidor. Puede ser microfono, camara,
   * pantalla o audio de pantalla. La diferencia se guarda en appData.source.
   */
  socket.on('produce', async ({ transportId, kind, rtpParameters, appData } = {}, callback) => {
    try {
      const { room, peer } = getPeer(socket);
      const transport = peer.transports.get(transportId);
      if (!transport) throw new Error('Transport de envio no encontrado');

      const producer = await transport.produce({
        kind,
        rtpParameters,
        appData: {
          ...(appData ?? {}),
          peerId: socket.id,
          displayName: peer.displayName
        }
      });

      peer.producers.set(producer.id, producer);

      producer.on('transportclose', () => {
        peer.producers.delete(producer.id);
      });

      // Avisamos a los demas usuarios de la sala que hay un nuevo flujo.
      socket.to(room.id).emit('newProducer', {
        producerId: producer.id,
        peerId: socket.id,
        kind: producer.kind,
        appData: producer.appData ?? {},
        paused: producer.paused
      });

      emitParticipantList(room);
      ackOk(callback, { id: producer.id });
    } catch (error) {
      ackError(callback, error);
    }
  });

  /**
   * consume
   * El cliente pide consumir un producer remoto. El servidor valida si el
   * navegador tiene capacidades RTP compatibles antes de crear el consumer.
   */
  socket.on('consume', async ({ transportId, producerId, rtpCapabilities } = {}, callback) => {
    try {
      const { room, peer } = getPeer(socket);
      const transport = peer.transports.get(transportId);
      if (!transport) throw new Error('Transport de recepcion no encontrado');

      if (!room.router.canConsume({ producerId, rtpCapabilities })) {
        throw new Error('El navegador no puede consumir este producer');
      }

      const consumer = await transport.consume({
        producerId,
        rtpCapabilities,
        paused: true
      });

      peer.consumers.set(consumer.id, consumer);

      consumer.on('transportclose', () => peer.consumers.delete(consumer.id));
      consumer.on('producerclose', () => {
        peer.consumers.delete(consumer.id);
        socket.emit('producerClosed', { producerId });
      });

      ackOk(callback, {
        consumer: {
          id: consumer.id,
          producerId,
          kind: consumer.kind,
          rtpParameters: consumer.rtpParameters,
          type: consumer.type,
          producerPaused: consumer.producerPaused
        }
      });
    } catch (error) {
      ackError(callback, error);
    }
  });

  /**
   * resumeConsumer
   * Por seguridad, los consumers se crean pausados y luego se reanudan cuando
   * el cliente ya esta listo para recibir el track.
   */
  socket.on('resumeConsumer', async ({ consumerId } = {}, callback) => {
    try {
      const { peer } = getPeer(socket);
      const consumer = peer.consumers.get(consumerId);
      if (!consumer) throw new Error('Consumer no encontrado');

      await consumer.resume();
      ackOk(callback);
    } catch (error) {
      ackError(callback, error);
    }
  });

  /**
   * pauseProducer / resumeProducer
   * Se usan para silenciar microfono o apagar camara sin destruir el producer.
   */
  socket.on('pauseProducer', async ({ producerId } = {}, callback) => {
    try {
      const { room, peer } = getPeer(socket);
      const producer = peer.producers.get(producerId);
      if (!producer) throw new Error('Producer no encontrado');

      await producer.pause();
      socket.to(room.id).emit('producerPaused', { producerId });
      emitParticipantList(room);
      ackOk(callback);
    } catch (error) {
      ackError(callback, error);
    }
  });

  socket.on('resumeProducer', async ({ producerId } = {}, callback) => {
    try {
      const { room, peer } = getPeer(socket);
      const producer = peer.producers.get(producerId);
      if (!producer) throw new Error('Producer no encontrado');

      await producer.resume();
      socket.to(room.id).emit('producerResumed', { producerId });
      emitParticipantList(room);
      ackOk(callback);
    } catch (error) {
      ackError(callback, error);
    }
  });

  /**
   * closeProducer
   * Cierra definitivamente un flujo: por ejemplo, detener pantalla compartida.
   */
  socket.on('closeProducer', ({ producerId } = {}, callback) => {
    try {
      const { room, peer } = getPeer(socket);
      const producer = peer.producers.get(producerId);
      if (!producer) throw new Error('Producer no encontrado');

      producer.close();
      peer.producers.delete(producerId);
      socket.to(room.id).emit('producerClosed', { producerId });
      emitParticipantList(room);
      ackOk(callback);
    } catch (error) {
      ackError(callback, error);
    }
  });

  /**
   * chatMessage
   * Chat simple por Socket.IO. No usa DataChannel para mantener la demo mas
   * facil de depurar y explicar.
   */
  socket.on('chatMessage', ({ text } = {}, callback) => {
    try {
      const { room, peer } = getPeer(socket);
      const cleanText = cleanChatText(text);
      if (!cleanText) throw new Error('Mensaje vacio');

      const message = {
        id: `${Date.now()}-${socket.id}`,
        peerId: socket.id,
        displayName: peer.displayName,
        text: cleanText,
        timestamp: Date.now()
      };

      io.to(room.id).emit('chatMessage', message);
      ackOk(callback, { message });
    } catch (error) {
      ackError(callback, error);
    }
  });

  socket.on('leaveRoom', (_data, callback) => {
    try {
      leaveRoom(socket);
      ackOk(callback);
    } catch (error) {
      ackError(callback, error);
    }
  });

  socket.on('disconnect', () => {
    leaveRoom(socket);
    console.log(`Cliente desconectado: ${socket.id}`);
  });
});

// Inicio real del servidor.
await createWorker();

httpServer.listen(config.httpPort, '0.0.0.0', () => {
  console.log('------------------------------------------------------------');
  console.log(`Servidor Socket.IO/mediasoup: http://0.0.0.0:${config.httpPort}`);
  console.log(`ANNOUNCED_IP para WebRTC: ${config.announcedIp}`);
  console.log(`Puertos RTC: ${config.rtcMinPort}-${config.rtcMaxPort}`);
  console.log('Si otro PC no recibe medios, revisa IP anunciada y firewall.');
  console.log('------------------------------------------------------------');
});
