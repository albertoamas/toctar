# P67 La cotización en PDF de una reserva directa — especificación

- **Fase y semana:** después de la Entrega 2 (garantía) · 17/12/2026
- **Estado:** hecha (17/12/2026, PR #396)
- **Historias:** pedido 67 (`03-cierre-comercial/registro-de-cambios.md`); se apoya en HU-26 (PDF) y el pedido 47 (enviar por WhatsApp)
- **Base:** RN-01, RN-02, RN-12; D-4 (lo cotizado se copia); `P23-cotizacion-directa.md`, `P47-enviar-cotizacion.md`

Esta especificación se escribe al empezar la etapa, con lo aprendido en las anteriores. Se programa contra ella; si algo cambia durante la etapa, se corrige aquí primero.

## 1. Objetivo

El taller reserva casi siempre directo, sin cotizar antes («Reserva sin cotización»), y quiere mandarle al cliente el PDF de la cotización igual. Hoy el PDF solo existe para una cotización, y la reserva directa no tiene ninguna.

## 2. Alcance

- En la ficha de una **reserva** o de una **orden** que no salió de una cotización: «Crear la cotización en PDF».
- Arma la cotización con los servicios, los precios y el descuento del trabajo, **ya aceptada** y unida a él, y genera su PDF. Se queda en la reserva o la orden.
- Desde entonces el trabajo muestra «Ver la cotización 2026-00xx», como el que salió de una cotización, y **«Enviar la cotización por WhatsApp»**: el mismo mensaje y enlace al PDF que en la ficha de la cotización (pedido 47), sin ir hasta ella (pedido del dueño al revisarlo, 17/12). También en los trabajos que salieron de una cotización.
- Sirve también para las reservas directas que ya existen en producción.

**Fuera:** crearla sola al reservar (se crea solo si la piden); cambiar los servicios de la reserva o la orden (pedido 66); un documento distinto de la cotización («orden de servicio»).

## 3. Reglas que se cumplen

- **RN-01:** la crea quien cotiza, el dueño o el encargado con «Cotizaciones» (`exigirAccion("cotizar")`).
- **RN-02:** una vez creada no cambia. Si después se suma un servicio a la orden, la cotización y su PDF quedan como estaban (como con una cotización previa).
- **RN-12:** el botón solo lo ve quien puede cotizar, que ya ve precios.
- **D-4:** la cotización copia la descripción y el precio de cada línea del trabajo, el descuento, las condiciones de Configuración y los datos del documento.
- No se crea en una reserva cancelada ni dos veces: la transacción bloquea el trabajo y mira que siga sin cotización.

## 4. Datos

Sin migración. Lo que se escribe, en una transacción:

| Tabla | Qué |
|---|---|
| `consulta` | El encabezado: el cliente y el vehículo del trabajo, estado `confirmado` (aceptada). |
| `cotizacion` | Versión 1 con número nuevo (`numeroNuevo`), estado `aceptada`, modo «en persona» (no es estimado), subtotal con todas las líneas del trabajo (también las sumadas en la orden), el descuento del trabajo, la validez y el adelanto sugerido de Configuración (el adelanto, como mucho el total). |
| `cotizacion_linea` | Una por línea del trabajo, en su orden: variante, descripción y precio copiados; el tamaño del vehículo y el precio sugerido vigente para él (o vacío). Sin grupos de opciones. |
| `trabajo` | `consulta_id` y `cotizacion_id`, los de la nueva. |
| `trabajo_avance` | «Se hizo la cotización 2026-00xx.» (sin el precio, RN-12). |
| `auditoria` | `crear` de la cotización (lo escribe `escribirVersion`) y `cotizacion` del trabajo. |

El PDF se genera después de la transacción, como en Nueva cotización: si falla, la ficha de la cotización ofrece «Generar PDF».

**Reportes:** el embudo de Cotizaciones (enviadas → aceptadas → reservadas) no cuenta una cotización que se hizo cuando el trabajo ya estaba reservado: no fue una cotización que el cliente aceptó, sino el documento de una reserva.

## 5. Pantallas y rutas

| Ruta | Cambio |
|---|---|
| `/panel/reservas/[id]` | En «Datos», para quien puede cotizar: sin cotización, la fila «Crear la cotización en PDF»; con ella y su PDF, «Enviar la cotización por WhatsApp» debajo de «Ver la cotización». Nada de esto en una cancelada. |
| `/panel/ordenes/[id]` | Lo mismo, en «Datos». También en una entregada (el cliente puede pedirla después). |
| `/panel/cotizaciones/[id]` | Sin cambios: su «Enviar por WhatsApp» y el de la reserva arman el mensaje con la misma función (`cotizaciones/enviar.ts`). |

## 6. Acciones del servidor

`crearCotizacionDeTrabajo({ trabajoId })` en `src/modulos/cotizaciones/acciones/de-trabajo.ts`. Recibe datos sueltos: se validan con Zod.

1. `exigirAccion("cotizar")`.
2. En la transacción: bloquea el trabajo; si no existe, está cancelado o ya tiene cotización, devuelve el aviso. Lee sus líneas, el tamaño del vehículo y los precios sugeridos.
3. Crea la consulta, escribe la versión (`escribirVersion`, con estado `aceptada`), une el trabajo y escribe el avance y la auditoría.
4. Fuera de la transacción: el PDF (`conPdf`). Revalida la reserva o la orden, Cotizaciones y la ficha del cliente.
5. Devuelve el aviso: la pantalla se actualiza con «Ver la cotización» y «Enviar la cotización por WhatsApp». Sin PDF, el aviso lo dice y su ficha lo genera al abrirla.

`cotizaciones/acciones.ts` pasa de 400 líneas con esto: se parte por tema en `cotizaciones/acciones/` (`crear.ts`, `versiones.ts`, `estado.ts`, `de-trabajo.ts` y lo común en `comun.ts`), en un commit aparte y sin cambiar nada.

## 7. Componentes y diseño

- `CrearCotizacionDeTrabajo`: una fila de la sección «Datos», como «Ver la cotización» (`FilaCotizacion`), con un ícono de documento. Al tocarla, «Creando…» y se deshabilita: un doble toque no crea dos (además lo frena el servidor).
- Habilitada al hidratar (`useHidratado`).
- `FilaEnviarCotizacion` (`datos-en-bloques.tsx`): la misma fila, con el ícono de WhatsApp; abre WhatsApp en otra pestaña.

## 8. Textos de la interfaz

- Fila: «Crear la cotización en PDF».
- Mientras: «Creando la cotización…».
- Avisos: «Ya tiene su cotización. Recarga la página.» · «Una reserva cancelada no lleva cotización.» · «No se encontró. Recarga la página.»
- Al crearla: «Cotización creada. Envíasela al cliente por WhatsApp.» · sin PDF: «Cotización creada, pero el PDF no salió: ábrela para generarlo.»
- Fila: «Enviar la cotización por WhatsApp» (abre WhatsApp con el mensaje de Configuración > Mensajes).

## 9. Pruebas

- **Unitarias:** las líneas del trabajo pasan a líneas de cotización (orden, precio, descuento, total y adelanto que no pasa el total).
- **E2E (`tests/e2e/p67-cotizacion-de-reserva.spec.ts`):** una reserva directa → «Crear la cotización en PDF» → la cotización aceptada con su PDF y los mismos servicios y total; la reserva ya muestra «Ver la cotización» y «Enviar la cotización por WhatsApp» al número del cliente con el enlace al PDF; un encargado sin «Cotizaciones» no ve la fila.

## 10. Orden de trabajo

1. Partir `cotizaciones/acciones.ts` (commit `refactor`).
2. La acción y su regla (con la prueba unitaria).
3. La fila en la reserva y la orden.
4. Reportes: el embudo sin las cotizaciones de reservas.
5. E2E, el manual (una línea en «La reserva») y el registro.

## 11. Criterio de salida

Lint, tipos, unitarias, knip, build y E2E en verde; probado a mano en el celular con una reserva directa y una orden.

## 12. Decisiones abiertas

Ninguna.
