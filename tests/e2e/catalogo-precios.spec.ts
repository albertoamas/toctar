import { expect, test, type TestInfo } from "@playwright/test";
import { abrirNuevoServicio, consultar, ingresarComoDueno } from "./apoyo";

// Los precios de un servicio del catálogo, en "Opciones y precios" (recorrido visual, 04/12): una fila por opción. En
// la computadora, una tabla (las opciones en filas, los tamaños en columnas); en el celular, una fila corta por opción con
// su rango de precios. Al tocar una, una sola ventana con todo lo suyo.

const sufijo = (info: TestInfo) => (info.project.name === "celular" ? "c" : "e");

/** Un servicio con tres variantes: las dos primeras con precios en todos los tamaños, la tercera sin ninguno. */
async function servicioConVariantes(page: import("@playwright/test").Page, info: TestInfo): Promise<number> {
  const nuevo = await abrirNuevoServicio(page);
  await nuevo.getByLabel("Nombre del servicio").fill(`Tabla de precios ${sufijo(info)}`);
  await nuevo.getByRole("button", { name: "Crear servicio" }).click();
  await expect(page).toHaveURL(/\/panel\/catalogo\/\d+\?creado=1/);
  const id = Number(page.url().match(/catalogo\/(\d+)/)![1]);
  await consultar("update variante set nombre = '1 año' where servicio_id = $1", [id]);
  await consultar("insert into variante (servicio_id, nombre, orden) values ($1, '3 años', 2), ($1, '5 años', 3)", [id]);
  await consultar(
    `insert into precio (variante_id, tamano_id, monto, created_by)
     select v.id, t.id, case when v.nombre = '1 año' then 100 else 300 end + t.orden * 10, (select id from usuario where nombre_usuario = 'dueno')
     from variante v, tamano_vehiculo t where v.servicio_id = $1 and v.nombre in ('1 año', '3 años') and t.activo`,
    [id],
  );
  return id;
}

test("las opciones se ven todas, en una tabla en la computadora y en filas en el celular; cada una abre su ventana", async ({ page, isMobile }, info) => {
  test.setTimeout(60_000);
  await ingresarComoDueno(page);
  const id = await servicioConVariantes(page, info);
  await page.goto(`/panel/catalogo/${id}`, { waitUntil: "networkidle" });

  // El encabezado: el nombre, la insignia solo porque pide atención (recién creado, está oculto en el sitio) y "Más"
  await expect(page.getByRole("heading", { level: 1, name: `Tabla de precios ${sufijo(info)}` })).toBeVisible();
  await expect(page.getByText("Oculto en el sitio", { exact: true })).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Más" }).click();
  await expect(page.getByRole("menuitem", { name: "Su página en el sitio" })).toHaveAttribute("href", new RegExp(`/panel/sitio/servicios/${id}`));
  await page.keyboard.press("Escape");

  const opciones = page.getByRole("region", { name: "Opciones y precios" });
  if (isMobile) {
    // Todas a la vista, solo con su nombre; la que no tiene precios lo dice
    const filas = opciones.getByRole("list", { name: "Opciones" }).getByRole("listitem");
    await expect(filas).toHaveCount(3);
    await expect(filas.nth(0)).not.toContainText("Bs");
    await expect(filas.nth(2)).toContainText("Faltan precios");
    // "Cambiar orden" y "Agregar opción", al pie y no junto al título
    await expect(opciones.getByRole("button", { name: "Agregar opción" }).locator("visible=true")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(page.viewportSize()!.height * 1.5);
  } else {
    const tabla = opciones.getByRole("table");
    await expect(tabla.getByRole("columnheader").first()).toHaveText("Opción");
    await expect(tabla.getByRole("row").nth(1)).toContainText("110 Bs");
    await expect(tabla.getByRole("row").nth(2)).toContainText("310 Bs");
    // La opción sin ningún precio lo dice una vez, no en cada tamaño
    await expect(tabla.getByText("Sin precios cargados")).toHaveCount(1);
  }
  // Tocar una abre su ventana con todo lo suyo: nombre, precios y días
  await page.getByRole("button", { name: "Editar 3 años" }).locator("visible=true").click();
  const tres = page.getByRole("dialog", { name: "3 años" });
  await expect(tres.getByLabel("Nombre")).toHaveValue("3 años");
  await expect(tres.getByLabel("Compactos")).toHaveValue("310");
  await expect(tres.getByLabel("Días en el taller")).toHaveValue("2");
  await tres.getByLabel("Compactos").fill("315");
  await tres.getByRole("button", { name: "Guardar opción" }).click();
  await expect(page.getByText("Opción guardada.")).toBeVisible();
  await expect(tres).toHaveCount(0);
  if (!isMobile) await expect(opciones).toContainText("315");
  // Nada se sale de la pantalla
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});
