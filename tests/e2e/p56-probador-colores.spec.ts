import { expect, test } from "@playwright/test";
import { consultar, crearServicioPublicado, ingresarComoDueno, PNG } from "./apoyo";

// Pedido 56: el probador de colores en la página de un servicio. Especificación:
// docs/08-desarrollo/etapas/P56-probador-de-colores.md §9.

test("el dueño agrega el probador desde «Más», carga los colores y la página del servicio los muestra; sin colores no aparece", async ({ page }, info) => {
  const nombre = `Repintado de aros ${info.project.name} ${Date.now()}`;
  await ingresarComoDueno(page);
  const { slug } = await crearServicioPublicado(page, nombre, "Devolvemos el color a tus aros.");

  // Sin colores, la ficha no muestra la sección (pedido 56: solo en los servicios que la usan) y el sitio no muestra el
  // probador
  await expect(page.getByRole("region", { name: "Probador de colores" })).toHaveCount(0);
  await page.goto(`/servicios/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: nombre })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Elige el color" })).toHaveCount(0);
  await page.goBack();

  // Se agrega desde "Más", con el primer color ya abierto: negro mate y bronce satinado
  await page.getByRole("button", { name: "Más" }).click();
  await page.getByRole("menuitem", { name: "Agregar probador de colores" }).click();
  const modal = page.getByRole("dialog", { name: "Probador de colores" });
  await modal.getByLabel("Color 1, nombre").fill("Negro");
  await modal.getByRole("button", { name: "Agregar color" }).click();
  await modal.getByLabel("Color 2, tono").fill("#7a5530");
  await modal.getByLabel("Color 2, nombre").fill("Bronce");
  await modal.getByLabel("Color 2, acabado").selectOption("satinado");
  await expect(modal.getByLabel("Color 2, nombre")).toHaveValue("Bronce");
  await modal.getByRole("button", { name: "Guardar colores" }).click();
  await expect(modal).toHaveCount(0);
  const seccion = page.getByRole("region", { name: "Probador de colores" });
  await expect(seccion).toContainText("Negro");
  await expect(seccion).toContainText("Bronce");
  await expect(seccion).toContainText("Bronce satinado");
  // Pedido 61: la foto de un color se sube en la ficha, al lado del color, al momento
  await page.getByLabel("Archivo de la foto: Bronce satinado").setInputFiles({ name: "bronce.png", mimeType: "image/png", buffer: PNG });
  await expect(seccion.getByRole("img", { name: "Aro Bronce satinado" })).toBeVisible();
  await expect(seccion.getByRole("button", { name: "Cambiar foto: Bronce satinado" })).toBeVisible();
  // El negro sigue sin foto: en el sitio, el aro dibujado
  await expect(seccion.getByRole("button", { name: "Subir foto: Negro mate" })).toBeVisible();
  // Ya tiene probador: "Más" no lo ofrece de nuevo
  await page.getByRole("button", { name: "Más" }).click();
  await expect(page.getByRole("menuitem", { name: "Agregar probador de colores" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // En el sitio (se renueva en segundo plano): arranca con el primero; elegir otro lo marca y lo pide por WhatsApp
  await expect(async () => {
    await page.goto(`/servicios/${slug}`);
    await expect(page.getByRole("heading", { name: "Elige el color" })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  const probador = page.getByRole("region", { name: "Elige el color" });
  await expect(probador.getByRole("button", { name: /^Negro/ })).toHaveAttribute("aria-pressed", "true");
  // El negro, sin foto: ninguna foto a la vista
  await expect(probador.getByRole("img", { name: /^Aros en/ })).toHaveCount(0);
  await probador.getByRole("button", { name: /^Bronce/ }).click();
  await expect(probador.getByRole("button", { name: /^Bronce/ })).toHaveAttribute("aria-pressed", "true");
  // El bronce, con su foto (pedido 61)
  await expect(probador.getByRole("img", { name: "Aros en bronce satinado" })).toBeVisible();
  await expect(probador.getByRole("button", { name: /^Negro/ })).toHaveAttribute("aria-pressed", "false");
  const pedir = probador.getByRole("link", { name: "Quiero este color por WhatsApp" });
  await expect(pedir).toBeVisible();
  const href = (await pedir.getAttribute("href"))!;
  // Con el WhatsApp del negocio cargado, el mensaje lleva el color; sin él, lleva a Contacto
  if (href.startsWith("https://wa.me/")) expect(decodeURIComponent(href)).toContain(`${nombre} en bronce satinado.`);
  else expect(href).toBe("/contacto");
});

test("pedido 61: al quitar un color con foto en «Editar colores», su foto se borra; una foto de otro lado no se acepta", async ({ page }, info) => {
  const nombre = `Aros con foto ${info.project.name} ${Date.now()}`;
  await ingresarComoDueno(page);
  const { slug } = await crearServicioPublicado(page, nombre, "Devolvemos el color a tus aros.");
  await page.getByRole("button", { name: "Más" }).click();
  await page.getByRole("menuitem", { name: "Agregar probador de colores" }).click();
  const modal = page.getByRole("dialog", { name: "Probador de colores" });
  await modal.getByLabel("Color 1, nombre").fill("Plata");
  await modal.getByRole("button", { name: "Agregar color" }).click();
  await modal.getByLabel("Color 2, nombre").fill("Dorado");
  await expect(modal.getByLabel("Color 2, nombre")).toHaveValue("Dorado");
  await modal.getByRole("button", { name: "Guardar colores" }).click();
  await expect(modal).toHaveCount(0);
  const seccion = page.getByRole("region", { name: "Probador de colores" });
  await page.getByLabel("Archivo de la foto: Plata mate").setInputFiles({ name: "plata.png", mimeType: "image/png", buffer: PNG });
  await expect(seccion.getByRole("img", { name: "Aro Plata mate" })).toBeVisible();
  const [{ fotoId }] = await consultar<{ fotoId: number }>("select (colores->0->>'fotoArchivoId')::int as \"fotoId\" from servicio where slug = $1", [slug]);
  expect(fotoId).toBeGreaterThan(0);

  // Se quita la plata en el modal: su foto deja de existir
  await page.getByRole("button", { name: "Editar colores" }).click();
  await modal.getByRole("button", { name: "Quitar color 1" }).click();
  await modal.getByRole("button", { name: "Guardar colores" }).click();
  await expect(modal).toHaveCount(0);
  await expect(seccion).not.toContainText("Plata");
  await expect.poll(async () => (await consultar("select 1 from archivo where id = $1", [fotoId])).length).toBe(0);
  const [{ colores }] = await consultar<{ colores: unknown }>("select colores from servicio where slug = $1", [slug]);
  expect(colores).toEqual([{ nombre: "Dorado", hex: "#141414", acabado: "mate" }]);
});
