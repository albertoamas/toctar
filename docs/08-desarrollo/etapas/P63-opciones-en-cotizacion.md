# P63 Opciones en una cotización (el cliente elige una) — especificación

- **Fase y semana:** D2 Soporte y mejora · diciembre de 2026
- **Estado:** programado (03/12/2026), en revisión en el PR #360
- **Pedido:** 63 de `03-cierre-comercial/registro-de-cambios.md` (incluido)
- **Base:** C2 (cotizaciones), P39 (versión nueva), P31b (cotización rápida), P40 (cotización en pasos), RN-02 (una
  cotización enviada no cambia su precio ni su PDF), D-4 (los precios se copian al cotizar)

## 1. Objetivo
El dueño puede cotizar varias opciones de un mismo servicio (nano cerámico de 1, 2 y 3 años) para que el cliente elija
una. La cotización y el PDF muestran cuánto sale con cada opción, no la suma de todas; y al aceptar se marca la elegida,
así la reserva y la orden llevan solo esa, con el monto correcto.

**Lo que pasa hoy (03/12, cotización 2026-0002 en producción):** el sistema suma todas las líneas (1 año + 2 años +
3 años = 3600 Bs), el PDF dice ese total y la reserva copia las tres líneas a la orden.

## 2. Alcance
- **Incluye:**
  - La regla: **un mismo servicio más de una vez en una versión = opciones, se elige una.** El dueño no marca nada.
  - Nueva cotización, Nueva versión, la ficha, la lista, el PDF y el enlace al cliente con las opciones.
  - "Aceptó" pide la opción elegida y crea la versión aceptada con ella sola.
  - Nueva reserva: una cotización con opciones sin elegir no se reserva directo; lleva a marcar la opción.
- **No incluye:**
  - Opciones entre servicios distintos ("pulido **o** encerado"): no se pidió; quedaría como "opción manual" si hace falta.
  - Cambiar las cotizaciones ya enviadas (RN-02): las de antes de P63 siguen sumando como hasta ahora (§4).

## 3. Reglas que se cumplen
| Regla | Cómo |
|---|---|
| **R1.** Las líneas de un mismo servicio en una versión son un **grupo de opciones**: se elige una | Al guardar la versión, el servidor numera el grupo de cada línea (`grupo_opcion`) según su servicio; nunca lo manda el formulario |
| **R2.** El total de una versión con opciones es el **más bajo posible** (cada grupo con su opción más barata), y se muestra como "Desde …" | Servidor; la base guarda ese total (la regla `total = subtotal − descuento` se mantiene) |
| **R3.** Con **un** grupo, se muestra el total con cada opción ("Con 1 año: 800 Bs") | Interfaz y PDF, calculado de las líneas (función pura `totalesConOpciones`) |
| **R4.** Con **dos o más** grupos, "Desde X hasta Y" (no la tabla de combinaciones) | Interfaz y PDF |
| **R5.** El descuento se resta de cada total; el adelanto sugerido no puede pasar el total más bajo | Zod y servidor |
| **R6.** RN-02: la versión enviada no cambia. **Aceptar con una opción crea una versión nueva** (`aceptada`) con las líneas fijas y la opción elegida de cada grupo; la enviada queda `reemplazada`, con su PDF | Servidor, en una transacción con el bloqueo de la consulta que ya usa "Aceptó" |
| **R7.** Una versión aceptada **nunca** tiene opciones (un grupo por servicio, una línea por grupo) | Servidor; prueba unitaria |
| **R8.** Una versión con opciones no se reserva hasta elegir: Nueva reserva la muestra con "Elegir opción", que lleva a la ficha | Servidor (`sePuedeReservar`) e interfaz |
| **R9.** Volver de Aceptada a Pendiente (sin reserva) vuelve a la versión con opciones | Servidor: la aceptada pasa a `reemplazada` y la anterior vuelve a `enviada` |
| **R10.** Los precios se ven solo con el permiso de Cotizaciones o Pagos (RN-12) | Sin cambios: las mismas pantallas |

## 4. Datos
Migración `0062_opciones_en_cotizacion`:

- `cotizacion_linea.grupo_opcion integer null`: el mismo número en las líneas que son opciones entre sí (1, 2…); `null`
  en una línea fija. Índice no hace falta (se lee por cotización).
- `cotizacion.desde_version integer null`: en una versión aceptada creada al elegir, de qué versión salió (para R9 y para
  decir "Opción elegida de la versión 1").
- Restricción: una versión `aceptada` no tiene dos líneas con el mismo `grupo_opcion` no nulo (se valida en el
  servidor y en una prueba; un índice parcial no puede ver el estado de la cabecera).
- **Las cotizaciones de antes no cambian:** `grupo_opcion` queda `null` y siguen sumando. Si el dueño quiere corregir una
  (como la 2026-0002), hace "Nueva versión": al guardarla, sus líneas repetidas ya forman el grupo.

## 5. Pantallas y rutas

### Nueva cotización y Nueva versión, paso "Servicios y precio"
- Se agrega el mismo servicio otra vez, como hoy. En cuanto un servicio aparece dos veces, sus líneas se juntan en un
  recuadro **"Opciones de Pulido y nano cerámico · el cliente elige una"**, con cada opción y su precio editable.
- El resumen de abajo cambia:
  - Un grupo: "Con 1 año: **800 Bs** · Con 2 años: **1200 Bs** · Con 3 años: **1600 Bs**" (con las líneas fijas
    sumadas y el descuento restado).
  - Dos grupos o más: "Total: desde **X** hasta **Y**".
- Sin opciones, todo igual que hoy.

### Ficha de la cotización
- Las líneas fijas, como hoy. Cada grupo, bajo el subtítulo "Elige una opción", con sus precios.
- Total: como en el resumen de arriba ("Desde 800 Bs" en grande y la línea por opción debajo).
- **"Aceptó"** con opciones abre un modal (`ModalFormulario`) **"¿Qué opción eligió?"**: un grupo de radios por grupo
  (`OpcionesEnTarjetas`), cada opción con su precio y el total que queda. Botón "Aceptar con esta opción". Sin opciones,
  "Aceptó" sigue como hoy, sin modal.
- La versión aceptada muestra arriba "Eligió: Pulido y nano cerámico (2 años)" y su total exacto; la versión con
  opciones queda en el historial de versiones.

### Lista de Cotizaciones
- Total: "desde 800 Bs" en la de opciones (pendiente); el exacto en la aceptada.
- Servicios: "Pulido y nano cerámico (1, 2 o 3 años)" en vez de repetir el servicio.

### PDF y enlace al cliente (`/c/<código>`)
- Las fijas, como hoy. Cada grupo con un subtítulo "Elige una opción" y sus líneas.
- La banda del total dice "Desde 800 Bs"; debajo, con un grupo, una fila por opción "Total con 2 años: 1200 Bs".
- Sin opciones, el PDF de siempre.

### Nueva reserva
- La cotización pendiente con opciones aparece en la lista, sin poder elegirse, con "Primero marca qué opción eligió" y
  el enlace "Elegir opción" a su ficha (el modal de "Aceptó").

## 6. Acciones del servidor
- **`crearCotizacion` y `crearVersion`** (sin cambio de entrada): después de validar, numeran `grupo_opcion` por
  servicio (solo los servicios que se repiten), calculan subtotal y total con la opción más barata de cada grupo
  (R2), y validan el adelanto contra ese total (R5).
- **`cambiarEstado` con `aceptar`**, entrada nueva opcional `opciones: number[]` (ids de las líneas elegidas, Zod:
  enteros positivos, sin repetidos). Si la versión vigente tiene grupos:
  - Exige exactamente una línea por grupo, de esa versión; si no, "Elige una opción de cada servicio."
  - En la misma transacción: crea la versión `n+1` con las líneas fijas y las elegidas (sin grupo), subtotal y total
    exactos, el mismo descuento (si el total queda negativo, "El descuento es mayor que el total de esta opción.") y el
    adelanto recortado al total; la anterior pasa a `reemplazada`; la nueva queda `aceptada` y la consulta,
    `confirmado`. `desde_version` = la de origen. El PDF de la nueva se genera como en P39.
  - Sin grupos, como hoy.
- **Volver a pendiente** (R9): si la aceptada tiene `desde_version`, se marca `reemplazada` y la de origen vuelve a
  `enviada`.
- **`sePuedeReservar`** y `cotizacionesParaReservar`: una `enviada` con grupos no se reserva (R8).

## 7. Componentes y diseño
- `ModalFormulario`, `OpcionesEnTarjetas`, `SeccionConEditar`, `Insignia` (existentes).
- Nuevo: `GrupoOpciones` (el recuadro de opciones en el formulario y en la ficha) y la función pura
  `totalesPorOpcion(lineas, descuento)` en `cotizaciones/reglas.ts`, usada por el formulario, la ficha, el PDF y el
  servidor (una sola cuenta).

## 8. Textos de la interfaz
- Recuadro: "Opciones de {servicio}" · ayuda en una línea: "El cliente elige una."
- Resumen: "Con {opción}: {total}" · "Total: desde {mínimo} hasta {máximo}" · "Desde {mínimo}".
- Modal: título "¿Qué opción eligió?" · botón "Aceptar con esta opción" · éxito "Cotización aceptada con {opción}."
- Ficha aceptada: "Eligió: {servicio} ({opción})".
- Nueva reserva: "Primero marca qué opción eligió." · enlace "Elegir opción".
- PDF: "Elige una opción" · "Desde" · "Total con {opción}".

## 9. Pruebas
- **Unitarias:** `totalesPorOpcion` (sin grupos, un grupo, dos grupos, con descuento); numerar grupos; R5, R7 y R9.
- **E2E:**
  1. Cotizar nano cerámico 1, 2 y 3 años más lavado de interior: la ficha dice "Desde" y el total con cada opción; el
     PDF se genera.
  2. "Aceptó" pide la opción; con 2 años, la versión aceptada tiene dos líneas y el total exacto; la enviada sigue con
     su PDF.
  3. Reservar después de elegir: la orden lleva solo la opción elegida y el saldo correcto.
  4. Nueva reserva no deja reservar la de opciones sin elegir.
  5. Volver a pendiente vuelve a la versión con opciones.
  6. Una cotización de antes (sin grupos) sigue sumando y se reserva como hoy.

## 10. Orden de trabajo
Una rama `p63-opciones-en-cotizacion`, un PR: migración y reglas → servidor → formulario y ficha → PDF y enlace →
Nueva reserva → pruebas. Revisión con `code-review` y capturas en 390, 820 y 1366 px.

## 11. Criterio de salida
Las seis E2E en verde; en pruebas, el dueño cotiza el caso de Pepito y lo reserva con una opción; el PDF se ve bien en
el celular.

## 12. Cómo quedó programado (03/12)
Lo que cambió respecto de lo escrito arriba, al programarlo y verlo en pantalla:

- **Formulario:** las líneas siguen en la misma lista (EditorLista); en vez de un recuadro aparte, un aviso debajo dice
  "Opciones de {servicio}: 1 año, 2 años, 3 años. El cliente elige una; el total se muestra con cada una." El resumen y
  el total del pie dicen "desde" y, con un grupo, el total con cada opción.
- **Una sola cuenta:** `gruposDeOpciones` y `totalesConOpciones` en `cotizaciones/reglas.ts` (no `totalesPorOpcion`);
  los usan el formulario, la ficha, el PDF y el servidor. No hizo falta un componente `GrupoOpciones`.
- **Ficha aceptada:** la línea elegida se ve como cualquier otra (servicio y opción en gris) y los datos de abajo dicen
  "Opción elegida de la versión 1".
- **Lista:** el total dice "desde" en una pendiente con opciones; los servicios siguen como en el resto de las listas
  (el primero y "+ N más").
- **Enlace al cliente:** el de la versión con opciones, cuando ya se eligió, lleva al de la versión aceptada (antes
  habría dicho "tiene una versión nueva").
- **PDF:** con opciones, la fila "Subtotal" sin descuento se quita (repetía el "Desde") y las filas dicen "Con 2 años".
- **Pruebas:** unitarias en `tests/unit/cotizaciones.test.ts` y `pdf-cotizacion.test.ts`; E2E en
  `tests/e2e/p63-opciones.spec.ts` (cotizar, no reservar sin elegir, Aceptó con la opción, enlace, Nueva reserva con el
  total elegido, volver a pendiente, y una sin opciones como siempre).

## 13. Decisiones abiertas
- Ninguna que bloquee. Si más adelante hace falta elegir entre servicios distintos, se agrega un "Hacer opción" manual
  sobre la misma columna `grupo_opcion`.
