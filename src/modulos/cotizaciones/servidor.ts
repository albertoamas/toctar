import "server-only";
import { and, asc, eq, inArray, max, sql } from "drizzle-orm";
import type { z } from "zod";
import { db, type Transaccion } from "@/db";
import { auditoria, correlativo, cotizacion, cotizacionLinea, servicio, variante } from "@/db/esquema";
import { preciosVigentes } from "@/modulos/catalogo/consultas";
import type { Monto } from "@/modulos/catalogo/reglas";
import type { obtenerParametros } from "@/modulos/configuracion/consultas";
import type { esquemaNuevaVersion } from "./esquemas";
import { datosDocumento } from "./consultas/versiones";
import { anioCotizacion, calcularTotales, claveCorrelativo, descripcionLinea, gruposDeOpciones, montoNoMayor, numeroCotizacion, precioSugerido, totalesConOpciones } from "./reglas";

// Lo que comparten la nueva cotización y la versión nueva (pedido 23, P23-cotizacion-directa.md §6): las líneas con su
// precio sugerido y escribir la versión. No es un archivo "use server": no expone nada al navegador.

/** Lo validado de una versión (los mismos campos en la nueva cotización y en la versión nueva). */
type Precios = Pick<z.output<typeof esquemaNuevaVersion>, "lineas" | "descuento" | "adelanto" | "validaHasta" | "modo">;

type LineaLista = { varianteId: number; tamanoId: number; descripcion: string; precioSugerido: string | null; precio: string; orden: number; grupoOpcion: number | null };

/**
 * Las líneas listas para guardar: cada una, una variante activa de un servicio activo, con la descripción y el precio
 * sugerido del catálogo para ese tamaño copiados (D-4). Si una ya no se ofrece, el error va a su fila. P63: un servicio
 * repetido son opciones (`grupoOpcion`), y el descuento y el adelanto se comparan con el total más bajo (el formulario
 * no sabe de qué servicio es cada línea: lo dice el catálogo).
 */
export async function prepararLineas(
  lineas: Precios["lineas"],
  tamanoId: number,
  montos: Pick<Precios, "descuento" | "adelanto">,
): Promise<{ errores: Record<string, string> } | { lineas: LineaLista[] }> {
  const varianteIds = [...new Set(lineas.map((l) => l.varianteId))];
  const [opciones, vigentes] = await Promise.all([
    db
      .select({ id: variante.id, servicioId: servicio.id, servicio: servicio.nombre, variante: variante.nombre })
      .from(variante)
      .innerJoin(servicio, eq(variante.servicioId, servicio.id))
      .where(and(inArray(variante.id, varianteIds), eq(variante.activo, true), eq(servicio.activo, true))),
    preciosVigentes(varianteIds),
  ]);
  const errores: Record<string, string> = {};
  lineas.forEach((l, i) => {
    if (!opciones.some((o) => o.id === l.varianteId)) errores[`lineas.${i}`] = "Ese servicio ya no se ofrece: quítalo.";
  });
  if (Object.keys(errores).length > 0) return { errores };

  const montosDe = (varianteId: number) => new Map<number, Monto>(vigentes.filter((p) => p.varianteId === varianteId).map((p) => [p.tamanoId, p.monto]));
  const grupos = gruposDeOpciones(lineas.map((l) => opciones.find((o) => o.id === l.varianteId)!.servicioId));
  const totales = totalesConOpciones(
    lineas.map((l, i) => ({ precio: l.precio, grupo: grupos[i] })),
    montos.descuento,
  );
  if (totales.conOpciones && !montoNoMayor(montos.descuento, totales.subtotal)) return { errores: { descuento: "El descuento no puede ser mayor que el subtotal de la opción más barata." } };
  if (totales.conOpciones && !montoNoMayor(montos.adelanto, totales.total)) return { errores: { adelanto: "El adelanto no puede ser mayor que el total de la opción más barata." } };
  return {
    lineas: lineas.map((l, orden) => {
      const o = opciones.find((x) => x.id === l.varianteId)!;
      const sugerencia = precioSugerido(montosDe(l.varianteId), tamanoId);
      return {
        varianteId: l.varianteId,
        tamanoId,
        descripcion: descripcionLinea(o.servicio, o.variante),
        precioSugerido: sugerencia.tipo === "monto" ? sugerencia.monto : null,
        precio: l.precio,
        orden,
        grupoOpcion: grupos[orden],
      };
    }),
  };
}

/** El número siguiente del año ("2026-0007"), dentro de la transacción: dos a la vez no toman el mismo. */
export async function numeroNuevo(tx: Transaccion): Promise<string> {
  const anio = anioCotizacion();
  const [{ ultimo }] = await tx
    .insert(correlativo)
    .values({ clave: claveCorrelativo(anio), ultimo: 1 })
    .onConflictDoUpdate({ target: correlativo.clave, set: { ultimo: sql`${correlativo.ultimo} + 1` } })
    .returning({ ultimo: correlativo.ultimo });
  return numeroCotizacion(anio, ultimo);
}

/**
 * Escribe una versión con sus líneas y su auditoría (RNF-10). Los totales se recalculan con el descuento; las
 * condiciones de Configuración y los datos del documento se copian (D-4): el PDF sale de acá aunque después cambien.
 * Enviada, salvo la de un trabajo ya reservado (P67), que nace aceptada.
 */
export async function escribirVersion(
  tx: Transaccion,
  v: {
    consultaId: number;
    numero: string;
    version: number;
    precios: Precios;
    lineas: LineaLista[];
    parametros: Awaited<ReturnType<typeof obtenerParametros>>;
    autorId: number;
    estado?: "aceptada";
  },
): Promise<number> {
  // P63: con opciones, el más bajo ("Desde"); sin opciones, la suma de siempre
  const { subtotal, descuento, total } = totalesConOpciones(
    v.lineas.map((l) => ({ precio: l.precio, grupo: l.grupoOpcion })),
    v.precios.descuento,
  );
  const totales = { subtotal, descuento, total };
  const [nueva] = await tx
    .insert(cotizacion)
    .values({
      consultaId: v.consultaId,
      numero: v.numero,
      version: v.version,
      esEstimado: v.precios.modo === "fotos",
      ...totales,
      adelantoSugerido: v.precios.adelanto,
      validaHasta: v.precios.validaHasta,
      condiciones: v.parametros.condiciones_cotizacion,
      garantia: v.parametros.garantia_cotizacion,
      formasPago: v.parametros.formas_pago_cotizacion,
      datosDocumento: await datosDocumento(v.consultaId, tx),
      estado: v.estado ?? "enviada",
      createdBy: v.autorId,
    })
    .returning({ id: cotizacion.id });
  await tx.insert(cotizacionLinea).values(v.lineas.map((l) => ({ ...l, cotizacionId: nueva.id })));
  await tx.insert(auditoria).values({
    usuarioId: v.autorId,
    entidad: "cotizacion",
    entidadId: nueva.id,
    accion: v.version === 1 ? "crear" : "nueva_version",
    datos: { numero: v.numero, version: v.version, total: totales.total },
  });
  return nueva.id;
}

/**
 * P63: "Aceptó" en una versión con opciones. La enviada no cambia (RN-02): se crea la versión siguiente, ya aceptada,
 * con las líneas fijas y la opción elegida de cada grupo, los totales exactos y lo demás copiado de la enviada (lo que
 * vio el cliente: condiciones, validez, datos del documento). La enviada queda reemplazada. Sin opciones devuelve
 * `sinOpciones` y "Aceptó" sigue como siempre. Dentro de la transacción que bloqueó la consulta.
 */
export async function aceptarConOpcion(
  tx: Transaccion,
  consultaId: number,
  elegidas: readonly number[],
  autorId: number,
): Promise<{ sinOpciones: true } | { mensaje: string } | { versionId: number; opciones: string[] }> {
  const [vigente] = await tx
    .select()
    .from(cotizacion)
    .where(and(eq(cotizacion.consultaId, consultaId), eq(cotizacion.estado, "enviada")));
  if (!vigente) return { sinOpciones: true };
  const lineas = await tx.select().from(cotizacionLinea).where(eq(cotizacionLinea.cotizacionId, vigente.id)).orderBy(asc(cotizacionLinea.orden));
  const grupos = new Set(lineas.flatMap((l) => (l.grupoOpcion === null ? [] : [l.grupoOpcion])));
  if (grupos.size === 0) return { sinOpciones: true };
  const elegidasAqui = lineas.filter((l) => l.grupoOpcion !== null && elegidas.includes(l.id));
  if (elegidasAqui.length !== elegidas.length || elegidasAqui.length !== grupos.size || new Set(elegidasAqui.map((l) => l.grupoOpcion)).size !== grupos.size) {
    return { mensaje: "Elige una opción de cada servicio." };
  }
  const quedan = lineas.filter((l) => l.grupoOpcion === null || elegidas.includes(l.id));
  const totales = calcularTotales(
    quedan.map((l) => l.precio),
    vigente.descuento,
  );
  if (!montoNoMayor(vigente.descuento, totales.subtotal)) return { mensaje: "El descuento es mayor que el total con esta opción: haz una versión nueva con otro descuento." };
  const [{ ultima }] = await tx.select({ ultima: max(cotizacion.version) }).from(cotizacion).where(eq(cotizacion.consultaId, consultaId));
  await tx.update(cotizacion).set({ estado: "reemplazada" }).where(eq(cotizacion.id, vigente.id));
  const version = (ultima ?? vigente.version) + 1;
  const [nueva] = await tx
    .insert(cotizacion)
    .values({
      consultaId,
      numero: vigente.numero,
      version,
      esEstimado: vigente.esEstimado,
      ...totales,
      // El adelanto sugerido no puede pasar el total de la opción elegida
      adelantoSugerido: montoNoMayor(vigente.adelantoSugerido, totales.total) ? vigente.adelantoSugerido : totales.total,
      validaHasta: vigente.validaHasta,
      condiciones: vigente.condiciones,
      garantia: vigente.garantia,
      formasPago: vigente.formasPago,
      datosDocumento: vigente.datosDocumento,
      estado: "aceptada",
      desdeVersion: vigente.version,
      createdBy: autorId,
    })
    .returning({ id: cotizacion.id });
  await tx.insert(cotizacionLinea).values(
    quedan.map((l, orden) => ({
      cotizacionId: nueva.id,
      varianteId: l.varianteId,
      tamanoId: l.tamanoId,
      descripcion: l.descripcion,
      precioSugerido: l.precioSugerido,
      precio: l.precio,
      orden,
    })),
  );
  await tx.insert(auditoria).values({
    usuarioId: autorId,
    entidad: "cotizacion",
    entidadId: nueva.id,
    accion: "nueva_version",
    datos: { numero: vigente.numero, version, total: totales.total, opcionDe: vigente.version },
  });
  return { versionId: nueva.id, opciones: elegidasAqui.map((l) => l.descripcion) };
}

/**
 * P63: una aceptada que salió de elegir una opción vuelve a la versión con las opciones (al volver a pendiente o al
 * rechazarla sin reserva): la aceptada queda reemplazada y la de origen, enviada. Sin esa historia devuelve false y se
 * sigue como siempre.
 */
export async function deshacerOpcion(tx: Transaccion, consultaId: number): Promise<boolean> {
  const [aceptada] = await tx
    .select({ id: cotizacion.id, desde: cotizacion.desdeVersion })
    .from(cotizacion)
    .where(and(eq(cotizacion.consultaId, consultaId), eq(cotizacion.estado, "aceptada")));
  if (!aceptada?.desde) return false;
  await tx.update(cotizacion).set({ estado: "reemplazada" }).where(eq(cotizacion.id, aceptada.id));
  const [origen] = await tx
    .update(cotizacion)
    .set({ estado: "enviada" })
    .where(and(eq(cotizacion.consultaId, consultaId), eq(cotizacion.version, aceptada.desde)))
    .returning({ id: cotizacion.id });
  if (!origen) throw new Error(`La cotización ${consultaId} no tiene la versión ${aceptada.desde}`);
  return true;
}
