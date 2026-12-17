import { expect, test, type TestInfo } from "@playwright/test";
import { consultar, crearClienteEnBase, crearOrdenLista, crearUsuario, entregarSinFirma, firmarEnRecuadro, ingresar, ingresarComoDueno, PERFIL_TALLER } from "./apoyo";

// HU-36 Entregar vehículo (flujo crítico 4). Especificación: docs/08-desarrollo/etapas/C4-taller-entrega.md §9.
// Las órdenes van directo a la base, listas, en días propios lejos de hoy (1000 o 1100) para no chocar con otras pruebas.
test.describe.configure({ mode: "serial" });

const sufijo = (info: TestInfo) => (info.project.name === "celular" ? "c" : "e");
const telefono = (info: TestInfo, n: number) => `5917${info.project.name === "celular" ? 5 : 6}3600${n}0`;
const dias = (info: TestInfo) => (info.project.name === "celular" ? 1000 : 1100);
const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());

test("pagada: el dueño suma un adicional, se cobra y se entrega; queda programado el mantenimiento", async ({ page }, info) => {
  const s = sufijo(info);
  const placa = `EN36${s.toUpperCase()}1`;
  await crearClienteEnBase({ nombre: `Entrega ${s}`, telefono: telefono(info, 1), placa });
  const id = await crearOrdenLista({ placa, dias: dias(info), precio: 1000, pagado: 1000 });

  await ingresarComoDueno(page);
  await page.goto(`/panel/ordenes/${id}`);
  // El cliente es una fila que lleva a su ficha (pulido 13.49)
  await expect(page.getByRole("link", { name: new RegExp(`^Ver ficha del cliente: Entrega ${s}`) })).toHaveAttribute("href", /^\/panel\/clientes\/\d+\?volver=/);
  // Un adicional, desde «Editar» en Servicios (pedido 66): sube el precio final (RF-43)
  await page.getByRole("button", { name: "Editar servicios" }).click();
  const form = page.getByRole("form", { name: "Editar servicios" });
  await form.getByRole("button", { name: "Agregar servicio" }).click();
  await form.getByLabel("Servicio 2", { exact: true }).selectOption({ index: 1 });
  // Si el servicio tiene opciones (1 año, 2 años…), aparece su menú (pulido 9.4)
  const opcion = form.getByLabel("Opción del servicio 2");
  if (await opcion.count()) await opcion.selectOption({ index: 1 });
  await form.getByLabel("Precio del servicio 2").fill("200");
  await form.getByRole("button", { name: "Guardar servicios" }).click();
  await expect(page.getByText("Servicios guardados. Total: 1200 Bs.")).toBeVisible();
  await expect(page.getByText("Precio cotizado")).toBeVisible();
  await expect(page.getByText("Adicional", { exact: true })).toBeVisible();

  // El saldo de 200 se cobra en la entrega
  await page.getByRole("link", { name: "Entregar vehículo" }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/ordenes/${id}/entregar(?:[?&]volver=[^&#]*)?$`));
  await expect(page.getByText(/^Se programará: Mantenimiento del nano cerámico, el \d{2}\/\d{2}\/\d{4}\.$/)).toBeVisible();
  await page.getByRole("button", { name: "Registrar pago" }).click();
  const pagoForm = page.getByRole("form", { name: "Registrar pago" });
  await expect(pagoForm.getByLabel("Monto")).toHaveValue("200");
  await pagoForm.getByText("Efectivo", { exact: true }).click();
  await pagoForm.getByRole("button", { name: "Registrar pago" }).click();
  await expect(page.getByText("Pago de 200 Bs registrado. Saldo: 0 Bs.")).toBeVisible();

  const entrega = page.getByRole("form", { name: "Entregar vehículo" });
  // Pagada: ninguna casilla de saldo (solo la de "Entregar sin firma")
  await expect(entrega.getByRole("checkbox")).toHaveCount(1);
  // El cliente firma (pedido 13); el nombre llega el del cliente y se cambia si retira otra persona
  await expect(entrega.getByLabel("Nombre de quien recibe")).toHaveValue(`Entrega ${s}`);
  await firmarEnRecuadro(page);
  await entrega.getByLabel("Nombre de quien recibe").fill(`Hermana de Entrega ${s.toUpperCase()}`);
  await entrega.getByRole("button", { name: "Entregar vehículo" }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/ordenes/${id}\\?entregado=1(?:[?&]volver=[^&#]*)?$`));
  // Entregada, el encabezado dice cuándo: la entrega "aproximada" ya no se muestra (recorrido de la Entrega 2)
  const datos = page.getByLabel("Datos de la orden");
  await expect(datos).toContainText("Cliente");
  await expect(datos.getByText("Entrega", { exact: true })).toHaveCount(0);
  await expect(datos).not.toContainText("aproximada");
  // El aviso flotante (la historia de la orden dice lo mismo)
  await expect(page.getByLabel(/Notifications/).getByText("Vehículo entregado.")).toBeVisible();
  // Cuándo y quién, en el historial; debajo de la placa ya no se repite (pedido 45)
  await expect(page.getByRole("list", { name: "Historial de la orden" }).getByText("Vehículo entregado.", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Entregado el /)).toHaveCount(0);
  // Una fila chica en "Firmas del cliente" (30/11), con quién firmó
  const firma = page.getByRole("list", { name: "Firmas del cliente" }).getByRole("listitem").filter({ hasText: "Al llevárselo" });
  await expect(firma).toContainText(`Hermana de Entrega ${s.toUpperCase()}`);
  await expect(firma.getByRole("img", { name: `Firma de Hermana de Entrega ${s.toUpperCase()}` })).toBeVisible();
  const [f] = await consultar<{ nombre: string; privado: boolean; motivo: string | null }>(
    "select t.firma_nombre as nombre, a.privado, t.sin_firma_motivo as motivo from trabajo t join archivo a on a.id = t.firma_archivo_id where t.id = $1",
    [id],
  );
  expect(f).toEqual({ nombre: `Hermana de Entrega ${s.toUpperCase()}`, privado: true, motivo: null });

  // El plan (pedido 21): el mantenimiento y la frecuencia que dice el catálogo del pulido
  const [{ meses, mantenimiento }] = await consultar<{ meses: number; mantenimiento: number }>(
    "select mantenimiento_meses as meses, mantenimiento_servicio_id as mantenimiento from servicio where slug = 'pulido-y-nano-ceramico'",
  );
  const [t] = await consultar<{ estado: string; saldo: string; autorizo: number | null; recordatorios: number; fecha: string; esperada: string; plan: number; cada: number }>(
    `select t.estado, t.saldo_al_entregar as saldo, t.entrega_con_saldo_autorizada_por as autorizo,
       (select count(*)::int from recordatorio_mantenimiento r where r.trabajo_origen_id = t.id) as recordatorios,
       (select to_char(r.fecha_programada, 'YYYY-MM-DD') from recordatorio_mantenimiento r where r.trabajo_origen_id = t.id) as fecha,
       (select r.servicio_mantenimiento_id from recordatorio_mantenimiento r where r.trabajo_origen_id = t.id) as plan,
       (select r.intervalo_meses from recordatorio_mantenimiento r where r.trabajo_origen_id = t.id) as cada,
       to_char($2::date + make_interval(months => $3), 'YYYY-MM-DD') as esperada
     from trabajo t where t.id = $1`,
    [id, hoy(), meses],
  );
  expect(t).toMatchObject({ estado: "entregado", saldo: "0.00", autorizo: null, recordatorios: 1, plan: mantenimiento, cada: meses });
  expect(t.fecha).toBe(t.esperada);

  // El perfil Taller (sin Pagos) también ve la firma (pedido 13): no es un precio
  await crearUsuario({ usuario: `taller-hu36-${s}`, nombre: `Chico del taller ${s}`, contrasena: "taller-123", rol: "encargado", permisos: PERFIL_TALLER });
  await page.context().clearCookies();
  await ingresar(page, `taller-hu36-${s}`, "taller-123");
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto(`/panel/ordenes/${id}`);
  const vista = page.getByRole("list", { name: "Firmas del cliente" }).getByRole("listitem").filter({ hasText: "Al llevárselo" });
  await expect(vista).toContainText(`Hermana de Entrega ${s.toUpperCase()}`);
  await expect(vista.getByRole("img", { name: `Firma de Hermana de Entrega ${s.toUpperCase()}` })).toHaveJSProperty("complete", true);
  expect(await vista.getByRole("img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
});

test("con saldo: el encargado sin el permiso no entrega; con el permiso sí, y queda quién lo autorizó (RN-13)", async ({ page }, info) => {
  const s = sufijo(info);
  const placa = `EN36${s.toUpperCase()}2`;
  await crearClienteEnBase({ nombre: `Debe ${s}`, telefono: telefono(info, 2), placa });
  const id = await crearOrdenLista({ placa, dias: dias(info), precio: 500, pagado: 200 });
  await crearUsuario({ usuario: `sinperm-hu36-${s}`, nombre: "Encargado sin permiso", contrasena: "encargado-123", rol: "encargado", permisos: ["ordenes", "pagos"] });
  await crearUsuario({ usuario: `conperm-hu36-${s}`, nombre: "Encargada con permiso", contrasena: "encargado-123", rol: "encargado", permisos: ["ordenes", "pagos", "entrega_con_saldo"] });

  await ingresar(page, `sinperm-hu36-${s}`, "encargado-123");
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto(`/panel/ordenes/${id}`);
  // Con Pagos, corrige los servicios (pedido 66)
  await expect(page.getByRole("button", { name: "Editar servicios" })).toBeVisible();
  await page.goto(`/panel/ordenes/${id}/entregar`);
  // En el mismo aviso: cuánto falta y quién autoriza la entrega con saldo (recorrido visual, 21/11)
  await expect(page.getByText("Falta cobrar 300 Bs")).toBeVisible();
  await expect(page.getByText("La entrega con saldo la autoriza el dueño o quien tenga el permiso.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Entregar vehículo" })).toHaveCount(0);

  // Puede autorizar pero no ve pagos: el aviso no dice el monto (RN-12)
  await page.context().clearCookies();
  await crearUsuario({ usuario: `sinpagos-hu36-${s}`, nombre: "Encargado sin pagos", contrasena: "encargado-123", rol: "encargado", permisos: ["ordenes", "entrega_con_saldo"] });
  await ingresar(page, `sinpagos-hu36-${s}`, "encargado-123");
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto(`/panel/ordenes/${id}/entregar`, { waitUntil: "networkidle" });
  await expect(page.getByText("Queda saldo pendiente.", { exact: true })).toBeVisible();
  await entregarSinFirma(page);
  await page.getByRole("form", { name: "Entregar vehículo" }).getByRole("button", { name: "Entregar vehículo" }).click();
  await expect(page.getByText("Queda un saldo: marca «Entregar con saldo pendiente» para confirmar.")).toBeVisible();
  await expect(page.getByText(/300 Bs/)).toHaveCount(0);

  await page.context().clearCookies();
  await ingresar(page, `conperm-hu36-${s}`, "encargado-123");
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto(`/panel/ordenes/${id}/entregar`, { waitUntil: "networkidle" });
  const entrega = page.getByRole("form", { name: "Entregar vehículo" });
  await entregarSinFirma(page, "Se lo lleva el chofer de la empresa.");
  await entrega.getByRole("button", { name: "Entregar vehículo" }).click();
  await expect(entrega.getByText("Queda un saldo de 300 Bs: marca «Entregar con saldo pendiente» para confirmar.")).toBeVisible();
  await entrega.getByText("Entregar con saldo pendiente", { exact: true }).click();
  await entrega.getByRole("button", { name: "Entregar vehículo" }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/ordenes/${id}\\?entregado=1(?:[?&]volver=[^&#]*)?$`));
  await expect(page.getByText("Vehículo entregado con saldo de 300 Bs.")).toBeVisible();
  // Quién lo entregó con saldo, en el historial; el saldo que queda, en su tarjeta
  await expect(page.getByRole("list", { name: "Historial de la orden" }).getByText("Vehículo entregado con saldo pendiente.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Historial de la orden" })).toContainText("Encargada con permiso");
  await expect(page.getByRole("list", { name: "Firmas del cliente" }).getByRole("listitem").filter({ hasText: "Al llevárselo" })).toContainText("Se lo lleva el chofer de la empresa.")
  // Entregada con saldo: se sigue cobrando (HU-37)
  await expect(page.getByRole("button", { name: "Registrar pago" })).toBeVisible();

  const [{ autorizo }] = await consultar<{ autorizo: string }>("select u.nombre_usuario as autorizo from trabajo t join usuario u on u.id = t.entrega_con_saldo_autorizada_por where t.id = $1", [id]);
  expect(autorizo).toBe(`conperm-hu36-${s}`);
  const [{ accion }] = await consultar<{ accion: string }>("select accion from auditoria where entidad = 'trabajo' and entidad_id = $1 order by id desc limit 1", [id]);
  expect(accion).toBe("entregar");
});

test("sin firma ni «Entregar sin firma» no se entrega; sin firma pide el motivo (pedido 13)", async ({ page }, info) => {
  const s = sufijo(info);
  const placa = `EN36${s.toUpperCase()}3`;
  await crearClienteEnBase({ nombre: `Sin firma ${s}`, telefono: telefono(info, 3), placa });
  const id = await crearOrdenLista({ placa, dias: dias(info), precio: 500, pagado: 500 });
  await ingresarComoDueno(page);
  await page.goto(`/panel/ordenes/${id}/entregar`, { waitUntil: "networkidle" });
  const entrega = page.getByRole("form", { name: "Entregar vehículo" });

  await entrega.getByRole("button", { name: "Entregar vehículo" }).click();
  await expect(entrega.getByText("Falta la firma del cliente, o marca «El cliente no puede firmar».")).toBeVisible();
  // Borrar el nombre también se avisa
  await firmarEnRecuadro(page);
  await entrega.getByLabel("Nombre de quien recibe").fill("");
  await entrega.getByRole("button", { name: "Entregar vehículo" }).click();
  await expect(entrega.getByText("Escribe el nombre de quien recibe.")).toBeVisible();

  // Sin firma: el motivo, obligatorio
  await entrega.getByText("El cliente no puede firmar", { exact: true }).click();
  await expect(page.getByRole("img", { name: "Recuadro para la firma del cliente" })).toHaveCount(0);
  await entrega.getByRole("button", { name: "Entregar vehículo" }).click();
  await expect(entrega.getByText("Cuenta por qué no firma.")).toBeVisible();
  await entrega.getByLabel("Motivo").fill("El cliente mandó a su hijo.");
  await entrega.getByRole("button", { name: "Entregar vehículo" }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/ordenes/${id}\\?entregado=1(?:[?&]volver=[^&#]*)?$`));
  await expect(page.getByRole("list", { name: "Firmas del cliente" }).getByRole("listitem").filter({ hasText: "Al llevárselo" })).toContainText("Sin firma");
  await expect(page.getByRole("list", { name: "Firmas del cliente" }).getByRole("listitem").filter({ hasText: "Al llevárselo" })).toContainText("El cliente mandó a su hijo.");
  const [t] = await consultar<{ firma: number | null; nombre: string | null; motivo: string; conFirma: boolean }>(
    `select t.firma_archivo_id as firma, t.firma_nombre as nombre, t.sin_firma_motivo as motivo, (a.datos->>'conFirma')::boolean as "conFirma"
     from trabajo t join auditoria a on a.entidad = 'trabajo' and a.entidad_id = t.id and a.accion = 'entregar' where t.id = $1`,
    [id],
  );
  expect(t).toEqual({ firma: null, nombre: null, motivo: "El cliente mandó a su hijo.", conFirma: false });
});

// Revisión del 13/11: "Entregar con saldo pendiente" solo con saldo. Al cobrar todo ahí mismo, en Entregar, la casilla se
// va sin recargar (antes del 12/11, cobrar no renovaba esta pantalla y la casilla seguía con todo pagado)
test("al cobrar todo en Entregar, ya no ofrece entregar con saldo pendiente", async ({ page }, info) => {
  const placa = `EN36${sufijo(info).toUpperCase()}9`;
  await crearClienteEnBase({ nombre: `Paga al entregar ${sufijo(info)}`, telefono: telefono(info, 4), placa });
  // El día siguiente al de las demás pruebas del archivo: no se cruza con sus espacios
  const id = await crearOrdenLista({ placa, dias: dias(info) + 1, precio: 800, pagado: 0 });
  await ingresarComoDueno(page);
  await page.goto(`/panel/ordenes/${id}/entregar`);
  const casilla = page.getByText(/^Entregar con saldo pendiente/);
  await expect(casilla).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Registrar pago" }).click();
  const form = page.getByRole("form", { name: "Registrar pago" });
  await form.getByRole("radio", { name: "Efectivo" }).check();
  await form.getByRole("button", { name: "Registrar pago" }).click();
  await expect(page.getByText("Pago de 800 Bs registrado. Saldo: 0 Bs.")).toBeVisible();
  await expect(casilla).toHaveCount(0);
  await expect(page.getByText("Pagado por completo.")).toBeVisible();
});

// Prueba con el dueño (18/11): intentó entregar con saldo sin marcar la casilla, salió el aviso en rojo, cobró lo que
// faltaba ahí mismo y la casilla (con su aviso) seguía, con todo pagado: el error de la entrega anterior la mantenía
test("tras el aviso de saldo, al cobrar todo ahí mismo se van la casilla y su aviso, y se entrega", async ({ page }, info) => {
  const placa = `EN36${sufijo(info).toUpperCase()}8`;
  await crearClienteEnBase({ nombre: `Paga tras el aviso ${sufijo(info)}`, telefono: telefono(info, 5), placa });
  // Dos días después del de las demás pruebas del archivo: no se cruza con sus espacios
  const id = await crearOrdenLista({ placa, dias: dias(info) + 2, precio: 600, pagado: 0 });
  await ingresarComoDueno(page);
  await page.goto(`/panel/ordenes/${id}/entregar`, { waitUntil: "networkidle" });
  const entrega = page.getByRole("form", { name: "Entregar vehículo" });
  await entregarSinFirma(page);
  await entrega.getByRole("button", { name: "Entregar vehículo" }).click();
  const aviso = entrega.getByText("Queda un saldo de 600 Bs: marca «Entregar con saldo pendiente» para confirmar.");
  await expect(aviso).toBeVisible();

  await page.getByRole("main").getByRole("button", { name: "Registrar pago" }).click();
  const pago = page.getByRole("form", { name: "Registrar pago" });
  await pago.getByRole("radio", { name: "Efectivo" }).check();
  await pago.getByRole("button", { name: "Registrar pago" }).click();
  await expect(page.getByText("Pago de 600 Bs registrado. Saldo: 0 Bs.")).toBeVisible();
  await expect(page.getByText("Pagado por completo.")).toBeVisible();
  await expect(entrega.getByText(/^Entregar con saldo pendiente/)).toHaveCount(0);
  await expect(aviso).toHaveCount(0);

  // Lo escrito sigue (sin firma, con su motivo) y se entrega sin la casilla
  await expect(entrega.getByLabel("Motivo")).toHaveValue("Prueba: retira otra persona.");
  await entrega.getByRole("button", { name: "Entregar vehículo" }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/ordenes/${id}\\?entregado=1(?:[?&]volver=[^&#]*)?$`));
});
