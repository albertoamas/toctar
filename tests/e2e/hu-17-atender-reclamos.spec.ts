import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { consultar, crearClienteEnBase, crearUsuario, ingresar, ingresarComoDueno, PERFIL_TALLER, PNG } from "./apoyo";

// HU-17 Atender reclamos. Criterios: docs/09-pruebas/criterios-entrega-1.md (17.x).
// Cada proyecto deja su propio reclamo por el sitio, con una IP inventada para no tocar el límite por hora de HU-16.

const foto = (nombre: string) => ({ name: nombre, mimeType: "image/png", buffer: PNG });
const sufijo = (info: TestInfo) => (info.project.name === "celular" ? "C" : "E");

async function dejarReclamo(page: Page, nombre: string, ip: string) {
  await page.setExtraHTTPHeaders({ "x-real-ip": ip });
  await page.goto("/garantia");
  await page.getByLabel("Nombre").fill(nombre);
  await page.getByLabel("WhatsApp", { exact: true }).fill("76543210");
  await page.getByLabel("Placa del vehículo").fill("3311ABC");
  await page.getByLabel("¿Qué pasó?").fill("Quedó una mancha en el tablero después del lavado interior.");
  await page.getByLabel("Archivos de las fotos").setInputFiles([foto("uno.png"), foto("dos.png")]);
  await page.waitForTimeout(3000); // tiempo mínimo para llenar el formulario (HU-16)
  await page.getByRole("button", { name: "Enviar reclamo" }).click();
  await expect(page.getByRole("heading", { name: "Recibimos tu reclamo" })).toBeVisible();
  await page.setExtraHTTPHeaders({});
}

/** El nombre del reclamo en la lista: tarjeta en el celular, tabla en la computadora. */
const enLaLista = (page: Page, nombre: string) => page.getByRole("link", { name: nombre }).locator("visible=true");

test("el dueño ve el reclamo pendiente, le escribe por WhatsApp y lo marca atendido", async ({ page }, info) => {
  test.setTimeout(60_000);
  const nombre = `Cliente Reclamo ${sufijo(info)}`;
  await dejarReclamo(page, nombre, `10.17.0.${sufijo(info) === "C" ? 1 : 2}`);

  await ingresarComoDueno(page);
  // En el inicio (HU-39, pedido 26), en "Para atender", una fila (18/11): el reclamo, o cuántos hay y el más antiguo
  await expect(page.getByRole("region", { name: "Para atender" }).getByRole("link", { name: /^(Reclamo de .*Responder|\d+ reclamos pendientes.*Responder)/ })).toHaveCount(1);
  await page.goto("/panel/reclamos?ver=pendientes");
  // La pestaña dice cuántos hay por atender (pulido 5.1)
  await expect(page.getByRole("navigation", { name: "Filtrar reclamos" }).getByRole("link", { name: /^Pendientes \d+$/ })).toBeVisible();
  if (info.project.name === "escritorio") {
    // En la tabla toda la fila abre el reclamo: se toca con el mouse donde está la placa, no el nombre (pulido 5.1;
    // pedido 26, TablaLista: la fila entera es el enlace)
    const placa = (await page.getByRole("list", { name: "Reclamos" }).getByRole("link").filter({ hasText: nombre }).locator(".tt-placa").boundingBox())!;
    await page.mouse.click(placa.x + placa.width / 2, placa.y + placa.height / 2);
  } else {
    await enLaLista(page, nombre).click();
  }

  await expect(page.getByRole("heading", { level: 1, name: nombre })).toBeVisible();
  await expect(page.getByText("Pendiente", { exact: true }).locator("visible=true")).toBeVisible();
  // En sus datos (el encabezado también la dice, C7 fase 3)
  await expect(page.getByRole("region", { name: "Datos" }).getByText("3311ABC")).toBeVisible();
  const fotos = page.getByRole("list", { name: "Fotos del reclamo" }).getByRole("button");
  await expect(fotos).toHaveCount(2);
  await fotos.first().click();
  const grande = page.getByRole("dialog").getByRole("img", { name: "Foto 1 del reclamo" });
  // Las fotos de reclamos son privadas: se ven con un enlace firmado que vence; sin la firma, no se pueden abrir.
  await expect(grande).toHaveAttribute("src", /toctar-privado\/reclamos\/[\w-]+\.webp\?.*X-Amz-Signature=/);
  const firmada = (await grande.getAttribute("src"))!;
  expect((await page.request.get(firmada)).status()).toBe(200);
  expect((await page.request.get(firmada.split("?")[0])).status()).toBe(403);
  // Se pasa a la de al lado sin cerrar: con el botón, el teclado o el dedo (pulido 13.16)
  const visor = page.getByRole("dialog", { name: "Reclamo: foto 1 de 2" });
  await expect(visor).toBeVisible();
  await expect(visor.getByRole("button", { name: "Foto anterior" })).toBeDisabled();
  await visor.getByRole("button", { name: "Foto siguiente" }).click();
  await expect(page.getByRole("dialog", { name: "Reclamo: foto 2 de 2" }).getByRole("img", { name: "Foto 2 del reclamo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Foto siguiente" })).toBeDisabled();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("dialog", { name: "Reclamo: foto 1 de 2" })).toBeVisible();
  // Deslizar hacia la izquierda, como con el dedo
  const caja = (await page.getByRole("dialog").getByRole("img", { name: "Foto 1 del reclamo" }).boundingBox())!;
  const gesto = (tipo: string, x: number) =>
    page.getByRole("dialog").getByRole("img", { name: "Foto 1 del reclamo" }).dispatchEvent(tipo, { pointerType: "touch", isPrimary: true, clientX: x, clientY: caja.y + caja.height / 2, bubbles: true });
  await gesto("pointerdown", caja.x + caja.width * 0.8);
  await gesto("pointerup", caja.x + caja.width * 0.2);
  await expect(page.getByRole("dialog", { name: "Reclamo: foto 2 de 2" })).toBeVisible();
  await page.keyboard.press("Escape");

  const whatsapp = page.getByRole("link", { name: "Escribir por WhatsApp" });
  await expect(whatsapp).toHaveAttribute("href", new RegExp(`^https://wa\\.me/59176543210\\?text=Hola%20${encodeURIComponent(nombre)}`));
  // Se ve como botón con borde, no como texto suelto
  await expect(whatsapp).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");

  // En el encabezado, y la nota en un modal (C6); la nota es obligatoria
  await page.getByRole("button", { name: "Marcar como atendido" }).click();
  const atender = page.getByRole("dialog", { name: "Marcar como atendido" });
  await expect(atender.getByLabel("Qué se hizo")).toBeFocused();
  await atender.getByRole("button", { name: "Marcar como atendido" }).click();
  await expect(atender.getByText("Escribe qué se hizo, para el registro.")).toBeVisible();
  await expect(atender.getByLabel("Qué se hizo")).toBeFocused(); // pulido 5.2
  await atender.getByLabel("Qué se hizo").fill("Se limpió el tablero sin costo.");
  await atender.getByRole("button", { name: "Marcar como atendido" }).click();
  await expect(page.getByText("Reclamo marcado como atendido.")).toBeVisible();
  await expect(atender).toHaveCount(0);
  // Ya atendido, la acción no está
  await expect(page.getByRole("button", { name: "Marcar como atendido" })).toHaveCount(0);
  await expect(page.getByText("Atendido", { exact: true }).locator("visible=true")).toBeVisible();
  await expect(page.getByText("Se limpió el tablero sin costo.").locator("visible=true")).toBeVisible();

  // Ya no está entre los pendientes, sí entre todos
  // La lista abre en los pendientes (cambio 4d); un enlace viejo con ?ver=pendientes, también
  for (const ruta of ["/panel/reclamos", "/panel/reclamos?ver=pendientes"]) {
    await page.goto(ruta);
    await expect(page.getByRole("navigation", { name: "Filtrar reclamos" }).getByRole("link", { name: /^Pendientes/ })).toHaveAttribute("aria-current", "page");
    await expect(enLaLista(page, nombre)).toHaveCount(0);
  }
  await page.goto("/panel/reclamos?ver=todos");
  await expect(enLaLista(page, nombre)).toBeVisible();
  await expect(enLaLista(page, nombre)).toContainText("2 fotos");
});

test("si otra persona lo atendió mientras tanto, lo avisa y muestra su atención", async ({ page }, info) => {
  // El reclamo, directo en la base: cada proyecto y cada reintento con el suyo
  const [{ id }] = await consultar<{ id: number }>(
    "insert into reclamo (nombre, telefono, placa, descripcion, ip_hash) values ($1, '59176543210', '3311ABC', 'Prueba de dos a la vez.', 'e2e') returning id",
    [`A la vez ${sufijo(info)}${info.retry}`],
  );
  await ingresarComoDueno(page);
  await page.goto(`/panel/reclamos/${id}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Marcar como atendido" }).click();
  const atender = page.getByRole("dialog", { name: "Marcar como atendido" });
  await atender.getByLabel("Qué se hizo").fill("Lo que escribí yo.");
  // Otra persona lo atiende antes
  await consultar("update reclamo set estado = 'atendido', nota_atencion = 'Lo atendió otra persona.', atendido_at = now() where id = $1", [id]);
  await atender.getByRole("button", { name: "Marcar como atendido" }).click();
  await expect(page.getByText("Este reclamo ya estaba atendido.")).toBeVisible();
  // La página se renueva: muestra la atención de la otra persona y ya no ofrece atenderlo (ni deja el modal abierto)
  await expect(atender).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Atención" })).toContainText("Lo atendió otra persona.");
  await expect(page.getByRole("button", { name: "Marcar como atendido" })).toHaveCount(0);
});

test("el encargado entra a reclamos solo con el permiso; sin él o con el perfil Taller, no", async ({ page }, info) => {
  const s = sufijo(info).toLowerCase();
  await crearUsuario({ usuario: `enc-reclamos-${s}`, nombre: "Encargado con reclamos", contrasena: "encargado-123", rol: "encargado", permisos: ["reclamos"] });
  await crearUsuario({ usuario: `enc-sin-reclamos-${s}`, nombre: "Encargado sin reclamos", contrasena: "encargado-123", rol: "encargado" });
  await crearUsuario({ usuario: `taller-reclamos-${s}`, nombre: "Chico del taller", contrasena: "taller-123", rol: "encargado", permisos: PERFIL_TALLER });

  await ingresar(page, `enc-reclamos-${s}`, "encargado-123");
  await expect(page).toHaveURL(/\/panel$/);
  await expect(page.getByRole("heading", { name: "Para atender" })).toBeVisible();
  await page.goto("/panel/reclamos");
  await expect(page.getByRole("heading", { level: 1, name: "Reclamos" })).toBeVisible();

  for (const [usuario, contrasena] of [[`enc-sin-reclamos-${s}`, "encargado-123"], [`taller-reclamos-${s}`, "taller-123"]]) {
    await page.context().clearCookies();
    await ingresar(page, usuario, contrasena);
    await expect(page).toHaveURL(/\/panel$/);
    await expect(page.getByRole("link", { name: /reclamos/i })).toHaveCount(0);
    await page.goto("/panel/reclamos");
    await expect(page).toHaveURL(/\/panel\/sin-acceso$/);
  }
});

test("un reclamo sin fotos no lo repite en su fila (cambio 4d); la fila dice qué pasó", async ({ page }, info) => {
  const nombre = `Sin imagenes ${sufijo(info)}${info.retry}`;
  await consultar("insert into reclamo (nombre, telefono, placa, descripcion, ip_hash) values ($1, '59176543210', '3312ABC', 'El faro izquierdo se empañó otra vez.', 'e2e')", [nombre]);
  await ingresarComoDueno(page);
  await page.goto("/panel/reclamos");
  const fila = enLaLista(page, nombre);
  await expect(fila).toBeVisible();
  await expect(fila).not.toContainText(/\d+ fotos?/);
  // Recorrido visual (01/12): el comienzo de qué pasó, para saber si urge sin abrirlo; el estado, solo en "Todos"
  await expect(fila).toContainText("El faro izquierdo se empañó otra vez.");
  await expect(fila).not.toContainText("Pendiente");
});

test("si la placa del reclamo está registrada, la ficha lleva al vehículo y su «Volver» regresa al reclamo (01/12)", async ({ page }, info) => {
  const s = `${sufijo(info)}${info.retry}`;
  const placa = `RV17${s}`;
  await crearClienteEnBase({ nombre: `Dueño del auto ${s}`, telefono: `5917712${info.project.name === "celular" ? 1 : 2}${info.retry}00`, placa });
  const [{ id }] = await consultar<{ id: number }>(
    "insert into reclamo (nombre, telefono, placa, descripcion, ip_hash) values ($1, '59176543210', $2, 'Se despegó el polarizado.', 'e2e') returning id",
    [`Con vehículo ${s}`, placa],
  );
  await ingresarComoDueno(page);
  await page.goto(`/panel/reclamos/${id}`);
  const datos = page.getByRole("group", { name: "Datos del reclamo" });
  // El WhatsApp, al lado del número, con el saludo ya escrito
  await expect(datos.getByRole("link", { name: `Escribir por WhatsApp a Con vehículo ${s}` })).toHaveAttribute("href", /^https:\/\/wa\.me\/59176543210\?text=/);
  // Sin servicio ni fecha del trabajo: no ocupan filas
  await expect(datos).not.toContainText("No indicó");
  await datos.getByRole("link", { name: new RegExp(`Ver ficha del vehículo: .*${placa}`) }).click();
  await expect(page).toHaveURL(/\/panel\/clientes\/\d+\/vehiculos\/\d+\?volver=%2Fpanel%2Freclamos%2F\d+$/);
  await expect(page.getByRole("link", { name: "Volver a Reclamo" })).toHaveAttribute("href", `/panel/reclamos/${id}`);
});
