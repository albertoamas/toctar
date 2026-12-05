import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { abrirNuevoServicio, consultar, crearServicioPublicado, crearUsuario, ingresar, ingresarComoDueno, PERFIL_TALLER } from "./apoyo";

// HU-19 Catálogo con variantes y HU-20 Precios por tamaño y duración.
// Especificación: docs/08-desarrollo/etapas/C1-catalogo-clientes.md §9. La ficha del servicio está en lectura y cada
// recuadro se edita con "Editar", en un modal (pulido 7.3, skill pantallas-panel).
// Cada proyecto (celular o escritorio) trabaja sobre su propio servicio, para no pisarse al correr en paralelo.

const sufijo = (info: TestInfo) => (info.project.name === "celular" ? "C" : "E");

/**
 * La página pública del servicio, hasta que muestre lo esperado: el sitio renueva su copia en segundo plano y la primera
 * visita después de un cambio puede servir la anterior unos segundos (medido el 25/10: 2 a 3 s con las pruebas en paralelo).
 */
async function enElSitio(page: Page, slug: string, titulo: string | RegExp) {
  await expect(async () => {
    await page.goto(`/servicios/${slug}`);
    await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/** La ficha de un servicio, ya cargada: "Editar" se habilita al hidratar y un toque antes se perdería. */
async function abrirFicha(page: Page, id: string) {
  await page.goto(`/panel/catalogo/${id}`, { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: "Editar mantenimiento" })).toBeEnabled();
}

test("el dueño marca el mantenimiento, cambia la duración y desactiva un servicio, que sale del sitio", async ({ page }, info) => {
  test.setTimeout(60_000);
  const nombre = `Catálogo de prueba ${sufijo(info)}`;
  await ingresarComoDueno(page);
  const { id, slug } = await crearServicioPublicado(page, nombre);

  // Desde el menú
  await page.goto("/panel");
  if (info.project.name === "celular") await page.getByRole("button", { name: "Abrir menú" }).click();
  await page.getByRole("navigation", { name: "Panel" }).getByRole("link", { name: "Catálogo y precios" }).click();
  const lista = page.getByRole("list", { name: "Servicios del catálogo" });
  // Dato inicial: el nano cerámico genera mantenimiento (RN-08)
  const ceramico = lista.getByRole("link", { name: /Pulido y nano cerámico/ });
  await expect(ceramico).toContainText("Con mantenimiento");
  // Sin precios en la base de pruebas: lo que falta, en el aviso (cuántos depende de los tamaños activos, que hu-05 cambia)
  await expect(ceramico).toContainText(/Faltan \d+ precios/);
  // Sin ningún precio, lo dice en el lugar del precio (recorrido visual, 04/12)
  await expect(ceramico).toContainText("Sin precio");
  await lista.getByRole("link", { name: new RegExp(nombre) }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/catalogo/${id}(?:[?&]volver=[^&#]*)?$`));
  await abrirFicha(page, id);

  // Con una sola opción, sus precios y sus días son los del servicio: la duración que se eligió al crearlo
  // (abrirNuevoServicio: 2 días, hallazgo 2). Se cambian en su ventana, con "Editar"
  const precios = page.getByRole("region", { name: "Precios" });
  await expect(precios).toContainText(/Días en el taller\s*2 días/);
  await precios.getByRole("button", { name: "Editar", exact: true }).click();
  const ventana = page.getByRole("dialog", { name: `Precios de ${nombre}` });
  // Una duración fuera de rango se rechaza y el foco va al campo
  await ventana.getByLabel("Días en el taller").fill("0");
  await ventana.getByRole("button", { name: "Guardar precios" }).click();
  await expect(ventana.getByText("Escribe los días, de 1 a 60.")).toBeVisible();
  await expect(ventana.getByLabel("Días en el taller")).toBeFocused();
  await ventana.getByLabel("Días en el taller").fill("3");
  await ventana.getByRole("button", { name: "Guardar precios" }).click();
  await expect(ventana).toHaveCount(0);
  await expect(precios).toContainText(/Días en el taller\s*3 días/);

  // Su mantenimiento (pedido 21), en su tarjeta: con la casilla, el servicio y cada cuántos meses
  const mantenimiento = page.getByRole("region", { name: "Mantenimiento" });
  await expect(mantenimiento).toContainText("No programa mantenimiento");
  const editar = page.getByRole("button", { name: "Editar mantenimiento" });
  const modal = page.getByRole("dialog", { name: "Mantenimiento" });
  await editar.click();
  await modal.getByText("Programa un mantenimiento al entregarlo").click();
  await modal.getByRole("button", { name: "Guardar mantenimiento" }).click();
  await expect(modal.getByText("Elige el servicio de mantenimiento.")).toBeVisible();
  await expect(modal.getByText("Escribe los meses, de 1 a 24.")).toBeVisible();
  await modal.getByLabel("Servicio de mantenimiento").selectOption({ label: `Este mismo servicio (${nombre})` });
  await modal.getByLabel("Cada", { exact: true }).fill("6");
  await modal.getByRole("button", { name: "Guardar mantenimiento" }).click();
  await expect(page.getByText("Mantenimiento guardado.")).toBeVisible();
  // Guardado, el modal se cierra, la lectura lo dice en una frase y el foco vuelve a "Editar"
  await expect(modal).toHaveCount(0);
  await expect(mantenimiento).toContainText("Al entregarlo, programa este mismo servicio cada 6 meses.");
  await expect(editar).toBeFocused();

  // El nombre, desde "Más" (recorrido visual, 04/12)
  await page.getByRole("main").getByRole("button", { name: "Más" }).click();
  await page.getByRole("menuitem", { name: "Cambiar nombre" }).click();
  const renombrar = page.getByRole("dialog", { name: "Cambiar nombre" });
  await renombrar.getByLabel("Nombre del servicio").fill("");
  await renombrar.getByRole("button", { name: "Guardar nombre" }).click();
  await expect(renombrar.getByText("Escribe el nombre del servicio.")).toBeVisible();
  await renombrar.getByLabel("Nombre del servicio").fill(nombre);
  await renombrar.getByRole("button", { name: "Guardar nombre" }).click();
  await expect(page.getByText("Nombre guardado.")).toBeVisible();

  // Inactivo, desde "Más" y con confirmación (hallazgo 1): no sale en el sitio (su página no existe) y queda marcado
  await page.getByRole("main").getByRole("button", { name: "Más" }).click();
  await page.getByRole("menuitem", { name: "Desactivar servicio" }).click();
  const desactivar = page.getByRole("dialog", { name: `¿Desactivar ${nombre}?` });
  await expect(desactivar).toContainText("no se cotiza, no se reserva y no sale en el sitio");
  // El foco en "Cancelar": un Enter no lo desactiva
  await expect(desactivar.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await desactivar.getByRole("button", { name: "Sí, desactivar" }).click();
  await expect(page.getByText(`${nombre} desactivado.`)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 }).locator("..")).toContainText("Inactivo");
  await enElSitio(page, slug, "No encontramos esta página");

  // Se reactiva con su botón: vuelve al sitio
  await abrirFicha(page, id);
  await page.getByRole("button", { name: "Reactivar servicio" }).click();
  await expect(page.getByText(`${nombre} reactivado.`)).toBeVisible();
  await expect(mantenimiento).toContainText("cada 6 meses");
  await expect(page.getByRole("heading", { level: 1 }).locator("..")).not.toContainText("Inactivo");
  await enElSitio(page, slug, nombre);
});

test("las variantes se agregan, renombran y desactivan en el catálogo; una nueva pide sus precios", async ({ page, isMobile }, info) => {
  await ingresarComoDueno(page);
  await page.goto("/panel/catalogo");
  // Cuenta las variantes activas del servicio (datos iniciales: 1, 2, 3, 5 y 10 años)
  await expect(page.getByRole("list", { name: "Servicios del catálogo" }).getByRole("link", { name: /Pulido y nano cerámico/ })).toContainText("5 opciones");

  // "Nuevo servicio" es un modal en la lista (pulido 7.2): las direcciones viejas de la pantalla de alta llevan ahí
  for (const vieja of ["/panel/catalogo/nuevo", "/panel/sitio/servicios/nuevo"]) {
    await page.goto(vieja);
    await expect(page).toHaveURL(/\/panel\/catalogo$/);
  }
  const nuevo = await abrirNuevoServicio(page);
  await nuevo.getByLabel("Nombre del servicio").fill(`Variantes de prueba ${sufijo(info)}`);
  await nuevo.getByRole("button", { name: "Crear servicio" }).click();
  await expect(page.getByText("Servicio creado. Carga sus precios.")).toBeVisible();
  // D-2: nace con la variante "Única", y la ficha se abre en el modal de sus precios, con el foco en el primero. Con una
  // sola variante, los precios se nombran por el servicio (hallazgo 2)
  const preciosUnica = page.getByRole("dialog", { name: `Precios de Variantes de prueba ${sufijo(info)}` });
  await expect(preciosUnica.getByLabel("Compactos")).toBeFocused();
  await preciosUnica.getByRole("button", { name: "Cancelar" }).click();

  // Al dueño, "opciones" (recorrido visual, 04/12)
  // Al dueño, "opciones" (recorrido visual, 04/12): cada una se agrega, cambia y desactiva en su ventana
  await page.getByRole("button", { name: "Agregar opción" }).locator("visible=true").click();
  const nueva = page.getByRole("dialog", { name: "Nueva opción" });
  await nueva.getByLabel("Nombre").fill("Premium");
  await nueva.getByLabel("Compactos").fill("400");
  await nueva.getByRole("button", { name: "Agregar opción" }).click();
  await expect(page.getByText("Opción Premium agregada.")).toBeVisible();
  await expect(nueva).toHaveCount(0);
  // Con dos, cada una es una fila: en la computadora, de la tabla; en el celular, de la lista
  const opciones = page.getByRole("region", { name: "Opciones y precios" });
  if (isMobile) {
    await expect(opciones.getByRole("list", { name: "Opciones" }).getByRole("listitem")).toHaveCount(2);
  } else {
    await expect(opciones.getByRole("table").getByRole("rowheader", { name: /Premium/ })).toBeVisible();
    // La "Única" del servicio nuevo, sin precios: lo dice una vez
    await expect(opciones.getByRole("table").getByText("Sin precios cargados")).toHaveCount(1);
  }

  // Renombrar la "Única" en su ventana
  await page.getByRole("button", { name: "Editar Única" }).locator("visible=true").click();
  const unica = page.getByRole("dialog", { name: "Única" });
  await unica.getByLabel("Nombre").fill("Premium");
  await unica.getByRole("button", { name: "Guardar opción" }).click();
  await expect(unica.getByText("Ya existe una opción con ese nombre.")).toBeVisible();
  await unica.getByLabel("Nombre").fill("Básico");
  await unica.getByRole("button", { name: "Guardar opción" }).click();
  await expect(unica).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar Básico" }).locator("visible=true")).toBeVisible();

  // Desactivar no borra: la desactivada se nombra con su "Reactivar"
  await page.getByRole("button", { name: "Editar Premium" }).locator("visible=true").click();
  await page.getByRole("dialog", { name: "Premium" }).getByRole("button", { name: "Desactivar Premium" }).click();
  await expect(page.getByText("Premium desactivada.")).toBeVisible();
  // Queda una sola activa: sus precios son los del servicio, sin el nombre de la opción (hallazgo 2), y la última activa
  // no ofrece desactivarse
  const precios = page.getByRole("region", { name: "Precios", exact: true });
  await expect(precios).toContainText("Opción desactivada:");
  await precios.getByRole("button", { name: "Editar", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: /^Desactivar/ })).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
  await precios.getByRole("button", { name: "Reactivar Premium" }).click();
  await expect(page.getByText("Premium reactivada.")).toBeVisible();
  await expect(opciones).toBeVisible();
});

test("ningún encargado entra al catálogo, ni con todos sus permisos ni con el perfil Taller", async ({ page }, info) => {
  for (const [perfil, permisos] of [["todo", ["sitio", "reclamos", "clientes", "cotizaciones", "agenda", "ordenes", "pagos", "mantenimientos", "entrega_con_saldo"]], ["taller", PERFIL_TALLER]] as const) {
    const usuario = `${perfil}-catalogo-${sufijo(info).toLowerCase()}`;
    await crearUsuario({ usuario, nombre: `Encargado ${perfil}`, contrasena: "clave-catalogo-1", rol: "encargado", permisos: [...permisos] });
    await page.context().clearCookies();
    await ingresar(page, usuario, "clave-catalogo-1");
    await expect(page).toHaveURL(/\/panel$/);
    await page.goto("/panel/catalogo");
    await expect(page).toHaveURL(/\/panel\/sin-acceso$/);
  }
});

/** Filas de precio de un servicio y un tamaño: para comprobar que no se pisan (D-3). */
async function filasDePrecio(servicioId: string, tamano: string): Promise<(string | null)[]> {
  const filas = await consultar<{ monto: string | null }>(
    `select p.monto from precio p join variante v on v.id = p.variante_id join tamano_vehiculo t on t.id = p.tamano_id
     where v.servicio_id = $1 and t.nombre = $2 order by p.id`,
    [servicioId, tamano],
  );
  return filas.map((r) => r.monto);
}

test("el dueño carga precios por tamaño; vacío es según evaluación y cada cambio queda en el historial", async ({ page }, info) => {
  test.setTimeout(60_000);
  const nombre = `Precios de prueba ${sufijo(info)}`;
  await ingresarComoDueno(page);
  const { id } = await crearServicioPublicado(page, nombre);
  await abrirFicha(page, id);
  // Un servicio nuevo tiene la opción "Única" (D-2), todavía sin precios: cada tamaño dice que falta, y "Editar" los carga
  const unica = page.getByRole("region", { name: "Precios", exact: true });
  await expect(unica.getByText("Sin cargar").first()).toBeVisible();
  const editar = unica.getByRole("button", { name: "Editar", exact: true });
  const precios = page.getByRole("dialog", { name: `Precios de ${nombre}` });

  // Un monto con separador de miles se rechaza, con el foco en el campo
  await editar.click();
  await expect(precios.getByLabel("Compactos")).toHaveAttribute("placeholder", "Sin cargar");
  await precios.getByLabel("Compactos").fill("1.250");
  await precios.getByRole("button", { name: "Guardar precios" }).click();
  await expect(precios.getByText(/Escribe solo números/)).toBeVisible();
  await expect(precios.getByLabel("Compactos")).toBeFocused();

  await precios.getByLabel("Compactos").fill("250");
  await precios.getByLabel("Sedanes y hatchbacks medianos").fill("300,50");
  await precios.getByRole("button", { name: "Guardar precios" }).click();
  await expect(page.getByText("Precios guardados.")).toBeVisible();
  // Guardado, vuelve a lectura: lo que quedó vacío es "según evaluación"
  await expect(precios).toHaveCount(0);
  await expect(unica).toContainText("250 Bs");
  await expect(unica).toContainText("300,50 Bs");
  await expect(unica.getByText("Según evaluación")).toHaveCount(3);
  await editar.click();
  await expect(precios.getByLabel("Compactos")).toHaveValue("250");
  await expect(precios.getByLabel("Vagonetas medianas")).toHaveAttribute("placeholder", "Según evaluación");

  // Sin cambios no se escribe nada
  await precios.getByRole("button", { name: "Guardar precios" }).click();
  await expect(page.getByText("No había cambios.")).toBeVisible();

  // Un cambio agrega una fila y no toca la anterior (D-3)
  await editar.click();
  await precios.getByLabel("Compactos").fill("280");
  await precios.getByRole("button", { name: "Guardar precios" }).click();
  await expect.poll(() => filasDePrecio(id, "Compactos")).toEqual(["250.00", "280.00"]);
  await expect(unica).toContainText("280 Bs");

  // El historial, dentro de la edición: anterior, nuevo, fecha y quién
  await editar.click();
  await precios.getByRole("button", { name: "Ver historial" }).click();
  const cambios = page.getByRole("dialog").getByRole("list", { name: "Cambios de precio" });
  await expect(cambios.getByRole("listitem").first()).toContainText("Compactos");
  await expect(cambios.getByRole("listitem").first()).toContainText("250 Bs → 280 Bs");
  await expect(cambios.getByRole("listitem").first()).toContainText("Dueño de prueba");
  await expect(cambios).toContainText("Sin cargar → 250 Bs");
  await page.keyboard.press("Escape");

  // Con una sola opción, ni su nombre ni su descripción: son los del servicio (hallazgo 2)
  await expect(precios.getByLabel("Nombre")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(precios).toHaveCount(0);

  // En la lista (pulido 7.1): desde cuánto cuesta (el menor de sus precios) y ya no dice que le faltan
  await page.goto("/panel/catalogo");
  const fila = page.getByRole("list", { name: "Servicios del catálogo" }).getByRole("link", { name: new RegExp(nombre) });
  await expect(fila).toContainText("Desde 280 Bs");
  await expect(fila).not.toContainText("Falta");
});

test("un servicio que otro usa como su mantenimiento no se desactiva (pedido 21)", async ({ page }) => {
  await ingresarComoDueno(page);
  const [{ id }] = await consultar<{ id: number }>("select id from servicio where slug = 'mantenimiento-del-nano-ceramico'");
  await page.goto(`/panel/catalogo/${id}`);
  await page.getByRole("main").getByRole("button", { name: "Más" }).click();
  await page.getByRole("menuitem", { name: "Desactivar servicio" }).click();
  await page.getByRole("dialog", { name: /^¿Desactivar / }).getByRole("button", { name: "Sí, desactivar" }).click();
  await expect(page.getByText("Es el mantenimiento de Pulido y nano cerámico: cámbialo ahí primero.")).toBeVisible();
  const [{ activo }] = await consultar<{ activo: boolean }>("select activo from servicio where id = $1", [id]);
  expect(activo).toBe(true);
});
