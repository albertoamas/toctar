"use server";

import { and, asc, eq, max, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, type Transaccion } from "@/db";
import { auditoria, consulta, cotizacion, trabajo, trabajoAvance, trabajoLinea, vehiculo } from "@/db/esquema";
import type { EstadoFormulario } from "@/lib/formularios";
import { exigirAccion } from "@/lib/sesion";
import { preciosVigentes } from "@/modulos/catalogo/consultas";
import { obtenerParametros } from "@/modulos/configuracion/consultas";
import { inicioCotizacion } from "../consultas/servicios";
import { cotizacionDeTrabajo, precioSugerido } from "../reglas";
import { escribirVersion, numeroNuevo } from "../servidor";
import { conPdf, despuesDeCambiar, PEDIDO_ILEGIBLE } from "./comun";

// P67 (etapas/P67-cotizacion-de-reserva-directa.md): la cotización en PDF de una reserva directa, para mandársela al
// cliente. Se arma con lo que el trabajo ya tiene, nace aceptada y queda unida a él; desde entonces no cambia (RN-02).
// Pedido 66: si después se corrigen los servicios del trabajo, «Actualizar la cotización» hace la versión siguiente con
// lo de ahora; la anterior queda reemplazada, con su PDF.

const esquema = z.object({ trabajoId: z.coerce.number().int().positive() });

/** El trabajo cambió entre la lectura y la escritura: se lanza dentro de la transacción para deshacerla entera. */
class Conflicto extends Error {}

/**
 * Lo que la cotización copia del trabajo (`cotizacionDeTrabajo`): sus líneas, con el precio sugerido vigente para el
 * tamaño del vehículo, y su descuento; el adelanto de Configuración.
 */
async function armar(tx: Transaccion, trabajoId: number, t: { vehiculoId: number; descuento: string }, adelanto: string) {
  const [v] = await tx.select({ tamanoId: vehiculo.tamanoId }).from(vehiculo).where(eq(vehiculo.id, t.vehiculoId));
  const lineas = await tx
    .select({ varianteId: trabajoLinea.varianteId, descripcion: trabajoLinea.descripcion, precio: trabajoLinea.precio })
    .from(trabajoLinea)
    .where(eq(trabajoLinea.trabajoId, trabajoId))
    .orderBy(asc(trabajoLinea.orden));
  const vigentes = await preciosVigentes([...new Set(lineas.map((l) => l.varianteId))]);
  const sugeridos = new Map(
    lineas.map((l) => {
      const s = precioSugerido(new Map(vigentes.filter((p) => p.varianteId === l.varianteId).map((p) => [p.tamanoId, p.monto])), v.tamanoId);
      return [l.varianteId, s.tipo === "monto" ? s.monto : null];
    }),
  );
  return cotizacionDeTrabajo(lineas, v.tamanoId, sugeridos, t.descuento, adelanto);
}

/**
 * Crea la cotización de un trabajo que no salió de una. Se queda en la reserva o la orden: ahí aparecen «Ver la
 * cotización» y «Enviar la cotización por WhatsApp», sin ir hasta ella.
 */
export async function crearCotizacionDeTrabajo(_previo: EstadoFormulario, datos: FormData): Promise<EstadoFormulario> {
  const autor = await exigirAccion("cotizar");
  const entrada = esquema.safeParse({ trabajoId: datos.get("trabajoId") });
  if (!entrada.success) return { mensaje: PEDIDO_ILEGIBLE };
  const { trabajoId } = entrada.data;
  const autorId = Number(autor.id);
  const [inicio, parametros] = await Promise.all([inicioCotizacion(), obtenerParametros()]);

  let hecha: { consultaId: number; versionId: number; clienteId: number };
  try {
    hecha = await db.transaction(async (tx) => {
      // Bloqueado: dos toques a la vez no crean dos, ni se cruza con un servicio que se suma a la orden
      const [t] = await tx
        .select({ estado: trabajo.estado, clienteId: trabajo.clienteId, vehiculoId: trabajo.vehiculoId, consultaId: trabajo.consultaId, descuento: trabajo.descuento })
        .from(trabajo)
        .where(eq(trabajo.id, trabajoId))
        .for("update");
      if (!t) throw new Conflicto("No se encontró. Recarga la página.");
      if (t.estado === "cancelado") throw new Conflicto("Una reserva cancelada no lleva cotización.");
      if (t.consultaId !== null) throw new Conflicto("Ya tiene su cotización. Recarga la página.");
      const c = await armar(tx, trabajoId, t, inicio.adelanto);

      // El encabezado, ya aceptado: el trabajo es su reserva
      const [encabezado] = await tx
        .insert(consulta)
        .values({ clienteId: t.clienteId, vehiculoId: t.vehiculoId, estado: "confirmado", createdBy: autorId })
        .returning({ id: consulta.id });
      const numero = await numeroNuevo(tx);
      const versionId = await escribirVersion(tx, {
        consultaId: encabezado.id,
        numero,
        version: 1,
        precios: { ...c, validaHasta: inicio.validaHasta, modo: "persona" },
        lineas: c.lineas,
        parametros,
        autorId,
        estado: "aceptada",
      });
      await tx.update(trabajo).set({ consultaId: encabezado.id, cotizacionId: versionId }).where(eq(trabajo.id, trabajoId));
      // En la historia sin el precio: la ve también quien no tiene Pagos (RN-12)
      await tx.insert(trabajoAvance).values({ trabajoId, usuarioId: autorId, nota: `Se hizo la cotización ${numero}.` });
      await tx.insert(auditoria).values({ usuarioId: autorId, entidad: "trabajo", entidadId: trabajoId, accion: "cotizacion", datos: { cotizacionId: versionId, numero } });
      return { consultaId: encabezado.id, versionId, clienteId: t.clienteId };
    });
  } catch (error) {
    if (error instanceof Conflicto) return { mensaje: error.message };
    throw error;
  }

  const pdf = await conPdf(hecha.versionId, autorId);
  despuesDeCambiar(hecha.consultaId, hecha.clienteId);
  revalidatePath(`/panel/reservas/${trabajoId}`);
  revalidatePath(`/panel/ordenes/${trabajoId}`);
  // Sin PDF no hay qué mandar: su ficha lo genera al abrirla
  return pdf
    ? { ok: true, mensaje: "Cotización creada. Envíasela al cliente por WhatsApp." }
    : { ok: true, mensaje: "Cotización creada, pero el PDF no salió: ábrela para generarlo." };
}

/**
 * Pedido 66: la versión siguiente de la cotización del trabajo, con sus servicios, precios y descuento de ahora, ya
 * aceptada y unida a él; la anterior queda reemplazada, con su PDF (RN-02). La pide quien cotiza, cuando los servicios
 * se corrigieron después de mandarla. Se queda en la reserva o la orden, con «Enviar la cotización por WhatsApp».
 */
export async function actualizarCotizacionDeTrabajo(_previo: EstadoFormulario, datos: FormData): Promise<EstadoFormulario> {
  const autor = await exigirAccion("cotizar");
  const entrada = esquema.safeParse({ trabajoId: datos.get("trabajoId") });
  if (!entrada.success) return { mensaje: PEDIDO_ILEGIBLE };
  const { trabajoId } = entrada.data;
  const autorId = Number(autor.id);
  const [inicio, parametros] = await Promise.all([inicioCotizacion(), obtenerParametros()]);

  let hecha: { consultaId: number; versionId: number; clienteId: number; version: number };
  try {
    hecha = await db.transaction(async (tx) => {
      // El trabajo y después su consulta, como al cancelar la reserva: no se cruza con otra corrección ni con otro toque
      const [t] = await tx
        .select({ estado: trabajo.estado, clienteId: trabajo.clienteId, vehiculoId: trabajo.vehiculoId, consultaId: trabajo.consultaId, cotizacionId: trabajo.cotizacionId, descuento: trabajo.descuento })
        .from(trabajo)
        .where(eq(trabajo.id, trabajoId))
        .for("update");
      if (!t) throw new Conflicto("No se encontró. Recarga la página.");
      if (t.estado === "cancelado") throw new Conflicto("Una reserva cancelada no lleva cotización.");
      if (t.consultaId === null || t.cotizacionId === null) throw new Conflicto("Todavía no tiene cotización. Recarga la página.");
      await tx.select({ id: consulta.id }).from(consulta).where(eq(consulta.id, t.consultaId)).for("update");
      const [actual] = await tx
        .select({ numero: cotizacion.numero })
        .from(cotizacion)
        .where(and(eq(cotizacion.id, t.cotizacionId), eq(cotizacion.estado, "aceptada")));
      if (!actual) throw new Conflicto("La cotización cambió recién. Recarga la página.");
      const c = await armar(tx, trabajoId, t, inicio.adelanto);

      const [{ ultima }] = await tx.select({ ultima: max(cotizacion.version) }).from(cotizacion).where(eq(cotizacion.numero, actual.numero));
      const version = (ultima ?? 0) + 1;
      await tx.update(cotizacion).set({ estado: "reemplazada" }).where(eq(cotizacion.id, t.cotizacionId));
      const versionId = await escribirVersion(tx, {
        consultaId: t.consultaId,
        numero: actual.numero,
        version,
        precios: { ...c, validaHasta: inicio.validaHasta, modo: "persona" },
        lineas: c.lineas,
        parametros,
        autorId,
        estado: "aceptada",
      });
      await tx.update(trabajo).set({ cotizacionId: versionId }).where(eq(trabajo.id, trabajoId));
      await tx.update(consulta).set({ ultimoMovimientoAt: sql`now()` }).where(eq(consulta.id, t.consultaId));
      await tx.insert(trabajoAvance).values({ trabajoId, usuarioId: autorId, nota: `Se actualizó la cotización ${actual.numero}: versión ${version}.` });
      await tx.insert(auditoria).values({ usuarioId: autorId, entidad: "trabajo", entidadId: trabajoId, accion: "cotizacion", datos: { cotizacionId: versionId, numero: actual.numero, version } });
      return { consultaId: t.consultaId, versionId, clienteId: t.clienteId, version };
    });
  } catch (error) {
    if (error instanceof Conflicto) return { mensaje: error.message };
    throw error;
  }

  const pdf = await conPdf(hecha.versionId, autorId);
  despuesDeCambiar(hecha.consultaId, hecha.clienteId);
  revalidatePath(`/panel/reservas/${trabajoId}`);
  revalidatePath(`/panel/ordenes/${trabajoId}`);
  return pdf
    ? { ok: true, mensaje: `Cotización actualizada: versión ${hecha.version}. Envíasela al cliente por WhatsApp.` }
    : { ok: true, mensaje: `Cotización actualizada: versión ${hecha.version}, pero el PDF no salió: ábrela para generarlo.` };
}
