import type { EstadoConsulta, MotivoPerdida } from "@/db/esquema/consultas";
import type { EstadoCotizacion } from "@/db/esquema/cotizaciones";
import type { TonoEstado } from "@/lib/tonos";
import { diasEntre, fechaEnBolivia, sumarDias } from "@/lib/fechas";
import { leerMonto, mostrarMonto, type Monto } from "@/modulos/catalogo/reglas";

// Reglas puras de las cotizaciones (C2, HU-25; pedido 23). Sin base ni servidor: las prueba tests/unit/cotizaciones.test.ts.
// Especificación: docs/08-desarrollo/etapas/P23-cotizacion-directa.md (antes, C2-consultas-cotizaciones.md).
// Los montos viajan como texto con dos decimales ("250.50"), como los guarda numeric(10,2). Las cuentas se hacen en
// centavos enteros: con decimales de coma flotante, 0,1 + 0,2 no da 0,3.

export const MAXIMO_LINEAS = 20;
/** El error de una cotización sin servicios. */
export const SIN_SERVICIOS = "Agrega al menos un servicio.";

/** "1250,50 Bs": el mismo formato en la lista, la ficha y el formulario (no depende del idioma del servidor o del teléfono). */
export const bs = (monto: string) => `${mostrarMonto(monto)} Bs`;

/**
 * El estado de una cotización es el de su encabezado (la tabla `consulta`, D-12), con los nombres de la interfaz.
 * "consulto" solo queda en lo registrado antes del pedido 23: no se muestra en ninguna lista.
 */
export const NOMBRE_ESTADO: Record<EstadoConsulta, string> = {
  consulto: "Sin cotizar",
  cotizado: "Pendiente",
  confirmado: "Aceptada",
  perdido: "Rechazada",
};

/** Tono de la insignia de cada estado (`ListaFilas` y la ficha): la pendiente, sin tono; la rechazada, en rojo. */
export const TONO_ESTADO: Partial<Record<EstadoConsulta, TonoEstado>> = { confirmado: "exito", perdido: "peligro" };

export const NOMBRE_MOTIVO: Record<MotivoPerdida, string> = { precio: "Precio", no_respondio: "No respondió", otro: "Otro" };
/** Los motivos, del texto de cada uno y no del esquema de la base: así no se arrastra Drizzle al navegador. */
export const MOTIVOS = Object.keys(NOMBRE_MOTIVO) as [MotivoPerdida, ...MotivoPerdida[]];

/**
 * Pestañas de la lista (recorrido visual, 01/12): por lo que hay que hacer. "Pendientes", las enviadas que esperan
 * respuesta; "Por reservar", las aceptadas sin fecha; e "Historial", lo que ya terminó (aceptadas con su reserva y
 * rechazadas), filtrable por estado. Antes eran Pendientes, Aceptadas y Rechazadas: los trabajos terminados quedaban
 * para siempre en Aceptadas, entre las pocas que esperaban fecha.
 */
export const VISTAS = ["pendientes", "reservar", "historial"] as const;
export type Vista = (typeof VISTAS)[number];

/** "Ordenar" de la lista (`?orden=`): la primera, la de siempre (las más nuevas primero). */
export const ORDENES_LISTA = [
  { valor: "recientes", texto: "Más recientes" },
  { valor: "antiguas", texto: "Más antiguas" },
];

/** El filtro del historial (`?estado=`), cada uno con su estado. */
export const ESTADOS_HISTORIAL = { aceptadas: "confirmado", rechazadas: "perdido" } as const satisfies Record<string, EstadoConsulta>;
export type EstadoHistorial = keyof typeof ESTADOS_HISTORIAL;

/**
 * La pestaña y el filtro de la dirección. Las direcciones de antes siguen sirviendo: `?vista=aceptadas` lleva a "Por
 * reservar" (lo que pedía Inicio) y `?vista=rechazadas`, al historial con las rechazadas. hasOwn y no `in`:
 * `?vista=__proto__` no es una pestaña.
 */
export function leerVista(vista: unknown, estado: unknown): { vista: Vista; estado: EstadoHistorial | null } {
  if (vista === "aceptadas") return { vista: "reservar", estado: null };
  if (vista === "rechazadas") return { vista: "historial", estado: "rechazadas" };
  const v: Vista = typeof vista === "string" && (VISTAS as readonly string[]).includes(vista) ? (vista as Vista) : "pendientes";
  const e = v === "historial" && typeof estado === "string" && Object.hasOwn(ESTADOS_HISTORIAL, estado) ? (estado as EstadoHistorial) : null;
  return { vista: v, estado: e };
}

/**
 * Cambios de estado (RF-30): una pendiente se acepta (con "Aceptó" o al reservarla, pedido 31), se rechaza o
 * recibe una versión nueva (sigue pendiente); una rechazada vuelve a pendiente. Una aceptada sin reserva activa se
 * rechaza o vuelve a pendiente como una pendiente; con reserva, no cambia desde aquí: si se cancela la reserva, la
 * agenda la pasa a rechazada.
 */
export function transicionPermitida(estado: EstadoConsulta, destino: EstadoConsulta, conReserva = false): boolean {
  if (estado === "cotizado") return destino === "cotizado" || destino === "confirmado" || destino === "perdido";
  if (estado === "perdido") return destino === "cotizado";
  if (estado === "confirmado") return !conReserva && (destino === "cotizado" || destino === "perdido");
  return false;
}

/**
 * Se reserva desde la cotización (HU-30, pedido 31): la pendiente (encabezado "cotizado" y versión "enviada") o la
 * aceptada sin fecha (encabezado "confirmado", versión "aceptada" y ninguna reserva activa). Una reemplazada, una
 * rechazada o una que ya tiene reserva, no.
 */
export function sePuedeReservar(c: { version: EstadoCotizacion; encabezado: EstadoConsulta; conReserva: boolean; conOpciones?: boolean }): boolean {
  // P63: con opciones, primero se marca cuál eligió ("Aceptó"): la reserva no sabría cuál llevar
  if (c.encabezado === "cotizado") return c.version === "enviada" && !c.conOpciones;
  if (c.encabezado === "confirmado") return c.version === "aceptada" && !c.conReserva;
  return false;
}

/** Días calendario, en hora de Bolivia, desde un instante hasta hoy: lo de anoche a las 23:00 ya es "hace 1 día". */
export function diasDesde(instante: Date, hoy: Date = new Date()): number {
  return Math.max(0, diasEntre(fechaEnBolivia(instante), fechaEnBolivia(hoy)));
}

export const textoDias = (dias: number) => (dias === 0 ? "hoy" : dias === 1 ? "hace 1 día" : `hace ${dias} días`);

/** Una pendiente sin movimiento desde hace `umbral` días (Configuración) espera respuesta: se resalta (RF-35). */
export const sinRespuesta = (estado: EstadoConsulta, dias: number, umbral: number) => estado === "cotizado" && dias >= umbral;

/** Cómo se cotizó (RN-03): por fotos es un estimado y el PDF lo dice. */
export const MODOS = ["persona", "fotos"] as const;
export type Modo = (typeof MODOS)[number];
export const NOMBRE_MODO: Record<Modo, string> = { persona: "En persona", fotos: "Por fotos" };
export const modoDe = (esEstimado: boolean): Modo => (esEstimado ? "fotos" : "persona");

/** Valor del selector de cliente para registrarlo ahí mismo, y del de vehículo para agregar otro. */
export const CLIENTE_NUEVO = "nuevo";
export const VEHICULO_OTRO = "otro";

const aCentavos = (monto: string) => Math.round(Number(monto) * 100);
const deCentavos = (centavos: number) => (centavos / 100).toFixed(2);

export type Totales = { subtotal: string; descuento: string; total: string };

/** Subtotal de las líneas, descuento y total (nunca negativo: un descuento mayor lo frena la validación). */
export function calcularTotales(precios: readonly string[], descuento: string): Totales {
  const subtotal = precios.reduce((suma, p) => suma + aCentavos(p), 0);
  const rebaja = aCentavos(descuento);
  return { subtotal: deCentavos(subtotal), descuento: deCentavos(rebaja), total: deCentavos(Math.max(0, subtotal - rebaja)) };
}

/**
 * P63: el grupo de opciones de cada línea. Un servicio que aparece más de una vez en una versión son opciones (el
 * cliente elige una): sus líneas llevan el mismo número (1, 2…, en el orden en que aparece cada servicio). Las demás,
 * null. `servicioIds` en el orden de las líneas (sin servicio todavía: null).
 */
export function gruposDeOpciones(servicioIds: readonly (number | null | undefined)[]): (number | null)[] {
  const veces = new Map<number, number>();
  for (const s of servicioIds) if (s) veces.set(s, (veces.get(s) ?? 0) + 1);
  const numero = new Map<number, number>();
  return servicioIds.map((s) => {
    if (!s || (veces.get(s) ?? 0) < 2) return null;
    if (!numero.has(s)) numero.set(s, numero.size + 1);
    return numero.get(s)!;
  });
}

export type LineaConGrupo = { precio: string; grupo: number | null };

/**
 * P63: los totales de una versión con opciones. `subtotal` y `total`, los más bajos posibles (cada grupo con su opción
 * más barata): los que se guardan y se muestran como "Desde". `maximo`, con la más cara de cada grupo. Con un solo
 * grupo, `porOpcion` da el total con cada una de sus líneas (por su índice). Sin grupos es `calcularTotales`.
 */
export function totalesConOpciones(
  lineas: readonly LineaConGrupo[],
  descuento: string,
): Totales & { conOpciones: boolean; maximo: string; porOpcion: { indice: number; total: string }[] } {
  const rebaja = aCentavos(descuento);
  const fijas = lineas.reduce((suma, l) => suma + (l.grupo === null ? aCentavos(l.precio) : 0), 0);
  const grupos = new Map<number, { indice: number; centavos: number }[]>();
  lineas.forEach((l, indice) => {
    if (l.grupo !== null) grupos.set(l.grupo, [...(grupos.get(l.grupo) ?? []), { indice, centavos: aCentavos(l.precio) }]);
  });
  const extremo = (f: (...n: number[]) => number) => [...grupos.values()].reduce((suma, g) => suma + f(...g.map((o) => o.centavos)), fijas);
  const minimo = extremo(Math.min);
  const total = (subtotal: number) => deCentavos(Math.max(0, subtotal - rebaja));
  return {
    subtotal: deCentavos(minimo),
    descuento: deCentavos(rebaja),
    total: total(minimo),
    conOpciones: grupos.size > 0,
    maximo: total(extremo(Math.max)),
    porOpcion: grupos.size === 1 ? [...grupos.values()][0].map((o) => ({ indice: o.indice, total: total(fijas + o.centavos) })) : [],
  };
}

/** a ≤ b, con montos en texto. */
export const montoNoMayor = (a: string, b: string) => aCentavos(a) <= aCentavos(b);

/** a − b, con montos en texto (puede dar negativo: un saldo a favor). */
export const restarMontos = (a: string, b: string) => deCentavos(aCentavos(a) - aCentavos(b));

/** El año de una cotización es el de Bolivia: una del 31/12 a las 22:00 en La Paz es del año que termina. */
export const anioCotizacion = (instante: Date = new Date()) => Number(fechaEnBolivia(instante).slice(0, 4));

/** "2026-0042". */
export const numeroCotizacion = (anio: number, correlativo: number) => `${anio}-${String(correlativo).padStart(4, "0")}`;

/** Clave del correlativo del año en la tabla `correlativo`. */
export const claveCorrelativo = (anio: number) => `cotizacion-${anio}`;

export type Sugerencia = { tipo: "monto"; monto: string } | { tipo: "evaluacion" } | { tipo: "sin_cargar" };

/**
 * Precio sugerido de una variante para el tamaño del vehículo (RF-31): el vigente del catálogo. "Según evaluación"
 * (monto nulo) y "sin cargar" (sin fila) obligan a escribirlo.
 */
export function precioSugerido(vigentes: ReadonlyMap<number, Monto>, tamanoId: number): Sugerencia {
  if (!vigentes.has(tamanoId)) return { tipo: "sin_cargar" };
  const monto = vigentes.get(tamanoId);
  return monto ? { tipo: "monto", monto } : { tipo: "evaluacion" };
}

/** Fecha de validez sugerida (S-5): hoy en Bolivia más los días de Configuración. */
export const fechaValidez = (hoy: Date, dias: number) => sumarDias(fechaEnBolivia(hoy), dias);

/**
 * "Pulido y nano cerámico (2 años)": la descripción de una línea, en el panel, la cotización y su PDF. La opción va entre
 * paréntesis (antes, tras un guion largo); "Única" no se escribe.
 */
export const descripcionLinea = (servicio: string, variante: string) => (variante.trim().toLowerCase() === "única" ? servicio : `${servicio} (${variante})`);

/**
 * Al revés de `descripcionLinea`, para mostrarla en dos líneas (el servicio y, debajo, la opción en gris). Se parte solo si
 * el texto guardado termina con esa opción entre paréntesis: un nombre con paréntesis propios, una "Única", una opción
 * renombrada después o un texto escrito a mano quedan enteros.
 */
export function partirDescripcion(descripcion: string, variante: string): { servicio: string; opcion: string | null } {
  const fin = ` (${variante})`;
  return variante.trim().toLowerCase() !== "única" && descripcion.endsWith(fin) && descripcion.length > fin.length
    ? { servicio: descripcion.slice(0, -fin.length), opcion: variante }
    : { servicio: descripcion, opcion: null };
}

/**
 * Las opciones del catálogo agrupadas por servicio, en su orden (pulido 9.4): se elige primero el servicio y, si tiene
 * varias, la opción en otro menú. Así se distingue a simple vista cuál tiene opciones.
 */
export function serviciosConOpciones<T extends { servicioId: number; servicio: string }>(opciones: readonly T[]): { servicioId: number; servicio: string; opciones: T[] }[] {
  const grupos = new Map<number, { servicioId: number; servicio: string; opciones: T[] }>();
  for (const o of opciones) {
    const grupo = grupos.get(o.servicioId) ?? { servicioId: o.servicioId, servicio: o.servicio, opciones: [] };
    grupo.opciones.push(o);
    grupos.set(o.servicioId, grupo);
  }
  return [...grupos.values()];
}

/**
 * Lee un monto que puede ser cero (descuento, adelanto): vacío o "0" es "0.00". Mismo formato que los precios
 * ("250", "250,5", "250.50"). Devuelve undefined si no es válido.
 */
export function leerMontoOCero(texto: string): string | undefined {
  const limpio = texto.trim();
  if (limpio === "" || /^0+([.,]0{1,2})?$/.test(limpio)) return "0.00";
  return leerMonto(limpio) ?? undefined;
}

/** "Cotizacion-2026-0042.pdf", "Cotizacion-2026-0042-v2.pdf": sin tildes, para cualquier teléfono o computadora. */
export const nombreArchivoPdf = (numero: string, version: number) => `Cotizacion-${numero}${version > 1 ? `-v${version}` : ""}.pdf`;

/** El PDF de una versión, dentro de su cotización (pedido 23): la ruta comprueba que la versión sea de esa cotización. */
export const rutaPdf = (consultaId: number, versionId: number) => `/panel/cotizaciones/${consultaId}/pdf/${versionId}` as const;

/** Pedido 47: la dirección del enlace que se le manda al cliente, para ver el PDF de una versión sin cuenta. */
export const rutaEnlace = (codigo: string) => `/c/${codigo}`;

/** Un código de enlace bien formado (32 hexadecimales): lo demás no se busca en la base. */
export const esCodigoEnlace = (codigo: string) => /^[0-9a-f]{32}$/.test(codigo);

export type EstadoEnlace = "vale" | "vencida" | "reemplazada" | "rechazada";

/**
 * Pedido 47: si el enlace todavía muestra el PDF. Una cotización rechazada (la consulta, perdida), nunca; una versión
 * reemplazada, nunca: tiene una versión nueva; una aceptada, siempre (el cliente puede querer verla después); una
 * vigente, hasta su fecha de validez inclusive (día de Bolivia).
 */
export function estadoEnlace(v: { estado: EstadoCotizacion; validaHasta: string; rechazada: boolean }, hoy: string): EstadoEnlace {
  if (v.rechazada) return "rechazada";
  if (v.estado === "reemplazada") return "reemplazada";
  if (v.estado === "aceptada") return "vale";
  return v.validaHasta < hoy ? "vencida" : "vale";
}

/**
 * P67: la cotización de un trabajo que no salió de una (una reserva directa), con lo que el trabajo ya tiene: sus líneas
 * en su orden, también las sumadas en la orden, sin opciones (cada una se cobra); el precio sugerido vigente para el
 * tamaño del vehículo, si hay (`sugeridos`, por variante); el descuento, como mucho el subtotal; y el adelanto de
 * Configuración, como mucho el total (lo exige la base).
 */
export function cotizacionDeTrabajo(
  lineas: readonly { varianteId: number; descripcion: string; precio: string }[],
  tamanoId: number,
  sugeridos: ReadonlyMap<number, string | null>,
  descuento: string,
  adelanto: string,
) {
  const precios = lineas.map((l) => l.precio);
  const { subtotal } = calcularTotales(precios, "0");
  const rebaja = montoNoMayor(descuento, subtotal) ? descuento : subtotal;
  const { total } = calcularTotales(precios, rebaja);
  return {
    lineas: lineas.map((l, orden) => ({
      varianteId: l.varianteId,
      tamanoId,
      descripcion: l.descripcion,
      precioSugerido: sugeridos.get(l.varianteId) ?? null,
      precio: l.precio,
      orden,
      grupoOpcion: null,
    })),
    descuento: rebaja,
    adelanto: montoNoMayor(adelanto, total) ? adelanto : total,
  };
}
