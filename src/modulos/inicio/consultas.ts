import "server-only";
import { and, asc, eq, lte } from "drizzle-orm";
import { db } from "@/db";
import { cliente, trabajo, vehiculo } from "@/db/esquema";
import { conMiniaturas } from "@/modulos/clientes/consultas";

// Lo del día en el inicio del panel (HU-39, RF-52). Cada bloque lo pide la página solo si quien entra ve ese módulo;
// ninguno trae montos ni teléfonos (RN-12). Aquí, solo lo que no tiene ya su consulta: las entregas y las listas salen
// de las órdenes abiertas (ordenesAbiertas, repartidas con ordenesDelDia) y los mantenimientos, de contarSinAvisar.
// Especificación: docs/08-desarrollo/etapas/C5-cierre-entrega-2.md §5 y §6.

export type IngresoDelDia = { id: number; placa: string; cliente: string; fechaInicio: string; /** La foto del vehículo; null si no tiene. */ miniatura: string | null };

/** Las reservas que ingresan hoy y las de días pasados que todavía no se recibieron; la más atrasada primero. */
export async function ingresosDeHoy(hoy: string): Promise<IngresoDelDia[]> {
  const filas = await db
    .select({
      id: trabajo.id,
      vehiculoId: vehiculo.id,
      placa: vehiculo.placa,
      cliente: cliente.nombre,
      fechaInicio: trabajo.fechaInicio,
    })
    .from(trabajo)
    .innerJoin(vehiculo, eq(trabajo.vehiculoId, vehiculo.id))
    .innerJoin(cliente, eq(trabajo.clienteId, cliente.id))
    .where(and(eq(trabajo.estado, "agendado"), lte(trabajo.fechaInicio, hoy)))
    .orderBy(asc(trabajo.fechaInicio), asc(trabajo.id));
  return conMiniaturas(filas);
}
