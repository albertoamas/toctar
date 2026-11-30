import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { abrirWhatsApp, consultar, crearClienteEnBase, crearOrdenLista, crearUsuario, entregarSinFirma, ingresar, ingresarComoDueno, PERFIL_TALLER, conVolver, sinAdelantoEnReserva, rutaDeVehiculo } from "./apoyo";

// HU-38 Recordatorios de mantenimiento (flujo crítico 5). Especificación: docs/08-desarrollo/etapas/C4-taller-entrega.md §9.
// Los recordatorios van directo a la base, colgados de una orden entregada en el pasado (no ocupa espacio). Las reservas
// que se agendan, en días propios (352 o 356: se agenda hasta un año adelante y los anteriores los usan otras pruebas). Otras pruebas también dejan recordatorios: cada una mira
// solo sus filas, por la placa. WhatsApp no se abre de verdad: la prueba responde por wa.me.
test.describe.configure({ mode: "serial" });

const sufijo = (info: TestInfo) => (info.project.name === "celular" ? "c" : "e");
const telefono = (info: TestInfo, n: number) => `5917${info.project.name === "celular" ? 5 : 6}3800${n}0`;
/** Hoy en Bolivia (la base corre en UTC: de noche ya sería mañana). */
const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());

const dia = async (desplazamiento: number) => (await consultar<{ d: string }>("select to_char($1::date + $2::int, 'YYYY-MM-DD') as d", [hoy(), desplazamiento]))[0].d;
const diaPropio = (info: TestInfo) => dia(info.project.name === "celular" ? 352 : 356);

/** Un recordatorio de "Pulido y nano cerámico" que vence dentro de `dias` (negativo: ya venció). Devuelve su id. */
async function recordatorio(placa: string, dias: number): Promise<number> {
  const [{ id }] = await consultar<{ id: number }>(
    `with t as (
       insert into trabajo (sucursal_id, cliente_id, vehiculo_id, fecha_inicio, fecha_fin, estado, recibido_at, listo_at, entregado_at, created_by)
       select e.sucursal_id, v.cliente_id, v.id, (now() at time zone 'America/La_Paz')::date - 100, (now() at time zone 'America/La_Paz')::date - 100, 'entregado', now(), now(), now() - interval '100 days', v.created_by
       from vehiculo v, (select id as sucursal_id from sucursal order by id limit 1) e where v.placa = $1 returning id, cliente_id, vehiculo_id
     )
     insert into recordatorio_mantenimiento (trabajo_origen_id, cliente_id, vehiculo_id, servicio_id, servicio_mantenimiento_id, intervalo_meses, fecha_programada)
     select t.id, t.cliente_id, t.vehiculo_id, (select id from servicio where slug = 'pulido-y-nano-ceramico'),
       (select id from servicio where slug = 'mantenimiento-del-nano-ceramico'), 3, $2::date + $3::int from t returning id`,
    [placa, hoy(), dias],
  );
  return id;
}

const estadoDe = async (id: number) =>
  (await consultar<{ estado: string; nota: string | null; avisado: boolean; trabajo: number | null }>(
    "select estado, nota, avisado_por is not null as avisado, trabajo_agendado_id as trabajo from recordatorio_mantenimiento where id = $1",
    [id],
  ))[0];

/** "2026-12-05" → "Diciembre 2026": el grupo de "Más adelante" (pedido 20). */
const mes = (fecha: string) => {
  const t = new Intl.DateTimeFormat("es-BO", { timeZone: "UTC", month: "long", year: "numeric" }).formatToParts(new Date(`${fecha}T12:00:00Z`));
  const m = t.find((p) => p.type === "month")!.value;
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${t.find((p) => p.type === "year")!.value}`;
};

// Una sola línea de tiempo (30/11): "Atrasados", "Próximos 15 días" y cada mes plegado; arriba, "Sin avisar" (por defecto),
// "Avisados" y "Todos"
const vencidos = (page: Page) => page.getByRole("list", { name: /^Atrasados/ });
const proximos = (page: Page) => page.getByRole("list", { name: "Próximos 15 días" });

test("vencidos y próximos; avisar, no le interesa y reservar (y al cancelar la reserva, vuelve)", async ({ page }, info) => {
  const s = sufijo(info);
  const [placaV, placaP, placaN, placaL] = [1, 2, 3, 4].map((n) => `MT38${s.toUpperCase()}${n}`);
  const clienteV = await crearClienteEnBase({ nombre: `Lucía Vencida ${s}`, telefono: telefono(info, 1), placa: placaV });
  await crearClienteEnBase({ nombre: `Próximo ${s}`, telefono: telefono(info, 2), placa: placaP });
  await crearClienteEnBase({ nombre: `No Quiere ${s}`, telefono: telefono(info, 3), placa: placaN });
  await crearClienteEnBase({ nombre: `Lejano ${s}`, telefono: telefono(info, 4), placa: placaL });
  const vencido = await recordatorio(placaV, -10);
  await recordatorio(placaP, 5);
  const noQuiere = await recordatorio(placaN, 7);
  await recordatorio(placaL, 16);

  await ingresarComoDueno(page);
  await page.getByRole("link", { name: "Mantenimientos" }).first().click();
  await expect(page).toHaveURL(/\/panel\/mantenimientos$/);

  const filaV = vencidos(page).getByRole("listitem").filter({ hasText: placaV });
  await expect(filaV).toContainText(`Lucía Vencida ${s}`);
  await expect(filaV).toContainText("Pulido y nano cerámico");
  await expect(filaV).toContainText("venció hace 10 días", { ignoreCase: true });
  // Sin avisar: lo dice el filtro elegido
  await expect(page.getByRole("navigation", { name: "Mostrar" }).getByRole("link", { name: /^Sin avisar/ })).toHaveAttribute("aria-current", "page");
  await expect(proximos(page).getByRole("listitem").filter({ hasText: placaP })).toContainText("vence en 5 días", { ignoreCase: true });
  // A 16 días todavía no se avisa: está más abajo, bajo su mes plegado (pedido 20; 30/11, en la misma línea de tiempo)
  await expect(page.getByText(placaL)).toBeHidden();
  const nombreMes = mes(await dia(16));
  await page.locator("summary").filter({ hasText: nombreMes }).click();
  const lejano = page.getByRole("list", { name: new RegExp(`^${nombreMes}, \\d+ mantenimientos?$`) }).getByRole("listitem").filter({ hasText: placaL });
  await expect(lejano).toContainText("vence en 16 días", { ignoreCase: true });
  // Todavía no le toca: no se avisa (se agenda o se cierra)
  await expect(lejano.getByRole("button", { name: "Avisar por WhatsApp" })).toHaveCount(0);
  await expect(lejano.getByRole("link", { name: "Reservar" })).toBeVisible();

  // Avisar: abre WhatsApp con el mensaje y queda registrado
  const enlace = await abrirWhatsApp(page, filaV.getByRole("button", { name: "Avisar por WhatsApp" }));
  expect(enlace).toMatch(/^https:\/\/wa\.me\/591\d{8}\?text=/);
  expect(enlace).toContain(`Hola Lucía, te escribimos de`);
  expect(enlace).toContain(`a tu vehículo (placa ${placaV}) le toca el mantenimiento de Pulido y nano cerámico. ¿Te agendamos un día?`);
  await expect.poll(async () => (await estadoDe(vencido)).avisado).toBe(true);
  expect(await estadoDe(vencido)).toMatchObject({ estado: "avisado", avisado: true });
  // Avisado, sale de "Sin avisar" y queda en "Avisados", con cuándo y quién, y "Volver a avisar"
  await expect(filaV).toHaveCount(0);
  await page.goto("/panel/mantenimientos?mostrar=avisados");
  await expect(filaV).toContainText(/Avisado el \d{2}\/\d{2} a las \d{2}:\d{2} por Dueño de prueba/);
  await expect(filaV.getByRole("button", { name: "Volver a avisar" })).toBeVisible();
  await page.goto("/panel/mantenimientos");

  // No le interesa, con nota: se cierra y deja la lista
  const filaN = proximos(page).getByRole("listitem").filter({ hasText: placaN });
  // En el "⋯" de la fila (C7, 18/11): se usa poco
  await filaN.getByRole("button", { name: /^Más: / }).click();
  await page.getByRole("menuitem", { name: "No le interesa" }).click();
  // En un modal, con el foco en "Volver": un Enter no lo cierra sin querer (pulido 12.2)
  const cerrar = page.getByRole("dialog", { name: "No le interesa" });
  await expect(cerrar.getByRole("button", { name: "Volver" })).toBeFocused();
  await cerrar.getByLabel("Nota (opcional)").fill("Vendió el vehículo");
  await cerrar.getByRole("button", { name: "Sí, no le interesa" }).click();
  await expect(page.getByText("Listo: no se le volverá a avisar.")).toBeVisible();
  await expect(page.getByText(placaN)).toHaveCount(0);
  expect(await estadoDe(noQuiere)).toMatchObject({ estado: "no_interesado", nota: "Vendió el vehículo" });
  // En "Cerrados", con su nota (pedido 20)
  await page.goto("/panel/mantenimientos?vista=cerrados");
  const cerradoN = page.getByRole("list", { name: "Cerrados" }).getByRole("listitem").filter({ hasText: placaN });
  await expect(cerradoN).toContainText("No le interesa");
  await expect(cerradoN).toContainText("Nota: Vendió el vehículo");
  // Cerrado, ya no se agenda desde un enlace viejo
  const [{ clienteN, vehiculoN }] = await consultar<{ clienteN: number; vehiculoN: number }>("select cliente_id as \"clienteN\", vehiculo_id as \"vehiculoN\" from recordatorio_mantenimiento where id = $1", [noQuiere]);
  await page.goto(`/panel/agenda/nueva?cliente=${clienteN}&vehiculo=${vehiculoN}&recordatorio=${noQuiere}`);
  await expect(page.getByText("Ese mantenimiento ya se reservó o se cerró.")).toBeVisible();

  // Reservar: una reserva directa del cliente y su vehículo, con el aviso del mantenimiento (ya avisado: en "Avisados")
  await page.goto("/panel/mantenimientos?mostrar=avisados");
  await filaV.getByRole("link", { name: "Reservar" }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/agenda/nueva\\?cliente=${clienteV}&vehiculo=\\d+&recordatorio=${vencido}(?:[?&]volver=[^&#]*)?$`));
  // El mantenimiento que se agenda, con su vencimiento en una insignia (pulido 10.2)
  // Solo lo visible: Next deja la página de Mantenimientos oculta en el documento, con el mismo texto
  await expect(page.getByText("Mantenimiento de Pulido y nano cerámico", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByText(/^Venció el \d{2}\/\d{2}(\/\d{4})?$/)).toBeVisible();
  // Dentro de la tarjeta "Reserva para", no suelto entre tarjetas (hallazgo 10)
  await expect(page.getByRole("region", { name: "Reserva para" })).toContainText("Mantenimiento de Pulido y nano cerámico");
  // Desde un mantenimiento no se cambia el cliente: el recordatorio es suyo
  await expect(page.getByRole("link", { name: "Cambiar" })).toHaveCount(0);
  // Llega con su servicio de mantenimiento ya elegido (pedido 21). Es un servicio cobrado del catálogo (RN-09); el precio,
  // el que ponga el dueño (según evaluación)
  await expect(page.getByLabel("Servicio 1", { exact: true })).toHaveValue(/\d+/);
  await expect(page.getByLabel("Servicio 1", { exact: true }).locator("option:checked")).toHaveText("Mantenimiento del nano cerámico");
  // Según evaluación, sin precio: empieza en Servicios para escribirlo (pedido 41)
  await page.getByLabel("Precio del servicio 1").fill("350");
  await page.getByRole("button", { name: "Siguiente: fecha" }).click();
  // Empezó en los servicios (sin precio): "Atrás" vuelve a ellos (hallazgo 10)
  await expect(page.getByRole("button", { name: "Atrás" })).toBeVisible();
  await page.getByLabel("Ingresa el").fill(await diaPropio(info));
  await sinAdelantoEnReserva(page);
  await page.getByRole("button", { name: "Reservar" }).click();
  await expect(page).toHaveURL(/\/panel\/agenda\/\d+\?agendada=1(?:[?&]volver=[^&#]*)?$/);
  const reservaId = Number(new URL(page.url()).pathname.split("/").at(-1));
  expect(await estadoDe(vencido)).toMatchObject({ estado: "agendado", trabajo: reservaId });

  // Ya no está abierto; en la ficha del cliente, agendado y con su reserva
  await page.goto("/panel/mantenimientos?mostrar=todos");
  await expect(page.getByRole("heading", { level: 1, name: "Mantenimientos" })).toBeVisible();
  await expect(page.getByText(placaV)).toHaveCount(0);
  // En "Cerrados", agendado y con su reserva (pedido 20)
  await page.goto("/panel/mantenimientos?vista=cerrados");
  const cerradoV = page.getByRole("list", { name: "Cerrados" }).getByRole("listitem").filter({ hasText: placaV });
  await expect(cerradoV).toContainText("Reservado");
  await expect(cerradoV.getByRole("link", { name: "Ver la reserva" })).toHaveAttribute("href", conVolver(`/panel/agenda/${reservaId}`));
  // En la ficha de su vehículo (26/11: ya no en la del cliente)
  await page.goto(await rutaDeVehiculo(placaV));
  const delCliente = page.getByRole("list", { name: "Mantenimientos" }).getByRole("listitem");
  await expect(delCliente).toContainText("Pulido y nano cerámico");
  await expect(delCliente).toContainText("Reservado");
  // La fila entera abre su reserva (26/11)
  await expect(delCliente.getByRole("link", { name: "Pulido y nano cerámico: ver la reserva" })).toHaveAttribute("href", conVolver(`/panel/agenda/${reservaId}`));

  // Si la reserva se cancela, el mantenimiento vuelve a la lista como estaba: avisado
  await page.goto(`/panel/agenda/${reservaId}`);
  // Desde "Más" (pulido 10.3)
  await page.getByRole("button", { name: "Más" }).click();
  await page.getByRole("menuitem", { name: "Cancelar reserva" }).click();
  const form = page.getByRole("form", { name: "Cancelar reserva" });
  await form.getByLabel("Motivo").fill("No pudo venir");
  await form.getByRole("button", { name: "Cancelar reserva" }).click();
  await expect(page.getByText("Reserva cancelada.")).toBeVisible();
  expect(await estadoDe(vencido)).toMatchObject({ estado: "avisado", trabajo: null });
  await page.goto("/panel/mantenimientos?mostrar=avisados");
  await expect(vencidos(page).getByRole("listitem").filter({ hasText: placaV })).toContainText(/Avisado el/);
});

test("solo con Mantenimientos se entra; sin Agenda y Pagos no se agenda; el perfil Taller no entra", async ({ page }, info) => {
  const s = sufijo(info);
  const placa = `MT38${s.toUpperCase()}5`;
  const clienteId = await crearClienteEnBase({ nombre: `Permisos ${s}`, telefono: telefono(info, 5), placa });
  const id = await recordatorio(placa, -2);
  await crearUsuario({ usuario: `mant-hu38-${s}`, nombre: "Encargada de mantenimientos", contrasena: "encargado-123", rol: "encargado", permisos: ["mantenimientos"] });
  await ingresar(page, `mant-hu38-${s}`, "encargado-123");
  await expect(page).toHaveURL(/\/panel$/);
  await page.getByRole("link", { name: "Mantenimientos" }).first().click();
  const fila = vencidos(page).getByRole("listitem").filter({ hasText: placa });
  await expect(fila.getByRole("button", { name: "Avisar por WhatsApp" })).toBeVisible();
  await expect(fila.getByRole("button", { name: /^Más: / })).toBeVisible();
  // La reserva directa lleva precios: la arma quien ve agenda y pagos
  await expect(fila.getByRole("link", { name: "Reservar" })).toHaveCount(0);

  await page.context().clearCookies();
  await crearUsuario({ usuario: `caja-hu38-${s}`, nombre: "Encargado de caja", contrasena: "encargado-123", rol: "encargado", permisos: ["pagos", "agenda"] });
  await ingresar(page, `caja-hu38-${s}`, "encargado-123");
  await expect(page).toHaveURL(/\/panel$/);
  await expect(page.getByRole("link", { name: "Mantenimientos" })).toHaveCount(0);
  await page.goto("/panel/mantenimientos");
  await expect(page).toHaveURL(/\/panel\/sin-acceso$/);
  // Con un enlace de "Reservar" (de otra persona), se dice por qué no
  const [{ vehiculoId }] = await consultar<{ vehiculoId: number }>('select vehiculo_id as "vehiculoId" from recordatorio_mantenimiento where id = $1', [id]);
  await page.goto(`/panel/agenda/nueva?cliente=${clienteId}&vehiculo=${vehiculoId}&recordatorio=${id}`);
  await expect(page.getByText("Los mantenimientos los reserva el dueño o quien tiene «Mantenimientos».")).toBeVisible();

  await page.context().clearCookies();
  await crearUsuario({ usuario: `taller-hu38-${s}`, nombre: "Chico del taller", contrasena: "taller-123", rol: "encargado", permisos: PERFIL_TALLER });
  await ingresar(page, `taller-hu38-${s}`, "taller-123");
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto("/panel/mantenimientos");
  await expect(page).toHaveURL(/\/panel\/sin-acceso$/);
});

// Pedido 21: los planes de mantenimiento (P21-planes-mantenimiento.md §9)
test("entregar el mantenimiento lo deja hecho y programa el siguiente con la frecuencia del plan, aunque viniera por su cuenta", async ({ page }, info) => {
  const s = sufijo(info);
  const placa = `MT38${s.toUpperCase()}6`;
  await crearClienteEnBase({ nombre: `Plan ${s}`, telefono: telefono(info, 6), placa });
  const plan = await recordatorio(placa, 3);
  // Este vehículo, cada 2 meses (editado en su ficha)
  await consultar("update recordatorio_mantenimiento set intervalo_meses = 2 where id = $1", [plan]);
  // Vino por su cuenta: una orden del mantenimiento que no se agendó desde Mantenimientos
  const orden = await crearOrdenLista({ placa, dias: info.project.name === "celular" ? 370 : 372, precio: 300, pagado: 300, servicio: "mantenimiento-del-nano-ceramico" });
  const [{ proximo, iso }] = await consultar<{ proximo: string; iso: string }>(
    "select to_char(($1::date + interval '2 months')::date, 'DD/MM/YYYY') as proximo, to_char(($1::date + interval '2 months')::date, 'YYYY-MM-DD') as iso",
    [hoy()],
  );

  await ingresarComoDueno(page);
  await page.goto(`/panel/ordenes/${orden}/entregar`);
  // Lo anticipa con la misma regla que la entrega
  await expect(page.getByText("Queda hecho el mantenimiento de Pulido y nano cerámico.")).toBeVisible();
  await expect(page.getByText(`Se programará: Mantenimiento del nano cerámico, el ${proximo}.`)).toBeVisible();
  await entregarSinFirma(page);
  await page.getByRole("form", { name: "Entregar vehículo" }).getByRole("button", { name: "Entregar vehículo" }).click();
  await expect(page.getByRole("list", { name: "Historial de la orden" }).getByText("Vehículo entregado.", { exact: true })).toBeVisible();

  const filas = await consultar<{ id: number; estado: string; hecho: number | null; cada: number; fecha: string }>(
    `select id, estado, trabajo_hecho_id as hecho, intervalo_meses as cada, to_char(fecha_programada, 'YYYY-MM-DD') as fecha
     from recordatorio_mantenimiento where vehiculo_id = (select id from vehiculo where placa = $1) order by id`,
    [placa],
  );
  expect(filas).toEqual([
    expect.objectContaining({ id: plan, estado: "hecho", hecho: orden, cada: 2 }),
    expect.objectContaining({ estado: "pendiente", hecho: null, cada: 2, fecha: iso }),
  ]);
  // En "Cerrados", hecho y con la orden que lo hizo
  await page.goto("/panel/mantenimientos?vista=cerrados");
  const cerrado = page.getByRole("list", { name: "Cerrados" }).getByRole("listitem").filter({ hasText: placa });
  await expect(cerrado).toContainText("Hecho");
  await expect(cerrado.getByRole("link", { name: "Ver la orden" })).toHaveAttribute("href", conVolver(`/panel/ordenes/${orden}`));
});

test("en la ficha del vehículo: agregar un mantenimiento anterior al sistema, editar el plan y terminarlo", async ({ page }, info) => {
  const s = sufijo(info);
  const placa = `MT38${s.toUpperCase()}7`;
  await crearClienteEnBase({ nombre: `Anterior ${s}`, telefono: telefono(info, 7), placa });
  await ingresarComoDueno(page);
  await page.goto(await rutaDeVehiculo(placa));

  // Se hizo el cerámico hace 100 días: con 3 meses, ya venció y queda por avisar
  const agregar = page.getByRole("dialog", { name: "Agregar mantenimiento" });
  const cargar = async () => {
    await page.getByRole("button", { name: "Agregar mantenimiento" }).click();
    await agregar.getByLabel("Servicio que se hizo").selectOption({ label: "Pulido y nano cerámico" });
    await expect(agregar.getByLabel("Cada", { exact: true })).toHaveValue("3");
    await agregar.getByLabel("Cuándo se hizo").fill(await dia(-100));
    await expect(agregar.getByText(/^Próximo mantenimiento: \d{2}\/\d{2}\/\d{4} \(ya venció: queda por avisar\)$/)).toBeVisible();
    await agregar.getByRole("button", { name: "Agregar mantenimiento" }).click();
  };
  await cargar();
  await expect(page.getByText("Mantenimiento agregado.")).toBeVisible();
  await expect(agregar).toHaveCount(0);
  // Un solo vehículo: la fila sin su placa (26/11); es la única de su lista
  const fila = page.getByRole("list", { name: "Mantenimientos" }).getByRole("listitem");
  await expect(fila).toHaveCount(1);
  await expect(fila).toContainText(/cada 3 meses/i);
  await expect(fila).toContainText("Por avisar");
  // El mismo otra vez no se duplica
  await cargar();
  await expect(agregar.getByText("Ese vehículo ya tiene un mantenimiento de ese servicio por hacer: está en su lista.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("/panel/mantenimientos");
  await expect(vencidos(page).getByRole("listitem").filter({ hasText: placa })).toContainText("cada 3 meses");

  // Editar: cada 2 meses y otra fecha
  await page.goto(await rutaDeVehiculo(placa));
  await fila.getByRole("button", { name: "Más" }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  const editar = page.getByRole("dialog", { name: "Mantenimiento de Pulido y nano cerámico" });
  await editar.getByLabel("Cada", { exact: true }).fill("2");
  const proximo = await dia(20);
  await editar.getByLabel("Próximo mantenimiento").fill(proximo);
  await editar.getByRole("button", { name: "Guardar plan" }).click();
  await expect(page.getByText("Plan guardado.")).toBeVisible();
  await expect(fila).toContainText(/cada 2 meses/i);
  const [plan] = await consultar<{ cada: number; fecha: string; estado: string }>(
    `select intervalo_meses as cada, to_char(fecha_programada, 'YYYY-MM-DD') as fecha, estado from recordatorio_mantenimiento
     where vehiculo_id = (select id from vehiculo where placa = $1)`,
    [placa],
  );
  expect(plan).toEqual({ cada: 2, fecha: proximo, estado: "pendiente" });

  // Terminarlo: "No le interesa"
  await fila.getByRole("button", { name: "Más" }).click();
  await page.getByRole("menuitem", { name: "No le interesa" }).click();
  await page.getByRole("dialog", { name: "No le interesa" }).getByRole("button", { name: "Sí, no le interesa" }).click();
  await expect(page.getByText("Listo: no se le volverá a avisar.")).toBeVisible();
  await expect(fila).toContainText("No le interesa");
  await expect(fila.getByRole("button", { name: "Más" })).toHaveCount(0);
});
