"use server";

import { and, eq, max, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { consulta, cotizacion, vehiculo } from "@/db/esquema";
import { erroresDe, type EstadoFormulario } from "@/lib/formularios";
import { exigirAccion } from "@/lib/sesion";
import { obtenerParametros } from "@/modulos/configuracion/consultas";
import { conDesde, sinLaCotizacion } from "@/lib/volver";
import { entradaPrecios, esquemaNuevaVersion } from "../esquemas";
import { tamanoDeLaConsulta } from "../consultas/comun";
import { NOMBRE_ESTADO } from "../reglas";
import { escribirVersion, prepararLineas } from "../servidor";
import { conPdf, despuesDeCambiar, PEDIDO_ILEGIBLE } from "./comun";

/**
 * Versión nueva de una cotización pendiente (RN-02, RF-34): reemplaza a la vigente con el mismo número, y la anterior
 * queda como estaba, con su PDF. El cliente y el vehículo no cambian.
 */
export async function guardarVersion(_previo: EstadoFormulario, datos: FormData): Promise<EstadoFormulario> {
  const autor = await exigirAccion("cotizar");
  const r = esquemaNuevaVersion.safeParse({ consultaId: String(datos.get("consultaId") ?? ""), desde: String(datos.get("desde") ?? ""), ...entradaPrecios(datos) });
  if (!r.success) {
    const errores = erroresDe(r.error);
    // Los campos ocultos no tienen dónde mostrar su error: llegaron alterados
    if (errores.consultaId || errores.desde) return { mensaje: PEDIDO_ILEGIBLE };
    // Sin `valores`: el formulario es controlado y conserva lo escrito
    return { errores };
  }
  const d = r.data;

  const [c] = await db
    // El tamaño del vehículo o, de un interesado (P31b), el que se eligió al cotizar
    .select({ estado: consulta.estado, clienteId: consulta.clienteId, tamanoId: tamanoDeLaConsulta })
    .from(consulta)
    .leftJoin(vehiculo, eq(consulta.vehiculoId, vehiculo.id))
    .where(eq(consulta.id, d.consultaId));
  if (!c) return { mensaje: "Esa cotización ya no existe." };
  // Solo una pendiente recibe versiones: una rechazada vuelve a pendiente primero y una aceptada ya no cambia
  if (c.estado !== "cotizado") {
    return { mensaje: `La cotización está ${NOMBRE_ESTADO[c.estado].toLowerCase()}: ${c.estado === "perdido" ? "vuelve a ponerla pendiente para cambiarla" : "ya no se cambia"}.` };
  }
  const [preparadas, parametros] = await Promise.all([prepararLineas(d.lineas, c.tamanoId, d), obtenerParametros()]);
  if ("errores" in preparadas) return { errores: preparadas.errores };
  const autorId = Number(autor.id);

  const resultado = await db.transaction(async (tx) => {
    // Candado sobre el encabezado: dos guardados a la vez no crean dos vigentes ni dos versiones con el mismo número.
    // Con él tomado se vuelve a mirar el estado (alguien la rechazó o la agendó recién)
    const [bloqueada] = await tx.select({ estado: consulta.estado }).from(consulta).where(eq(consulta.id, d.consultaId)).for("update");
    if (bloqueada?.estado !== "cotizado") return { error: "La cotización cambió de estado recién. Vuelve a su ficha." } as const;
    const [vigente] = await tx
      .select({ id: cotizacion.id, numero: cotizacion.numero })
      .from(cotizacion)
      .where(and(eq(cotizacion.consultaId, d.consultaId), eq(cotizacion.estado, "enviada")));
    if (!vigente || vigente.id !== d.desde) return { error: "Esa versión ya fue reemplazada. Vuelve a la cotización para ver la vigente." } as const;
    const [{ ultima }] = await tx.select({ ultima: max(cotizacion.version) }).from(cotizacion).where(eq(cotizacion.numero, vigente.numero));
    await tx.update(cotizacion).set({ estado: "reemplazada" }).where(eq(cotizacion.id, vigente.id));
    const id = await escribirVersion(tx, {
      consultaId: d.consultaId,
      numero: vigente.numero,
      version: (ultima ?? 0) + 1,
      precios: d,
      lineas: preparadas.lineas,
      parametros,
      autorId,
    });
    await tx.update(consulta).set({ ultimoMovimientoAt: sql`now()` }).where(eq(consulta.id, d.consultaId));
    return { id } as const;
  });
  if ("error" in resultado) return { mensaje: resultado.error };

  const pdf = await conPdf(resultado.id, autorId);
  despuesDeCambiar(d.consultaId, c.clienteId);
  // La cotización vuelve a donde se estaba antes de abrirla (pedido 43), sin la nueva versión en el historial
  redirect(conDesde(`/panel/cotizaciones/${d.consultaId}?version=${resultado.id}${pdf ? "" : "&sinpdf=1"}`, sinLaCotizacion(String(datos.get("volver") ?? ""), d.consultaId)), RedirectType.replace);
}

/**
 * Genera el PDF de una versión que quedó sin él (falló al guardarla). Solo si todavía no tiene: el que ya existe no
 * se regenera (RN-02). Recibe datos sueltos: se validan.
 */
export async function generarPdfPendiente(datos: { cotizacionId: number }): Promise<EstadoFormulario> {
  const autor = await exigirAccion("cotizar");
  const entrada = z.object({ cotizacionId: z.number().int().positive() }).safeParse(datos);
  if (!entrada.success) return { mensaje: PEDIDO_ILEGIBLE };
  const [c] = await db
    .select({ consultaId: cotizacion.consultaId, pdf: cotizacion.pdfArchivoId })
    .from(cotizacion)
    .where(eq(cotizacion.id, entrada.data.cotizacionId));
  if (!c) return { mensaje: "Esa cotización ya no existe. Recarga la página." };
  if (!c.pdf && !(await conPdf(entrada.data.cotizacionId, Number(autor.id)))) {
    return { mensaje: "No se pudo generar el PDF. Vuelve a intentar en un momento." };
  }
  revalidatePath(`/panel/cotizaciones/${c.consultaId}`);
  return { ok: true, mensaje: "PDF listo." };
}
