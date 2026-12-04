import "server-only";

import { and, asc, count, desc, eq, isNull, like, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { conMiniaturas } from "@/modulos/clientes/consultas";
import { miniaturasDeConsultas } from "./ficha";
import { ajustarPagina, POR_PAGINA } from "@/lib/paginacion";
import { cliente, consulta, cotizacion, cotizacionLinea, trabajo, vehiculo } from "@/db/esquema";
import type { EstadoConsulta, MotivoPerdida } from "@/db/esquema/consultas";
import { escaparLike, nombreVehiculo, normalizarBusqueda } from "@/modulos/clientes/reglas";
import { ESTADOS_HISTORIAL, type EstadoHistorial, type Vista } from "../reglas";
import { conOpciones, conReservaActiva, esInteresado, nombreDeQuien, placaDeQuien, sinFecha, telefonoDeQuien, tieneVersiones } from "./comun";

// Lecturas de las cotizaciones (C2, P23, P39, P40, P47). Quien las llama ya pasó por su permiso (Cotizaciones;
// los precios, solo con él). Especificación: docs/08-desarrollo/etapas/C2-consultas-cotizaciones.md.
// Aquí: la lista de cotizaciones con sus vistas y su búsqueda, y las de un cliente o un vehículo.

export type FilaCotizacion = {
  id: number;
  /** La versión que vale: la que se reserva. */
  cotizacionId: number;
  /** Sin registrar todavía (P31b): null, y el nombre y la placa son los que se anotaron del interesado. */
  clienteId: number | null;
  cliente: string;
  placa: string | null;
  /** El vehículo registrado (null en la de un interesado): para su foto en la lista (30/11). */
  vehiculoId: number | null;
  /** La miniatura de su foto, solo en las listas que la muestran: Cotizaciones y "Por reservar" de Reservas (`conFotos`). */
  miniatura?: string | null;
  /** Marca y modelo ("Toyota Hilux"); vacío si no se cargaron (del interesado, siempre). */
  vehiculo: string;
  /** La cotización es de un interesado (P31b): no está en Clientes. */
  interesado: boolean;
  /** Los servicios de la versión que vale, en su orden: "Instalación de PPF, Pulido de vidrios". */
  servicios: string;
  /** Los mismos, uno por uno (las tarjetas muestran el primero y cuántos más). */
  listaServicios: string[];
  /** Hasta cuándo vale la versión ("2026-11-30"). */
  validaHasta: string;
  numero: string;
  total: string;
  /** P63: pendiente con opciones sin elegir: el total es "desde". */
  conOpciones: boolean;
  estado: EstadoConsulta;
  /** Aceptada sin una reserva activa (pedido 31): se reserva después. */
  sinFecha: boolean;
  /** El día que ingresa su reserva activa ("2026-11-30"), si tiene (recorrido visual del 22/11, en Aceptadas). */
  fechaReserva: string | null;
  /** Por qué se perdió, en las rechazadas (recorrido visual del 22/11). */
  motivo: MotivoPerdida | null;
  ultimoMovimientoAt: Date;
};

/** Si la cotización tiene una reserva activa; con `base`, dentro de la transacción que bloqueó su consulta. */
export async function tieneReservaActiva(consultaId: number, base: Pick<typeof db, "select"> = db): Promise<boolean> {
  const [fila] = await base.select({ activa: conReservaActiva }).from(consulta).where(eq(consulta.id, consultaId));
  return !!fila?.activa;
}

/**
 * "Por reservar" (pedido 31): las aceptadas sin reserva que se pueden reservar ya, con el cliente y el vehículo activos y
 * el vehículo todavía de ese cliente; las que esperan hace más tiempo, primero. Para la Agenda y para Inicio. Los montos
 * los muestra solo quien los ve (RN-12): lo decide la pantalla.
 */
export async function cotizacionesPorReservar(): Promise<FilaCotizacion[]> {
  // La de un interesado también: se registra al reservarla (P31b)
  const donde = and(sinFecha, or(isNull(consulta.clienteId), and(eq(cliente.activo, true), eq(vehiculo.activo, true), eq(vehiculo.clienteId, consulta.clienteId))));
  return (await filas(donde).orderBy(asc(consulta.ultimoMovimientoAt), asc(consulta.id))).map(aFila);
}

/**
 * Abierta: una cotización (con versiones) pendiente, o aceptada sin reserva activa. Las que cierra un cambio de dueño
 * (pedido 37): una aceptada con su trabajo, aunque ya se haya entregado, es historia y no se toca.
 */
export const cotizacionAbierta = sql`(${tieneVersiones} and (${consulta.estado} = 'cotizado' or (${consulta.estado} = 'confirmado' and not ${conReservaActiva})))`;

/** La versión que vale de cada cotización: la vigente, o la aceptada. Las reemplazadas quedan solo en su ficha. */
const versionActual = and(eq(cotizacion.consultaId, consulta.id), ne(cotizacion.estado, "reemplazada"));

const columnasFila = {
  id: consulta.id,
  cotizacionId: cotizacion.id,
  clienteId: consulta.clienteId,
  vehiculoId: consulta.vehiculoId,
  cliente: nombreDeQuien,
  placa: placaDeQuien,
  marca: vehiculo.marca,
  modelo: vehiculo.modelo,
  interesado: esInteresado,
  servicios: sql<string>`coalesce((select string_agg(${cotizacionLinea.descripcion}, ', ' order by ${cotizacionLinea.orden}) from ${cotizacionLinea} where ${cotizacionLinea.cotizacionId} = ${cotizacion.id}), '')`,
  listaServicios: sql<string[]>`coalesce((select array_agg(${cotizacionLinea.descripcion} order by ${cotizacionLinea.orden}) from ${cotizacionLinea} where ${cotizacionLinea.cotizacionId} = ${cotizacion.id}), '{}')`,
  validaHasta: cotizacion.validaHasta,
  numero: cotizacion.numero,
  total: cotizacion.total,
  conOpciones,
  estado: consulta.estado,
  sinFecha,
  fechaReserva: sql<string | null>`(select to_char(min(${trabajo.fechaInicio}), 'YYYY-MM-DD') from ${trabajo} where ${trabajo.consultaId} = ${consulta.id} and ${trabajo.estado} <> 'cancelado')`,
  motivo: consulta.motivoPerdida,
  ultimoMovimientoAt: consulta.ultimoMovimientoAt,
};

/** La fila de la consulta, con el vehículo nombrado como en el resto del panel. */
const aFila = ({ marca, modelo, ...f }: { marca: string | null; modelo: string | null } & Omit<FilaCotizacion, "vehiculo">): FilaCotizacion => ({
  ...f,
  vehiculo: nombreVehiculo({ marca, modelo }),
});

function filas(donde: SQL | undefined) {
  return db
    .select(columnasFila)
    .from(consulta)
    .innerJoin(cotizacion, versionActual)
    .leftJoin(cliente, eq(consulta.clienteId, cliente.id))
    .leftJoin(vehiculo, eq(consulta.vehiculoId, vehiculo.id))
    .where(donde);
}

/** Lo buscado: por cliente, teléfono, placa o número (de la versión que vale). */
function coincide(q: string): SQL | undefined {
  const busqueda = normalizarBusqueda(q);
  if (!busqueda) return undefined;
  return or(
    sql`unaccent(lower(${nombreDeQuien})) like unaccent(lower(${`%${escaparLike(busqueda.texto)}%`}))`,
    busqueda.digitos ? sql`${telefonoDeQuien} like ${`%${escaparLike(busqueda.digitos)}%`}` : undefined,
    busqueda.placa ? sql`${placaDeQuien} like ${`%${escaparLike(busqueda.placa)}%`}` : undefined,
    like(cotizacion.numero, `%${escaparLike(busqueda.texto)}%`),
  );
}

/**
 * Qué entra en cada pestaña (recorrido visual, 01/12): las pendientes; las aceptadas sin reserva activa; y en el
 * historial, las aceptadas con su reserva y las rechazadas (o solo unas, con el filtro).
 */
function deLaVista(vista: Vista, estado: EstadoHistorial | null = null): SQL | undefined {
  if (vista === "pendientes") return eq(consulta.estado, "cotizado");
  if (vista === "reservar") return sinFecha;
  const aceptadas = and(eq(consulta.estado, ESTADOS_HISTORIAL.aceptadas), conReservaActiva);
  const rechazadas = eq(consulta.estado, ESTADOS_HISTORIAL.rechazadas);
  return estado === "aceptadas" ? aceptadas : estado === "rechazadas" ? rechazadas : or(aceptadas, rechazadas);
}

/**
 * Las más nuevas primero (01/12: con las que más esperan primero, una recién creada caía al final o en la página 2 y no
 * se encontraba); con `antiguas`, las que llevan más tiempo así, primero. Las olvidadas igual se ven: el aviso «Sin
 * respuesta» y Inicio.
 */
function ordenDe(antiguas: boolean) {
  return antiguas ? [asc(consulta.ultimoMovimientoAt), asc(consulta.id)] : [desc(consulta.ultimoMovimientoAt), desc(consulta.id)];
}

/** Todas las pendientes, las que llevan más tiempo sin respuesta primero (RF-35): para Inicio, «la más antigua». */
export async function cotizacionesPendientes(): Promise<FilaCotizacion[]> {
  return (await filas(deLaVista("pendientes")).orderBy(...ordenDe(true))).map(aFila);
}

/**
 * Las cotizaciones de una pestaña, de a páginas (17/11): antes, Aceptadas y Rechazadas mostraban las 50 más recientes y
 * pedían buscar. Cuenta las de la pestaña (con la búsqueda) y trae solo la página pedida.
 */
export async function listarCotizaciones(datos: {
  vista: Vista;
  estado: EstadoHistorial | null;
  q: string;
  pagina: number;
  /** Las que llevan más tiempo así, primero ("Ordenar: Más antiguas"). */
  antiguas: boolean;
}): Promise<{ cotizaciones: FilaCotizacion[]; total: number; pagina: number; paginas: number }> {
  const donde = and(deLaVista(datos.vista, datos.estado), coincide(datos.q));
  const [{ total }] = await db
    .select({ total: count() })
    .from(consulta)
    .innerJoin(cotizacion, versionActual)
    .leftJoin(cliente, eq(consulta.clienteId, cliente.id))
    .leftJoin(vehiculo, eq(consulta.vehiculoId, vehiculo.id))
    .where(donde);
  const { pagina, paginas } = ajustarPagina(datos.pagina, total);
  const encontradas = await filas(donde)
    .orderBy(...ordenDe(datos.antiguas))
    .limit(POR_PAGINA)
    .offset((pagina - 1) * POR_PAGINA);
  return { cotizaciones: await conFotos(encontradas.map(aFila)), total, pagina, paginas };
}

/**
 * Cuántas hay en cada pestaña, con la misma búsqueda: así se ve en qué pestaña está lo buscado. Solo las que tienen
 * versiones (la unión con la versión que vale): las consultas de antes sin cotizar no cuentan.
 */
export async function contarPorVista(q: string): Promise<Record<Vista, number>> {
  const [fila] = await db
    .select({
      pendientes: sql<number>`count(*) filter (where ${deLaVista("pendientes")})`.mapWith(Number),
      reservar: sql<number>`count(*) filter (where ${deLaVista("reservar")})`.mapWith(Number),
      historial: sql<number>`count(*) filter (where ${deLaVista("historial")})`.mapWith(Number),
    })
    .from(consulta)
    .innerJoin(cotizacion, versionActual)
    .leftJoin(cliente, eq(consulta.clienteId, cliente.id))
    .leftJoin(vehiculo, eq(consulta.vehiculoId, vehiculo.id))
    .where(coincide(q));
  return fila;
}

/** Las cotizaciones de un cliente, de la más nueva a la más vieja (su ficha). */
export async function cotizacionesDelCliente(clienteId: number): Promise<FilaCotizacion[]> {
  return (await filas(eq(consulta.clienteId, clienteId)).orderBy(desc(consulta.createdAt), desc(consulta.id))).map(aFila);
}

/** Las cotizaciones de un vehículo, para su ficha (pedido 51), también las de un dueño anterior. */
export async function cotizacionesDelVehiculo(vehiculoId: number): Promise<FilaCotizacion[]> {
  return (await filas(eq(consulta.vehiculoId, vehiculoId)).orderBy(desc(consulta.createdAt), desc(consulta.id))).map(aFila);
}

/**
 * La miniatura de cada cotización de una lista, de una vez: la del vehículo registrado o, sin ella (el de un interesado
 * no está registrado, 03/12), la primera foto de la cotización. La usan Cotizaciones y "Por reservar" de Reservas (04/12:
 * esa lista no buscaba ninguna foto, y aparecía recién con la reserva).
 */
export async function conFotos(filas: FilaCotizacion[]): Promise<FilaCotizacion[]> {
  const conVehiculo = await conMiniaturas(filas);
  const deConsultas = await miniaturasDeConsultas(conVehiculo.filter((f) => f.miniatura === null).map((f) => f.id));
  return conVehiculo.map((f) => (f.miniatura === null ? { ...f, miniatura: deConsultas.get(f.id) ?? null } : f));
}
