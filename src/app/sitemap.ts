import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { PAGINAS_SITIO, urlSitio } from "@/lib/sitio";
import { fechasDelSitio, serviciosPublicos } from "@/modulos/sitio/publico";

// HU-18: mapa del sitio para Google, con las páginas fijas y los servicios visibles.
// Se arma al pedirlo (el build no tiene base de datos); los servicios salen de la caché del sitio.
// Con `lastModified` (09/12) donde hay una fecha cierta: Google lo usa para decidir qué volver a leer. Las páginas sin
// textos propios en la base (servicios, galería, preguntas, garantía) van sin fecha, que vale más que una inventada.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const url = urlSitio();
  const [servicios, fechas] = await Promise.all([serviciosPublicos(), fechasDelSitio()]);
  return [
    ...PAGINAS_SITIO.map((p) => {
      const fecha = fechas.paginas[p === "/" ? "inicio" : p.slice(1)];
      return { url: `${url}${p === "/" ? "" : p}`, priority: p === "/" ? 1 : 0.7, ...(fecha && { lastModified: fecha }) };
    }),
    ...servicios.map((s) => {
      const fecha = fechas.servicios[s.slug];
      return { url: `${url}/servicios/${s.slug}`, priority: 0.8, ...(fecha && { lastModified: fecha }) };
    }),
  ];
}
