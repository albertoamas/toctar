import { expect, test, type TestInfo } from "@playwright/test";
import { crearServicioPublicado, ingresarComoDueno, mostrarServicio, PNG } from "./apoyo";

// HU-10 Portada y HU-15 Botón de WhatsApp. Criterios: docs/09-pruebas/criterios-entrega-1.md (10.x y 15.x).
// El WhatsApp lo carga tests/e2e/preparar.setup.ts antes de todas las pruebas.

const soloEscritorio = (info: TestInfo) => test.skip(info.project.name !== "escritorio", "Cambia datos compartidos del sitio");

test("la portada muestra el lema, los servicios y el botón de WhatsApp", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // Servicios de los datos iniciales, en tarjetas que llevan a su página
  const servicios = page.getByRole("region", { name: "Servicios" });
  await expect(servicios.getByRole("heading", { name: "Pulido y nano cerámico" })).toBeVisible();
  await expect(servicios.getByRole("link", { name: "Ver el servicio: Pulido y nano cerámico" })).toHaveAttribute("href", "/servicios/pulido-y-nano-ceramico");

  // El botón principal y el fijo abren WhatsApp con el número cargado en el panel
  // Los botones dicen lo que gana el cliente; su nombre accesible suma "por WhatsApp" (pulido 2.1)
  await expect(page.getByRole("link", { name: "Pedir cotización por WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/59171234567\?text=Hola/);
  await expect(page.getByRole("link", { name: "Mandar fotos de mi vehículo por WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/59171234567/);
  // El fijo se esconde mientras el principal está a la vista: se lo busca por su clase (pulido 1.3)
  await expect(page.locator(".tt-whatsapp--fijo")).toHaveAttribute(
    "href",
    "https://wa.me/59171234567?text=Hola%2C%20quiero%20consultar%20por%20un%20servicio.",
  );
});

// 22/12: la entrada de la portada
test("la entrada de la portada termina en su lugar y no se mueve con \"reducir movimiento\"", async ({ page }) => {
  const animacion = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).animationName);
  await page.goto("/");
  const lema = page.getByRole("heading", { level: 1 });
  await expect(lema).toBeVisible();
  expect(await animacion(".tt-portada-lema")).toBe("tt-llegar");
  // Al terminar no queda corrido ni transparente
  await expect.poll(() => lema.evaluate((el) => getComputedStyle(el).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  await expect(page.getByRole("link", { name: "Ver los servicios" }).locator("..")).toHaveCSS("opacity", "1");
  // Una tarjeta ya a la vista queda entera
  const tarjeta = page.locator(".tt-servicios-portada > li").first();
  await tarjeta.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(tarjeta).toHaveCSS("opacity", "1");

  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const s of [".tt-portada-lema", ".tt-portada-led", ".tt-servicios-portada > li"]) expect(await animacion(s)).toBe("none");
});

test("la pantalla del logo sale una vez por visita, se va sola y no sale con \"reducir movimiento\"", async ({ page, browser }) => {
  const pantalla = page.locator(".tt-presentacion");
  await page.goto("/", { waitUntil: "commit" });
  await expect(pantalla).toBeVisible();
  // Se va sola y saca su marca: si quedara, volvería a salir al llegar a la portada con un enlace
  await expect(pantalla).toBeHidden();
  await expect(page.locator("html[data-presentacion]")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(pantalla).toBeHidden();

  const quieto = await browser.newContext({ reducedMotion: "reduce" });
  const otra = await quieto.newPage();
  await otra.goto("/");
  await expect(otra.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(otra.locator(".tt-presentacion")).toBeHidden();
  await quieto.close();
});

test("los servicios sin foto muestran la imagen de reemplazo y ninguna página pública muestra precios", async ({ page }) => {
  for (const ruta of ["/", "/servicios"]) {
    await page.goto(ruta);
    await expect(page.locator("main")).not.toContainText(/\bBs\b|precio:/i);
  }
  await expect(page.locator(".tt-reemplazo").first()).toBeVisible();
});

test("ocultar un servicio en el panel lo saca del sitio sin volver a desplegar", async ({ page }, info) => {
  soloEscritorio(info);
  const nombre = "Servicio para ocultar";
  await ingresarComoDueno(page);
  await crearServicioPublicado(page, nombre, "Aparece y desaparece del sitio.");
  const panel = page.url();

  await page.goto("/servicios");
  await expect(page.getByRole("heading", { name: nombre })).toBeVisible();

  await page.goto(panel);
  await mostrarServicio(page, false);

  await page.goto("/servicios");
  await expect(page.getByRole("heading", { name: "Servicios", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: nombre })).toHaveCount(0);
});

test("una dirección que no existe muestra la página no encontrada", async ({ page }) => {
  const respuesta = await page.goto("/esta-pagina-no-existe");
  expect(respuesta?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver los servicios" })).toHaveAttribute("href", "/servicios");
  // Con el encabezado y el pie del sitio, y su título en la pestaña (pulido 2.9)
  await expect(page.getByRole("link", { name: "TocTar, inicio" })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();
  await expect(page).toHaveTitle("Página no encontrada | TocTar Detailing");
});

// Pulido 13.53: en el celular, dos servicios por fila y del mismo tamaño; en la computadora, los dos primeros más
// grandes. El recuadro de la foto, con su alto también en Safari: lo mide la prueba de iphone.spec.ts (pulido 13.54)
test("en el celular los servicios van de a dos por fila; en la computadora, los dos primeros más grandes", async ({ page, isMobile }) => {
  await page.goto("/");
  const tarjetas = page.getByRole("region", { name: "Servicios" }).locator(".tt-tarjeta");
  const [a, b, c] = await Promise.all([0, 1, 2].map(async (i) => (await tarjetas.nth(i).boundingBox())!));
  if (isMobile) {
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);
    expect(Math.abs(a.width - b.width)).toBeLessThan(2);
    expect(c.y).toBeGreaterThan(a.y + a.height);
    // Con el lugar de su foto a la vista (la foto, o la imagen de reemplazo si el servicio no tiene)
    expect((await tarjetas.first().locator(".tt-tarjeta__media").boundingBox())!.height).toBeGreaterThan(100);
  } else {
    expect(a.width).toBeGreaterThan(c.width * 1.5);
  }
  // Nada se sale de la pantalla
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

// Pulido 13.53: debajo del lema, si el taller atiende ahora (lo mismo que dice Contacto) y cómo llegar
test("la portada dice si el taller está abierto y ofrece cómo llegar", async ({ page }) => {
  await page.goto("/");
  const cabecera = page.getByRole("main");
  await expect(cabecera.getByText(/^(Abierto|Cerrado) ahora/)).toBeVisible();
  await expect(cabecera.getByRole("link", { name: /^Cómo llegar/ })).toHaveAttribute("href", /google\.com\/maps|goo\.gl/);
});

test("al llegar al cierre de la portada se ve un solo botón de WhatsApp", async ({ page }) => {
  await page.goto("/");
  const cierre = page.getByRole("heading", { name: "Cuéntanos qué necesita tu vehículo" });
  await cierre.scrollIntoViewIfNeeded();
  await expect(page.getByRole("link", { name: "Mandar fotos de mi vehículo por WhatsApp" })).toBeInViewport();
  await expect(page.getByRole("link", { name: "Escribir a TocTar por WhatsApp" })).toBeHidden();
});

test("al recargar, los títulos de la portada no aparecen antes que su contenido", async ({ page }) => {
  // Con red lenta, en cuanto se ve el título "Servicios" ya están sus tarjetas (llegan juntos)
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 300, downloadThroughput: 150000, uploadThroughput: 75000 });
  await page.goto("/", { waitUntil: "commit" });
  const titulo = page.getByRole("heading", { name: "Servicios", level: 2 });
  await titulo.waitFor({ state: "attached" });
  expect(await page.getByRole("region", { name: "Servicios" }).locator(".tt-tarjeta").count()).toBeGreaterThan(0);
});

// Pedido de la demo del 24/10: el comparador de antes y después, arriba en la portada. El trabajo se elige en la
// pantalla Portada del panel (pedido 64; antes, en la Galería); si el elegido se oculta, va otro con antes. Y con
// "Ninguna foto", ninguno.
test("el trabajo elegido en Portada se compara arriba en la portada, y con Ninguna foto no va ninguno", async ({ page }, info) => {
  soloEscritorio(info);
  test.setTimeout(60_000);
  const [primero, elegido] = ["Portada: pulido de prueba", "Portada: faroles de prueba"];
  const foto = (nombre: string) => ({ name: nombre, mimeType: "image/png", buffer: PNG });
  await ingresarComoDueno(page);
  await page.goto("/panel/sitio/galeria");
  const lista = page.getByRole("list", { name: "Fotos de la galería" });
  for (const descripcion of [primero, elegido]) {
    await page.getByRole("button", { name: "Subir fotos" }).click();
    await expect(page.getByRole("button", { name: "Guardar en la galería" })).toBeEnabled();
    await page.getByLabel("Galería para la foto del antes").setInputFiles(foto("antes.png"));
    await page.getByLabel("Galería para la foto del después").setInputFiles(foto("despues.png"));
    await page.getByLabel("Servicio").selectOption({ label: "Pulido y nano cerámico" });
    await page.getByLabel("Descripción").fill(descripcion);
    await page.getByRole("button", { name: "Guardar en la galería" }).click();
    await expect(lista.getByRole("listitem").filter({ hasText: descripcion })).toHaveCount(1);
  }

  // Se elige en Portada, debajo de sus textos (pedido 64); la Galería ya no tiene esa sección
  await expect(page.getByRole("region", { name: "Antes y después" })).toHaveCount(0);
  const elegirEnPortada = async (opcion: string) => {
    await page.goto("/panel/sitio/textos?pagina=inicio");
    await page.getByRole("button", { name: "Cambiar el antes y después de la portada" }).click();
    await page.getByRole("dialog", { name: "Antes y después en la portada" }).getByRole("button", { name: opcion }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await elegirEnPortada(`Mostrar en la portada: ${elegido}`);
  await expect(page.getByRole("region", { name: "Antes y después" })).toContainText(elegido);
  // El que está en la portada no ofrece elegirlo otra vez
  await page.getByRole("button", { name: "Cambiar el antes y después de la portada" }).click();
  await expect(page.getByRole("button", { name: `Mostrar en la portada: ${elegido}` })).toHaveCount(0);
  await page.keyboard.press("Escape");
  // En la Galería, su tarjeta lo dice
  await page.goto("/panel/sitio/galeria");
  const tarjeta = lista.getByRole("listitem").filter({ hasText: elegido });
  await expect(tarjeta.getByText("En la portada")).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("img", { name: `Después: ${elegido}` })).toBeVisible();
  // La línea se mueve sola (pedido de YankoSoft del 24/10) hasta que se toca: ahí queda donde se dejó
  // Se mide la línea (la variable --corte de la caja): el deslizador queda en el medio mientras se mueve sola, para
  // que su valor no cambie bajo el lector de pantalla
  const linea = page.getByRole("slider", { name: "Comparar antes y después" });
  const despues = page.getByRole("img", { name: `Después: ${elegido}` });
  const posicion = () => despues.evaluate((img) => Number(getComputedStyle(img.closest("[style*='--corte']")!).getPropertyValue("--corte")));
  await expect.poll(posicion, { timeout: 8000 }).not.toBe(50);
  await expect(linea).toHaveValue("50");
  const caja = (await despues.boundingBox())!;
  await page.mouse.click(caja.x + caja.width * 0.3, caja.y + caja.height / 2);
  await expect.poll(async () => Number(await linea.inputValue())).toBeLessThan(40);
  const tocada = await posicion();
  await page.waitForTimeout(1500);
  expect(await posicion()).toBe(tocada);
  await expect(page.getByText(elegido, { exact: true })).toBeVisible();
  // En un celular ancho no queda un hueco entre el texto y el comparador, ni se enciman (revisión de YankoSoft, 24/10)
  const pantalla = page.viewportSize()!;
  for (const ancho of [390, 480]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    // Lo último del texto es "Cómo llegar" (pulido 13.53), debajo de los botones
    const boton = page.getByRole("main").getByRole("link", { name: /^Cómo llegar/ });
    const despues = page.getByRole("img", { name: `Después: ${elegido}` });
    await expect(boton).toBeVisible();
    await expect(despues).toBeVisible();
    const [b, c] = [(await boton.boundingBox())!, (await despues.boundingBox())!];
    const espacio = c.y - (b.y + b.height);
    expect(espacio, `a ${ancho} px`).toBeGreaterThanOrEqual(0);
    expect(espacio, `a ${ancho} px`).toBeLessThan(60);
    // Un recuadro fijo de 4:3, sea cual sea la foto (revisión de YankoSoft, 06/11)
    expect(Math.abs(c.width / c.height - 4 / 3), `a ${ancho} px`).toBeLessThan(0.02);
  }
  await page.setViewportSize(pantalla);
  // TikTok, casi tan importante como WhatsApp (pedido 35): un bloque propio, con el usuario y su botón; y en el encabezado
  // (en la computadora, junto al menú; en el celular, dentro del menú)
  const tiktok = page.getByRole("region", { name: "Mira cómo trabajamos" });
  await expect(tiktok).toContainText("@toctar.detailing");
  await expect(tiktok.getByRole("link", { name: "Ver en TikTok" })).toHaveAttribute("href", "https://www.tiktok.com/@toctar.detailing");
  // Sin "Trabajos recientes" (pedido 36): las fotos están en la Galería, a un toque desde el menú
  await expect(page.getByRole("heading", { name: "Trabajos recientes" })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("img", { name: new RegExp(primero) })).toHaveCount(0);
  if (info.project.name === "escritorio") {
    await expect(page.getByRole("banner").getByRole("link", { name: "TikTok", exact: true })).toHaveAttribute("href", "https://www.tiktok.com/@toctar.detailing");
  } else {
    await page.getByRole("banner").getByRole("button", { name: /menú/i }).click();
    await expect(page.getByRole("dialog").getByRole("link", { name: "Míranos en TikTok" })).toHaveAttribute("href", "https://www.tiktok.com/@toctar.detailing");
    await page.keyboard.press("Escape");
  }

  // Con "reducir movimiento", no se mueve sola
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.waitForTimeout(2500);
  expect(await posicion()).toBe(50);
  await page.emulateMedia({ reducedMotion: null });

  // Oculto, deja la portada: va otro trabajo con antes
  await page.goto("/panel/sitio/galeria");
  await page.getByRole("button", { name: `Más: ${elegido}` }).click();
  await page.getByRole("menuitem", { name: "Ocultar del sitio" }).click();
  await expect(tarjeta.getByText("Oculta")).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("slider", { name: "Comparar antes y después" })).toBeVisible();
  await expect(page.getByRole("img", { name: `Después: ${elegido}` })).toHaveCount(0);

  // Al ocultarlo dejó de ser el elegido: mostrarlo otra vez no cambia la portada sola
  await page.goto("/panel/sitio/galeria");
  await page.getByRole("button", { name: `Más: ${elegido}` }).click();
  await page.getByRole("menuitem", { name: "Mostrar en el sitio" }).click();
  await expect(tarjeta.getByText("Oculta")).toHaveCount(0);
  await expect(tarjeta.getByText("En la portada")).toHaveCount(0);
  await page.goto("/panel/sitio/textos?pagina=inicio");
  await page.getByRole("button", { name: "Cambiar el antes y después de la portada" }).click();
  await expect(page.getByRole("dialog", { name: "Antes y después en la portada" }).getByRole("button", { name: `Mostrar en la portada: ${elegido}` })).toBeVisible();
  await page.keyboard.press("Escape");

  // "Ninguna foto" (pedido 64): la portada va sin antes y después, y lo dice la sección; elegir uno lo vuelve a poner
  await elegirEnPortada("Ninguna foto en la portada");
  await expect(page.getByRole("region", { name: "Antes y después" })).toContainText("Ninguna foto");
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Comparar antes y después" })).toHaveCount(0);
  await page.goto("/panel/sitio/galeria");
  await expect(page.getByText("En la portada")).toHaveCount(0);
  await elegirEnPortada(`Mostrar en la portada: ${elegido}`);
  await page.goto("/");
  await expect(page.getByRole("img", { name: `Después: ${elegido}` })).toBeVisible();
});

// La cabecera de la portada no hace correr lo que se ve al llegar los datos (2B.10: la reserva de alto queda solo
// mientras carga)
test("la portada carga sin que se corra lo que ya está a la vista", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { cls: number }).cls = 0;
    new PerformanceObserver((lista) => {
      for (const e of lista.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
        if (!e.hadRecentInput) (window as unknown as { cls: number }).cls += e.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as unknown as { cls: number }).cls)).toBeLessThan(0.05);
});
