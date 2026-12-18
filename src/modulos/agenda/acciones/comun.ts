import "server-only";

import { revalidatePath } from "next/cache";

// Agenda (HU-30): lo que comparten las acciones de una reserva, el conflicto que deshace una transacción y la
// actualización de las pantallas después de un cambio. Especificación: docs/08-desarrollo/etapas/C3-agenda-pagos.md.

/** Algo cambió entre la revisión y la escritura: se lanza dentro de la transacción para deshacerla entera. */
export class Conflicto extends Error {}


/** Revalida lo que muestra una reserva (y lo que depende de ella) después de agendarla o cambiarla. */
export function despuesDeCambiar(id: number, clienteId: number, consultaId: number | null) {
  revalidatePath("/panel/reservas");
  revalidatePath(`/panel/reservas/${id}`);
  revalidatePath(`/panel/clientes/${clienteId}`, "layout"); // también las fichas de sus vehículos (pedido 51)
  if (consultaId) {
    revalidatePath("/panel/cotizaciones");
    revalidatePath(`/panel/cotizaciones/${consultaId}`);
  }
}
