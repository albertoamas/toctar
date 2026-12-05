import { expect, test } from "@playwright/test";
import { abrirNuevoServicio, consultar, ingresarComoDueno } from "./apoyo";

// Hallazgo 2 de la prueba en celulares (15/11, 08-desarrollo/hallazgos-prueba-celulares.md): al crear un servicio, el
// dueño escribía su duración en el modal de precios ("Duración propia", la de la variante "Única") y la ficha seguía con
// 1 día, la del servicio, que nadie había elegido. Ahora la duración se pide al crear, y con una sola variante es la
// única: los precios se nombran por el servicio y no ofrecen otra.

test("al crear un servicio se pide su duración, y con una sola variante no hay otra", async ({ page }, info) => {
  const nombre = `Duración al crear ${info.project.name} ${info.retry}`;
  await ingresarComoDueno(page);
  const nuevo = await abrirNuevoServicio(page);
  await nuevo.getByLabel("Nombre del servicio").fill(nombre);
  // Sin la duración no se crea: no hay un día escondido
  await nuevo.getByLabel("Duración estimada").fill("");
  await nuevo.getByRole("button", { name: "Crear servicio" }).click();
  await expect(nuevo.getByText("Escribe los días, de 1 a 60.")).toBeVisible();
  await nuevo.getByLabel("Duración estimada").fill("5");
  await nuevo.getByRole("button", { name: "Crear servicio" }).click();

  // Los precios, con el nombre del servicio y sin "Duración propia"
  const precios = page.getByRole("dialog", { name: `Precios de ${nombre}` });
  await expect(precios.getByLabel("Compactos")).toBeFocused();
  await expect(precios.getByLabel("Duración propia")).toHaveCount(0);
  await precios.getByLabel("Compactos").fill("250");
  await precios.getByRole("button", { name: "Guardar precios" }).click();
  await expect(precios).toHaveCount(0);

  await expect(page.getByText("5 días", { exact: true }).first()).toBeVisible();
  expect(await consultar<{ s: number; v: number | null }>("select s.duracion_dias as s, v.duracion_dias as v from servicio s join variante v on v.servicio_id = s.id where s.nombre = $1", [nombre])).toEqual([
    { s: 5, v: null },
  ]);
});

// Recorrido visual (04/12): con varias opciones, la duración de cada una estaba en sus precios ("Duración propia") y
// la ficha mostraba solo la del servicio. Ahora cada opción dice sus días en Datos, el único lugar donde se cambian.
test("con varias opciones, cada una dice sus días en Datos; al quedar una, la suya pasa al servicio", async ({ page }, info) => {
  const nombre = `Por opción ${info.project.name} ${info.retry}`;
  await ingresarComoDueno(page);
  const nuevo = await abrirNuevoServicio(page);
  await nuevo.getByLabel("Nombre del servicio").fill(nombre);
  await nuevo.getByRole("button", { name: "Crear servicio" }).click();
  await page.getByRole("dialog", { name: `Precios de ${nombre}` }).getByRole("button", { name: "Cancelar" }).click();
  await consultar("insert into variante (servicio_id, nombre, orden) select id, 'Otra', 2 from servicio where nombre = $1", [nombre]);
  // Sin ?creado=1: sin precios, el modal de precios se volvería a abrir solo
  const ficha = page.url().split("?")[0];
  await page.goto(ficha, { waitUntil: "networkidle" });

  // Las dos tardan lo del servicio (2, abrirNuevoServicio): se dice una vez, no una por opción
  const datos = page.getByRole("region", { name: "Datos" });
  await expect(datos).toContainText("2 días");
  await expect(datos).not.toContainText("Otra");

  await page.getByRole("button", { name: "Editar datos del servicio" }).click();
  const modal = page.getByRole("dialog", { name: "Datos del servicio" });
  await expect(modal.getByLabel("Única", { exact: true })).toHaveValue("2");
  await modal.getByLabel("Otra", { exact: true }).fill("0");
  await modal.getByRole("button", { name: "Guardar datos" }).click();
  await expect(modal.getByText("Escribe los días, de 1 a 60.")).toBeVisible();
  await modal.getByLabel("Otra", { exact: true }).fill("5");
  await expect(modal.getByLabel("Otra", { exact: true })).toHaveValue("5");
  await modal.getByRole("button", { name: "Guardar datos" }).click();
  await expect(modal).toHaveCount(0);
  // Tardan distinto: cada una con sus días
  await expect(datos).toContainText(/Única\s*2 días/);
  await expect(datos).toContainText(/Otra\s*5 días/);
  expect(await consultar<{ s: number; nombre: string; v: number | null }>("select s.duracion_dias as s, v.nombre, v.duracion_dias as v from servicio s join variante v on v.servicio_id = s.id where s.nombre = $1 order by v.orden", [nombre])).toEqual([
    { s: 2, nombre: "Única", v: 2 },
    { s: 2, nombre: "Otra", v: 5 },
  ]);
  // Los precios ya no tienen otra duración
  await expect(page.getByText("Duración propia")).toHaveCount(0);

  // En la lista, el rango
  await page.goto("/panel/catalogo", { waitUntil: "networkidle" });
  await expect(page.getByRole("list", { name: "Servicios del catálogo" }).getByRole("link", { name: new RegExp(nombre) })).toContainText("2 a 5 días");

  // Desactivar la primera: queda Otra, y sus 5 días pasan a ser los del servicio (hallazgo 2)
  await page.goto(ficha, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Editar variantes" }).click();
  await page.getByRole("dialog", { name: "Variantes" }).getByRole("button", { name: "Editar Única" }).click();
  await page.getByRole("dialog", { name: "Editar variante" }).getByRole("button", { name: "Desactivar Única" }).click();
  await expect(page.getByText("Única desactivada.")).toBeVisible();
  await expect
    .poll(() => consultar<{ s: number; v: number | null }>("select s.duracion_dias as s, v.duracion_dias as v from servicio s join variante v on v.servicio_id = s.id and v.activo where s.nombre = $1", [nombre]))
    .toEqual([{ s: 5, v: null }]);
});
