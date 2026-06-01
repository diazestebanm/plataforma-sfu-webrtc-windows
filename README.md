# Plataforma SFU WebRTC para Windows y LAN

Proyecto academico basado en **WebRTC + mediasoup + Socket.IO + Vite**, pensado para funcionar directamente en **Windows**, sin Vagrant ni VM.

La plataforma permite:

- entrar a una sala por `roomId`;
- publicar camara y microfono;
- compartir pantalla;
- compartir audio de pantalla/sistema/pestaña cuando el navegador lo permite;
- recibir audio/video de otro PC en la misma LAN;
- usar chat de sala;
- ver participantes y metricas basicas WebRTC.

## 1. Requisitos de Windows

Instala:

1. **Node.js 22 LTS o superior**.
2. **Python 3.11/3.12** agregado al PATH.
3. **Visual Studio Build Tools 2022**, carga de trabajo **Desktop development with C++**.
4. **Google Chrome o Microsoft Edge**.
5. **VS Code**.

> Nota honesta: mediasoup puede descargar un worker precompilado. Si no lo logra, compila componentes nativos y por eso Windows necesita Python y herramientas C++.

## 2. Instalacion

Abre la carpeta del proyecto en VS Code.

En una terminal de VS Code ejecuta:

```powershell
npm install
npm run check
```

Si `npm run check` no muestra errores, el codigo al menos esta bien escrito a nivel de sintaxis.

## 3. Generar certificado HTTPS local

Para usar camara, microfono y pantalla desde otro PC en LAN, se requiere HTTPS.

Ejecuta:

```powershell
npm run cert
```

Luego instala la CA local en Windows:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-ca-current-user.ps1
```

Cierra y vuelve a abrir Chrome/Edge.

En el PC 2 tambien debes instalar `certs\sfu-dev-ca.crt` en el almacen:

```text
Entidades de certificacion raiz de confianza
```

Puedes copiar ese archivo por USB, correo, Drive o carpeta compartida.

## 4. Detectar IP LAN del PC servidor

En el PC que corre el proyecto:

```powershell
npm run ip
```

Elige la IP de WiFi/Ethernet real, por ejemplo:

```text
192.168.1.35
```

## 5. Ejecutar servidor

Abre una terminal de VS Code:

```powershell
$env:ANNOUNCED_IP="192.168.1.35"
npm run server
```

Cambia `192.168.1.35` por tu IP real.

## 6. Ejecutar cliente HTTPS

Abre otra terminal:

```powershell
npm run client:https
```

## 7. Abrir desde los dos PCs

En ambos PCs abre:

```text
https://192.168.1.35:5173/?roomId=demo
```

Cambia la IP por la tuya.

En ambos PCs:

1. Escribe tu nombre.
2. Presiona **Entrar a la sala**.
3. Presiona **Activar microfono y camara**.
4. Prueba **Compartir pantalla con audio**.

## 8. Compartir pantalla con audio

En Chrome/Edge, al presionar **Compartir pantalla con audio**:

- selecciona una pestaña, ventana o pantalla;
- si aparece la opcion **Compartir audio**, marcala;
- el audio puede depender del navegador, sistema operativo y tipo de superficie compartida.

Si no aparece audio, el proyecto sigue compartiendo video de pantalla y muestra un mensaje en el log.

## 9. Firewall

Si el PC 2 no abre la pagina o no recibe video/audio, ejecuta PowerShell como administrador y corre:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\open-firewall-windows.ps1
```

Tambien verifica que ambos PCs esten en la misma red y que el router no tenga aislamiento de clientes WiFi.

## 10. Estructura principal

```text
server/config.js        Configuracion de IP, puertos y codecs.
server/index.js         Servidor Node + Socket.IO + mediasoup.
src/main.js             Cliente WebRTC/mediasoup-client comentado.
src/style.css           Estilos de la interfaz.
vite.config.js          Servidor HTTPS de Vite y proxy a Socket.IO.
scripts/*.js            Utilidades para IP y certificados.
scripts/*.ps1           Utilidades Windows para certificados y firewall.
docs/                   Investigacion, pruebas y guia de sustentacion.
```
