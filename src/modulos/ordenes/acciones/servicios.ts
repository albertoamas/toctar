"use server";

import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditoria, pago, servicio, trabajo, trabajoAvance, trabajoLinea, variante } from "@/db/esquema";
import { erroresDe, type EstadoFormulario } from "@/lib/formularios";
import { exigirModulo } from "@/lib/sesion";
import { mostrarMonto } from "@/modulos/catalogo/reglas";
import { descripcionLinea, restarMontos } from "@/modulos/cotizaciones/reglas";
import { calcularSaldo, estaPagada } from "@/modulos/pagos/reglas";
import { esquemaEditarServicios } from "../esquemas";
import { estaAbierta, firmaServicios, lineasEditadas, notaServicios, serviciosEditables } from "../reglas";
import { Conflicto, RECARGA, despuesDeCambiar } from "./comun";

// Pedido 66 (etapas/P66-editar-servicios-del-trabajo.md): corregir los servicios, los precios y el descuento de una
// reserva o una orden abierta. Los corrige el dueño o el encargado con Pagos (decisión del 17/12): quienes ven precios
// (RN-12) y arman una reserva directa. La cotización, si la hay, no cambia (RN-02).

/**
 * Guarda los servicios y el descuento del trabajo. No se guarda si alguien los cambió desde que se abrió el formulario
 * (`firma`), ni en una reserva entregada o cancelada.
 */
export async function editarServicios(_previo: EstadoFormulario, datos: FormData): Promise<EstadoFormulario> {
  const usuario = await exigirModulo("pagos");
  const r = esquemaEditarServicios.safeParse({
    id: datos.get("id"),
    firma: String(datos.get("firma") ?? ""),
    lineas: String(datos.get("lineas") ?? "") || "[]",
    descuento: String(datos.get("descuento") ?? ""),
  });
  if (!r.success) {
    const errores = erroresDe(r.error);
    // Los campos ocultos no tienen dónde mostrar su error: llegaron alterados
    if (errores.id || errores.firma) return { mensaje: RECARGA };
    // Sin `valores`: el formulario es controlado y conserva lo escrito
    return { errores };
  }
  const d = r.data;
  // Los servicios que se eligieron, si todavía se ofrecen, con su descripción (la de uno que sigue no cambia, D-4)
  const activos = await db
    .select({ id: variante.id, servicio: servicio.nombre, variante: variante.nombre })
    .from(variante)
    .innerJoin(servicio, eq(variante.servicioId, servicio.id))
    .where(and(inArray(variante.id, [...new Set(d.lineas.map((l) => l.varianteId))]), eq(variante.activo, true), eq(servicio.activo, true)));
  const vigentes = new Map(activos.map((a) => [a.id, descripcionLinea(a.servicio, a.variante)]));
  const autorId = Number(usuario.id);

  let hecho: { clienteId: number; total: string; aFavor: string | null } | null;
  try {
    hecho = await db.transaction(async (tx) => {
      // Bloqueado: no se cruza con otra corrección, «Agregar servicio» ni un cambio de estado
      const [t] = await tx.select({ estado: trabajo.estado, clienteId: trabajo.clienteId, descuento: trabajo.descuento }).from(trabajo).where(eq(trabajo.id, d.id)).for("update");
      if (!t) throw new Conflicto("No se encontró. Recarga la página.");
      if (!serviciosEditables(t.estado)) throw new Conflicto("Ya no se puede cambiar: está entregada o cancelada.");
      const antes = await tx
        .select({ varianteId: trabajoLinea.varianteId, descripcion: trabajoLinea.descripcion, precio: trabajoLinea.precio, esAdicional: trabajoLinea.esAdicional })
        .from(trabajoLinea)
        .where(eq(trabajoLinea.trabajoId, d.id))
        .orderBy(asc(trabajoLinea.orden));
      if (firmaServicios(antes, t.descuento) !== d.firma) throw new Conflicto("Alguien cambió los servicios recién. Recarga la página.");

      const { lineas, faltan, cambios } = lineasEditadas(antes, d.lineas, vigentes, estaAbierta(t.estado), { antes: t.descuento, despues: d.descuento });
      if (faltan.length > 0) throw new Conflicto("Ese servicio ya no se ofrece: quítalo.", `lineas.${faltan[0]}`);
      // Nada que guardar: ni la historia lo cuenta
      if (cambios.length === 0) return null;

      await tx.delete(trabajoLinea).where(eq(trabajoLinea.trabajoId, d.id));
      await tx.insert(trabajoLinea).values(lineas.map((l, orden) => ({ ...l, trabajoId: d.id, orden })));
      await tx.update(trabajo).set({ descuento: d.descuento }).where(eq(trabajo.id, d.id));
      // En la historia sin precios: la ve también quien no tiene Pagos (RN-12). Antes y después, en la auditoría
      await tx.insert(trabajoAvance).values({ trabajoId: d.id, usuarioId: autorId, nota: notaServicios(cambios) });
      await tx.insert(auditoria).values({
        usuarioId: autorId,
        entidad: "trabajo",
        entidadId: d.id,
        accion: "servicios",
        datos: { antes: { lineas: antes, descuento: t.descuento }, despues: { lineas, descuento: d.descuento } },
      });
      const pagos = await tx.select({ monto: pago.monto, anulado: pago.anulado }).from(pago).where(eq(pago.trabajoId, d.id));
      const saldo = calcularSaldo(
        lineas.map((l) => l.precio),
        d.descuento,
        pagos,
      );
      // Lo pagado pasa el total nuevo: se guarda igual (los pagos no se tocan, RN-13) y se avisa
      const aFavor = estaPagada(saldo.saldo) && saldo.pagado !== saldo.total ? restarMontos(saldo.pagado, saldo.total) : null;
      return { clienteId: t.clienteId, total: saldo.total, aFavor };
    });
  } catch (error) {
    if (error instanceof Conflicto) return error.campo ? { errores: { [error.campo]: error.message } } : { mensaje: error.message };
    throw error;
  }
  if (!hecho) return { ok: true, mensaje: "No cambió nada." };

  despuesDeCambiar(d.id, hecho.clienteId);
  return {
    ok: true,
    mensaje: `Servicios guardados. Total: ${mostrarMonto(hecho.total)} Bs.${hecho.aFavor ? ` Queda un saldo a favor del cliente de ${mostrarMonto(hecho.aFavor)} Bs.` : ""}`,
  };
}
