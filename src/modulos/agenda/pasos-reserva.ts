import { erroresDe } from "@/lib/formularios";
import { esquemaCliente, esquemaVehiculo } from "@/modulos/clientes/esquemas";
import { camposConPrefijo, erroresConPrefijo, PREFIJO_VEHICULO } from "@/modulos/clientes/valores";
import { esquemaFechas, esquemaServiciosReserva } from "./esquemas";

// Nueva reserva en pasos (pedido 41, etapas/P41-reserva-en-pasos.md): el cliente, su vehículo, los servicios y la
// fecha con el adelanto, un paso por pantalla, como Nueva cotización. El cliente y el vehículo se eligen por la
// dirección (?cliente=, ?vehiculo=); los servicios y la fecha son un solo formulario. "Siguiente" revisa los servicios
// con el mismo esquema que la acción. Puro: se prueba en tests/unit/reserva-pasos.test.ts.
// Recorrido visual del 20/11 (a pedido del dueño): la fecha y el adelanto, en pasos separados. Antes iban juntos con la
// fecha de hoy y el adelanto sugerido ya puestos, y un "Reservar" apurado registraba una fecha que no se eligió o un
// adelanto que el cliente no dejó. Ahora la fecha llega vacía (salvo desde un día libre de la Agenda) y el adelanto
// pregunta "¿Dejó adelanto?" sin respuesta elegida.

export const PASO_CLIENTE = 0;
export const PASO_VEHICULO = 1;
export const PASO_SERVICIOS = 2;
export const PASO_FECHA = 3;
export const PASO_ADELANTO = 4;

/** El paso en la dirección: el botón Atrás del celular vuelve al anterior sin salir de la pantalla. */
export const ANCLA: Record<number, string> = { [PASO_CLIENTE]: "cliente", [PASO_VEHICULO]: "vehiculo", [PASO_SERVICIOS]: "servicios", [PASO_FECHA]: "fecha", [PASO_ADELANTO]: "adelanto" };

/** El paso de un ancla de la dirección, o null si no es de un paso. */
export const pasoDeAncla = (ancla: string) => {
  const p = Object.entries(ANCLA).find(([, a]) => a === ancla)?.[0];
  return p === undefined ? null : Number(p);
};

/** Los pasos de la reserva: el adelanto lo registra quien ve pagos (RN-04), en su propio paso; los demás terminan en la fecha. */
export function pasosNuevaReserva(conPagos: boolean): readonly string[] {
  return conPagos ? ["Cliente", "Vehículo", "Servicios", "Fecha", "Adelanto"] : ["Cliente", "Vehículo", "Servicios", "Fecha"];
}

/** Los campos del paso del adelanto. */
const CAMPOS_ADELANTO = new Set(["dejoAdelanto", "adelanto", "metodo", "comprobante"]);

// Los del esquema de Clientes: un cliente nuevo escrito en su paso (20/11, como en Nueva cotización)
const CAMPOS_CLIENTE = new Set(Object.keys(esquemaCliente.shape));

/** En qué paso está el campo de un error que devolvió la acción: ahí vuelve la pantalla. */
export function pasoDeCampoReserva(campo: string): number {
  if (CAMPOS_CLIENTE.has(campo)) return PASO_CLIENTE;
  if (campo === "vehiculo" || campo.startsWith(PREFIJO_VEHICULO)) return PASO_VEHICULO;
  if (campo === "lineas" || campo.startsWith("lineas.")) return PASO_SERVICIOS;
  return CAMPOS_ADELANTO.has(campo) ? PASO_ADELANTO : PASO_FECHA;
}

/** Los errores del paso de la fecha antes de pasar al adelanto: las fechas, con el mismo esquema que la acción. */
export function erroresFecha(datos: { fechaInicio: string; fechaFin: string }): Record<string, string> {
  const r = esquemaFechas.safeParse({ fechaInicio: datos.fechaInicio, fechaFin: datos.fechaFin });
  const errores = r.success ? {} : erroresDe(r.error);
  return errores;
}

/** Los errores de los servicios (el JSON del editor de líneas), con las mismas claves que devuelve la acción. */
export function erroresServicios(lineas: string): Record<string, string> {
  const r = esquemaServiciosReserva.safeParse({ lineas });
  return r.success ? {} : erroresDe(r.error);
}

/**
 * Dónde empieza el formulario de una reserva sin cotización: en Servicios o, si ya llega con servicios que tienen su
 * precio (un mantenimiento con el suyo, pedido 21), en la fecha.
 */
export function pasoInicialReserva(lineasIniciales: { varianteId: number; precio: string }[]): typeof PASO_SERVICIOS | typeof PASO_FECHA {
  return lineasIniciales.length > 0 && Object.keys(erroresServicios(JSON.stringify(lineasIniciales))).length === 0 ? PASO_FECHA : PASO_SERVICIOS;
}

/** Los errores del paso del cliente nuevo (20/11): el mismo esquema que el alta de Clientes y que la acción. */
export function erroresClienteNuevo(valores: Record<string, string>): Record<string, string> {
  const r = esquemaCliente.safeParse(valores);
  return r.success ? {} : erroresDe(r.error);
}

/** Los errores del paso del vehículo nuevo, con su prefijo (los campos van junto a los del cliente en el formulario). */
export function erroresVehiculoNuevo(valores: Record<string, string>): Record<string, string> {
  const r = esquemaVehiculo.safeParse(camposConPrefijo(valores, PREFIJO_VEHICULO));
  return r.success ? {} : erroresConPrefijo(erroresDe(r.error), PREFIJO_VEHICULO);
}
