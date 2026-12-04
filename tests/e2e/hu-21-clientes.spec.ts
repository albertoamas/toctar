import { expect, test, type TestInfo } from "@playwright/test";
import { crearUsuario, ingresar, ingresarComoDueno, PERFIL_TALLER } from "./apoyo";

// HU-21 Registrar clientes y vehículos. Especificación: docs/08-desarrollo/etapas/C1-catalogo-clientes.md §9.
// Cada proyecto (celular o escritorio) usa su propio teléfono y su propia placa, para no pisarse al correr en paralelo.

const sufijo = (info: TestInfo) => (info.project.name === "celular" ? "C" : "E");
const telefono = (info: TestInfo, n: number) => `7${info.project.name === "celular" ? 1 : 2}00000${n}`;

test("el personal registra un cliente con su primer vehículo; los obligatorios vacíos muestran su error", async ({ page }, info) => {
  const nombre = `Cliente Registrado ${sufijo(info)}`;
  await ingresarComoDueno(page);
  if (info.project.name === "celular") await page.getByRole("button", { name: "Abrir menú" }).click();
  await page.getByRole("navigation", { name: "Panel" }).getByRole("link", { name: "Clientes" }).click();
  await page.getByRole("link", { name: "Nuevo cliente" }).click();

  // Vacío: nombre y WhatsApp son obligatorios; el foco va al primero
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByText("Escribe el nombre.")).toBeVisible();
  await expect(page.getByText("Escribe los 8 dígitos del celular.")).toBeVisible();
  await expect(page.getByLabel("Nombre", { exact: true })).toBeFocused();

  await page.getByLabel("Nombre", { exact: true }).fill(nombre);
  await page.getByLabel("WhatsApp").fill(telefono(info, 1));
  // Un dato del vehículo sin placa ni tamaño: el vehículo queda a medias y se avisa. La marca, a la vista (26/11)
  // La marca, de un menú con las de la lista (pedido 52; menú desde el 26/11)
  await page.getByLabel("Marca (opcional)", { exact: true }).selectOption("Toyota");
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByText("Escribe la placa.")).toBeVisible();
  await expect(page.getByText("Elige el tamaño.")).toBeVisible();
  // Lo elegido en un menú queda después del error (26/11: la marca volvía a "Elige la marca")
  await expect(page.getByLabel("Marca (opcional)", { exact: true })).toHaveValue("Toyota");

  await page.getByLabel("Placa", { exact: true }).fill(`hu21 ${sufijo(info)}-01`);
  await page.getByLabel("Tamaño", { exact: true }).selectOption({ label: "Compactos" });
  await page.getByLabel("Modelo").fill("Yaris");
  // El año, en un selector (pedido 52)
  await page.getByLabel("Año (opcional)", { exact: true }).selectOption("2019");
  await page.getByRole("button", { name: "Crear cliente" }).click();

  await expect(page).toHaveURL(/\/panel\/clientes\/\d+\?creado=1(?:[?&]volver=[^&#]*)?$/);
  await expect(page.getByText(`Cliente ${nombre} creado.`)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: nombre })).toBeVisible();
  // La placa se guarda normalizada: mayúsculas, sin espacios ni guiones
  const vehiculos = page.getByRole("list", { name: "Vehículos" });
  await expect(vehiculos).toContainText(`HU21${sufijo(info)}01`);
  // El tamaño aparte, con su etiqueta: junto al modelo se leía como una lista de modelos
  await expect(vehiculos).toContainText("Tamaño: Compactos");
  await expect(vehiculos).toContainText("Toyota Yaris");

  // Next deja "Nuevo cliente" oculta en el documento, con sus campos "nombre" y "telefono": los del modal de Datos
  // tienen su propio id y su etiqueta los nombra (antes, la etiqueta apuntaba al campo oculto)
  await page.getByRole("button", { name: "Editar datos del cliente" }).click();
  const datos = page.getByRole("dialog", { name: "Datos del cliente" });
  await expect(datos.getByLabel("Nombre", { exact: true })).toHaveValue(nombre);
  await expect(datos.getByLabel("Nombre", { exact: true })).toBeFocused();
  await expect(datos.getByLabel("WhatsApp")).toHaveAccessibleDescription("Celular de Bolivia, 8 dígitos.");
});

test("un teléfono o una placa repetidos avisan de quién son y llevan a su ficha", async ({ page }, info) => {
  const nombre = `Cliente repetido ${sufijo(info)}`;
  await ingresarComoDueno(page);
  await page.goto("/panel/clientes/nuevo");
  await page.getByLabel("Nombre", { exact: true }).fill(nombre);
  await page.getByLabel("WhatsApp").fill(telefono(info, 2));
  await page.getByLabel("Placa", { exact: true }).fill(`REP${sufijo(info)}1`);
  await page.getByLabel("Tamaño", { exact: true }).selectOption({ label: "Compactos" });
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page).toHaveURL(/\/panel\/clientes\/\d+\?creado=1(?:[?&]volver=[^&#]*)?$/);
  const ficha = page.url().replace("?creado=1", "");

  // El mismo número, escrito con el código de país y espacios
  await page.goto("/panel/clientes/nuevo");
  await page.getByLabel("Nombre", { exact: true }).fill("Otra persona");
  await page.getByLabel("WhatsApp").fill(`+591 ${telefono(info, 2)}`);
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByText(`Ese número ya es de ${nombre}.`)).toBeVisible();
  await expect(page.getByLabel("WhatsApp")).toBeFocused();

  // Otro número, pero la misma placa escrita distinto
  await page.getByLabel("WhatsApp").fill(telefono(info, 3));
  await page.getByLabel("Placa", { exact: true }).fill(`rep-${sufijo(info).toLowerCase()} 1`);
  await page.getByLabel("Tamaño", { exact: true }).selectOption({ label: "Compactos" });
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByText(`La placa REP${sufijo(info)}1 ya está registrada a nombre de ${nombre}.`)).toBeVisible();
  await page.getByRole("link", { name: `Abrir la ficha de ${nombre}` }).click();
  await expect(page).toHaveURL(ficha);
});

test("lo opcional está plegado: se abre con un toque, el foco va a su primer campo y su error queda a la vista", async ({ page }, info) => {
  await ingresarComoDueno(page);
  await page.goto("/panel/clientes/nuevo", { waitUntil: "networkidle" });
  // Plegados, solo correo, NIT y notas; el vehículo, completo a la vista (26/11), como en Nueva cotización y Nueva reserva
  await expect(page.getByLabel("Correo")).toBeHidden();
  await expect(page.getByLabel("Marca")).toBeVisible();
  // El botón entero (pulido final del 10/11: con borde; el texto va adentro)
  const agregar = page.locator("summary", { hasText: "Agregar correo, NIT y notas" });
  expect(Math.round((await agregar.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
  await agregar.click();
  await expect(page.getByLabel("Correo")).toBeFocused();
  await expect(agregar).toBeHidden();

  await page.getByLabel("Correo").fill("no es correo");
  await page.getByLabel("Nombre", { exact: true }).fill(`Plegado ${sufijo(info)}`);
  await page.getByLabel("WhatsApp").fill(telefono(info, 5));
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByText("Escribe un correo válido.")).toBeVisible();
  await expect(page.getByLabel("Correo")).toBeFocused();
  await expect(page.getByLabel("Correo")).toHaveValue("no es correo");
});

test("un cliente se registra sin vehículo", async ({ page }, info) => {
  await ingresarComoDueno(page);
  await page.goto("/panel/clientes/nuevo");
  await page.getByLabel("Nombre", { exact: true }).fill(`Sin auto ${sufijo(info)}`);
  await page.getByLabel("WhatsApp").fill(telefono(info, 4));
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page).toHaveURL(/\/panel\/clientes\/\d+\?creado=1(?:[?&]volver=[^&#]*)?$/);
  await expect(page.getByText("Todavía no tiene vehículos.")).toBeVisible();
});

test("«Así queda» se llena mientras se escribe y el tamaño elegido con el teclado queda", async ({ page }, info) => {
  test.skip(info.project.name !== "escritorio", "«Así queda» se ve en la computadora");
  await ingresarComoDueno(page);
  await page.goto("/panel/clientes/nuevo", { waitUntil: "networkidle" });
  const asiQueda = page.getByRole("complementary", { name: "Así queda el cliente" });
  await expect(asiQueda.getByText("Sin nombre todavía")).toBeVisible();
  await page.getByLabel("Nombre", { exact: true }).fill("Ana Quispe");
  await page.getByLabel("WhatsApp").fill("71234567");
  await page.getByLabel("Placa", { exact: true }).fill("1234abc");
  // Con el teclado, como al tocar el menú: antes, "Así queda" se redibujaba antes de tiempo y el tamaño volvía a vacío (26/11)
  const tamano = page.getByLabel("Tamaño", { exact: true });
  await tamano.focus();
  await page.keyboard.press("ArrowDown");
  await expect(tamano).not.toHaveValue("");
  const elegido = await tamano.evaluate((s: HTMLSelectElement) => s.options[s.selectedIndex].text);
  await expect(asiQueda).toContainText("Ana Quispe");
  await expect(asiQueda).toContainText("+591 7123 4567");
  await expect(asiQueda).toContainText("1234ABC");
  await expect(asiQueda).toContainText(`Tamaño: ${elegido}`);
});

test("el encargado entra a Clientes solo con el permiso; el perfil Taller no", async ({ page }, info) => {
  const casos = [
    { usuario: `enc-clientes-${sufijo(info).toLowerCase()}`, rol: "encargado" as const, permisos: ["clientes"], entra: true },
    { usuario: `enc-sin-clientes-${sufijo(info).toLowerCase()}`, rol: "encargado" as const, permisos: ["sitio"], entra: false },
    { usuario: `taller-clientes-${sufijo(info).toLowerCase()}`, rol: "encargado" as const, permisos: PERFIL_TALLER, entra: false },
  ];
  for (const c of casos) {
    await crearUsuario({ usuario: c.usuario, nombre: c.usuario, contrasena: "clave-clientes-1", rol: c.rol, permisos: c.permisos });
    await page.context().clearCookies();
    await ingresar(page, c.usuario, "clave-clientes-1");
    await expect(page).toHaveURL(/\/panel$/);
    await page.goto("/panel/clientes/nuevo");
    if (c.entra) await expect(page.getByRole("heading", { level: 1, name: "Nuevo cliente" })).toBeVisible();
    else await expect(page).toHaveURL(/\/panel\/sin-acceso$/);
  }
});
