import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { archivo, contenidoPagina, faq, galeriaItem, servicio, type Beneficio, type Paso } from "@/db/esquema";
import { urlsFoto, type UrlsFoto } from "@/lib/fotos";
import { leerContenido, type ContenidoPagina, type Pagina, type PaginaConFoto } from "./contenido";
import { coloresConFoto, ETIQUETA_CONTENIDO, ETIQUETA_GALERIA, ETIQUETA_SERVICIOS, fotosDeSecciones, obtenerFotoDePagina, obtenerVideoDePortada, opcionesDelSitio, portadaSinTrabajo, type ColorConFoto, type FotosDeSecciones, type VideoPortada } from "./consultas";

// Lecturas del sitio público (B4). Van en caché hasta que el panel guarda un cambio: las acciones
// de B3 invalidan estas etiquetas (updateTag). Solo devuelven lo visible.
// Quien las usa llama antes a connection(): el build no tiene base de datos.

export type ServicioPublico = { id: number; nombre: string; slug: string; resumen: string; foto: UrlsFoto | null };

export async function serviciosPublicos(): Promise<ServicioPublico[]> {
  "use cache";
  cacheTag(ETIQUETA_SERVICIOS);
  cacheLife("max");
  const filas = await db
    .select({ servicio, foto: archivo })
    .from(servicio)
    .leftJoin(archivo, eq(servicio.fotoArchivoId, archivo.id))
    .where(and(eq(servicio.activo, true), eq(servicio.visibleSitio, true)))
    .orderBy(asc(servicio.orden), asc(servicio.id));
  return filas.map(({ servicio: s, foto }) => ({ id: s.id, nombre: s.nombre, slug: s.slug, resumen: s.resumen, foto: foto ? urlsFoto(foto) : null }));
}

export type FotoGaleria = {
  id: number;
  descripcion: string;
  servicio: { nombre: string; slug: string };
  antes: UrlsFoto | null;
  despues: UrlsFoto;
  /** Elegida en el panel para el comparador de la portada (ver `trabajoDePortada`). */
  enPortada: boolean;
};

const fotoAntes = alias(archivo, "foto_antes");
const fotoDespues = alias(archivo, "foto_despues");

/** Fotos visibles de servicios visibles, en su orden. */
export async function galeriaPublica(): Promise<FotoGaleria[]> {
  "use cache";
  cacheTag(ETIQUETA_GALERIA, ETIQUETA_SERVICIOS);
  cacheLife("max");
  const filas = await db
    .select({ item: galeriaItem, nombre: servicio.nombre, slug: servicio.slug, antes: fotoAntes, despues: fotoDespues })
    .from(galeriaItem)
    .innerJoin(servicio, eq(galeriaItem.servicioId, servicio.id))
    .innerJoin(fotoDespues, eq(galeriaItem.fotoDespuesId, fotoDespues.id))
    .leftJoin(fotoAntes, eq(galeriaItem.fotoAntesId, fotoAntes.id))
    .where(and(eq(galeriaItem.visible, true), eq(servicio.visibleSitio, true), eq(servicio.activo, true)))
    .orderBy(asc(galeriaItem.orden), asc(galeriaItem.id));
  return filas.map((f) => ({
    id: f.item.id,
    descripcion: f.item.descripcion,
    servicio: { nombre: f.nombre, slug: f.slug },
    antes: f.antes ? urlsFoto(f.antes) : null,
    despues: urlsFoto(f.despues),
    enPortada: f.item.enPortada,
  }));
}

/** Pedido 64: "Ninguna foto" en la portada. Cambia con la galería (lo guarda la acción de elegir el trabajo). */
export async function portadaSinTrabajoPublica(): Promise<boolean> {
  "use cache";
  cacheTag(ETIQUETA_GALERIA);
  cacheLife("max");
  return portadaSinTrabajo();
}

export type DetalleServicioPublico = ServicioPublico & {
  beneficios: Beneficio[];
  pasos: Paso[];
  /** Pedido 56: los colores del probador, con su foto si tienen (pedido 61); sin colores, no sale. */
  colores: ColorConFoto[];
  /** Las opciones van de menor a mayor: se ven como escalones. */
  opcionesEnEscalera: boolean;
  variantes: { nombre: string; descripcion: string | null }[];
  /** La foto al lado de cada sección, si tiene. */
  fotosSecciones: FotosDeSecciones;
  /**
   * Pulido de Servicios (21/11): hasta tres de sus trabajos de la galería, los mejores primero (el elegido para la
   * portada, después los antes y después).
   */
  trabajos: FotoGaleria[];
  /** Si tiene más trabajos que los que se muestran: la página enlaza a la galería. */
  masTrabajos: boolean;
};

/** Un servicio visible con todo lo que muestra su página, o null (oculto o inexistente). */
export async function servicioPublico(slug: string): Promise<DetalleServicioPublico | null> {
  "use cache";
  cacheTag(ETIQUETA_SERVICIOS, ETIQUETA_GALERIA);
  cacheLife("max");
  const [fila] = await db
    .select({ servicio, foto: archivo })
    .from(servicio)
    .leftJoin(archivo, eq(servicio.fotoArchivoId, archivo.id))
    .where(and(eq(servicio.slug, slug), eq(servicio.activo, true), eq(servicio.visibleSitio, true)));
  if (!fila) return null;
  const s = fila.servicio;
  const [variantes, suyos, fotosSecciones, colores] = await Promise.all([
    opcionesDelSitio(s.id),
    galeriaPublica().then((g) => g.filter((f) => f.servicio.slug === s.slug)),
    fotosDeSecciones(s.id),
    coloresConFoto(s.colores),
  ]);
  const puntaje = (f: FotoGaleria) => (f.enPortada && f.antes ? 2 : f.antes ? 1 : 0);
  const ordenados = [...suyos].sort((a, b) => puntaje(b) - puntaje(a));
  return {
    id: s.id,
    nombre: s.nombre,
    slug: s.slug,
    resumen: s.resumen,
    foto: fila.foto ? urlsFoto(fila.foto) : null,
    beneficios: s.beneficios,
    pasos: s.pasos,
    colores,
    opcionesEnEscalera: s.opcionesEnEscalera,
    variantes,
    fotosSecciones,
    trabajos: ordenados.slice(0, 3),
    masTrabajos: ordenados.length > 3,
  };
}

export async function contenidoPublico(pagina: Pagina): Promise<ContenidoPagina> {
  "use cache";
  cacheTag(ETIQUETA_CONTENIDO);
  cacheLife("max");
  const [fila] = await db.select({ datos: contenidoPagina.datos }).from(contenidoPagina).where(eq(contenidoPagina.clave, pagina));
  return leerContenido(pagina, fila?.datos);
}

/**
 * Cuándo cambió por última vez lo que muestra cada página, para el sitemap (`lastmod`, 09/12): los textos de las páginas
 * que tienen los suyos (portada, nosotros, contacto, privacidad) y cada servicio visible. Solo fechas de contenido
 * guardado desde el panel, no la del despliegue: si la fecha se mueve sin que cambie la página, Google deja de creerla.
 */
export async function fechasDelSitio(): Promise<{ paginas: Record<string, string>; servicios: Record<string, string> }> {
  "use cache";
  cacheTag(ETIQUETA_CONTENIDO, ETIQUETA_SERVICIOS);
  cacheLife("max");
  const [paginas, servicios] = await Promise.all([
    db.select({ clave: contenidoPagina.clave, cuando: contenidoPagina.updatedAt }).from(contenidoPagina),
    db
      .select({ slug: servicio.slug, cuando: servicio.updatedAt })
      .from(servicio)
      .where(and(eq(servicio.activo, true), eq(servicio.visibleSitio, true))),
  ]);
  // En texto: lo que se guarda en la caché, así no depende de cómo se guarda una fecha
  return {
    paginas: Object.fromEntries(paginas.map((f) => [f.clave, f.cuando.toISOString()])),
    servicios: Object.fromEntries(servicios.map((f) => [f.slug, f.cuando.toISOString()])),
  };
}

/** Los textos de una página y cuándo se guardaron por última vez: la "Última actualización" de la privacidad (pedido 49). */
export async function contenidoConFechaPublico(pagina: Pagina): Promise<{ datos: ContenidoPagina; actualizada: string | null }> {
  "use cache";
  cacheTag(ETIQUETA_CONTENIDO);
  cacheLife("max");
  const [fila] = await db.select({ datos: contenidoPagina.datos, cuando: contenidoPagina.updatedAt }).from(contenidoPagina).where(eq(contenidoPagina.clave, pagina));
  // La fecha en texto: lo que se guarda en la caché, así no depende de cómo se guarda una fecha
  return { datos: leerContenido(pagina, fila?.datos), actualizada: fila?.cuando.toISOString() ?? null };
}

/** La foto de la portada (el taller) o de Nosotros (el equipo), o null. */
export async function fotoDePaginaPublica(pagina: PaginaConFoto): Promise<UrlsFoto | null> {
  "use cache";
  cacheTag(ETIQUETA_CONTENIDO);
  cacheLife("max");
  return obtenerFotoDePagina(pagina);
}

/** El video de "Mira cómo trabajamos" (pedido 48), o null. */
export async function videoDePortadaPublico(): Promise<VideoPortada | null> {
  "use cache";
  cacheTag(ETIQUETA_CONTENIDO);
  cacheLife("max");
  return obtenerVideoDePortada();
}

export async function preguntasPublicas(): Promise<{ pregunta: string; respuesta: string }[]> {
  "use cache";
  cacheTag(ETIQUETA_CONTENIDO);
  cacheLife("max");
  return db
    .select({ pregunta: faq.pregunta, respuesta: faq.respuesta })
    .from(faq)
    .where(eq(faq.visible, true))
    .orderBy(asc(faq.orden), asc(faq.id));
}
