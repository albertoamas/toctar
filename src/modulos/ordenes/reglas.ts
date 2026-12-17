import type { EstadoRevision, EstadoTrabajo, EtapaFoto, TipoDetalle } from "@/db/esquema/trabajos";
import { fechaConMes, sumarDias } from "@/lib/fechas";
import { sinTildes, type Busqueda } from "@/modulos/clientes/reglas";

// Reglas puras de las órdenes (C4). Una orden es una reserva ya recibida (D-1): el mismo `trabajo`.
// Especificación: docs/08-desarrollo/etapas/C4-taller-entrega.md.

/**
 * Pedido 27: la orden tiene dos momentos de fotos, "Inicio" (todo el vehículo, al empezar) y "Final" (al terminar; de
 * ahí sale la galería). Los detalles de cómo llegó van con su foto en el checklist (pedido 12). Las de ingreso y las
 * de durante son de antes: se ven, pero ya no se suben. En la base siguen `antes` y `despues` (sin migrar datos).
 */
export const NOMBRE_ETAPA: Record<EtapaFoto, string> = { ingreso: "Ingreso", antes: "Inicio", durante: "Durante", despues: "Final" };
/** La etapa dentro de una frase: "Fotos del inicio", "Ver la foto 2 del final". */
export const FRASE_ETAPA: Record<EtapaFoto, string> = { ingreso: "de ingreso", antes: "del inicio", durante: "del trabajo", despues: "del final" };
/** Las etapas a las que se suben fotos (pedido 27). */
export const ETAPAS_CON_SUBIDA = ["antes", "despues"] as const satisfies readonly EtapaFoto[];
const conSubida = (etapa: EtapaFoto) => (ETAPAS_CON_SUBIDA as readonly EtapaFoto[]).includes(etapa);
export const MAXIMO_FOTOS_ETAPA = 20;

/**
 * Una orden abierta: recibida, en proceso o lista (se trabaja, se le suben fotos). Aquí y no desde el esquema de la
 * base: estas reglas también corren en el navegador, que no carga Drizzle.
 */
export const ESTADOS_ORDEN_ABIERTA = ["recibido", "en_proceso", "listo"] as const satisfies readonly EstadoTrabajo[];
/** Una reserva activa: agendada o en el taller (recibida, en proceso o lista). Frena un cambio de dueño (pedido 37). */
export const ESTADOS_RESERVA_ACTIVA = ["agendado", ...ESTADOS_ORDEN_ABIERTA] as const satisfies readonly EstadoTrabajo[];

/** Recibida, en proceso o lista: se trabaja, se le suben fotos y avances, y se puede extender. */
export const estaAbierta = (estado: EstadoTrabajo) => (ESTADOS_ORDEN_ABIERTA as readonly EstadoTrabajo[]).includes(estado);

/**
 * Se le extiende la entrega mientras se trabaja: recibida o en proceso. Una lista ya liberó su espacio (decisión del
 * 20/10); si hace falta más, primero vuelve a en proceso.
 */
export const puedeExtenderse = (estado: EstadoTrabajo) => estado === "recibido" || estado === "en_proceso";

/** Ya se recibió: abierta o entregada (los mismos de la restricción `trabajo_recibido_si_orden`). */
export const esOrden = (estado: EstadoTrabajo) => estaAbierta(estado) || estado === "entregado";

/**
 * Dónde se abre un trabajo (C5 §0): ya recibido, en su orden; si no, en su reserva (D-1). Quien no ve órdenes va siempre
 * a la reserva, que le dice "Esta reserva ya es una orden". Para cualquier lista que muestre trabajos.
 */
export function rutaTrabajo(id: number, estado: EstadoTrabajo, verOrdenes: boolean) {
  return verOrdenes && esOrden(estado) ? (`/panel/ordenes/${id}` as const) : (`/panel/reservas/${id}` as const);
}

/**
 * El enlace "Ver la orden" o "Ver la reserva" a un trabajo, según a dónde lleva (rutaTrabajo), o null si quien mira no
 * puede abrir esa pantalla (la reserva pide "Agenda"; la orden, "Órdenes").
 */
export function enlaceTrabajo(id: number, estado: EstadoTrabajo, ve: { ordenes: boolean; agenda: boolean }) {
  const href = rutaTrabajo(id, estado, ve.ordenes);
  const aLaOrden = href.startsWith("/panel/ordenes/");
  if (!aLaOrden && !ve.agenda) return null;
  return { href, texto: aLaOrden ? "Ver la orden" : "Ver la reserva" };
}

/** Cada estado abierto, con su paso siguiente y el de vuelta (por si se marcó por error). */
const PASOS: Record<(typeof ESTADOS_ORDEN_ABIERTA)[number], { siguiente?: { estado: EstadoTrabajo; texto: string }; anterior?: { estado: EstadoTrabajo; texto: string } }> = {
  recibido: { siguiente: { estado: "en_proceso", texto: "Empezar trabajo" } },
  en_proceso: { siguiente: { estado: "listo", texto: "Marcar listo" }, anterior: { estado: "recibido", texto: "Volver a recibida" } },
  // Listo sigue con la entrega (HU-36): aquí solo se puede volver
  listo: { anterior: { estado: "en_proceso", texto: "Volver a en proceso" } },
};

/** Los botones de estado de una orden abierta: el paso siguiente y el de vuelta. Vacío si no está abierta. */
export function pasosDeOrden(estado: EstadoTrabajo) {
  return estaAbierta(estado) ? PASOS[estado as keyof typeof PASOS] : {};
}

/** Solo un paso adelante o atrás entre recibido, en proceso y listo; "entregado" solo lo pone la entrega (HU-36). */
export function transicionOrden(actual: EstadoTrabajo, nuevo: EstadoTrabajo): boolean {
  const pasos = pasosDeOrden(actual);
  return pasos.siguiente?.estado === nuevo || pasos.anterior?.estado === nuevo;
}

/** Una orden abierta cuya entrega aproximada ya pasó (las listas no: están esperando al cliente). */
export const estaAtrasada = (o: { estado: EstadoTrabajo; fechaFin: string }, hoy: string) => (o.estado === "recibido" || o.estado === "en_proceso") && o.fechaFin < hoy;

/**
 * Cuándo se entrega, como lo dice el taller (pedido 26): "Hoy", "Mañana", "Ayer" o la fecha con el mes en letras ("21
 * oct."; con el año si es de otro), como en el inicio (recorrido visual del 20/11).
 */
export function textoEntrega(fechaFin: string, hoy: string): string {
  if (fechaFin === hoy) return "Hoy";
  if (fechaFin === sumarDias(hoy, 1)) return "Mañana";
  if (fechaFin === sumarDias(hoy, -1)) return "Ayer";
  return fechaConMes(fechaFin, hoy);
}

/** El filtro por estado de la lista En el taller (?estado=): uno de los abiertos, o todas si no es ninguno. */
export function estadoFiltrado(valor: unknown): (typeof ESTADOS_ORDEN_ABIERTA)[number] | null {
  return typeof valor === "string" && (ESTADOS_ORDEN_ABIERTA as readonly string[]).includes(valor) ? (valor as (typeof ESTADOS_ORDEN_ABIERTA)[number]) : null;
}

/** Una reserva se recibe desde su día de ingreso (en Bolivia): si el cliente llega antes, primero se reprograma. */
export const puedeRecibirse = (r: { estado: EstadoTrabajo; fechaInicio: string }, hoy: string) => r.estado === "agendado" && r.fechaInicio <= hoy;

/** Si a esa etapa se le suben fotos ahora: solo inicio y final (pedido 27), mientras la orden está abierta. */
export function etapaAbierta(etapa: EtapaFoto, estado: EstadoTrabajo): boolean {
  return conSubida(etapa) && estaAbierta(estado);
}

/**
 * Si se puede quitar una foto ya subida (por error): las de la orden, mientras está abierta, también las de durante
 * de antes del pedido 27; las de ingreso, solo mientras se recibe: después son la prueba de cómo llegó (D-6).
 */
export function puedeQuitarFoto(etapa: EtapaFoto, estado: EstadoTrabajo): boolean {
  return etapa === "ingreso" ? estado === "agendado" : estaAbierta(estado);
}

/** De dónde sale la foto de antes al publicar en la galería (HU-41): las del ingreso o las de antes de trabajar. */
export const ETAPAS_FOTO_ANTES = ["ingreso", "antes"] as const satisfies readonly EtapaFoto[];
export const esFotoDeAntes = (etapa: EtapaFoto) => (ETAPAS_FOTO_ANTES as readonly EtapaFoto[]).includes(etapa);

/** Se publica en la galería desde una orden entregada con al menos una foto de después (HU-41). */
export const puedePublicarse = (estado: EstadoTrabajo, etapas: readonly EtapaFoto[]) => estado === "entregado" && etapas.includes("despues");

/** Qué tiene una parte al recibir (pedido 12), como se lee en el panel. */
export const NOMBRE_DETALLE: Record<TipoDetalle, string> = { rayon: "Rayón", golpe: "Golpe", raspon: "Raspón", roto: "Roto", otro: "Otro" };
/** Los tipos, del texto de cada uno y no del esquema de la base: así no se arrastra Drizzle al navegador. */
export const TIPOS_DE_DETALLE = Object.keys(NOMBRE_DETALLE) as [TipoDetalle, ...TipoDetalle[]];

/** Qué falta revisar antes de recibir: "Falta revisar Capó en el checklist." o la lista (hasta 4 y "N más"). */
export function textoSinRevisar(partes: readonly string[]): string {
  if (partes.length === 1) return `Falta revisar ${partes[0]} en el checklist.`;
  const lista = partes.length > 4 ? `${partes.slice(0, 4).join(", ")} y ${partes.length - 4} más` : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`;
  return `Faltan revisar ${partes.length} partes del checklist: ${lista}.`;
}

/** El aviso de "Marcar el resto como bien": cuántas quedaron bien, o que ya estaban todas revisadas. */
export const textoRestoBien = (marcadas: number) =>
  marcadas === 0 ? "Ya estaban todas revisadas." : `${marcadas === 1 ? "1 parte marcada" : `${marcadas} partes marcadas`} como bien.`;


/**
 * El checklist como interruptor (pedido 26): tocar "Bien" en una parte que ya está bien la desmarca (vuelve a "Sin
 * revisar"); en una sin revisar o con detalle, la marca bien.
 */
export const alTocarBien = (estado: EstadoRevision | null): "marcar" | "desmarcar" => (estado === "bien" ? "desmarcar" : "marcar");


/**
 * Lo que se escribe en la búsqueda de entregadas (pedido 28), como fecha: "5/10" (día y mes, de cualquier año) o
 * "5/10/2026" (también "5-10-26"). Null si no es una fecha.
 */
export function fechaBuscada(texto: string): { dia: number; mes: number; anio: number | null } | null {
  const m = texto.trim().match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?$/);
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null;
  const anio = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : null;
  return { dia, mes, anio };
}

/**
 * Las órdenes del taller que coinciden con lo buscado (barra de las listas, 10/11: antes solo se buscaba en "Entregadas"):
 * por cliente o vehículo (sin tildes) o por placa (desde 3 caracteres, como en Saldos: con menos, casi todas coincidirían).
 */
export function filtrarOrdenes<T extends { placa: string; cliente: string; vehiculo: string }>(ordenes: readonly T[], busqueda: Busqueda | null): T[] {
  if (!busqueda) return [...ordenes];
  const texto = sinTildes(busqueda.texto);
  return ordenes.filter(
    (o) => sinTildes(o.cliente).includes(texto) || sinTildes(o.vehiculo).includes(texto) || (!!busqueda.placa && busqueda.placa.length >= 3 && o.placa.includes(busqueda.placa)),
  );
}

/**
 * Los servicios de una orden en una lista, cortos: el primero y cuántos más hay ("Pulido y nano cerámico + 2 más";
 * recorrido visual del 20/11: con varios, la línea se hacía larga). La lista completa está en la ficha.
 */
export function resumenServicios(servicios: readonly string[]): string {
  if (servicios.length <= 1) return servicios[0] ?? "";
  return `${servicios[0]} + ${servicios.length - 1} más`;
}


// Pedido 66 (etapas/P66-editar-servicios-del-trabajo.md): corregir los servicios, los precios y el descuento del trabajo.

/** Sus servicios se corrigen mientras no se entregó ni se canceló: reservada o con la orden abierta. */
export const serviciosEditables = (estado: EstadoTrabajo) => (ESTADOS_RESERVA_ACTIVA as readonly EstadoTrabajo[]).includes(estado);

/**
 * Lo que vio quien edita: si al guardar los servicios o el descuento ya no son estos, alguien los cambió recién y no se
 * pisa su cambio.
 */
export const firmaServicios = (lineas: readonly { varianteId: number; precio: string }[], descuento: string) =>
  `${lineas.map((l) => `${l.varianteId}:${l.precio}`).join("|")}#${descuento}`;

type LineaTrabajo = { varianteId: number; descripcion: string; precio: string; esAdicional: boolean };

/**
 * Las líneas nuevas del trabajo y qué cambió. Un servicio que sigue (la misma variante, en el orden en que aparece)
 * conserva su descripción y si era adicional (D-4); uno nuevo o cambiado toma la descripción vigente (`vigentes`, de los
 * activos) y es adicional si la orden ya se recibió, como «Agregar servicio». `faltan`: los índices de los nuevos que ya
 * no se ofrecen. `cambios`: para la historia, sin precios (RN-12); vacío si nada cambió.
 */
export function lineasEditadas(
  antes: readonly LineaTrabajo[],
  nuevas: readonly { varianteId: number; precio: string }[],
  vigentes: ReadonlyMap<number, string>,
  recibida: boolean,
  descuento: { antes: string; despues: string },
): { lineas: LineaTrabajo[]; faltan: number[]; cambios: string[] } {
  const usadas = new Set<number>();
  const faltan: number[] = [];
  const agregadas: string[] = [];
  const otroPrecio: string[] = [];
  const lineas = nuevas.map((n, i) => {
    const j = antes.findIndex((a, k) => !usadas.has(k) && a.varianteId === n.varianteId);
    if (j >= 0) {
      usadas.add(j);
      if (antes[j].precio !== n.precio) otroPrecio.push(antes[j].descripcion);
      return { ...antes[j], precio: n.precio };
    }
    const descripcion = vigentes.get(n.varianteId);
    if (descripcion === undefined) faltan.push(i);
    else agregadas.push(descripcion);
    return { varianteId: n.varianteId, descripcion: descripcion ?? "", precio: n.precio, esAdicional: recibida };
  });
  const quitadas = antes.filter((_, k) => !usadas.has(k)).map((a) => a.descripcion);
  const cambios = [
    ...quitadas.map((d) => `se quitó ${d}`),
    ...agregadas.map((d) => `se agregó ${d}`),
    ...otroPrecio.map((d) => `cambió el precio de ${d}`),
    ...(descuento.antes !== descuento.despues ? ["cambió el descuento"] : []),
  ];
  // Los mismos servicios en otro orden también es un cambio
  if (cambios.length === 0 && lineas.some((l, i) => l.varianteId !== antes[i]?.varianteId)) cambios.push("cambió el orden de los servicios");
  return { lineas, faltan, cambios };
}

/** La nota de la historia: «Se corrigieron los servicios: se quitó…; se agregó…». */
export const notaServicios = (cambios: readonly string[]) => `Se corrigieron los servicios: ${cambios.join("; ")}.`;
