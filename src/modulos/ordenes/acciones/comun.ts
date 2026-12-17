import "server-only";

import { revalidatePath } from "next/cache";
import { guardarFoto } from "@/lib/fotos";
import { saldoCambiado } from "@/modulos/pagos/saldo-cambiado";

// Órdenes (C4): Lo que comparten las acciones de la orden: los textos de error, el conflicto que deshace una transacción y
// la actualización de las pantallas después de un cambio.
// Entra el dueño o el encargado con "Órdenes" (pedido 32). Especificación: docs/08-desarrollo/etapas/C4-taller-entrega.md.

export const RECARGA = "No se pudo leer el pedido. Recarga la página.";

export const ERROR_FOTO = "La foto debe ser JPG, PNG o WebP de hasta 5 MB.";

/** Algo cambió entre la revisión y la escritura: se lanza dentro de la transacción para deshacerla entera. Con
 * `campo`, el error va junto a ese campo; sin él, arriba del formulario. */
export class Conflicto extends Error {
  constructor(
    mensaje: string,
    readonly campo?: string,
  ) {
    super(mensaje);
  }
}

export function despuesDeCambiar(id: number, clienteId: number) {
  revalidatePath("/panel/ordenes");
  revalidatePath("/panel/reservas");
  // Los servicios o el descuento cambian el saldo: también Saldos e Inicio (saldoCambiado)
  saldoCambiado(id, clienteId);
}

export const CAMBIO = "Esa orden cambió recién. Recarga la página.";

/** La firma es un PNG chico (un dibujo a mano): más que esto no es una firma del recuadro. */
const BYTES_MAXIMOS_FIRMA = 1024 * 1024;

const FIRMA_ILEGIBLE = "No se pudo leer la firma. Bórrala y vuelve a firmar.";

/**
 * La firma del cliente del formulario (pedido 13 al entregar, pedido 60 al recibir): la imagen, si llegó, y lo escrito,
 * que vuelve al formulario si hay un error.
 */
export function leerFirma(datos: FormData) {
  const firma = datos.get("firma");
  const imagen = firma instanceof File && firma.size > 0 ? firma : null;
  const valores = {
    firmaNombre: String(datos.get("firmaNombre") ?? ""),
    sinFirma: String(datos.get("sinFirma") ?? ""),
    sinFirmaMotivo: String(datos.get("sinFirmaMotivo") ?? ""),
  };
  return { imagen, valores, paraEsquema: { conFirma: imagen !== null, firmaNombre: valores.firmaNombre, sinFirma: valores.sinFirma || undefined, sinFirmaMotivo: valores.sinFirmaMotivo } };
}

/**
 * Guarda la imagen de la firma (WebP, bucket privado: es un dato del cliente), antes de la transacción que la usa; si esa
 * transacción no se completa, quien la llamó la borra con `eliminarFoto`.
 */
export async function guardarFirma(imagen: File, autorId: number): Promise<{ archivoId: number } | { error: string }> {
  if (imagen.size > BYTES_MAXIMOS_FIRMA) return { error: FIRMA_ILEGIBLE };
  const g = await guardarFoto(imagen, { carpeta: "firmas", autorId, privado: true, ladoMayor: 1200 });
  return g.ok ? { archivoId: g.archivoId } : { error: FIRMA_ILEGIBLE };
}
