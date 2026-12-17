import { z } from "zod";
import { nombrePropio } from "@/lib/mayusculas";
import { fechaExiste } from "@/lib/fechas";
import { lineas } from "@/modulos/agenda/esquemas";
import { calcularTotales, leerMontoOCero, montoNoMayor } from "@/modulos/cotizaciones/reglas";
import { esquemaGaleria } from "@/modulos/sitio/esquemas";
import { ETAPAS_CON_SUBIDA, TIPOS_DE_DETALLE } from "./reglas";

// Validación de las órdenes (C4). Especificación: docs/08-desarrollo/etapas/C4-taller-entrega.md §6.

const id = z.coerce.number().int().positive();

/**
 * La firma del cliente (pedido 13 al entregar, pedido 60 al recibir): `conFirma` (llegó la imagen) con el nombre de quien
 * firma, o "El cliente no puede firmar" con el motivo.
 */
const camposFirma = {
  conFirma: z.boolean(),
  firmaNombre: z
    .string()
    .trim()
    .max(100, "Hasta 100 caracteres.")
    // Pedido 65: como los demás nombres. Solo al firmar: las firmas ya hechas quedan como se escribieron
    .transform((v) => (v ? nombrePropio(v) : null)),
  sinFirma: z.literal("on").optional(),
  sinFirmaMotivo: z
    .string()
    .trim()
    .max(300, "Hasta 300 caracteres.")
    .transform((v) => v || null),
};

type DatosFirma = { conFirma: boolean; firmaNombre: string | null; sinFirma?: "on"; sinFirmaMotivo: string | null };

/** Con firma, el nombre; sin ella, el motivo. `quien` completa "Escribe el nombre de …". */
const exigirFirma = (quien: string) => (d: DatosFirma, ctx: z.RefinementCtx) => {
  if (d.sinFirma) {
    if (!d.sinFirmaMotivo || d.sinFirmaMotivo.length < 3) ctx.addIssue({ code: "custom", path: ["sinFirmaMotivo"], message: "Cuenta por qué no firma." });
    return;
  }
  if (!d.conFirma) ctx.addIssue({ code: "custom", path: ["firma"], message: "Falta la firma del cliente, o marca «El cliente no puede firmar»." });
  if (!d.firmaNombre) ctx.addIssue({ code: "custom", path: ["firmaNombre"], message: `Escribe el nombre de ${quien}.` });
};

/**
 * Recibir el vehículo (HU-33): las observaciones de ingreso (pedido 32: sin técnico asignado) y, desde el pedido 60, la
 * firma del cliente de que el vehículo llega como dice el checklist.
 */
export const esquemaRecibir = z
  .object({
    id,
    observaciones: z
      .string()
      .trim()
      .max(2000, "Hasta 2000 caracteres.")
      .transform((v) => v || null),
    ...camposFirma,
  })
  .superRefine(exigirFirma("quien deja el vehículo"));

/** Una foto de la orden: a qué orden y de qué etapa (inicio o final, pedido 27). La foto va aparte, en el campo "foto". */
export const esquemaFotoOrden = z.object({ trabajoId: id, etapa: z.enum(ETAPAS_CON_SUBIDA) });

/** Cambiar el estado de una orden (RF-41): a recibido, en proceso o listo; la transición la mira la acción. */
export const esquemaEstadoOrden = z.object({ id, estado: z.enum(["recibido", "en_proceso", "listo"]) });

/** Un avance de la orden (RF-42). */

/** Extender la entrega: la nueva fecha (pedido 55: sin espacio). El resto lo mira la acción. */
export const esquemaExtender = z.object({
  id,
  fechaFin: z.string().refine(fechaExiste, "Elige la nueva fecha de entrega."),
});

/**
 * Entregar el vehículo (HU-36): con saldo pendiente, la casilla que lo confirma (RN-13). Pedido 13: la firma del cliente
 * (`conFirma`: llegó la imagen) con el nombre de quien recibe, o "El cliente no puede firmar" con el motivo.
 */
export const esquemaEntregar = z
  .object({
    id,
    conSaldo: z.literal("on").optional(),
    ...camposFirma,
  })
  .superRefine(exigirFirma("quien recibe"));

/** Registrar el aviso de "listo" (datos sueltos: se validan). */
export const esquemaAvisoListo = z.object({ id });

/** Quitar una foto (datos sueltos: se validan). */
export const esquemaQuitarFotoOrden = z.object({ trabajoId: id, fotoId: id });

/**
 * Publicar en la galería las fotos de una orden entregada (HU-41): las mismas reglas que la galería (servicio y
 * descripción, esquemaGaleria), con las fotos elegidas de la orden y la confirmación de que no se ve la placa ni nadie.
 * Que las fotos y el servicio sean de esa orden lo mira la acción.
 */
export const esquemaPublicar = esquemaGaleria.extend({
  id,
  fotoDespues: z.coerce.number({ error: "Elige la foto de después." }).int().positive("Elige la foto de después."),
  // Vacío o "sin foto de antes": solo la de después
  fotoAntes: z
    .string()
    .optional()
    .transform((v) => (v ? Number(v) : null))
    .pipe(z.number().int().positive().nullable()),
  sinPlacaNiCaras: z.literal("on", "Marca que en las fotos no se lee la placa ni se ve a nadie."),
});

/**
 * Un detalle del checklist de recepción (pedido 12): la parte y qué tiene; con "Otro", qué es (obligatorio; con otro tipo
 * no lleva texto, revisión del 13/11). La foto, si la hay, va aparte en el campo "foto".
 */
export const esquemaDetalle = z
  .object({
    trabajoId: id,
    parteId: id,
    tipo: z.enum(TIPOS_DE_DETALLE, { message: "Elige qué tiene." }),
    nota: z
      .string()
      .trim()
      .max(300, "Hasta 300 caracteres.")
      .transform((v) => v || null),
  })
  .refine((d) => d.tipo !== "otro" || d.nota, { path: ["nota"], message: "Escribe qué es." })
  // Solo "Otro" lleva texto (revisión del 13/11): con otro tipo, una nota que quedó de antes se borra
  .transform((d) => ({ ...d, nota: d.tipo === "otro" ? d.nota : null }));

/** Marcar una parte "bien" (también una que tenía un detalle): datos sueltos, se validan. */
export const esquemaMarcarBien = z.object({ trabajoId: id, parteId: id });
/** Pulido de Recibir (09/11): las partes que faltan, todas bien de un toque. Las que se veían en pantalla: una parte
 * agregada en Configuración mientras tanto no queda "bien" sin que nadie la mire. */
export const esquemaMarcarRestoBien = z.object({ trabajoId: id, parteIds: z.array(id).min(1).max(200) });

/**
 * Corregir los servicios del trabajo (pedido 66): los servicios con su precio, como en la reserva directa, y el descuento
 * (vacío es cero), que no pasa del subtotal. `firma`: lo que se vio al abrir (`firmaServicios`).
 */
export const esquemaEditarServicios = z
  .object({
    id,
    firma: z.string().max(4000),
    lineas,
    descuento: z.string().transform((v, ctx) => {
      const monto = leerMontoOCero(v);
      if (monto === undefined) {
        ctx.addIssue({ code: "custom", message: "Revisa el descuento: un número, como 50 o 50,50." });
        return z.NEVER;
      }
      return monto;
    }),
  })
  .superRefine((d, ctx) => {
    const { subtotal } = calcularTotales(
      d.lineas.map((l) => l.precio),
      "0",
    );
    if (!montoNoMayor(d.descuento, subtotal)) ctx.addIssue({ code: "custom", path: ["descuento"], message: "El descuento no puede ser mayor que el subtotal." });
  });
