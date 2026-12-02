import { expect, test, vi } from "vitest";
import type { EstadoFormulario } from "@/lib/formularios";

// Corte de conexión al guardar (02/12): el cliente creaba una cotización, la red se cortaba y la pantalla de error
// borraba lo escrito. Ahora el formulario se queda como estaba, con un aviso que dice qué pasó.

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

test("reconoce un corte de la red en cada navegador, y no confunde un error del servidor", async () => {
  const { esCorteDeConexion } = await import("@/componentes/panel/avisos");
  expect(esCorteDeConexion(new TypeError("Failed to fetch"))).toBe(true); // Chrome
  expect(esCorteDeConexion(new TypeError("Load failed"))).toBe(true); // Safari
  expect(esCorteDeConexion(new TypeError("NetworkError when attempting to fetch resource."))).toBe(true); // Firefox
  expect(esCorteDeConexion(new Error("An unexpected response was received from the server."))).toBe(true); // un proxy
  expect(esCorteDeConexion(new Error("An error occurred in the Server Components render."))).toBe(false);
  expect(esCorteDeConexion("Failed to fetch")).toBe(false);
});

test("si la red se corta, el formulario vuelve con lo escrito y el aviso, sin la pantalla de error", async () => {
  const { aSalvo, SIN_CONEXION } = await import("@/componentes/panel/avisos");
  const { toast } = await import("sonner");
  const datos = new FormData();
  datos.set("nombre", "Ana");
  datos.set("foto", new File(["x"], "foto.jpg"));
  const r = await aSalvo<EstadoFormulario>(async () => {
    throw new TypeError("Failed to fetch");
  })({ errores: { nombre: "viejo" } }, datos);
  expect(r).toEqual({ ok: false, errores: undefined, mensaje: SIN_CONEXION, valores: { nombre: "Ana" } });
  expect(toast.error).toHaveBeenCalledWith(SIN_CONEXION, expect.anything());
});

test("un error que no es de la red sigue a la pantalla de error, y lo que sale bien pasa igual", async () => {
  const { aSalvo } = await import("@/componentes/panel/avisos");
  const fallo = aSalvo<EstadoFormulario>(async () => {
    throw new Error("otro error");
  });
  await expect(fallo({}, new FormData())).rejects.toThrow("otro error");
  expect(await aSalvo<EstadoFormulario>(async () => ({ ok: true, mensaje: "Listo." }))({}, new FormData())).toEqual({ ok: true, mensaje: "Listo." });
});

test("las fotos y el video del sitio se guardan con caché de un año; lo privado, sin ella", async () => {
  vi.doMock("server-only", () => ({}));
  const enviados: { input: Record<string, unknown> }[] = [];
  vi.doMock("@aws-sdk/client-s3", async (original) => ({
    ...(await original<typeof import("@aws-sdk/client-s3")>()),
    S3Client: class {
      send(comando: { input: Record<string, unknown> }) {
        enviados.push(comando);
        return Promise.resolve({});
      }
    },
  }));
  Object.assign(process.env, { S3_ENDPOINT: "http://x", S3_ACCESS_KEY_ID: "a", S3_SECRET_ACCESS_KEY: "b", S3_BUCKET: "publico", S3_BUCKET_PRIVADO: "privado" });
  const { subirArchivo, CACHE_PUBLICO } = await import("@/lib/almacenamiento");
  await subirArchivo("portada/video-1.mp4", new Uint8Array([1]), "video/mp4");
  await subirArchivo("cotizaciones/1.pdf", new Uint8Array([1]), "application/pdf", "privado");
  expect(enviados[0].input.CacheControl).toBe(CACHE_PUBLICO);
  expect(enviados[1].input.CacheControl).toBeUndefined();
});
