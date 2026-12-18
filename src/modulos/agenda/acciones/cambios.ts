"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { auditoria, consulta, cotizacion, pago, recordatorioMantenimiento, trabajo } from "@/db/esquema";
import { diaLegible, fechaEnBolivia } from "@/lib/fechas";
import { erroresDe, type EstadoFormulario } from "@/lib/formularios";
import { exigirModulo } from "@/lib/sesion";
import { borrarFotosSueltas, soltarFotosIngreso } from "@/modulos/ordenes/fotos";
import { esquemaCancelar, esquemaFechas, esquemaReprogramar } from "../esquemas";
import { Conflicto, despuesDeCambiar } from "./comun";

// Agenda (HU-31): reprogramar y cancelar una reserva agendada. Entra el dueño o un encargado con "Agenda".
// Especificación: docs/08-desarrollo/etapas/C3-agenda-pagos.md.

/** Mueve una reserva agendada a otras fechas (HU-31, RF-39), con las mismas reglas de fechas que al agendar. */
export async function reprogramarReserva(_previo: EstadoFormulario, datos: FormData): Promise<EstadoFormulario> {
  const usuario = await exigirModulo("agenda");
  const r = esquemaReprogramar.safeParse({ id: datos.get("id") });
  const f = esquemaFechas.safeParse({ fechaInicio: String(datos.get("fechaInicio") ?? ""), fechaFin: String(datos.get("fechaFin") ?? "") });
  const errores: Record<string, string> = {};
  if (!r.success) Object.assign(errores, erroresDe(r.error));
  if (!f.success) Object.assign(errores, erroresDe(f.error));
  if (!r.success || !f.success) return errores.id ? { mensaje: "No se pudo leer el pedido. Recarga la página." } : { errores };
  const { id } = r.data;
  const { fechaInicio, fechaFin } = f.data;

  const [actual] = await db
    .select({ estado: trabajo.estado, clienteId: trabajo.clienteId, consultaId: trabajo.consultaId, fechaInicio: trabajo.fechaInicio, fechaFin: trabajo.fechaFin })
    .from(trabajo)
    .where(eq(trabajo.id, id));
  if (!actual) return { mensaje: "Esa reserva ya no existe." };
  if (actual.estado !== "agendado") return { mensaje: "Solo se reprograma una reserva agendada." };


  let sueltas: number[];
  try {
    sueltas = await db.transaction(async (tx) => {
      // Solo si sigue agendada: si otra persona la canceló recién, no se mueve
      const [movida] = await tx
        .update(trabajo)
        .set({ fechaInicio, fechaFin, updatedAt: sql`now()` })
        .where(and(eq(trabajo.id, id), eq(trabajo.estado, "agendado")))
        .returning({ id: trabajo.id });
      if (!movida) throw new Conflicto("Esa reserva cambió recién. Recarga la página.");
      await tx.insert(auditoria).values({
        usuarioId: Number(usuario.id),
        entidad: "trabajo",
        entidadId: id,
        accion: "reprogramar",
        datos: { antes: { fechaInicio: actual.fechaInicio, fechaFin: actual.fechaFin }, despues: { fechaInicio, fechaFin } },
      });
      // Las fotos de ingreso que se alcanzaron a tomar no prueban cómo llega otro día
      return soltarFotosIngreso(tx, id);
    });
  } catch (error) {
    if (error instanceof Conflicto) return { mensaje: error.message };
    throw error;
  }

  await borrarFotosSueltas(sueltas);
  despuesDeCambiar(id, actual.clienteId, actual.consultaId);
  return { ok: true, mensaje: `Reserva movida al ${diaLegible(fechaInicio, fechaEnBolivia()).toLowerCase()}.` };
}

/**
 * Cancela una reserva agendada, con motivo (HU-31, RF-39). Los pagos no se tocan: el adelanto queda como ingreso
 * (RN-05). Si salió de una consulta, la consulta pasa a "perdido" (motivo "otro", con el de la cancelación) y la
 * cotización vuelve a estar vigente: si el cliente vuelve, se reabre la consulta y se agenda de nuevo. Las dos van
 * juntas: si la consulta ya no estaba "confirmado" (alguien la movió a mano), ninguna se toca.
 */
export async function cancelarReserva(_previo: EstadoFormulario, datos: FormData): Promise<EstadoFormulario> {
  const usuario = await exigirModulo("agenda");
  const valores = { motivo: String(datos.get("motivo") ?? "") };
  const r = esquemaCancelar.safeParse({ id: datos.get("id"), ...valores });
  if (!r.success) {
    const errores = erroresDe(r.error);
    return errores.id ? { mensaje: "No se pudo leer el pedido. Recarga la página." } : { errores, valores };
  }
  const { id, motivo } = r.data;
  const autorId = Number(usuario.id);

  const [actual] = await db
    .select({ estado: trabajo.estado, clienteId: trabajo.clienteId, consultaId: trabajo.consultaId, cotizacionId: trabajo.cotizacionId })
    .from(trabajo)
    .where(eq(trabajo.id, id));
  if (!actual) return { mensaje: "Esa reserva ya no existe." };
  if (actual.estado !== "agendado") return { mensaje: "Solo se cancela una reserva agendada." };

  let sueltas: number[];
  let conMantenimiento = false;
  try {
    sueltas = await db.transaction(async (tx) => {
      const [cancelada] = await tx
        .update(trabajo)
        .set({ estado: "cancelado", motivoCancelacion: motivo, canceladoAt: sql`now()`, canceladoPor: autorId, updatedAt: sql`now()` })
        .where(and(eq(trabajo.id, id), eq(trabajo.estado, "agendado")))
        .returning({ id: trabajo.id });
      if (!cancelada) throw new Conflicto("Esa reserva cambió recién. Recarga la página.");
      let consultaPerdida = false;
      let cotizacionVigente = false;
      if (actual.consultaId) {
        const [perdida] = await tx
          .update(consulta)
          .set({ estado: "perdido", motivoPerdida: "otro", detallePerdida: `Reserva cancelada: ${motivo}`.slice(0, 300), ultimoMovimientoAt: sql`now()` })
          .where(and(eq(consulta.id, actual.consultaId), eq(consulta.estado, "confirmado")))
          .returning({ id: consulta.id });
        consultaPerdida = !!perdida;
      }
      if (actual.cotizacionId && consultaPerdida) {
        const [vigente] = await tx
          .update(cotizacion)
          .set({ estado: "enviada" })
          .where(and(eq(cotizacion.id, actual.cotizacionId), eq(cotizacion.estado, "aceptada")))
          .returning({ id: cotizacion.id });
        // Una consulta perdida con su cotización todavía aceptada no se podría volver a agendar
        if (!vigente) throw new Conflicto("Esa reserva cambió recién. Recarga la página.");
        cotizacionVigente = true;
      }
      // El mantenimiento que se agendó con esta reserva vuelve a la lista, como estaba (avisado o por avisar)
      const devueltos = await tx
        .update(recordatorioMantenimiento)
        .set({ estado: sql`case when ${recordatorioMantenimiento.avisadoAt} is null then 'pendiente' else 'avisado' end`, trabajoAgendadoId: null, updatedAt: sql`now()` })
        .where(eq(recordatorioMantenimiento.trabajoAgendadoId, id))
        .returning({ id: recordatorioMantenimiento.id });
      conMantenimiento = devueltos.length > 0;
      await tx.insert(auditoria).values({ usuarioId: autorId, entidad: "trabajo", entidadId: id, accion: "cancelar", datos: { motivo, consultaPerdida, cotizacionVigente, mantenimientos: devueltos.map((r) => r.id) } });
      // Las fotos de ingreso que se alcanzaron a tomar ya no sirven: el vehículo no se recibió
      return soltarFotosIngreso(tx, id);
    });
  } catch (error) {
    if (error instanceof Conflicto) return { mensaje: error.message };
    throw error;
  }

  await borrarFotosSueltas(sueltas);
  despuesDeCambiar(id, actual.clienteId, actual.consultaId);
  if (conMantenimiento) revalidatePath("/panel/mantenimientos");
  const [conPagos] = await db.select({ id: pago.id }).from(pago).where(and(eq(pago.trabajoId, id), eq(pago.anulado, false))).limit(1);
  return { ok: true, mensaje: conPagos ? "Reserva cancelada. El adelanto queda como ingreso." : "Reserva cancelada." };
}
