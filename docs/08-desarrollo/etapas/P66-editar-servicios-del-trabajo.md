# P66 Corregir los servicios de una reserva o una orden — especificación

- **Fase y semana:** después de la Entrega 2 (garantía) · 17/12/2026
- **Estado:** hecha (17/12/2026, PR #397)
- **Historias:** pedido 66 (`03-cierre-comercial/registro-de-cambios.md`); amplía HU-30 (reserva directa) y HU-36 (servicios adicionales)
- **Base:** RN-02, RN-12, RN-13; RF-43; D-4; `P67-cotizacion-de-reserva-directa.md`

Esta especificación se escribe al empezar la etapa, con lo aprendido en las anteriores. Se programa contra ella; si algo cambia durante la etapa, se corrige aquí primero.

## 1. Objetivo

El taller reserva casi siempre directo y, si se equivocó en un servicio o un precio, hoy no lo puede corregir: en la orden solo se suma un servicio, y en la reserva nada. Con este pedido se corrigen los servicios, los precios y el descuento mientras el trabajo no se entregó.

## 2. Alcance

- «Editar» en la cabecera de **Servicios** de la reserva y de la orden abierta: un modal con los servicios del trabajo (cambiar el servicio o su opción, cambiar el precio, quitar, agregar) y el descuento. «Guardar servicios».
- Vale para todo trabajo, haya salido o no de una cotización (decisión del 17/12).
- La historia del trabajo cuenta qué se corrigió, sin precios; la auditoría guarda antes y después.

**Fuera:** cambiar el cliente, el vehículo o las fechas (las fechas se cambian con «Reprogramar» o «Extender entrega»); editar una orden entregada o una reserva cancelada; cambiar la cotización (RN-02).

## 3. Reglas que se cumplen

- **Quién:** el dueño y el encargado con **Pagos** (decisión del 17/12): son quienes arman una reserva directa y ven precios (RN-12).
- **Un solo botón** (decisión del 17/12): «Editar» reemplaza a «Agregar servicio» de la orden (HU-36): se agrega desde el modal. Con dos botones, en el celular bajaban a otra línea, y hacían lo mismo. Se borran su componente, su acción, su esquema y la acción `agregar_adicional` de los permisos; RF-43 lo anota.
- **Cuándo:** reservada, recibida, en proceso o lista. No entregada ni cancelada.
- **RN-02:** la cotización y su PDF no cambian solos. El trabajo guarda lo que se va a cobrar; la cotización, lo que se ofreció.
- **Actualizar la cotización** (decisión del 17/12): si los servicios, los precios o el descuento del trabajo ya no son los de su cotización, «Datos» muestra «Actualizar la cotización» («No tiene los últimos cambios de los servicios.») en lugar de «Enviar la cotización por WhatsApp», para no mandar la de antes. La hace quien cotiza (RN-01). Crea la versión siguiente del mismo número, aceptada, con lo del trabajo, y su PDF; la anterior queda reemplazada con su PDF y el trabajo apunta a la nueva. Con un botón y no sola: un servicio sumado en el taller no siempre necesita un documento nuevo.
- **El enlace viejo** del cliente lleva a la versión aceptada más nueva (como el de una con opciones, P63).
- **D-4:** un servicio que no cambia de servicio ni de opción conserva su descripción y si era adicional, aunque el catálogo haya cambiado después. Uno nuevo o cambiado toma la descripción vigente y tiene que estar activo. Uno nuevo en una orden ya recibida es adicional (como «Agregar servicio»); en una reserva, no.
- Al menos un servicio; hasta el máximo de una cotización. El descuento, como mucho el subtotal.
- **Pagos (RN-13):** si el total nuevo queda por debajo de lo pagado, se guarda igual y el aviso dice el saldo a favor del cliente. No se tocan los pagos.
- **Dos personas a la vez:** el formulario lleva una firma de los servicios y el descuento que vio; si al guardar no coinciden, no se guarda: «Alguien cambió los servicios recién. Recarga la página.»

## 4. Datos

Sin migración. En una transacción, con el trabajo bloqueado: se borran sus `trabajo_linea` y se escriben las nuevas en su orden (ninguna tabla apunta a ellas); se actualiza `trabajo.descuento`; un `trabajo_avance` y una `auditoria` (`servicios`, con antes y después).

## 5. Pantallas y rutas

| Ruta | Cambio |
|---|---|
| `/panel/reservas/[id]` | «Editar» en la cabecera de Servicios, para quien puede editar, mientras se pueda. |
| `/panel/ordenes/[id]` | Lo mismo, en lugar de «Agregar servicio». |
| Las dos | En «Datos», con la cotización desactualizada: «Actualizar la cotización» en lugar de «Enviar la cotización por WhatsApp». |
| `/c/[codigo]` | Una versión reemplazada por una aceptada más nueva lleva a esa. |

## 6. Acciones del servidor

`editarServicios` en `src/modulos/ordenes/acciones/servicios.ts` (formulario, con `useFormularioEnModal`):

1. `exigirModulo("pagos")`. Valida con Zod: `id`, `firma`, `lineas` (el mismo esquema que la reserva directa) y `descuento`.
2. Fuera de la transacción: el tamaño del vehículo y los servicios activos que se eligieron.
3. En la transacción: bloquea el trabajo, mira el estado y la firma, arma las líneas nuevas (`lineasEditadas`), las escribe con el descuento y escribe la historia y la auditoría.
4. Revalida la orden, la reserva, Saldos e Inicio (`despuesDeCambiar`). Aviso: «Servicios guardados. Total: 1.250 Bs.», con el saldo a favor si lo hay.

`actualizarCotizacionDeTrabajo({ trabajoId })` en `cotizaciones/acciones/de-trabajo.ts`, junto a la de crearla (P67), con la que comparte cómo se arma: `exigirAccion("cotizar")`; bloquea el trabajo y su consulta; la versión unida al trabajo tiene que seguir aceptada; la pasa a reemplazada, escribe la siguiente aceptada (`escribirVersion`), une el trabajo, y escribe la historia («Se actualizó la cotización 2026-0004: versión 2.») y la auditoría. Fuera de la transacción, el PDF. Si está al día lo dice `obtenerReserva` (`cotizacion.alDia`, comparando las dos firmas).

## 7. Componentes y diseño

- `EditarServicios` (`ordenes/componentes/editar-servicios.tsx`): botón «Editar» sin fondo en la cabecera, como «Registrar pago»; abre `ModalFormulario` «Editar servicios» con `LineasServicio` (el mismo editor que la cotización y la reserva directa: servicio, opción y precio, con el precio sugerido del tamaño), el descuento (`CampoMonto`, opcional) y el total al pie, que se actualiza al escribir. «Guardar servicios» y «Cancelar».
- `MontosTrabajo` recibe la acción de la cabecera en `editar` (antes `agregar`).

## 8. Textos de la interfaz

- Botón: «Editar» (nombre accesible «Editar servicios»). Modal: «Editar servicios». Guardar: «Guardar servicios» / «Guardando…».
- Aviso: «Servicios guardados. Total: X Bs.» · con saldo a favor: «Servicios guardados. Total: X Bs. Queda un saldo a favor del cliente de Y Bs.»
- Errores: los de la reserva directa en cada servicio; «El descuento no puede ser mayor que el subtotal.»; «Ya no se puede cambiar: está entregada o cancelada.»; «Alguien cambió los servicios recién. Recarga la página.»
- Historia: «Se corrigieron los servicios: se quitó Lavado de motor; se agregó Pulido; cambió el precio de Lavado de interior; cambió el descuento.»

## 9. Pruebas

- **Unitarias:** `lineasEditadas` (conserva descripción y adicional, nuevo en orden es adicional, cambio de opción toma la descripción nueva), la nota de la historia y `firmaServicios`.
- **E2E (`tests/e2e/p66-editar-servicios.spec.ts`):** en una reserva directa, cambiar un precio, quitar uno y agregar otro con descuento → la reserva muestra los nuevos y el total; la historia lo cuenta; en una orden con cotización, la cotización no cambia sola, «Actualizar la cotización» hace la versión 2 con su PDF, «Enviar» manda la nueva y el enlace viejo lleva a ella; el perfil Taller (sin Pagos) no ve «Editar»; una entregada no lo ofrece.

## 10. Orden de trabajo

1. Reglas y su prueba unitaria. 2. Esquema y acción. 3. La consulta trae la variante de cada línea. 4. El modal y su lugar en la reserva y la orden. 5. E2E, el manual y el registro.

## 11. Criterio de salida

Lint, tipos, unitarias, knip, build y E2E en verde; probado a mano en el celular en una reserva y una orden.

## 12. Decisiones abiertas

Ninguna (quién edita y si vale con cotización: decididas el 17/12).
