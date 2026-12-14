import { expect, test, type TestInfo } from "@playwright/test";
import { consultar, crearClienteEnBase, ingresarComoDueno } from "./apoyo";

// HU-29 Tablero de la agenda. Especificación: docs/08-desarrollo/etapas/C3-agenda-pagos.md §9 y P55-lugares-por-dia.md.
// Cada proyecto mira su propia semana, lejos de hoy, para no chocar con las reservas de otras pruebas.

const sufijo = (info: TestInfo) => (info.project.name === "celular" ? "C" : "E");

/**
 * El lunes de una semana propia: dentro de 330 (celular) o 500 (escritorio) días. El celular la ve en la lista desde hoy
 * (`?hasta=`, que llega hasta un año); la computadora, en su semana (`?semana=`).
 */
async function lunesPropio(info: TestInfo): Promise<string> {
  const [{ lunes }] = await consultar<{ lunes: string }>(
    "select to_char(d - (extract(isodow from d)::int - 1), 'YYYY-MM-DD') as lunes from (select (now() at time zone 'America/La_Paz')::date + $1::int as d) x",
    [info.project.name === "celular" ? 330 : 500],
  );
  return lunes;
}

/** Una reserva directa en la base, en días desde el lunes. */
async function reserva(placa: string, lunes: string, desde: number, hasta: number) {
  await consultar(
    `insert into trabajo (sucursal_id, cliente_id, vehiculo_id, fecha_inicio, fecha_fin, created_by)
     select e.sucursal_id, v.cliente_id, v.id, $2::date + $3::int, $2::date + $4::int, v.created_by
     from vehiculo v, (select id as sucursal_id from sucursal order by id limit 1) e where v.placa = $1`,
    [placa, lunes, desde, hasta],
  );
}

/** Borra lo que dejó un intento anterior (un reintento en CI): reservas, vehículos y clientes de esta prueba. */
async function limpiar(placas: string[]) {
  await consultar("delete from trabajo_linea where trabajo_id in (select t.id from trabajo t join vehiculo v on v.id = t.vehiculo_id where v.placa = any($1))", [placas]);
  await consultar("delete from trabajo where vehiculo_id in (select id from vehiculo where placa = any($1))", [placas]);
  const clientes = await consultar<{ id: number }>("delete from vehiculo where placa = any($1) returning cliente_id as id", [placas]);
  await consultar("delete from cliente where id = any($1)", [clientes.map((c) => c.id)]);
}

test("la agenda muestra las reservas que llegan cada día y un día libre lleva a reservar (pedido 55)", async ({ page }, info) => {
  const s = sufijo(info);
  const lunes = await lunesPropio(info);
  await limpiar([`TB29${s}1`, `TB29${s}2`]);
  await crearClienteEnBase({ nombre: `Tablero ${s}`, telefono: `5917${s === "C" ? 3 : 4}2900010`, placa: `TB29${s}1` });
  await crearClienteEnBase({ nombre: `Tablero largo ${s}`, telefono: `5917${s === "C" ? 3 : 4}2900020`, placa: `TB29${s}2` });
  // Martes y miércoles; desde el sábado hasta el martes siguiente
  await reserva(`TB29${s}1`, lunes, 1, 2);
  await reserva(`TB29${s}2`, lunes, 5, 8);
  const [{ martes, miercoles, jueves, domingo }] = await consultar<{ martes: string; miercoles: string; jueves: string; domingo: string }>(
    "select to_char($1::date + 1, 'YYYY-MM-DD') as martes, to_char($1::date + 2, 'YYYY-MM-DD') as miercoles, to_char($1::date + 3, 'YYYY-MM-DD') as jueves, to_char($1::date + 6, 'YYYY-MM-DD') as domingo",
    [lunes],
  );
  const nombreDia = (fecha: string) => {
    const d = new Date(`${fecha}T12:00:00Z`).getUTCDay();
    return new RegExp(`^${["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"][d === 0 ? 6 : d - 1]} ${Number(fecha.slice(8))} de `);
  };
  await ingresarComoDueno(page);
  // Un calendario por mes desde el 30/11 (antes, la semana en columnas y una lista por semanas): se abre cada día
  const verDia = (fecha: string) => page.goto(`/panel/reservas?mes=${fecha.slice(0, 7)}&dia=${fecha}`);
  const lista = (fecha: string) => page.getByRole("region", { name: nombreDia(fecha) });

  // El martes: su reserva, con cuántos días dura; en el calendario, el día cuenta una
  await verDia(martes);
  await expect(lista(martes).getByRole("link", { name: new RegExp(`TB29${s}1`) })).toBeVisible();
  await expect(lista(martes)).toContainText("2 días, hasta el");
  await expect(page.getByRole("link", { name: new RegExp(`^${Number(martes.slice(8))}, 1 reserva$`) })).toBeVisible();
  // El día siguiente sigue ocupado: la nombra
  await verDia(miercoles);
  await expect(lista(miercoles)).toContainText("Sigue en el taller");
  // Un día sin reservas lo dice y lleva a reservar ese día
  await verDia(jueves);
  await expect(lista(jueves)).toContainText("Ninguna reserva este día.");
  await lista(jueves).getByRole("link", { name: "Reservar este día" }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/reservas/nueva\\?fecha=${jueves}(?:[?&]volver=[^&#]*)?$`));
  void domingo;
});

test("las reservas arrancan en las próximas y Hoy marca el día; lo que está en el taller va en Taller", async ({ page }) => {
  await ingresarComoDueno(page);
  await page.goto("/panel/reservas");
  await expect(page.getByRole("heading", { level: 1, name: "Reservas" })).toBeVisible();
  // Al entrar, las próximas: una tarjeta por día, hoy siempre (14/12), sin un día tocado
  await expect(page.getByRole("region", { name: /^Hoy, / })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver las próximas" })).toHaveCount(0);
  // Otro mes y "Hoy" lleva al día de hoy, solo
  await page.getByRole("link", { name: "Mes siguiente" }).click();
  await expect(page).toHaveURL(/\?mes=\d{4}-\d{2}$/);
  await page.getByRole("link", { name: "Hoy", exact: true }).click();
  await expect(page.getByRole("region", { name: /^Hoy, / })).toBeVisible();
  // "Ver las próximas" vuelve a ellas
  await page.getByRole("link", { name: "Ver las próximas" }).click();
  await expect(page).not.toHaveURL(/dia=/);
  await expect(page.getByRole("link", { name: "Ver las próximas" })).toHaveCount(0);
  // Tocar otra vez el día marcado también vuelve a ellas
  await page.getByRole("link", { name: "Hoy", exact: true }).click();
  await expect(page).toHaveURL(/dia=/);
  await page.getByRole("link", { name: /^\d+, hoy/ }).click();
  await expect(page).not.toHaveURL(/dia=/);
  // Lo que está en el taller ya no se resume aquí (30/11): se trabaja en Taller
  await expect(page.getByText(/^En el taller: /)).toHaveCount(0);
  // Las entregadas no se ven (pedido 55): son solo las que vienen
  await expect(page.getByRole("link", { name: /Ver entregadas/ })).toHaveCount(0);
});

test("el buscador encuentra una reserva de otra semana por su placa y la abre; volver regresa a la búsqueda", async ({ page }, info) => {
  const s = sufijo(info);
  const placa = `BU29${s}1`;
  const lunes = await lunesPropio(info);
  await limpiar([placa]);
  await crearClienteEnBase({ nombre: `Buscada en agenda ${s}`, telefono: `5917${s === "C" ? 3 : 4}2900030`, placa });
  // El viernes: el martes y el miércoles son de la primera prueba y el jueves queda libre para ella
  await reserva(placa, lunes, 4, 4);
  await ingresarComoDueno(page);
  await page.goto("/panel/reservas");

  await page.getByRole("searchbox", { name: "Buscar reservas por placa, cliente o teléfono" }).fill(placa.toLowerCase());
  const fila = page.getByRole("link", { name: new RegExp(`^${placa}`) });
  await expect(fila).toBeVisible();
  await expect(page.getByText(`1 reserva con «${placa.toLowerCase()}»`)).toBeVisible();
  // Mientras se busca, el calendario no se ve
  await expect(page.getByRole("region", { name: /^Calendario de / })).toHaveCount(0);
  await fila.click();
  await expect(page.getByRole("heading", { level: 1, name: placa })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Volver a Reservas" }).click();
  await expect(page).toHaveURL(/\/panel\/reservas\?q=/);
  await expect(page.getByRole("link", { name: new RegExp(`^${placa}`) })).toBeVisible();

  // Sin coincidencias, lo dice
  await page.getByRole("searchbox", { name: "Buscar reservas por placa, cliente o teléfono" }).fill("ZZZZ999");
  await expect(page.getByText("Ninguna reserva coincide con «ZZZZ999». Revisa la placa o el nombre.")).toBeVisible();
});
