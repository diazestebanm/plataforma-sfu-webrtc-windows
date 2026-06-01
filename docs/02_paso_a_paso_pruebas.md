# Paso a paso de prueba en dos PCs LAN

## Escenario

- PC 1: servidor Windows con Node.js, VS Code y el proyecto.
- PC 2: computador cliente con Chrome/Edge.
- Ambos PCs en la misma red WiFi/Ethernet.

## Paso 1: preparar PC 1

```powershell
npm install
npm run check
npm run cert
powershell -ExecutionPolicy Bypass -File scripts\install-ca-current-user.ps1
npm run ip
```

Anota la IP LAN real, por ejemplo `192.168.1.35`.

## Paso 2: preparar PC 2

Copia `certs\sfu-dev-ca.crt` al PC 2 e instalalo en:

```text
Entidades de certificacion raiz de confianza
```

Cierra y abre Chrome/Edge.

## Paso 3: levantar servicios en PC 1

Terminal 1:

```powershell
$env:ANNOUNCED_IP="192.168.1.35"
npm run server
```

Terminal 2:

```powershell
npm run client:https
```

## Paso 4: abrir pagina en ambos PCs

```text
https://192.168.1.35:5173/?roomId=demo
```

## Paso 5: prueba basica

1. PC 1 entra a la sala.
2. PC 2 entra a la sala.
3. PC 1 activa microfono/camara.
4. PC 2 activa microfono/camara.
5. Ambos deben verse y escucharse.

## Paso 6: prueba pantalla con audio

1. En PC 1 presiona **Compartir pantalla con audio**.
2. Selecciona una pestaña o pantalla.
3. Marca **Compartir audio** si el navegador muestra esa opcion.
4. PC 2 debe ver la pantalla compartida.
5. Si hubo audio disponible, PC 2 debe recibir un elemento de audio remoto.

## Paso 7: pruebas de control

- Silenciar microfono.
- Apagar camara.
- Detener pantalla.
- Detener todo.
- Salir de la sala.
- Recargar PC 2 y reconectar.

## Paso 8: pruebas de aislamiento de salas

Abre en PC 1:

```text
https://192.168.1.35:5173/?roomId=sala1
```

Abre en PC 2:

```text
https://192.168.1.35:5173/?roomId=sala2
```

No deben verse entre si porque estan en salas diferentes.
