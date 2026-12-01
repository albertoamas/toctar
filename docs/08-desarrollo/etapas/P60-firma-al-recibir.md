# P60 Firma del cliente al recibir el vehículo: especificación

- **Fase y semana:** mantenimiento · desde el 30 de noviembre de 2026, pedido de la reunión de cierre con el dueño
- **Estado:** aprobada y en curso (30/11/2026)
- **Pedido:** 60 de `03-cierre-comercial/registro-de-cambios.md`. Sin costo (decisión del desarrollador)
- **Historias que cambian:** HU-33 (recibir), HU-34 (la orden)
- **Base:** `P13-firma-entrega.md` (la firma al entregar, que se reusa), `P12-checklist-recepcion.md` (el checklist), RN-12, D-10 (archivos), datos de clientes en el bucket privado

## 1. Objetivo
Que al dejar su vehículo el cliente firme con el dedo que llega como dice el checklist. Respalda al taller si después reclama un rayón que ya tenía. Como la de la entrega, es una constancia de conformidad, no una firma digital certificada.

## 2. Alcance
- **Incluye:**
  - En "Recibir vehículo", después de las observaciones, la tarjeta **"Firma del cliente"**: arriba lo que firma (las partes con un detalle, o que llega sin detalles), el recuadro, "Borrar firma" y **"Nombre de quien deja el vehículo"** (llega el del cliente).
  - **"El cliente no puede firmar"** con el motivo, como al entregar. Sin firma ni motivo, no se recibe.
  - En la orden, **"Firma de llegada"** debajo de "Cómo llegó": la firma y "Dejado por {nombre}", o "Recibido sin firma: {motivo}".
  - La tarjeta de la firma es un componente para los dos pasos (`firma-del-cliente.tsx`), y la lectura y el guardado de la firma se comparten (`ordenes/acciones/comun.ts`).
- **No incluye:** la constancia en PDF (igual que en P13). Las órdenes recibidas antes del pedido no tienen firma de llegada y no muestran nada.

## 3. Reglas que se cumplen

| Regla | Cómo se garantiza |
|---|---|
| Se recibe con firma o con un motivo | `esquemaRecibir` en el servidor, con las mismas reglas que `esquemaEntregar` (`exigirFirma`) |
| Firma con nombre; nunca firma y motivo a la vez | CHECK en la base (`trabajo_firma_recepcion_con_nombre`, `trabajo_firma_recepcion_o_motivo`) |
| La firma es un dato del cliente | `guardarFirma`: WebP en el bucket privado; se ve con enlace firmado |
| La firma no cambia después | Se escribe solo en la transacción de la recepción; si no se recibe, el archivo se borra |
| Primero el checklist | La firma se guarda después de comprobar el checklist; si faltan las dos cosas, la respuesta dice las dos |
| RN-12 | La firma no es un precio: la ve todo el que trabaja la orden |

## 4. Datos (migración `0061_firma_al_recibir`)
En `trabajo`: `recepcion_firma_archivo_id` (archivo, único), `recepcion_firma_nombre`, `recepcion_sin_firma_motivo`. La fecha y quién recibió ya están (`recibido_at`, `recibido_por`).

## 5. Pantallas
- **Recibir (`/panel/ordenes/[id]/recibir`):** checklist, observaciones, "Firma del cliente" y "Recibir vehículo" al pie.
- **Orden (`/panel/ordenes/[id]`):** "Firma de llegada" debajo de "Cómo llegó"; "Firma de entrega" sigue debajo.

## 6. Acciones
`recibirVehiculo` (cambia): recibe `firma` (PNG del recuadro, hasta 1 MB) y `firmaNombre`, o `sinFirma` y `sinFirmaMotivo`. Auditoría de "recibir": `conFirma` y `sinFirmaMotivo`.

## 7. Textos
"Firma del cliente"; "Firma que el vehículo llega con estos detalles:" (o "con este detalle:", o "Firma que el vehículo llega sin detalles en el checklist."); "Nombre de quien deja el vehículo"; "El cliente no puede firmar"; "Motivo" (ayuda "Por ejemplo: lo dejó un chofer."). Errores: los de P13, con "Escribe el nombre de quien deja el vehículo.". En la orden: "Firma de llegada", "Dejado por {nombre}.", "Recibido sin firma: {motivo}".

## 8. Pruebas
- **Unitarias:** el esquema de la recepción (firma con nombre; sin firma, el motivo).
- **E2E:** en `hu-33-checklist`, sin revisar todo ni firmar se dicen las dos cosas; lo que firma muestra el detalle anotado y el nombre del cliente; con la firma se recibe y la orden muestra "Firma de llegada" (archivo privado). Las demás pruebas que reciben marcan "El cliente no puede firmar" (`recibirSinFirma`).

## 9. Terminado cuando
El cliente firma en el celular al dejar su auto y la firma queda en la orden, con su nombre, junto a cómo llegó.
