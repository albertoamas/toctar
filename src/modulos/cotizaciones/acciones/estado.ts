"use server";

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { cliente, consulta, cotizacion, vehiculo } from "@/db/esquema";
import { erroresDe, type EstadoFormulario } from "@/lib/formularios";
import { exigirModulo } from "@/lib/sesion";
import { esquemaCambioEstado } from "../esquemas";
import { tieneVersiones } from "../consultas/comun";
import { tieneReservaActiva } from "../consultas/lista";
import { NOMBRE_ESTADO, transicionPermitida } from "../reglas";
import { aceptarConOpcion, deshacerOpcion } from "../servidor";
import { conPdf, despuesDeCambiar } from "./comun";

const DESTINO = { rechazar: "perdido", reabrir: "cotizado", aceptar: "confirmado" } as const;
const HECHO = {
  rechazar: "Cotización rechazada.",
  reabrir: "La cotización volvió a pendiente.",
  aceptar: "Cotización aceptada. Queda en Por reservar hasta que tenga fecha.",
} as const;

/**
 * Rechaza la cotización, con motivo, la vuelve a pendiente o la acepta sin fecha (HU-28, RF-30; pedido 31). Solo si el
 * estado lo permite (`transicionPermitida`): una aceptada con reserva activa no cambia desde aquí. Con la consulta
 * bloqueada y después su versión (el mismo orden que agendar y que una versión nueva, QA-10): si dos personas la
 * cambian a la vez, vale el primer cambio. La versión que vale acompaña al encabezado: aceptada si se acepta, enviada
 * si una aceptada sin fecha se rechaza o vuelve a pendiente (como al cancelar su reserva).
 */
export async function cambiarEstadoCotizacion(_previo: EstadoFormulario, datos: FormData): Promise<EstadoFormulario> {
  const autor = await exigirModulo("cotizaciones");
  const valores = { motivo: String(datos.get("motivo") ?? ""), detalle: String(datos.get("detalle") ?? "") };
  const entrada = esquemaCambioEstado.safeParse({ id: datos.get("id"), accion: datos.get("accion"), opciones: datos.getAll("opcion").map(String), ...valores });
  if (!entrada.success) return { errores: erroresDe(entrada.error), valores };
  const d = entrada.data;
  const destino = DESTINO[d.accion];

  const resultado = await db.transaction(async (tx) => {
    // Una consulta de antes sin cotizar no es una cotización: no se mueve (quedaría pendiente sin versión, fuera de las listas)
    const [actual] = await tx
      .select({ estado: consulta.estado, clienteId: consulta.clienteId, vehiculoId: consulta.vehiculoId })
      .from(consulta)
      .where(and(eq(consulta.id, d.id), tieneVersiones))
      .for("update");
    if (!actual) return { mensaje: "Esa cotización ya no existe. Recarga la página." };
    // El vehículo pasó a otro cliente (pedido 37): su cotización no vuelve a abrirse ni se acepta; rechazarla, sí. Se lee
    // después del bloqueo, en otra consulta: la misma que bloquea vería al dueño de antes si esperó a un cambio de dueño
    // La de un interesado (P31b) no tiene vehículo que revisar: se registra al reservarla
    if (actual.clienteId !== null && actual.vehiculoId !== null) {
      const [delVehiculo] = await tx
        .select({ clienteId: vehiculo.clienteId, activo: vehiculo.activo, clienteActivo: cliente.activo })
        .from(vehiculo)
        .innerJoin(cliente, eq(cliente.id, actual.clienteId))
        .where(eq(vehiculo.id, actual.vehiculoId));
      if (d.accion !== "rechazar" && delVehiculo?.clienteId !== actual.clienteId) {
        return { mensaje: "El vehículo de esta cotización ya es de otro cliente: cotízale a él." };
      }
      // Aceptada queda en "Por reservar": no se puede prometer con el cliente o el vehículo desactivados
      if (d.accion === "aceptar" && !(delVehiculo?.activo && delVehiculo.clienteActivo)) {
        return { mensaje: "El cliente o el vehículo de esta cotización está desactivado: reactívalo en su ficha." };
      }
    }
    const reserva = await tieneReservaActiva(d.id, tx);
    // Volver a pendiente no es una versión nueva: desde una pendiente no se "vuelve"
    if (!transicionPermitida(actual.estado, destino, reserva) || actual.estado === destino) {
      return {
        mensaje: reserva
          ? "Esta cotización ya tiene una reserva: se cambia desde la reserva. Recarga la página."
          : `Esta cotización ya está ${NOMBRE_ESTADO[actual.estado].toLowerCase()}. Recarga la página.`,
      };
    }

    // P63: con opciones, "Aceptó" crea la versión aceptada con la elegida; y una aceptada así vuelve a la de las opciones
    let conOpcion: { versionId: number; opciones: string[] } | null = null;
    if (d.accion === "aceptar") {
      const r = await aceptarConOpcion(tx, d.id, d.opciones, Number(autor.id));
      if ("mensaje" in r) return { errores: { opciones: r.mensaje } };
      if ("versionId" in r) conOpcion = r;
    }
    const opcionDeshecha = actual.estado === "confirmado" && (await deshacerOpcion(tx, d.id));

    await tx
      .update(consulta)
      .set({
        estado: destino,
        motivoPerdida: d.accion === "rechazar" ? d.motivo : null,
        detallePerdida: d.accion === "rechazar" ? d.detalle : null,
        ultimoMovimientoAt: sql`now()`,
      })
      .where(eq(consulta.id, d.id));
    // La versión que vale: la vigente pasa a aceptada; o la aceptada (sin reserva) vuelve a vigente
    const [desde, hacia] = destino === "confirmado" ? (["enviada", "aceptada"] as const) : actual.estado === "confirmado" ? (["aceptada", "enviada"] as const) : [null, null];
    if (desde && hacia && !conOpcion && !opcionDeshecha) {
      const [version] = await tx
        .update(cotizacion)
        .set({ estado: hacia })
        .where(and(eq(cotizacion.consultaId, d.id), eq(cotizacion.estado, desde)))
        .returning({ id: cotizacion.id });
      // Sin la versión que acompaña, el encabezado quedaría en otro estado que su versión: se deshace
      if (!version) throw new CambioCruzado();
    }
    return { ok: true as const, clienteId: actual.clienteId, conOpcion };
  }).catch((error: unknown) => {
    if (error instanceof CambioCruzado) return { mensaje: "Alguien cambió esta cotización recién. Recarga la página." };
    throw error;
  });
  if (!("ok" in resultado)) return resultado;

  if (resultado.conOpcion) await conPdf(resultado.conOpcion.versionId, Number(autor.id));
  despuesDeCambiar(d.id, resultado.clienteId);
  return { ok: true, mensaje: resultado.conOpcion ? `Cotización aceptada con ${resultado.conOpcion.opciones.join(" y ")}. Queda en Por reservar hasta que tenga fecha.` : HECHO[d.accion] };
}

/** La versión de una cotización cambió mientras se cambiaba su estado: se deshace la transacción. */
class CambioCruzado extends Error {}
