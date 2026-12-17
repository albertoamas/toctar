import { expect, test, type TestInfo } from "@playwright/test";
import { consultar, crearClienteEnBase, crearOrdenLista, crearUsuario, ingresar, ingresarComoDueno, PERFIL_TALLER } from "./apoyo";

// P67 La cotización en PDF de una reserva directa. Especificación: docs/08-desarrollo/etapas/P67-cotizacion-de-reserva-directa.md §9.
// En serie: las del dueño entran con el mismo usuario (límite de intentos, RNF-04).
test.describe.configure({ mode: "serial" });

const sufijo = (info: TestInfo) => (info.project.name === "celular" ? "C" : "E") + (info.retry ? `R${info.retry}` : "");
const telefono = (info: TestInfo, n: number) => `5917${info.project.name === "celular" ? 5 : 6}6700${n}${info.retry}`;

/**
 * Una reserva directa (sin cotización) de un cliente nuevo, directo en la base: dos servicios del catálogo (450 y 100) y
 * 50 de descuento. Lejos de hoy, en días propios, para no cruzarse con otras pruebas. Devuelve su id y su placa.
 */
async function reservaDirecta(info: TestInfo, n: number): Promise<{ id: number; placa: string }> {
  const placa = `P67${sufijo(info)}${n}`;
  await crearClienteEnBase({ nombre: `Cliente P67 ${n} ${sufijo(info)}`, telefono: telefono(info, n), placa });
  const dias = (info.project.name === "celular" ? 1300 : 1400) + n + info.retry * 20;
  const [{ id }] = await consultar<{ id: number }>(
    `insert into trabajo (sucursal_id, cliente_id, vehiculo_id, fecha_inicio, fecha_fin, estado, descuento, created_by)
     select s.id, v.cliente_id, v.id, (now() at time zone 'America/La_Paz')::date + $2::int, (now() at time zone 'America/La_Paz')::date + $2::int, 'agendado', 50, v.created_by
     from vehiculo v, (select id from sucursal order by id limit 1) s where v.placa = $1 returning id`,
    [placa, dias],
  );
  // Un pulido de 450 y, después, otro servicio de 100
  const linea = (precio: number, orden: number, condicion: string) =>
    consultar(
      `insert into trabajo_linea (trabajo_id, variante_id, descripcion, precio, orden)
       select $1, v.id, s.nombre, $2, $3 from variante v join servicio s on s.id = v.servicio_id where ${condicion} order by v.id limit 1`,
      [id, precio, orden],
    );
  await linea(450, 0, "s.slug = 'pulido-y-nano-ceramico'");
  await linea(100, 1, "s.slug <> 'pulido-y-nano-ceramico'");
  return { id, placa };
}

test("desde una reserva directa: la cotización aceptada con su PDF y las mismas líneas, y se envía por WhatsApp desde la reserva", async ({ page }, info) => {
  const { id } = await reservaDirecta(info, 1);
  await ingresarComoDueno(page);
  await page.goto(`/panel/reservas/${id}`);
  const crear = page.getByRole("button", { name: "Crear la cotización en PDF" });
  await expect(crear).toBeEnabled();
  await crear.click();

  // Se queda en la reserva
  await expect(page.getByText("Cotización creada. Envíasela al cliente por WhatsApp.")).toBeVisible();
  expect(page.url()).toContain(`/panel/reservas/${id}`);
  const [t] = await consultar<{ consulta_id: number; cotizacion_id: number }>("select consulta_id, cotizacion_id from trabajo where id = $1", [id]);
  expect(t.cotizacion_id).not.toBeNull();
  const [c] = await consultar<{ estado: string; consulta: string; subtotal: string; descuento: string; total: string; pdf: number | null; numero: string; enlace: string; lineas: number }>(
    `select c.estado, k.estado as consulta, c.subtotal, c.descuento, c.total, c.pdf_archivo_id as pdf, c.numero, c.enlace,
            (select count(*)::int from cotizacion_linea l where l.cotizacion_id = c.id and l.grupo_opcion is null) as lineas
     from cotizacion c join consulta k on k.id = c.consulta_id where c.id = $1`,
    [t.cotizacion_id],
  );
  expect(c).toMatchObject({ estado: "aceptada", consulta: "confirmado", subtotal: "550.00", descuento: "50.00", total: "500.00", lineas: 2 });
  expect(c.pdf).not.toBeNull();
  // La historia de la reserva lo cuenta, sin el precio
  const avance = await consultar("select 1 from trabajo_avance where trabajo_id = $1 and nota = $2", [id, `Se hizo la cotización ${c.numero}.`]);
  expect(avance).toHaveLength(1);

  // La reserva ya la muestra como una que salió de una cotización, ya no ofrece crearla y la manda por WhatsApp al
  // número del cliente, con el enlace al PDF
  await expect(page.getByRole("link", { name: `Ver la cotización ${c.numero}` })).toHaveAttribute("href", new RegExp(`/panel/cotizaciones/${t.consulta_id}`));
  await expect(page.getByRole("button", { name: "Crear la cotización en PDF" })).toHaveCount(0);
  const enviar = page.getByRole("link", { name: "Enviar la cotización por WhatsApp" });
  const href = decodeURIComponent((await enviar.getAttribute("href")) ?? "");
  expect(href).toContain(`https://wa.me/${telefono(info, 1)}?text=`);
  expect(href).toContain(`/c/${c.enlace}`);
  expect(href).toContain(c.numero);
});

test("desde una orden también; sin el permiso de Cotizaciones no se ofrece", async ({ page }, info) => {
  const s = sufijo(info);
  const placa = `P67${s}9`;
  await crearClienteEnBase({ nombre: `Cliente P67 orden ${s}`, telefono: telefono(info, 9), placa });
  const id = await crearOrdenLista({ placa, dias: (info.project.name === "celular" ? 1350 : 1450) + info.retry * 20, precio: 300, pagado: 0 });

  // El perfil Taller (Agenda y Órdenes, sin Cotizaciones) no la ve
  const usuario = `taller-p67-${s.toLowerCase()}`;
  await crearUsuario({ usuario, nombre: `Taller P67 ${s}`, contrasena: "encargado-123", rol: "encargado", permisos: PERFIL_TALLER });
  await ingresar(page, usuario, "encargado-123");
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto(`/panel/ordenes/${id}`);
  await expect(page.getByRole("heading", { name: "Datos" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Crear la cotización en PDF" })).toHaveCount(0);

  await page.context().clearCookies();
  await ingresarComoDueno(page);
  await page.goto(`/panel/ordenes/${id}`);
  await page.getByRole("button", { name: "Crear la cotización en PDF" }).click();
  await expect(page.getByRole("link", { name: "Enviar la cotización por WhatsApp" })).toBeVisible();
  const [c] = await consultar<{ estado: string; total: string }>("select c.estado, c.total from trabajo t join cotizacion c on c.id = t.cotizacion_id where t.id = $1", [id]);
  expect(c).toEqual({ estado: "aceptada", total: "300.00" });
});
