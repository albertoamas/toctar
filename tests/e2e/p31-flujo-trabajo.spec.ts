import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { consultar, crearClienteEnBase, crearUsuario, ingresar, ingresarComoDueno, conVolver, enPorReservar, verPorReservar, sinAdelantoEnReserva } from "./apoyo";

// Pedido 31: un trabajo, de la cotización a la entrega (etapas/P31-flujo-de-un-trabajo.md §9). Cotizaciones cotiza y la
// Agenda reserva: "Aceptó", "Por reservar", la Nueva reserva que ofrece las cotizaciones del cliente y los pasos.
// En serie: las del dueño entran con el mismo usuario.
test.describe.configure({ mode: "serial" });

const sufijo = (info: TestInfo) => `${info.project.name === "celular" ? "C" : info.project.name === "iphone" ? "I" : "E"}${info.retry || ""}`;
const telefono = (info: TestInfo, n: number) => `5917${info.project.name === "celular" ? 1 : 2}31${info.retry}0${n}0`;

/**
 * Un día propio de cada prueba, dentro del año que se puede reservar y lejos de los de otras pruebas (hu-30 usa hasta
 * los 320 días): no choca en los espacios.
 */
async function diaPropio(info: TestInfo, n: number): Promise<string> {
  const [{ dia }] = await consultar<{ dia: string }>("select to_char((now() at time zone 'America/La_Paz')::date + $1::int, 'YYYY-MM-DD') as dia", [
    (info.project.name === "celular" ? 345 : 355) + n * 2 + info.retry,
  ]);
  return dia;
}

/** Una cotización pendiente de 700 Bs, con una línea de un servicio propio, para un cliente nuevo. */
async function cotizacionPendiente(info: TestInfo, n: number): Promise<{ consultaId: number; cotizacionId: number; clienteId: number; vehiculoId: number; numero: string; cliente: string }> {
  const s = sufijo(info);
  const servicio = `Flujo ${s}`;
  await consultar(
    `with sv as (
       insert into servicio (nombre, slug, resumen, orden, duracion_dias) values ($1, $2, 'Servicio de prueba del flujo.', 99, 1)
       on conflict do nothing returning id
     ), v as (insert into variante (servicio_id, nombre, orden) select id, 'Única', 1 from sv returning id)
     insert into precio (variante_id, tamano_id, monto, created_by)
     select v.id, (select id from tamano_vehiculo order by orden limit 1), 700, (select id from usuario where nombre_usuario = 'dueno') from v`,
    [servicio, `flujo-${s.toLowerCase()}`],
  );
  const cliente = `Flujo ${n} ${s}`;
  const placa = `FL31${s}${n}`;
  const clienteId = await crearClienteEnBase({ nombre: cliente, telefono: telefono(info, n), placa });
  const numero = `2031-${s}${n}`;
  const [c] = await consultar<{ consulta: number; cotizacion: number; vehiculo: number }>(
    `with q as (
       insert into consulta (cliente_id, vehiculo_id, estado, created_by)
       select v.cliente_id, v.id, 'cotizado', v.created_by from vehiculo v where v.placa = $1 returning id, vehiculo_id, created_by
     ), c as (
       insert into cotizacion (consulta_id, numero, version, es_estimado, subtotal, descuento, total, adelanto_sugerido, valida_hasta,
         condiciones, garantia, formas_pago, datos_documento, created_by)
       select q.id, $2, 1, false, 700, 0, 700, 0, (now() at time zone 'America/La_Paz')::date + 15, 'c', 'g', 'f', '{}'::jsonb, q.created_by from q returning id
     ), l as (
       insert into cotizacion_linea (cotizacion_id, variante_id, tamano_id, descripcion, precio_sugerido, precio, orden)
       select c.id, (select v.id from variante v join servicio s on s.id = v.servicio_id where s.nombre = $3),
         (select id from tamano_vehiculo order by orden limit 1), $3, 700, 700, 0 from c returning cotizacion_id
     )
     select (select id from q) as consulta, (select cotizacion_id from l) as cotizacion, (select vehiculo_id from q) as vehiculo`,
    [placa, numero, servicio],
  );
  return { consultaId: c.consulta, cotizacionId: c.cotizacion, clienteId, vehiculoId: c.vehiculo, numero, cliente };
}

const pasoActual = (page: Page) => page.getByRole("navigation", { name: "Pasos del trabajo" }).locator('[aria-current="step"]');

/** Elige el día y reserva sin adelanto. */
async function reservar(page: Page, dia: string) {
  await page.getByLabel("Ingresa el").fill(dia);
  // Con Pagos, el adelanto va en su paso (20/11): "No, sin adelanto"
  if (await page.getByRole("button", { name: "Siguiente: adelanto" }).count()) await sinAdelantoEnReserva(page);
  await page.getByRole("button", { name: "Reservar" }).click();
  await expect(page).toHaveURL(/\/panel\/reservas\/\d+\?agendada=1(?:[?&]volver=[^&#]*)?$/);
}

test("«Aceptó» la deja en Por reservar de la Agenda; desde ahí se reserva y «Volver» lleva a la Agenda", async ({ page }, info) => {
  const c = await cotizacionPendiente(info, 1);
  const dia = await diaPropio(info, 1);
  await ingresarComoDueno(page);
  await page.goto(`/panel/cotizaciones/${c.consultaId}`);
  // Pendiente: Cotizaciones solo cotiza, el paso siguiente es uno solo y no lleva a reservar. Sin los pasos del trabajo
  // todavía (23/11): el cliente decide, puede rechazarla
  // Los pasos, también en la pendiente (30/11): en "Cotizada"
  await expect(pasoActual(page)).toContainText("Cotizada");
  await expect(page.getByRole("link", { name: /reservar/i })).toHaveCount(0);

  await page.getByRole("button", { name: "Aceptó", exact: true }).click();
  await expect(page.getByText("Cotización aceptada. Queda en Por reservar hasta que tenga fecha.")).toBeVisible();
  // Sin fecha: lo dice el paso siguiente, "Reservar" (30/11, sin la alerta en la ficha)
  await expect(page.getByRole("link", { name: "Reservar", exact: true })).toBeVisible();
  await expect(pasoActual(page)).toContainText("Aceptada");
  // El atajo, a la reserva de la Agenda
  await expect(page.getByRole("link", { name: "Reservar", exact: true })).toHaveAttribute("href", new RegExp(`^/panel/reservas/nueva\\?cotizacion=${c.cotizacionId}&volver=`));
  // El aviso no tapa el atajo (pulido 13.23): en la computadora va abajo a la derecha (antes caía encima y, con el mouse
  // sobre él, no se iba); en el celular va arriba, y el atajo, grande debajo de los pasos (C6), tampoco queda debajo
  {
    const toast = page.locator("[data-sonner-toast]").first();
    await expect(toast).toBeVisible();
    const caja = (await toast.boundingBox())!;
    const atajo = (await page.getByRole("link", { name: "Reservar", exact: true }).boundingBox())!;
    const sePisan = caja.x < atajo.x + atajo.width && atajo.x < caja.x + caja.width && caja.y < atajo.y + atajo.height && atajo.y < caja.y + caja.height;
    expect(sePisan).toBe(false);
  }
  const [antes] = await consultar<{ con: string; cot: string }>(
    "select q.estado as con, c.estado as cot from consulta q join cotizacion c on c.consulta_id = q.id where q.id = $1",
    [c.consultaId],
  );
  expect(antes).toEqual({ con: "confirmado", cot: "aceptada" });

  // En "Por reservar" (recorrido visual, 01/12; la dirección de antes, ?vista=aceptadas, lleva ahí); en
  // Inicio, directo a la reserva
  await page.goto("/panel/cotizaciones?vista=aceptadas");
  await expect(page).toHaveURL(/\?vista=reservar$/);
  const tarjeta = page.getByRole("list", { name: "Cotizaciones" }).getByRole("listitem").filter({ hasText: c.cliente });
  await expect(tarjeta).toContainText("Aceptada hoy");
  // Sin fecha, se reserva desde la misma tarjeta (23/11)
  await expect(tarjeta.getByRole("link", { name: "Reservar" })).toHaveAttribute("href", new RegExp(`/panel/reservas/nueva\\?cotizacion=${c.cotizacionId}`));
  // Inicio, una fila por tipo (18/11): con una sola aceptada sin fecha, la fila lleva directo a reservarla; con varias
  // (las que dejan otras pruebas), dice cuántas y lleva a la Agenda, donde están en "Por reservar"
  await page.goto("/panel");
  const una = page.getByRole("link").filter({ hasText: "Cotización aceptada de" });
  const varias = page.getByRole("link").filter({ hasText: /\d+ aceptadas sin fecha/ });
  await expect(una.or(varias)).toHaveCount(1);
  await expect(una.or(varias)).toContainText("Reservar");
  if ((await una.count()) > 0) await expect(una).toHaveAttribute("href", conVolver(`/panel/reservas/nueva?cotizacion=${c.cotizacionId}`));
  else await expect(varias).toHaveAttribute("href", "/panel/reservas");

  // En la Agenda, en "Por reservar", con el total para quien ve montos
  await page.goto("/panel/reservas");
  const porReservar = await verPorReservar(page);
  const fila = porReservar.getByRole("link").filter({ hasText: c.cliente });
  await expect(fila).toContainText("700 Bs");
  await fila.click();
  // "Volver" lleva a Reservas, a la misma vista ("Por reservar", 30/11)
  await expect(page).toHaveURL(new RegExp(`cotizacion=${c.cotizacionId}&volver=%2Fpanel%2Freservas%3F.*ver%3Dpor-reservar$`));
  await expect(page.getByRole("main").getByRole("link", { name: "Volver a Reservas" })).toHaveAttribute("href", /^\/panel\/reservas\?.*ver=por-reservar$/);
  await reservar(page, dia);
  // El aviso flotante dice qué pasó, y no se repite al recargar
  const aviso = page.getByText(/^Reservada para el /);
  await expect(aviso).toBeVisible();
  await expect(pasoActual(page)).toContainText("Reservada");
  await page.reload();
  await expect(pasoActual(page)).toContainText("Reservada");
  await expect(aviso).toHaveCount(0);

  // Reservada: sale de "Por reservar" y no se vuelve a reservar ni a cambiar desde la cotización
  await page.goto("/panel/reservas");
  await expect(await enPorReservar(page, c.cliente)).toHaveCount(0);
  await page.goto(`/panel/cotizaciones/${c.consultaId}`);
  await expect(page.getByRole("link", { name: /reservar/i })).toHaveCount(0);
  await expect(page.getByRole("main").getByText("Sin fecha", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Más" })).toHaveCount(0);
});

test("una aceptada sin fecha vuelve a pendiente desde «Más», con su versión vigente, y sale de Por reservar", async ({ page }, info) => {
  const c = await cotizacionPendiente(info, 2);
  await ingresarComoDueno(page);
  await page.goto(`/panel/cotizaciones/${c.consultaId}`);
  await page.getByRole("button", { name: "Aceptó", exact: true }).click();
  await expect(page.getByRole("link", { name: "Reservar", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Más" }).click();
  await page.getByRole("menuitem", { name: "Volver a pendiente" }).click();
  await page.getByRole("button", { name: "Sí, volver a pendiente" }).click();
  await expect(page.getByText("La cotización volvió a pendiente.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Aceptó", exact: true })).toBeVisible();
  const [r] = await consultar<{ con: string; cot: string }>(
    "select q.estado as con, c.estado as cot from consulta q join cotizacion c on c.consulta_id = q.id where q.id = $1",
    [c.consultaId],
  );
  expect(r).toEqual({ con: "cotizado", cot: "enviada" });
  await page.goto("/panel/reservas");
  await expect(await enPorReservar(page, c.cliente)).toHaveCount(0);
});

test("Nueva reserva ofrece las cotizaciones del vehículo: los precios llegan sin escribirlos", async ({ page }, info) => {
  const c = await cotizacionPendiente(info, 3);
  const dia = await diaPropio(info, 3);
  await ingresarComoDueno(page);
  await page.goto(`/panel/reservas/nueva?cliente=${c.clienteId}&vehiculo=${c.vehiculoId}`);
  const suyas = page.getByRole("list", { name: "Sus cotizaciones" });
  await expect(suyas.getByRole("link")).toHaveCount(1);
  await expect(suyas).toContainText("700 Bs");
  // También se puede armar una sin cotización
  await expect(page.getByRole("button", { name: "Reserva sin cotización" })).toBeVisible();
  // Plegada: lo común es usar la cotización, y no se ofrece seguir sin elegir los servicios
  await expect(page.getByRole("button", { name: "Reservar" })).toBeHidden();
  await expect(page.getByRole("button", { name: /^Siguiente/ })).toBeHidden();
  // Empezada una sin cotización, "Siguiente" queda aunque se quite el último servicio, y dice qué falta
  // Se abre con la primera fila lista para elegir (pulido final del 09/11)
  await page.getByRole("button", { name: "Reserva sin cotización" }).click();
  await expect(page.getByLabel("Servicio 1", { exact: true })).toBeFocused();
  // Armando una sin cotización, la lista de cotizaciones se va (20/11)
  await expect(suyas).toBeHidden();
  await page.getByRole("button", { name: "Quitar servicio 1" }).click();
  await page.getByRole("button", { name: "Siguiente: fecha" }).click();
  await expect(page.getByText("Agrega al menos un servicio.")).toBeVisible();
  // "Usar una de sus cotizaciones" vuelve a la lista
  await page.getByRole("button", { name: "Usar una de sus cotizaciones" }).click();
  await suyas.getByRole("link").click();
  // Va a la fecha, con "Servicios" en el indicador para volver a elegir (pedido 41; 20/11)
  await expect(page).toHaveURL(new RegExp(`cotizacion=${c.cotizacionId}&cliente=${c.clienteId}&vehiculo=${c.vehiculoId}(?:&volver=[^&#]*)?$`));
  await expect(page.getByRole("navigation", { name: "Pasos de la reserva" }).locator('[aria-current="step"]')).toHaveText("Fecha");
  await expect(page.getByRole("navigation", { name: "Pasos de la reserva" }).getByRole("link", { name: "Ir al paso Servicios" })).toHaveAttribute("href", conVolver(`/panel/reservas/nueva?cliente=${c.clienteId}&vehiculo=${c.vehiculoId}`));
  // "Atrás" vuelve a ese paso, como en los otros caminos (hallazgo 10)
  await expect(page.getByRole("link", { name: "Atrás" })).toHaveAttribute("href", conVolver(`/panel/reservas/nueva?cliente=${c.clienteId}&vehiculo=${c.vehiculoId}`));
  await reservar(page, dia);
  const [r] = await consultar<{ lineas: number; con: string }>(
    "select (select count(*)::int from trabajo_linea l where l.trabajo_id = t.id) as lineas, q.estado as con from trabajo t join consulta q on q.id = t.consulta_id where t.cotizacion_id = $1",
    [c.cotizacionId],
  );
  expect(r).toEqual({ lineas: 1, con: "confirmado" });
  // Reservada, ya no se ofrece
  await page.goto(`/panel/reservas/nueva?cliente=${c.clienteId}&vehiculo=${c.vehiculoId}`);
  await expect(page.getByRole("list", { name: "Sus cotizaciones" })).toHaveCount(0);
});

test("el encargado sin Pagos elige al cliente y reserva su cotización, sin ver montos", async ({ page }, info) => {
  const c = await cotizacionPendiente(info, 4);
  const dia = await diaPropio(info, 4);
  const usuario = `enc-p31-${sufijo(info).toLowerCase()}`;
  await crearUsuario({ usuario, nombre: "Encargado del flujo", contrasena: "encargado-123", rol: "encargado", permisos: ["agenda"] });
  await ingresar(page, usuario, "encargado-123");
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto(`/panel/reservas/nueva?cliente=${c.clienteId}&vehiculo=${c.vehiculoId}`);
  const suyas = page.getByRole("list", { name: "Sus cotizaciones" });
  await expect(suyas.getByRole("link")).toHaveCount(1);
  await expect(suyas).not.toContainText("Bs");
  // Sin Pagos no arma una sin cotización
  await expect(page.getByRole("button", { name: "Reserva sin cotización" })).toHaveCount(0);
  await suyas.getByRole("link").click();
  // Sin Cotizaciones, "Volver" lleva a la Agenda
  await expect(page.getByRole("main").getByRole("link", { name: "Volver a Reservas" })).toBeVisible();
  await reservar(page, dia);
  await expect(page.getByText(/Bs/)).toHaveCount(0);
});
