import "server-only";

import { revalidatePath } from "next/cache";
import { generarPdf } from "../pdf/generar";

// Cotizaciones (pedido 23, P23-cotizacion-directa.md §6). Cotiza el dueño o el encargado con "Cotizaciones" (pedido 24,
// RN-01): exigirAccion("cotizar"). Una cotización enviada no cambia (RN-02): una versión nueva la reemplaza con el
// mismo número, y la anterior queda "reemplazada" con su PDF.
// Lo que comparten las acciones: el texto de un pedido ilegible, lo que se revalida después de un cambio y el PDF.

export const PEDIDO_ILEGIBLE = "No se pudo leer el pedido. Recarga la página.";

export function despuesDeCambiar(id: number, clienteId?: number | null) {
  revalidatePath("/panel/cotizaciones");
  revalidatePath(`/panel/cotizaciones/${id}`);
  if (clienteId) revalidatePath(`/panel/clientes/${clienteId}`, "layout"); // también las fichas de sus vehículos (pedido 51)
  // Una aceptada sin fecha aparece en "Por reservar" de la Agenda y en Inicio (pedido 31)
  revalidatePath("/panel/reservas");
  revalidatePath("/panel");
}

/** El PDF (HU-26), fuera de la transacción: si falla, la cotización ya quedó y su ficha ofrece generarlo de nuevo. */
export async function conPdf(cotizacionId: number, autorId: number): Promise<boolean> {
  try {
    await generarPdf(cotizacionId, autorId);
    return true;
  } catch (error) {
    console.error(`No se pudo generar el PDF de la cotización ${cotizacionId}:`, error);
    return false;
  }
}
