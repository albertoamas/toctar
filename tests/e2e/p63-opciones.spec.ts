import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { consultar, crearClienteEnBase, crearCotizacionEnBase, ingresarComoDueno } from "./apoyo";

// Pedido 63: opciones de un mismo servicio en una cotización (el cliente elige una). Especificación:
// docs/08-desarrollo/etapas/P63-opciones-en-cotizacion.md §9. Cada proyecto crea sus servicios y su cliente en la base.
// En serie: las del dueño entran con el mismo usuario (límite de intentos, RNF-04).
test.describe.configure({ mode: "serial" });

const sufijo = (info: TestInfo) => (info.project.name === "celular" ? "C" : "E");
const telefono = (info: TestInfo, n: number) => `5917${info.project.name === "celular" ? 3 : 4}6300${n}0`;

/** Un servicio con tres opciones (800, 1200 y 1600 Bs) y otro de una sola (300 Bs), con precio para el primer tamaño. */
async function serviciosConOpciones(info: TestInfo): Promise<{ nano: string; lavado: string }> {
  const s = sufijo(info);
  const nano = `Nano opciones ${s}`;
  const lavado = `Lavado fijo ${s}`;
  for (const [nombre, variantes] of [
    [nano, [["1 año", 800], ["2 años", 1200], ["3 años", 1600]]],
    [lavado, [["Único", 300]]],
  ] as const) {
    await consultar(
      `with s as (
         insert into servicio (nombre, slug, resumen, orden) values ($1, $2, 'Servicio de prueba con opciones.', 99)
         on conflict do nothing returning id
       ), v as (
         insert into variante (servicio_id, nombre, orden)
         select s.id, x->>0, row_number() over () from s, jsonb_array_elements($3::jsonb) x returning id, nombre
       )
       insert into precio (variante_id, tamano_id, monto, created_by)
       select v.id, (select id from tamano_vehiculo order by orden limit 1), (select (x->>1)::numeric from jsonb_array_elements($3::jsonb) x where x->>0 = v.nombre),
         (select id from usuario where nombre_usuario = 'dueno')
       from v`,
      [nombre, nombre.toLowerCase().replaceAll(" ", "-"), JSON.stringify(variantes)],
    );
  }
  return { nano, lavado };
}

const servicio = (page: Page, i: number) => page.getByLabel(`Servicio ${i}`, { exact: true }).filter({ visible: true });
const opcion = (page: Page, i: number) => page.getByLabel(`Opción del servicio ${i}`).filter({ visible: true });

/** Cotiza por la pantalla el lavado y las tres opciones del nano cerámico. Devuelve el id de la cotización. */
async function cotizarConOpciones(page: Page, info: TestInfo, n: number): Promise<number> {
  const { nano, lavado } = await serviciosConOpciones(info);
  const clienteId = await crearClienteEnBase({ nombre: `Pepito ${sufijo(info)}${n}`, telefono: telefono(info, n), placa: `OP63${sufijo(info)}${n}` });
  await page.goto(`/panel/cotizaciones/nueva?cliente=${clienteId}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Siguiente: servicios" }).click();
  await servicio(page, 1).selectOption({ label: lavado });
  for (const [i, variante] of ["1 año", "2 años", "3 años"].entries()) {
    await page.getByRole("button", { name: "Agregar servicio" }).click();
    await servicio(page, i + 2).selectOption({ label: nano });
    await opcion(page, i + 2).selectOption({ label: variante });
  }
  // Las líneas repetidas se dicen opciones, para que no parezcan un error
  await expect(page.getByText(`Opciones de ${nano}:`)).toBeVisible();
  await page.getByRole("radio", { name: /^En persona/ }).check();
  await page.getByRole("button", { name: "Crear cotización" }).click();
  await expect(page).toHaveURL(/\/panel\/cotizaciones\/\d+\?creada=1/);
  return Number(new URL(page.url()).pathname.split("/").at(-1));
}

const versiones = (consultaId: number) =>
  consultar<{ id: number; version: number; estado: string; total: string; desde: number | null; enlace: string; lineas: number }>(
    `select c.id, c.version, c.estado, c.total::text, c.desde_version as desde, c.enlace,
       (select count(*)::int from cotizacion_linea l where l.cotizacion_id = c.id) as lineas
     from cotizacion c where c.consulta_id = $1 order by c.version`,
    [consultaId],
  );

test("con opciones: desde la más barata, no se reserva sin elegir, Aceptó crea la versión con la elegida y volver a pendiente la deshace", async ({ page }, info) => {
  await ingresarComoDueno(page);
  const consultaId = await cotizarConOpciones(page, info, 1);

  // La ficha: "desde" la opción más barata (300 + 800) y el total con cada una; el PDF se genera
  const cotizacion = page.locator("main");
  await expect(cotizacion.getByText("El cliente elige una opción")).toBeVisible();
  await expect(cotizacion.getByText("desde", { exact: true }).first()).toBeVisible();
  await expect(cotizacion.getByText("1100 Bs").first()).toBeVisible();
  await expect(cotizacion.getByText("Con 2 años")).toBeVisible();
  await expect(cotizacion.getByText("1500 Bs")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver PDF" })).toBeVisible({ timeout: 30_000 });
  let [v1] = await versiones(consultaId);
  expect(v1).toMatchObject({ version: 1, estado: "enviada", total: "1100.00", lineas: 4 });
  const grupos = await consultar<{ grupo: number | null }>("select grupo_opcion as grupo from cotizacion_linea where cotizacion_id = $1 order by orden", [v1.id]);
  expect(grupos.map((g) => g.grupo)).toEqual([null, 1, 1, 1]);

  // Nueva reserva no la toma sin elegir la opción (R8)
  await page.goto(`/panel/reservas/nueva?cotizacion=${v1.id}`);
  await expect(page.getByText(/Esa cotización tiene opciones: primero marca en ella qué opción eligió/)).toBeVisible();

  // "Aceptó" pregunta qué opción eligió; con 2 años queda la versión 2, aceptada, con el lavado y esa opción
  await page.goto(`/panel/cotizaciones/${consultaId}`);
  await page.getByRole("button", { name: "Aceptó", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "¿Qué opción eligió?" });
  await expect(modal.getByRole("button", { name: "Aceptar con esta opción" })).toBeDisabled();
  await modal.getByRole("radio", { name: /2 años/ }).click();
  await expect(modal.getByText("1500 Bs")).toBeVisible();
  await modal.getByRole("button", { name: "Aceptar con esta opción" }).click();
  await expect(page.getByText(/Cotización aceptada con .*2 años/)).toBeVisible();
  await expect(modal).toBeHidden();
  await expect(cotizacion.getByText(/Opción elegida de la versión 1/)).toBeVisible();
  await expect(cotizacion.getByText("El cliente elige una opción")).toHaveCount(0);
  let todas = await versiones(consultaId);
  [v1] = todas;
  const v2 = todas[1];
  expect(todas.map((v) => [v.version, v.estado])).toEqual([
    [1, "reemplazada"],
    [2, "aceptada"],
  ]);
  expect(v2).toMatchObject({ total: "1500.00", desde: 1, lineas: 2 });
  const [{ grupos: conGrupo }] = await consultar<{ grupos: number }>("select count(grupo_opcion)::int as grupos from cotizacion_linea where cotizacion_id = $1", [v2.id]);
  expect(conGrupo).toBe(0);

  // El enlace que recibió el cliente (el de las opciones) lleva al de la aceptada
  const respuesta = await page.request.get(`/c/${v1.enlace}`, { maxRedirects: 0 });
  expect(respuesta.status()).toBeGreaterThanOrEqual(300);
  expect(respuesta.headers().location).toContain(`/c/${v2.enlace}`);

  // Ya se reserva: Nueva reserva la toma con el total de la opción elegida
  await page.goto(`/panel/reservas/nueva?cotizacion=${v2.id}`);
  await expect(page.getByText("1500 Bs", { exact: true }).filter({ visible: true }).first()).toBeVisible();

  // Volver a pendiente (sin reserva) regresa a la versión con las opciones (R9)
  await page.goto(`/panel/cotizaciones/${consultaId}`);
  await page.getByRole("button", { name: /^Más/ }).filter({ visible: true }).first().click();
  await page.getByRole("menuitem", { name: "Volver a pendiente" }).click();
  await page.getByRole("button", { name: "Sí, volver a pendiente" }).click();
  await expect(cotizacion.getByText("El cliente elige una opción")).toBeVisible();
  todas = await versiones(consultaId);
  expect(todas.map((v) => [v.version, v.estado])).toEqual([
    [1, "enviada"],
    [2, "reemplazada"],
  ]);
});

test("una cotización sin opciones (las de antes) suma como siempre y Aceptó no pregunta nada", async ({ page }, info) => {
  const placa = `OP63${sufijo(info)}2`;
  await crearClienteEnBase({ nombre: `Sin opciones ${sufijo(info)}`, telefono: telefono(info, 2), placa });
  const consultaId = await crearCotizacionEnBase({ placa, numero: `2026-63${info.project.name === "celular" ? 1 : 2}0`, total: 500 });
  await ingresarComoDueno(page);
  await page.goto(`/panel/cotizaciones/${consultaId}`);
  await expect(page.locator("main").getByText("desde", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Aceptó", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/Queda en Por reservar/)).toBeVisible();
  const todas = await versiones(consultaId);
  expect(todas.map((v) => [v.version, v.estado])).toEqual([[1, "aceptada"]]);
});
