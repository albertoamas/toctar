import { useState } from "react";
import type { Linea } from "@/modulos/cotizaciones/componentes/lineas-servicio";
import type { OpcionServicio } from "@/modulos/cotizaciones/consultas/servicios";
import { mostrarMonto } from "@/modulos/catalogo/reglas";
import { PREFIJO_VEHICULO } from "@/modulos/clientes/valores";
import { fechaEntregaSugerida } from "../reglas";
import type { Origen } from "./tipos-reserva";

// El estado de los servicios y las fechas de Nueva reserva (formulario-reserva.tsx). Todo controlado: React reinicia el
// formulario al terminar la acción y así nada se pierde tras un error.

/** El precio que sugiere el catálogo para esa variante, como se escribe en el campo; vacío si no hay. */
function sugerido(opciones: OpcionServicio[] | undefined, varianteId: number): string {
  const o = opciones?.find((x) => x.varianteId === varianteId);
  return o?.sugerencia.tipo === "monto" ? mostrarMonto(o.sugerencia.monto) : "";
}

/** Los servicios elegidos y los que se ofrecen (los del tamaño del vehículo; el nuevo, según el tamaño que se elija). */
export function useLineasReserva(origen: Origen) {
  const nuevo = origen.nuevo;
  // Sin servicios con que llegar, la primera fila ya está para elegir (pulido final del 09/11): siempre se agrega al menos uno
  const [lineas, setLineas] = useState<Linea[]>(
    origen.tipo === "directa" ? (origen.lineasIniciales?.length ? origen.lineasIniciales : [{ varianteId: 0, precio: "" }]) : [],
  );
  const [tamanoNuevo, setTamanoNuevo] = useState(nuevo?.iniciales?.[`${PREFIJO_VEHICULO}tamanoId`] ?? "");
  const opciones = origen.tipo === "cotizacion" ? [] : nuevo ? (nuevo.opcionesPorTamano[Number(tamanoNuevo)] ?? []) : origen.opciones;
  /** Otro tamaño, otro precio sugerido: cambia el de las líneas que todavía tienen el sugerido del tamaño anterior. */
  function cambiarTamano(t: string) {
    const antes = nuevo?.opcionesPorTamano[Number(tamanoNuevo)];
    const despues = nuevo?.opcionesPorTamano[Number(t)];
    setLineas((ls) => ls.map((l) => (l.varianteId > 0 && l.precio === sugerido(antes, l.varianteId) ? { ...l, precio: sugerido(despues, l.varianteId) } : l)));
    setTamanoNuevo(t);
  }
  const duraciones = origen.tipo === "cotizacion" ? origen.duraciones : lineas.map((l) => opciones.find((o) => o.varianteId === l.varianteId)?.duracion ?? 1);
  return { lineas, setLineas, opciones, tamanoNuevo, cambiarTamano, duraciones };
}

/** El ingreso y la entrega: la entrega sigue a la sugerida (la mayor duración de los servicios) mientras no se toque a mano. */
export function useFechasReserva(fechaInicial: string, duraciones: number[]) {
  const [fechaInicio, setFechaInicio] = useState(fechaInicial);
  const [fechaFinManual, setFechaFinManual] = useState<string | null>(null);
  // Con el ingreso borrado (el campo de fecha queda vacío mientras se escribe) no hay sugerencia: sumar días a "" fallaría
  const fechaFin = fechaFinManual ?? (fechaInicio ? fechaEntregaSugerida(fechaInicio, duraciones) : "");
  return {
    fechaInicio,
    fechaFin,
    cambiarIngreso: (valor: string) => setFechaInicio(valor),
    cambiarEntrega: (valor: string) => setFechaFinManual(valor),
  };
}
