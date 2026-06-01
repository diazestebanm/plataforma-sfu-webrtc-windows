# Plan de pruebas

| ID | Prueba | Procedimiento | Resultado esperado |
|---|---|---|---|
| P1 | Instalacion | Ejecutar `npm install` y `npm run check` | No hay errores de sintaxis |
| P2 | Certificado | Ejecutar `npm run cert` e instalar CA | HTTPS abre sin bloqueo critico |
| P3 | Sala basica | Dos PCs entran a `roomId=demo` | Ambos aparecen como participantes |
| P4 | Camara/microfono | Ambos activan medios | Se ven y escuchan |
| P5 | Pantalla | PC 1 comparte pantalla | PC 2 ve pantalla remota |
| P6 | Audio de pantalla | PC 1 comparte pantalla marcando audio | PC 2 recibe audio si navegador lo entrega |
| P7 | Chat | PC 1 envia mensaje | PC 2 recibe mensaje |
| P8 | Silenciar microfono | PC 1 silencia | PC 2 deja de recibir ese audio |
| P9 | Apagar camara | PC 1 apaga camara | PC 2 ve flujo pausado |
| P10 | Detener pantalla | PC 1 detiene pantalla | PC 2 deja de ver pantalla |
| P11 | Salas separadas | PC 1 usa sala1 y PC 2 sala2 | No se ven entre si |
| P12 | Reconexión | PC 2 recarga pagina | Puede volver a entrar |

## Evidencias sugeridas

- Captura del servidor corriendo.
- Captura de Vite HTTPS corriendo.
- Captura de ambos PCs en la misma sala.
- Captura de pantalla compartida.
- Captura del log cuando aparece `Audio de pantalla detectado y publicado`.
- Captura de participantes y metricas.
