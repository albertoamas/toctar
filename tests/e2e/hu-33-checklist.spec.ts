import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { consultar, crearClienteEnBase, crearUsuario, firmarEnRecuadro, ingresar, ingresarComoDueno, PERFIL_TALLER, PNG, recibirSinFirma, revisarChecklistEnBase } from "./apoyo";

// Checklist de recepción (pedido 12). Especificación: docs/08-desarrollo/etapas/P12-checklist-recepcion.md §8.
// La reserva de hoy va directo a la base: recibir no cuenta lugares (pedido 55).
// Las partes son las de la lista base: ninguna prueba agrega partes (la lista es de todos y las pruebas corren a la vez).
// En serie: el dueño entra con el mismo usuario en las dos (límite de intentos de ingreso, RNF-04).
test.describe.configure({ mode: "serial" });

const sufijo = (info: TestInfo) => (info.project.name === "celular" ? "c" : "e");
const telefono = (info: TestInfo, n: number) => `5917${info.project.name === "celular" ? 5 : 6}3310${n}0`;
const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());

/** Una reserva de hoy con un servicio. Devuelve su id. */
async function reservaDeHoy(placa: string): Promise<number> {
  const [{ id }] = await consultar<{ id: number }>(
    `insert into trabajo (sucursal_id, cliente_id, vehiculo_id, fecha_inicio, fecha_fin, created_by)
     select e.sucursal_id, v.cliente_id, v.id, $2::date, $2::date, v.created_by from vehiculo v, (select id as sucursal_id from sucursal order by id limit 1) e
     where v.placa = $1 returning id`,
    [placa, hoy()],
  );
  await consultar(
    `insert into trabajo_linea (trabajo_id, variante_id, descripcion, precio, orden) select $1, (select id from variante order by id limit 1), 'Lavado completo', 500, 0`,
    [id],
  );
  return id;
}

const fila = (page: Page, parte: string) => page.getByRole("list", { name: "Partes del checklist" }).getByRole("listitem").filter({ hasText: parte });

test("se revisa parte por parte: bien o con un detalle y su foto; sin revisar todo no se recibe; la orden y el taller lo ven", async ({ page }, info) => {
  const s = sufijo(info);
  const placa = `CK33${s.toUpperCase()}1`;
  await crearClienteEnBase({ nombre: `Checklist ${s.toUpperCase()}`, telefono: telefono(info, 1), placa });
  const id = await reservaDeHoy(placa);
  await crearUsuario({ usuario: `taller-ck33-${s}`, nombre: `Chico del taller ${s}`, contrasena: "taller-123", rol: "encargado", permisos: PERFIL_TALLER });
  const [{ total }] = await consultar<{ total: number }>("select count(*)::int as total from parte_revision where activo");

  // La lista se arma en Configuración → Taller
  await ingresarComoDueno(page);
  await page.goto("/panel/configuracion/taller");
  await expect(page.getByRole("region", { name: "Partes del checklist" })).toContainText("Capó");

  // Al recibir, cada parte empieza sin revisar
  await page.goto(`/panel/ordenes/${id}/recibir`, { waitUntil: "networkidle" });
  await expect(page.getByText(`Revisadas 0 de ${total}`)).toBeVisible();
  // Sin revisar: el interruptor apagado, sin texto (pulido de Recibir, 09/11)
  await expect(fila(page, "Capó").getByRole("button", { name: "Bien: Capó" })).toHaveAttribute("aria-pressed", "false");
  await expect(fila(page, "Capó")).toHaveText("CapóBienDetalle");

  // Un detalle con su foto
  await page.getByRole("button", { name: "Detalle: Capó" }).click();
  const modal = page.getByRole("dialog", { name: "Detalle: Capó" });
  await modal.getByRole("button", { name: "Guardar detalle" }).click();
  await expect(modal.getByText("Elige qué tiene.")).toBeVisible();
  // Sin nota (revisión del 13/11): con un tipo, no hay nada que escribir y se guarda así
  await modal.getByRole("radio", { name: "Rayón" }).check();
  await expect(modal.getByLabel("Qué es")).toHaveCount(0);
  await modal.getByRole("button", { name: "Guardar detalle" }).click();
  await expect(page.getByText("Detalle guardado.")).toBeVisible();
  await expect(modal).toBeHidden();
  await expect(fila(page, "Capó").getByRole("button", { name: "Detalle: Capó" })).toHaveText("Rayón");
  // Solo "Otro" pide qué es, y al elegirlo va directo a escribir
  await page.getByRole("button", { name: "Detalle: Capó" }).click();
  await expect(modal.getByRole("radio", { name: "Rayón" })).toBeChecked();
  await modal.getByRole("radio", { name: "Otro" }).check();
  await expect(modal.getByLabel("Qué es")).toBeFocused();
  await modal.getByLabel("Qué es").fill("Rayón largo al centro");
  await modal.getByLabel("Cámara para la foto del detalle").setInputFiles({ name: "capo.png", mimeType: "image/png", buffer: PNG });
  await expect(modal.getByRole("img", { name: "Foto del detalle" })).toBeVisible();
  await modal.getByRole("button", { name: "Guardar detalle" }).click();
  await expect(page.getByText("Detalle guardado.")).toBeVisible();
  await expect(modal).toBeHidden();
  await expect(fila(page, "Capó")).toContainText("Rayón largo al centro");
  await expect(fila(page, "Capó").getByRole("button", { name: "Ver la foto: Capó" })).toBeVisible();

  // "Otro" pide la nota; después se pasa a "Bien" con el interruptor
  await page.getByRole("button", { name: "Detalle: Techo" }).click();
  const techo = page.getByRole("dialog", { name: "Detalle: Techo" });
  await techo.getByRole("radio", { name: "Otro" }).check();
  await techo.getByRole("button", { name: "Guardar detalle" }).click();
  await expect(techo.getByText("Escribe qué es.")).toBeVisible();
  await techo.getByLabel("Qué es").fill("Falta la antena");
  await techo.getByRole("button", { name: "Guardar detalle" }).click();
  // El aviso del Capó puede seguir a la vista (dura 3 s): el nuevo es el último
  await expect(page.getByText("Detalle guardado.").last()).toBeVisible();
  // Con el interruptor (pedido 26): "Bien" la pasa a bien de un toque, sin abrir el modal
  const bienTecho = page.getByRole("button", { name: "Bien: Techo" });
  await bienTecho.click();
  await expect(bienTecho).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(`Revisadas 2 de ${total}`)).toBeVisible();
  // Otro toque la desmarca: vuelve a estar sin revisar (y queda así en la base)
  await bienTecho.click();
  await expect(bienTecho).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText(`Revisadas 1 de ${total}`)).toBeVisible();
  await expect
    .poll(async () => (await consultar("select 1 from trabajo_revision r join parte_revision p on p.id = r.parte_id where r.trabajo_id = $1 and p.nombre = 'Techo'", [id])).length)
    .toBe(0);
  await bienTecho.click();
  await expect(page.getByText(`Revisadas 2 de ${total}`)).toBeVisible();

  // Sin revisar todo, no se recibe: al lado del botón dice cuántas faltan y, si se toca igual, cuáles
  const form = page.getByRole("form", { name: "Recibir vehículo" });
  await expect(form.getByText(`Faltan ${total - 2} partes del checklist`)).toBeVisible();
  await form.getByRole("button", { name: "Recibir vehículo" }).click();
  await expect(form.getByText(`Faltan revisar ${total - 2} partes del checklist: Maletero,`)).toBeVisible();
  // Pedido 60: y, en la misma respuesta, que falta la firma del cliente
  await expect(form.getByText("Falta la firma del cliente, o marca «El cliente no puede firmar».")).toBeVisible();

  // El resto, bien de un toque (pulido de Recibir, 09/11): lo ya revisado (el detalle del capó) no cambia
  await page.getByRole("button", { name: "El resto, bien" }).click();
  await expect(page.getByText(`${total - 2} partes marcadas como bien.`)).toBeVisible();
  // Con todas revisadas, el avance lo dice en palabras (recorrido visual, 21/11)
  await expect(page.getByText("Todas revisadas")).toBeVisible();
  await expect(page.getByRole("button", { name: "El resto, bien" })).toHaveCount(0);
  await expect(form.getByText(/partes? del checklist$/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bien: Maletero" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Bien: Capó" })).toHaveAttribute("aria-pressed", "false");

  // Pedido 60: el cliente firma lo anotado (el detalle del capó, con lo que se escribió) con su nombre ya puesto
  const firma = form.getByRole("region", { name: "Firma del cliente" });
  await expect(firma.getByRole("list", { name: "Detalles que firma el cliente" })).toHaveText("Capó: Rayón largo al centro");
  await expect(firma.getByLabel("Nombre de quien deja el vehículo")).toHaveValue(`Checklist ${s.toUpperCase()}`);
  await firmarEnRecuadro(page);

  // Revisado todo y firmado, se recibe
  await form.getByRole("button", { name: "Recibir vehículo" }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/ordenes/${id}\\?recibido=1(?:[?&]volver=[^&#]*)?$`));
  // Pedido 60, en la tarjeta chica "Firmas del cliente" (30/11): la fila de cuando lo dejó, con quién firmó
  const llegada = page.getByRole("list", { name: "Firmas del cliente" }).getByRole("listitem").filter({ hasText: "Al dejarlo" });
  await expect(llegada).toContainText(`Checklist ${s.toUpperCase()}`);
  await expect(llegada.getByRole("img", { name: `Firma de Checklist ${s}` })).toBeVisible();
  // La firma es un dato del cliente: va al bucket privado
  const [{ privado }] = await consultar<{ privado: boolean }>("select a.privado from trabajo t join archivo a on a.id = t.recepcion_firma_archivo_id where t.id = $1", [id]);
  expect(privado).toBe(true);
  const comoLlego = page.getByRole("region", { name: "Cómo llegó" });
  await expect(comoLlego.getByRole("list", { name: "Detalles de ingreso" }).getByRole("listitem")).toHaveCount(1);
  await expect(comoLlego).toContainText("Rayón largo al centro");
  await expect(comoLlego).toContainText("El resto, bien.");

  const filas = await consultar<{ estado: string; n: number; fotos: number }>(
    "select estado, count(*)::int as n, count(archivo_id)::int as fotos from trabajo_revision where trabajo_id = $1 group by estado order by estado",
    [id],
  );
  expect(filas).toEqual([
    { estado: "bien", n: total - 1, fotos: 0 },
    { estado: "detalle", n: 1, fotos: 1 },
  ]);
  const [{ detalles }] = await consultar<{ detalles: number }>(
    "select (datos->>'detalles')::int as detalles from auditoria where entidad = 'trabajo' and entidad_id = $1 and accion = 'recibir'",
    [id],
  );
  expect(detalles).toBe(1);

  // Cualquiera del taller ve cómo llegó (pedido 32: no hay técnico asignado)
  await page.context().clearCookies();
  await ingresar(page, `taller-ck33-${s}`, "taller-123");
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto(`/panel/ordenes/${id}`);
  await expect(page.getByRole("region", { name: "Cómo llegó" })).toContainText("Rayón largo al centro");
});

test("todas bien se recibe al primer toque; después de recibir el checklist no cambia", async ({ page }, info) => {
  const s = sufijo(info);
  const placa = `CK33${s.toUpperCase()}2`;
  await crearClienteEnBase({ nombre: `Checklist sin fotos ${s}`, telefono: telefono(info, 2), placa });
  const id = await reservaDeHoy(placa);
  await ingresarComoDueno(page);
  await page.goto(`/panel/ordenes/${id}/recibir`, { waitUntil: "networkidle" });

  await revisarChecklistEnBase(id);
  const form = page.getByRole("form", { name: "Recibir vehículo" });
  await recibirSinFirma(page);
  await form.getByRole("button", { name: "Recibir vehículo" }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/ordenes/${id}\\?recibido=1(?:[?&]volver=[^&#]*)?$`));
  await expect(page.getByRole("region", { name: "Cómo llegó" })).toContainText("Revisada parte por parte: todas bien.");

  // Ya recibida, la recepción lleva a la orden
  await page.goto(`/panel/ordenes/${id}/recibir`);
  await expect(page).toHaveURL(new RegExp(`/panel/ordenes/${id}(?:[?&]volver=[^&#]*)?$`));
});
