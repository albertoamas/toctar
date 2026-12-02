import { beforeAll, expect, test, vi } from "vitest";

// Enlaces de las fotos privadas (01/12): el mismo durante toda la hora, así el navegador guarda la foto y no la vuelve a
// bajar en cada pantalla; vencen al terminar la hora más los 15 minutos de siempre. Se firman sin red: credenciales de
// prueba.

vi.mock("server-only", () => ({}));

beforeAll(() => {
  Object.assign(process.env, {
    S3_ENDPOINT: "http://almacenamiento.prueba",
    S3_ACCESS_KEY_ID: "prueba",
    S3_SECRET_ACCESS_KEY: "prueba-secreta",
    S3_BUCKET: "publico",
    S3_BUCKET_PRIVADO: "privado",
  });
});

const hora = (texto: string) => new Date(texto).getTime();

test("la firma de una foto es la misma durante toda la hora y dura entre 15 y 75 minutos", async () => {
  const { firmaDeFoto } = await import("@/lib/almacenamiento");
  const a = firmaDeFoto(hora("2026-12-01T14:00:05Z"));
  const b = firmaDeFoto(hora("2026-12-01T14:59:59Z"));
  expect(a).toEqual(b);
  expect(a.desde.toISOString()).toBe("2026-12-01T14:00:00.000Z");
  expect(a.segundos).toBe(75 * 60);
  expect(firmaDeFoto(hora("2026-12-01T15:00:00Z")).desde.toISOString()).toBe("2026-12-01T15:00:00.000Z");
});

test("el enlace de una foto no cambia en la hora, sí en la siguiente, y solo lo guarda el navegador", async () => {
  const { urlFotoPrivada } = await import("@/lib/almacenamiento");
  const primero = await urlFotoPrivada("fotos/auto.webp", hora("2026-12-01T14:10:00Z"));
  expect(await urlFotoPrivada("fotos/auto.webp", hora("2026-12-01T14:50:00Z"))).toBe(primero);
  expect(await urlFotoPrivada("fotos/auto.webp", hora("2026-12-01T15:10:00Z"))).not.toBe(primero);
  const url = new URL(primero);
  expect(url.pathname).toBe("/privado/fotos/auto.webp");
  expect(url.searchParams.get("X-Amz-Expires")).toBe(String(75 * 60));
  expect(url.searchParams.get("response-cache-control")).toBe("private, max-age=3600");
});
