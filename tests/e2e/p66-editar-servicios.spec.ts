import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { consultar, crearClienteEnBase, crearOrdenLista, crearReservaDirecta, crearUsuario, ingresar, ingresarComoDueno, PERFIL_TALLER } from "./apoyo";

// P66 Corregir los servicios de una reserva o una orden. Especificación: docs/08-desarrollo/etapas/P66-editar-servicios-del-trabajo.md §9.
// En serie: las del dueño entran con el mismo usuario (límite de intentos, RNF-04).
test.describe.configure({ mode: "serial" });

const sufijo = (info: TestInfo) => (info.project.name === "celular" ? "C" : "E") + (info.retry ? `R${info.retry}` : "");
const telefono = (info: TestInfo, n: number) => `5917${info.project.name === "celular" ? 5 : 6}6600${n}${info.retry}`;
const dias = (info: TestInfo, n: number) => (info.project.name === "celular" ? 1500 : 1600) + n + info.retry * 20;

/** Un servicio de una sola opción con precio 200 para el primer tamaño: el que se agrega. Devuelve su nombre. */
async function servicioParaAgregar(info: TestInfo): Promise<string> {
  const nombre = `Para P66 ${sufijo(info)}`;
  await consultar(
    `with sv as (
       insert into servicio (nombre, slug, resumen, orden) values ($1, $2, 'Servicio de prueba para corregir servicios.', 99)
       on conflict do nothing returning id
     ), v as (insert into variante (servicio_id, nombre, orden) select id, 'Única', 1 from sv returning id)
     insert into precio (variante_id, tamano_id, monto, created_by)
     select v.id, (select id from tamano_vehiculo order by orden limit 1), 200, (select id from usuario where nombre_usuario = 'dueno') from v`,
    [nombre, `para-p66-${sufijo(info).toLowerCase()}`],
  );
  return nombre;
}

async function abrirEditar(page: Page) {
  const editar = page.getByRole("button", { name: "Editar servicios" });
  await expect(editar).toBeEnabled();
  await editar.click();
  return page.getByRole("dialog", { name: "Editar servicios" });
}

const lineasDe = (id: number) =>
  consultar<{ descripcion: string; precio: string; es_adicional: boolean }>("select descripcion, precio, es_adicional from trabajo_linea where trabajo_id = $1 order by orden", [id]);

test("en una reserva directa: cambia un precio, quita uno, agrega otro y el descuento; la historia lo cuenta sin precios", async ({ page }, info) => {
  const nombre = await servicioParaAgregar(info);
  const placa = `P66${sufijo(info)}1`;
  await crearClienteEnBase({ nombre: `Cliente P66 1 ${sufijo(info)}`, telefono: telefono(info, 1), placa });
  const id = await crearReservaDirecta({ placa, dias: dias(info, 1) });
  const [quitado] = (await lineasDe(id)).slice(1);

  await ingresarComoDueno(page);
  await page.goto(`/panel/reservas/${id}`);
  const modal = await abrirEditar(page);
  await expect(modal.getByLabel("Precio del servicio 1")).toHaveValue("450");
  await modal.getByLabel("Precio del servicio 1").fill("500");
  await modal.getByRole("button", { name: "Quitar servicio 2" }).click();
  await modal.getByRole("button", { name: "Agregar servicio" }).click();
  await modal.getByLabel("Servicio 2", { exact: true }).selectOption({ label: nombre });
  await expect(modal.getByLabel("Precio del servicio 2")).toHaveValue("200");
  await modal.getByLabel("Descuento").fill("20");
  await expect(modal.getByText("680 Bs")).toBeVisible();
  await modal.getByRole("button", { name: "Guardar servicios" }).click();

  await expect(page.getByText("Servicios guardados. Total: 680 Bs.")).toBeVisible();
  await expect(modal).toBeHidden();
  expect(await lineasDe(id)).toEqual([
    { descripcion: "Pulido y nano cerámico", precio: "500.00", es_adicional: false },
    { descripcion: nombre, precio: "200.00", es_adicional: false },
  ]);
  const [t] = await consultar<{ descuento: string }>("select descuento from trabajo where id = $1", [id]);
  expect(t.descuento).toBe("20.00");
  const nota = `Se corrigieron los servicios: se quitó ${quitado.descripcion}; se agregó ${nombre}; cambió el precio de Pulido y nano cerámico; cambió el descuento.`;
  expect(await consultar("select 1 from trabajo_avance where trabajo_id = $1 and nota = $2", [id, nota])).toHaveLength(1);
  // La reserva ya muestra lo nuevo
  await expect(page.getByRole("region", { name: "Servicios" }).getByText(nombre)).toBeVisible();
});

test("en una orden con cotización la cotización no cambia; sin Pagos no se ofrece; entregada, tampoco", async ({ page }, info) => {
  const s = sufijo(info);
  const placa = `P66${s}2`;
  await crearClienteEnBase({ nombre: `Cliente P66 2 ${s}`, telefono: telefono(info, 2), placa });
  const id = await crearOrdenLista({ placa, dias: dias(info, 2), precio: 300, pagado: 0 });

  // El perfil Taller (sin Pagos) no ve los precios ni «Editar»
  const usuario = `taller-p66-${s.toLowerCase()}`;
  await crearUsuario({ usuario, nombre: `Taller P66 ${s}`, contrasena: "encargado-123", rol: "encargado", permisos: PERFIL_TALLER });
  await ingresar(page, usuario, "encargado-123");
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto(`/panel/ordenes/${id}`);
  await expect(page.getByRole("heading", { name: "Datos" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar servicios" })).toHaveCount(0);

  await page.context().clearCookies();
  await ingresarComoDueno(page);
  await page.goto(`/panel/ordenes/${id}`);
  await page.getByRole("button", { name: "Crear la cotización en PDF" }).click();
  await expect(page.getByRole("link", { name: "Enviar la cotización por WhatsApp" })).toBeVisible();
  const modal = await abrirEditar(page);
  await modal.getByLabel("Precio del servicio 1").fill("250");
  await modal.getByRole("button", { name: "Guardar servicios" }).click();
  await expect(page.getByText("Servicios guardados. Total: 250 Bs.")).toBeVisible();
  const [c] = await consultar<{ total: string }>("select c.total from trabajo t join cotizacion c on c.id = t.cotizacion_id where t.id = $1", [id]);
  expect(c.total).toBe("300.00");

  // Entregada: ya no se corrige
  await consultar("update trabajo set estado = 'entregado', entregado_at = now() where id = $1", [id]);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Datos" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar servicios" })).toHaveCount(0);
});
