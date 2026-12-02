import { expect, test } from "@playwright/test";
import { ingresarComoDueno } from "./apoyo";

// Corte de conexión al guardar (02/12): al cliente se le cortó la red al crear una cotización y la pantalla de error
// ("Algo salió mal") borró lo escrito. Ahora el formulario se queda con lo escrito y dice qué pasó; al volver la red,
// se guarda con el mismo botón. El corte se imita rechazando el pedido de guardar, como lo hace el navegador sin red.

const DIGITO: Record<string, string> = { escritorio: "1", celular: "2", iphone: "3" };

test("si la red se corta al guardar, el formulario se queda con lo escrito, avisa y después guarda", async ({ page }, info) => {
  const d = DIGITO[info.project.name] ?? "4";
  const nombre = `Sin red ${d}`;
  await ingresarComoDueno(page);
  await page.goto("/panel/clientes/nuevo", { waitUntil: "networkidle" });
  await page.getByLabel("Nombre", { exact: true }).fill(nombre);
  await page.getByLabel("WhatsApp").fill(`7660${d}001`);

  const sinRed = (ruta: import("@playwright/test").Route) =>
    ruta.request().method() === "POST" ? ruta.abort("internetdisconnected") : ruta.continue();
  await page.route("**/panel/clientes/nuevo*", sinRed);
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByText("Se cortó la conexión y puede que no se haya guardado.", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Algo salió mal" })).toHaveCount(0);
  await expect(page.getByLabel("Nombre", { exact: true })).toHaveValue(nombre);

  // Vuelve la red: el mismo botón lo guarda
  await page.unroute("**/panel/clientes/nuevo*", sinRed);
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page).toHaveURL(/\/panel\/clientes\/\d+\?creado=1/);
});
