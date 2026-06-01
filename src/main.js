// src/main.js
// -----------------------------------------------------------------------------
// Cliente web de la plataforma SFU.
//
// Este archivo corre en el navegador. Sus responsabilidades son:
// 1. Construir la interfaz.
// 2. Conectarse al servidor por Socket.IO para señalizacion.
// 3. Crear Device/Transports de mediasoup-client.
// 4. Publicar microfono, camara, pantalla y audio de pantalla.
// 5. Consumir audio/video remoto.
// 6. Mostrar chat, participantes, logs y metricas basicas WebRTC.
//
// Conceptos clave para sustentar:
// - Producer: flujo local que se envia a mediasoup.
// - Consumer: flujo remoto que se recibe desde mediasoup.
// - SendTransport: camino WebRTC de subida.
// - RecvTransport: camino WebRTC de bajada.
// - SFU: el servidor no mezcla video; enruta flujos selectivamente.
// -----------------------------------------------------------------------------

import './style.css';
import * as mediasoupClient from 'mediasoup-client';
import { io } from 'socket.io-client';

// -----------------------------------------------------------------------------
// Estado global de la aplicacion
// -----------------------------------------------------------------------------

const params = new URLSearchParams(window.location.search);
const defaultRoomId = params.get('roomId') || 'demo';
const defaultName = localStorage.getItem('displayName') || `Estudiante-${Math.floor(Math.random() * 900 + 100)}`;

let socket;
let device;
let roomId;
let displayName;
let peerId;
let localStream;
let screenStream;
let sendTransport;
let recvTransport;
let statsTimer;
let lastStatsSnapshot = new Map();
let cameraEnabled = true;
let micEnabled = true;

// Guarda los producers locales por id.
const localProducers = new Map();

// Permite encontrar rapido el producer por tipo de fuente.
// Ejemplos: microphone, camera, screen-video, screen-audio.
const localProducerBySource = new Map();

// Guarda los consumers remotos. La llave es producerId remoto.
const consumers = new Map();

// Tarjetas HTML de medios remotos. La llave es producerId remoto.
const producerCards = new Map();

// Estado remoto recibido por señalizacion.
const remoteProducerState = new Map();

// -----------------------------------------------------------------------------
// Construccion de interfaz
// -----------------------------------------------------------------------------

const app = document.querySelector('#app');

app.innerHTML = `
  <main class="page">
    <section class="hero">
      <div>
        <p class="eyebrow">Windows LAN · WebRTC + mediasoup SFU</p>
        <h1>Plataforma multimedia SFU</h1>
        <p class="lead">
          Sala en tiempo real con camara, microfono, pantalla compartida con audio,
          chat, participantes y metricas basicas WebRTC. Pensada para probarse entre dos PCs en la misma LAN.
        </p>
      </div>
      <div class="status" id="statusBox">Sin conectar</div>
    </section>

    <section class="panel controls">
      <label>
        Sala / roomId
        <input id="roomInput" value="${defaultRoomId}" maxlength="32" />
      </label>
      <label>
        Nombre
        <input id="nameInput" value="${defaultName}" maxlength="40" />
      </label>
      <button id="joinBtn">Entrar a la sala</button>
      <button id="copyLinkBtn" disabled>Copiar enlace</button>
      <button id="leaveBtn" disabled class="danger">Salir</button>
    </section>

    <section class="panel controls media-controls">
      <button id="mediaBtn" disabled>Activar microfono y camara</button>
      <button id="micBtn" disabled>Silenciar microfono</button>
      <button id="cameraBtn" disabled>Apagar camara</button>
      <button id="screenBtn" disabled class="secondary">Compartir pantalla con audio</button>
      <button id="stopScreenBtn" disabled>Detener pantalla</button>
      <button id="stopBtn" disabled class="danger">Detener todo</button>
      <button id="clearLogBtn">Limpiar log</button>
    </section>

    <section class="dashboard-grid">
      <article class="panel local-panel">
        <div class="panel-header">
          <h2>Vista local</h2>
          <span id="localBadge" class="pill">sin publicar</span>
        </div>
        <video id="localVideo" autoplay playsinline muted></video>
        <p class="hint">Tu propio video se muestra silenciado para evitar eco.</p>
        <div class="screen-preview">
          <h2>Vista de pantalla compartida</h2>
          <video id="screenPreview" autoplay playsinline muted></video>
          <p class="hint">Si compartes audio de pantalla, se envia como producer separado. Para evitar eco, la previsualizacion local esta silenciada.</p>
        </div>
      </article>

      <article class="panel">
        <div class="panel-header">
          <h2>Participantes</h2>
          <span id="participantCount" class="pill">0</span>
        </div>
        <div id="participantsBox" class="participants-list">Sin participantes.</div>
      </article>

      <article class="panel chat-panel">
        <div class="panel-header">
          <h2>Chat de sala</h2>
          <span class="pill">Socket.IO</span>
        </div>
        <div id="chatMessages" class="chat-messages"></div>
        <form id="chatForm" class="chat-form">
          <input id="chatInput" placeholder="Escribe un mensaje corto..." maxlength="240" disabled />
          <button id="chatSendBtn" disabled>Enviar</button>
        </form>
      </article>

      <article class="panel metrics-panel">
        <div class="panel-header">
          <h2>Metricas WebRTC</h2>
          <span id="statsState" class="pill">inactivas</span>
        </div>
        <div id="metricsGrid" class="metrics-grid">
          <div class="metric-card"><span>Envio</span><strong id="sendBitrate">0 kbps</strong><small>bitrate saliente</small></div>
          <div class="metric-card"><span>Recepcion</span><strong id="recvBitrate">0 kbps</strong><small>bitrate entrante</small></div>
          <div class="metric-card"><span>Jitter</span><strong id="jitterValue">0 ms</strong><small>variacion de retardo</small></div>
          <div class="metric-card"><span>Perdida</span><strong id="lossValue">0</strong><small>paquetes perdidos</small></div>
          <div class="metric-card"><span>Video local</span><strong id="localResolution">-</strong><small>resolucion / fps</small></div>
          <div class="metric-card"><span>ICE</span><strong id="iceState">-</strong><small>estado transporte</small></div>
        </div>
      </article>
    </section>

    <section class="panel">
      <div class="panel-header">
        <h2>Participantes remotos</h2>
        <span class="pill">producer → SFU → consumer</span>
      </div>
      <div id="remoteGrid" class="remote-grid"></div>
    </section>

    <section class="panel">
      <h2>Notas importantes para la prueba</h2>
      <ul class="notes-list">
        <li>Para dos PCs usa HTTPS: <strong>https://IP_DEL_PC_SERVIDOR:5173/?roomId=demo</strong>.</li>
        <li>En Chrome/Edge, para compartir audio debes marcar la opcion de audio en el cuadro de compartir pantalla.</li>
        <li>El audio de pantalla puede depender del navegador, sistema operativo y superficie compartida.</li>
      </ul>
    </section>

    <section class="panel">
      <h2>Estado tecnico</h2>
      <pre id="logBox">Listo. Abre esta pagina desde los dos PCs usando la misma URL HTTPS y el mismo roomId.</pre>
    </section>
  </main>
`;

// -----------------------------------------------------------------------------
// Referencias DOM
// -----------------------------------------------------------------------------

const roomInput = document.querySelector('#roomInput');
const nameInput = document.querySelector('#nameInput');
const joinBtn = document.querySelector('#joinBtn');
const copyLinkBtn = document.querySelector('#copyLinkBtn');
const leaveBtn = document.querySelector('#leaveBtn');
const mediaBtn = document.querySelector('#mediaBtn');
const micBtn = document.querySelector('#micBtn');
const cameraBtn = document.querySelector('#cameraBtn');
const screenBtn = document.querySelector('#screenBtn');
const stopScreenBtn = document.querySelector('#stopScreenBtn');
const stopBtn = document.querySelector('#stopBtn');
const clearLogBtn = document.querySelector('#clearLogBtn');
const statusBox = document.querySelector('#statusBox');
const logBox = document.querySelector('#logBox');
const localVideo = document.querySelector('#localVideo');
const screenPreview = document.querySelector('#screenPreview');
const localBadge = document.querySelector('#localBadge');
const remoteGrid = document.querySelector('#remoteGrid');
const participantCount = document.querySelector('#participantCount');
const participantsBox = document.querySelector('#participantsBox');
const chatMessages = document.querySelector('#chatMessages');
const chatForm = document.querySelector('#chatForm');
const chatInput = document.querySelector('#chatInput');
const chatSendBtn = document.querySelector('#chatSendBtn');
const statsState = document.querySelector('#statsState');
const sendBitrate = document.querySelector('#sendBitrate');
const recvBitrate = document.querySelector('#recvBitrate');
const jitterValue = document.querySelector('#jitterValue');
const lossValue = document.querySelector('#lossValue');
const localResolution = document.querySelector('#localResolution');
const iceState = document.querySelector('#iceState');

// -----------------------------------------------------------------------------
// Utilidades de interfaz
// -----------------------------------------------------------------------------

function log(message) {
  const now = new Date().toLocaleTimeString();
  logBox.textContent = `[${now}] ${message}\n` + logBox.textContent;
}

function setStatus(message, ok = false) {
  statusBox.textContent = message;
  statusBox.classList.toggle('ok', ok);
}

function sourceLabel(source, kind) {
  const labels = {
    microphone: 'microfono',
    camera: 'camara',
    'screen-video': 'pantalla',
    'screen-audio': 'audio de pantalla'
  };

  return labels[source] || kind || 'medio';
}

function addSystemChat(text) {
  const node = document.createElement('div');
  node.className = 'chat-message system';
  node.textContent = text;
  chatMessages.appendChild(node);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function renderChatMessage(message) {
  const node = document.createElement('div');
  node.className = 'chat-message';

  const name = document.createElement('strong');
  name.textContent = message.displayName || 'Usuario';

  const text = document.createElement('div');
  text.textContent = message.text || '';

  const time = document.createElement('small');
  time.textContent = new Date(message.timestamp || Date.now()).toLocaleTimeString();

  node.appendChild(name);
  node.appendChild(text);
  node.appendChild(time);
  chatMessages.appendChild(node);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function renderParticipants(participants) {
  participantCount.textContent = String(participants.length);
  participantsBox.innerHTML = '';

  if (!participants.length) {
    participantsBox.textContent = 'Sin participantes.';
    return;
  }

  for (const participant of participants) {
    const item = document.createElement('div');
    item.className = 'participant-item';

    const title = document.createElement('strong');
    title.textContent = participant.peerId === peerId
      ? `${participant.displayName} (tu)`
      : participant.displayName;

    const sources = participant.producers
      .map((producer) => sourceLabel(producer.appData?.source, producer.kind))
      .join(', ') || 'sin medios publicados';

    const detail = document.createElement('small');
    detail.textContent = `Publica: ${sources}`;

    item.appendChild(title);
    item.appendChild(detail);
    participantsBox.appendChild(item);
  }
}

/**
 * Promesa para eventos Socket.IO con callback ACK.
 *
 * Esto hace que el codigo del cliente parezca async/await normal en lugar de
 * quedar lleno de callbacks anidados.
 */
function emitWithAck(event, payload = {}) {
  return new Promise((resolve, reject) => {
    socket.emit(event, payload, (response) => {
      if (!response) {
        reject(new Error(`Sin respuesta en evento ${event}`));
        return;
      }

      if (!response.ok) {
        reject(new Error(response.error || `Error en evento ${event}`));
        return;
      }

      resolve(response);
    });
  });
}

// -----------------------------------------------------------------------------
// Conexion Socket.IO y eventos recibidos del servidor
// -----------------------------------------------------------------------------

async function ensureSocket() {
  if (socket?.connected) return;

  // Sin URL explicita: se conecta al mismo origen HTTPS servido por Vite.
  // Vite reenvia /socket.io al servidor Node en localhost:3000.
  socket = io({ transports: ['websocket', 'polling'] });

  socket.on('connect', () => {
    log(`Socket conectado: ${socket.id}`);
  });

  socket.on('disconnect', () => {
    setStatus('Desconectado');
    log('Socket desconectado');
    stopStatsLoop();
  });

  socket.on('peerJoined', ({ displayName: name }) => {
    log(`${name} entro a la sala`);
    addSystemChat(`${name} entro a la sala.`);
  });

  socket.on('peerLeft', ({ displayName: name }) => {
    log(`${name} salio de la sala`);
    addSystemChat(`${name} salio de la sala.`);
  });

  // Cuando alguien publica un producer nuevo, intentamos consumirlo.
  socket.on('newProducer', async ({ producerId, kind, appData, paused }) => {
    remoteProducerState.set(producerId, { paused: Boolean(paused), appData });
    log(`Nuevo producer remoto: ${sourceLabel(appData?.source, kind)} de ${appData?.displayName || 'remoto'}`);
    await consumeProducer(producerId, kind, appData);
  });

  socket.on('producerClosed', ({ producerId }) => {
    removeRemoteProducer(producerId);
    log(`Producer remoto cerrado: ${producerId}`);
  });

  socket.on('producerPaused', ({ producerId }) => {
    setRemotePaused(producerId, true);
  });

  socket.on('producerResumed', ({ producerId }) => {
    setRemotePaused(producerId, false);
  });

  socket.on('participantList', ({ participants }) => {
    renderParticipants(participants || []);
  });

  socket.on('chatMessage', (message) => {
    renderChatMessage(message);
  });

  await new Promise((resolve) => socket.once('connect', resolve));
}

// -----------------------------------------------------------------------------
// mediasoup-client: transportes, producers y consumers
// -----------------------------------------------------------------------------

async function createTransport(direction) {
  const { transport: options } = await emitWithAck('createWebRtcTransport');

  const transport = direction === 'send'
    ? device.createSendTransport(options)
    : device.createRecvTransport(options);

  // Evento obligatorio: el transport del navegador pide conectar DTLS.
  transport.on('connect', async ({ dtlsParameters }, callback, errback) => {
    try {
      await emitWithAck('connectTransport', {
        transportId: transport.id,
        dtlsParameters
      });
      callback();
    } catch (error) {
      errback(error);
    }
  });

  // Solo los SendTransport emiten produce, porque solo ellos suben tracks.
  if (direction === 'send') {
    transport.on('produce', async ({ kind, rtpParameters, appData }, callback, errback) => {
      try {
        const { id } = await emitWithAck('produce', {
          transportId: transport.id,
          kind,
          rtpParameters,
          appData
        });
        callback({ id });
      } catch (error) {
        errback(error);
      }
    });
  }

  transport.on('connectionstatechange', (state) => {
    log(`${direction === 'send' ? 'Send' : 'Recv'} transport: ${state}`);
    updateIceState();
  });

  return transport;
}

async function joinRoom() {
  try {
    await ensureSocket();

    roomId = roomInput.value.trim() || 'demo';
    displayName = nameInput.value.trim() || defaultName;
    localStorage.setItem('displayName', displayName);

    const response = await emitWithAck('joinRoom', { roomId, displayName });
    peerId = response.peerId;

    device = new mediasoupClient.Device();
    await device.load({ routerRtpCapabilities: response.rtpCapabilities });

    // Creamos el transporte de recepcion apenas entramos, para consumir medios remotos.
    recvTransport = await createTransport('recv');

    // Si ya habia gente publicando, consumimos esos flujos ahora.
    for (const producer of response.existingProducers) {
      remoteProducerState.set(producer.producerId, {
        paused: Boolean(producer.paused),
        appData: producer.appData
      });
      await consumeProducer(producer.producerId, producer.kind, producer.appData);
    }

    renderParticipants(response.participants || []);
    setJoinedUi(true);
    setStatus(`En sala: ${response.roomId}`, true);
    log(`Entraste a la sala ${response.roomId} como ${displayName}`);
    addSystemChat(`Entraste a la sala ${response.roomId}.`);
    startStatsLoop();
  } catch (error) {
    console.error(error);
    setStatus('Error al entrar');
    log(error.message);
  }
}

function setJoinedUi(joined) {
  mediaBtn.disabled = !joined;
  screenBtn.disabled = !joined;
  copyLinkBtn.disabled = !joined;
  leaveBtn.disabled = !joined;
  chatInput.disabled = !joined;
  chatSendBtn.disabled = !joined;
  joinBtn.disabled = joined;
  roomInput.disabled = joined;
  nameInput.disabled = joined;
}

async function ensureSendTransport() {
  if (!sendTransport) sendTransport = await createTransport('send');
  return sendTransport;
}

/**
 * Publica un track local hacia mediasoup.
 *
 * source diferencia de donde viene el track:
 * - microphone: audio de microfono
 * - camera: video de camara
 * - screen-video: video de pantalla
 * - screen-audio: audio de pantalla/sistema/pestaña
 */
async function produceTrack(track, source, extraAppData = {}) {
  const transport = await ensureSendTransport();

  const appData = {
    mediaTag: `${source}-${track.id}`,
    displayName,
    source,
    ...extraAppData
  };

  const baseOptions = { track, appData };

  // Simulcast solo se intenta para camara. Para pantalla suele ser mejor enviar
  // un flujo unico para evitar sobrecargar el PC en una demo academica.
  const useSimulcast = source === 'camera' && track.kind === 'video';

  let producer;
  try {
    producer = await transport.produce({
      ...baseOptions,
      ...(useSimulcast
        ? {
            encodings: [
              { rid: 'q', maxBitrate: 150000, scaleResolutionDownBy: 4 },
              { rid: 'h', maxBitrate: 500000, scaleResolutionDownBy: 2 },
              { rid: 'f', maxBitrate: 1200000, scaleResolutionDownBy: 1 }
            ],
            codecOptions: { videoGoogleStartBitrate: 1000 }
          }
        : {})
    });
  } catch (error) {
    // Si simulcast falla por navegador/camara, publicamos video simple.
    if (!useSimulcast) throw error;
    log(`Simulcast no disponible. Se publica camara simple: ${error.message}`);
    producer = await transport.produce(baseOptions);
  }

  localProducers.set(producer.id, producer);
  localProducerBySource.set(source, producer.id);

  producer.on('trackended', () => {
    closeProducer(producer.id).catch((err) => log(err.message));
  });

  producer.on('transportclose', () => {
    localProducers.delete(producer.id);
    localProducerBySource.delete(source);
  });

  log(`Publicado ${sourceLabel(source, track.kind)} hacia la SFU`);
  return producer;
}

/**
 * Activa camara y microfono reales.
 */
async function publishLocalMedia() {
  try {
    if (!device) throw new Error('Primero entra a la sala');
    if (localStream) throw new Error('La camara/microfono ya estan publicados');

    localStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      },
      video: {
        width: { ideal: 960 },
        height: { ideal: 540 },
        frameRate: { ideal: 24, max: 30 }
      }
    });

    localVideo.srcObject = localStream;

    const audioTrack = localStream.getAudioTracks()[0];
    const videoTrack = localStream.getVideoTracks()[0];

    if (audioTrack) await produceTrack(audioTrack, 'microphone');
    if (videoTrack) await produceTrack(videoTrack, 'camera', { simulcast: true });

    cameraEnabled = true;
    micEnabled = true;
    updateMediaButtons();
    mediaBtn.disabled = true;
    stopBtn.disabled = false;
    localBadge.textContent = 'camara + microfono';
    log('Microfono y camara publicados');
  } catch (error) {
    console.error(error);
    log(`No se pudo publicar camara/microfono: ${error.message}`);
  }
}

/**
 * Comparte pantalla y, si el navegador lo permite, audio de pantalla/sistema.
 *
 * Punto importante:
 * - getDisplayMedia puede devolver video solamente aunque pidamos audio.
 * - Chrome/Edge suelen permitir audio si el usuario marca "Compartir audio".
 * - El audio disponible depende de si se comparte pestaña, ventana o pantalla.
 */
async function shareScreenWithAudio() {
  try {
    if (!device) throw new Error('Primero entra a la sala');
    if (screenStream) throw new Error('La pantalla ya esta compartida');

    screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 24, max: 30 },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      },
      // Estas opciones son soportadas principalmente por Chromium.
      // Si un navegador no las soporta, normalmente las ignora.
      systemAudio: 'include',
      surfaceSwitching: 'include',
      selfBrowserSurface: 'exclude'
    });

    screenPreview.srcObject = screenStream;

    const screenVideoTrack = screenStream.getVideoTracks()[0];
    const screenAudioTrack = screenStream.getAudioTracks()[0];

    if (screenVideoTrack) {
      await produceTrack(screenVideoTrack, 'screen-video', {
        contentHint: 'detail'
      });

      // Cuando el usuario presiona "Dejar de compartir" desde el navegador,
      // trackended nos permite limpiar el estado de la aplicacion.
      screenVideoTrack.addEventListener('ended', () => {
        stopScreenShare().catch((error) => log(error.message));
      }, { once: true });
    }

    if (screenAudioTrack) {
      await produceTrack(screenAudioTrack, 'screen-audio', {
        note: 'audio proveniente de getDisplayMedia'
      });
      log('Audio de pantalla detectado y publicado');
    } else {
      log('Pantalla publicada sin audio. Si esperabas audio, marca "Compartir audio" en Chrome/Edge.');
    }

    screenBtn.disabled = true;
    stopScreenBtn.disabled = false;
    stopBtn.disabled = false;
    log('Pantalla compartida publicada');
  } catch (error) {
    console.error(error);
    screenStream = undefined;
    screenPreview.srcObject = null;
    log(`No se pudo compartir pantalla: ${error.message}`);
  }
}

async function consumeProducer(producerId, kind, appData = {}) {
  if (!recvTransport) throw new Error('No existe transporte de recepcion');

  const { consumer: data } = await emitWithAck('consume', {
    transportId: recvTransport.id,
    producerId,
    rtpCapabilities: device.rtpCapabilities
  });

  const consumer = await recvTransport.consume({
    id: data.id,
    producerId: data.producerId,
    kind: data.kind,
    rtpParameters: data.rtpParameters
  });

  consumers.set(producerId, consumer);

  consumer.on('trackended', () => removeRemoteProducer(producerId));
  consumer.on('transportclose', () => removeRemoteProducer(producerId));

  const stream = new MediaStream([consumer.track]);
  const card = document.createElement('div');
  card.className = 'remote-card';
  card.dataset.producerId = producerId;

  const title = document.createElement('p');
  title.className = 'remote-title';
  title.textContent = `${appData.displayName || 'Remoto'} · ${sourceLabel(appData.source, kind)}`;

  const badge = document.createElement('span');
  badge.className = 'remote-state';
  badge.textContent = 'activo';

  const media = document.createElement(kind === 'video' ? 'video' : 'audio');
  media.autoplay = true;
  media.playsInline = true;
  media.controls = kind === 'audio';
  media.srcObject = stream;

  const header = document.createElement('div');
  header.className = 'remote-header';
  header.appendChild(title);
  header.appendChild(badge);

  card.appendChild(header);
  card.appendChild(media);
  remoteGrid.appendChild(card);
  producerCards.set(producerId, card);

  await emitWithAck('resumeConsumer', { consumerId: consumer.id });
  setRemotePaused(producerId, data.producerPaused || remoteProducerState.get(producerId)?.paused || false);

  // Algunos navegadores bloquean autoplay de audio. Si falla, el usuario puede
  // hacer clic en la pagina o usar controles del elemento audio.
  await media.play().catch(() => {
    log('El navegador bloqueo autoplay. Haz clic sobre la pagina para permitir reproduccion.');
  });
}

async function closeProducer(producerId) {
  const producer = localProducers.get(producerId);
  if (!producer) return;

  const source = producer.appData?.source;
  producer.close();
  localProducers.delete(producerId);
  if (source) localProducerBySource.delete(source);

  await emitWithAck('closeProducer', { producerId }).catch((error) => log(error.message));
}

async function pauseOrResumeSource(source, shouldResume) {
  const producerId = localProducerBySource.get(source);
  const producer = producerId ? localProducers.get(producerId) : undefined;
  if (!producer) return;

  if (shouldResume) {
    producer.resume();
    producer.track.enabled = true;
    await emitWithAck('resumeProducer', { producerId });
  } else {
    producer.pause();
    producer.track.enabled = false;
    await emitWithAck('pauseProducer', { producerId });
  }
}

async function toggleMic() {
  micEnabled = !micEnabled;
  await pauseOrResumeSource('microphone', micEnabled);
  updateMediaButtons();
  log(micEnabled ? 'Microfono reactivado' : 'Microfono silenciado');
}

async function toggleCamera() {
  cameraEnabled = !cameraEnabled;
  await pauseOrResumeSource('camera', cameraEnabled);
  updateMediaButtons();
  log(cameraEnabled ? 'Camara reactivada' : 'Camara apagada');
}

function updateMediaButtons() {
  const hasMic = localProducerBySource.has('microphone');
  const hasCamera = localProducerBySource.has('camera');

  micBtn.disabled = !hasMic;
  cameraBtn.disabled = !hasCamera;
  micBtn.textContent = micEnabled ? 'Silenciar microfono' : 'Activar microfono';
  cameraBtn.textContent = cameraEnabled ? 'Apagar camara' : 'Encender camara';
}

async function stopScreenShare() {
  const videoProducerId = localProducerBySource.get('screen-video');
  const audioProducerId = localProducerBySource.get('screen-audio');

  if (videoProducerId) await closeProducer(videoProducerId);
  if (audioProducerId) await closeProducer(audioProducerId);

  for (const track of screenStream?.getTracks() ?? []) track.stop();
  screenStream = undefined;
  screenPreview.srcObject = null;
  screenBtn.disabled = !device;
  stopScreenBtn.disabled = true;
  log('Pantalla compartida detenida');
}

async function stopPublishing() {
  for (const producerId of [...localProducers.keys()]) {
    await closeProducer(producerId);
  }

  for (const track of localStream?.getTracks() ?? []) track.stop();
  for (const track of screenStream?.getTracks() ?? []) track.stop();

  localVideo.srcObject = null;
  screenPreview.srcObject = null;
  localStream = undefined;
  screenStream = undefined;
  cameraEnabled = true;
  micEnabled = true;
  mediaBtn.disabled = !device;
  screenBtn.disabled = !device;
  stopScreenBtn.disabled = true;
  stopBtn.disabled = true;
  localBadge.textContent = 'sin publicar';
  updateMediaButtons();
  log('Publicacion local detenida');
}

async function leaveRoom() {
  try {
    await stopPublishing();
    if (socket?.connected) await emitWithAck('leaveRoom');
  } catch (error) {
    log(error.message);
  } finally {
    stopStatsLoop();

    for (const producerId of [...producerCards.keys()]) removeRemoteProducer(producerId);
    consumers.clear();
    remoteProducerState.clear();
    recvTransport?.close();
    sendTransport?.close();
    recvTransport = undefined;
    sendTransport = undefined;
    device = undefined;
    peerId = undefined;

    setJoinedUi(false);
    setStatus('Sin conectar');
    participantCount.textContent = '0';
    participantsBox.textContent = 'Sin participantes.';
    statsState.textContent = 'inactivas';
    addSystemChat('Saliste de la sala.');
    log('Saliste de la sala');
  }
}

function removeRemoteProducer(producerId) {
  const consumer = consumers.get(producerId);
  consumer?.close();
  consumers.delete(producerId);

  const card = producerCards.get(producerId);
  card?.remove();
  producerCards.delete(producerId);
  remoteProducerState.delete(producerId);
}

function setRemotePaused(producerId, paused) {
  const card = producerCards.get(producerId);
  if (!card) return;

  card.classList.toggle('paused', paused);
  const badge = card.querySelector('.remote-state');
  if (badge) badge.textContent = paused ? 'pausado' : 'activo';
}

// -----------------------------------------------------------------------------
// Metricas WebRTC
// -----------------------------------------------------------------------------

function startStatsLoop() {
  stopStatsLoop();
  statsState.textContent = 'activas';
  statsState.classList.add('ok');

  statsTimer = setInterval(updateStats, 1500);
}

function stopStatsLoop() {
  if (statsTimer) clearInterval(statsTimer);
  statsTimer = undefined;
  lastStatsSnapshot.clear();
  statsState.textContent = 'inactivas';
  statsState.classList.remove('ok');
}

async function updateStats() {
  try {
    const reports = [];

    if (sendTransport?.getStats) reports.push(await sendTransport.getStats());
    if (recvTransport?.getStats) reports.push(await recvTransport.getStats());

    let outgoingKbps = 0;
    let incomingKbps = 0;
    let totalPacketsLost = 0;
    let jitterMs = 0;
    let jitterSamples = 0;

    for (const report of reports) {
      for (const stat of report.values()) {
        const previous = lastStatsSnapshot.get(stat.id);

        if (previous && typeof stat.bytesSent === 'number' && typeof previous.bytesSent === 'number') {
          const deltaBytes = stat.bytesSent - previous.bytesSent;
          const deltaMs = stat.timestamp - previous.timestamp;
          if (deltaBytes >= 0 && deltaMs > 0) outgoingKbps += (deltaBytes * 8) / deltaMs;
        }

        if (previous && typeof stat.bytesReceived === 'number' && typeof previous.bytesReceived === 'number') {
          const deltaBytes = stat.bytesReceived - previous.bytesReceived;
          const deltaMs = stat.timestamp - previous.timestamp;
          if (deltaBytes >= 0 && deltaMs > 0) incomingKbps += (deltaBytes * 8) / deltaMs;
        }

        if (typeof stat.packetsLost === 'number') totalPacketsLost += Math.max(0, stat.packetsLost);

        if (typeof stat.jitter === 'number') {
          jitterMs += stat.jitter * 1000;
          jitterSamples += 1;
        }

        lastStatsSnapshot.set(stat.id, {
          timestamp: stat.timestamp,
          bytesSent: stat.bytesSent,
          bytesReceived: stat.bytesReceived
        });
      }
    }

    sendBitrate.textContent = `${Math.round(outgoingKbps)} kbps`;
    recvBitrate.textContent = `${Math.round(incomingKbps)} kbps`;
    jitterValue.textContent = `${jitterSamples ? Math.round(jitterMs / jitterSamples) : 0} ms`;
    lossValue.textContent = String(totalPacketsLost);

    const videoTrack = localStream?.getVideoTracks()[0];
    const settings = videoTrack?.getSettings?.();
    if (settings?.width && settings?.height) {
      localResolution.textContent = `${settings.width}x${settings.height} / ${settings.frameRate || '-'} fps`;
    } else {
      localResolution.textContent = '-';
    }

    updateIceState();
  } catch (error) {
    log(`Error leyendo metricas: ${error.message}`);
  }
}

function updateIceState() {
  const states = [];
  if (sendTransport?.connectionState) states.push(`TX:${sendTransport.connectionState}`);
  if (recvTransport?.connectionState) states.push(`RX:${recvTransport.connectionState}`);
  iceState.textContent = states.join(' · ') || '-';
}

// -----------------------------------------------------------------------------
// Chat y acciones de usuario
// -----------------------------------------------------------------------------

async function sendChatMessage(event) {
  event.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;

  try {
    chatInput.value = '';
    await emitWithAck('chatMessage', { text });
  } catch (error) {
    log(`No se pudo enviar mensaje: ${error.message}`);
  }
}

async function copyCurrentLink() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('roomId', roomId || roomInput.value.trim() || 'demo');
    await navigator.clipboard.writeText(url.toString());
    log('Enlace copiado al portapapeles');
  } catch (error) {
    log(`No se pudo copiar enlace: ${error.message}`);
  }
}

// -----------------------------------------------------------------------------
// Registro de eventos de botones
// -----------------------------------------------------------------------------

joinBtn.addEventListener('click', joinRoom);
mediaBtn.addEventListener('click', publishLocalMedia);
micBtn.addEventListener('click', toggleMic);
cameraBtn.addEventListener('click', toggleCamera);
screenBtn.addEventListener('click', shareScreenWithAudio);
stopScreenBtn.addEventListener('click', () => stopScreenShare().catch((error) => log(error.message)));
stopBtn.addEventListener('click', () => stopPublishing().catch((error) => log(error.message)));
leaveBtn.addEventListener('click', leaveRoom);
copyLinkBtn.addEventListener('click', copyCurrentLink);
chatForm.addEventListener('submit', sendChatMessage);
clearLogBtn.addEventListener('click', () => {
  logBox.textContent = 'Log limpiado.\n';
});

// Estado inicial.
setStatus(window.isSecureContext ? 'Contexto seguro' : 'No seguro: usa HTTPS en LAN', window.isSecureContext);
addSystemChat('Sistema listo. Entra a la sala para iniciar la prueba.');
