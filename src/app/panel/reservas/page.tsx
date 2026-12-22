import type { Metadata, Route } from "next";
import { TextoAccion } from "@/componentes/panel/texto-accion";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "cn";
import { ArrowLeftIcon, CalendarClockIcon, ClipboardCheckIcon, PlusIcon, TriangleAlertIcon } from "lucide-react";
import { BarraLista, ResumenLista } from "@/componentes/panel/barra-lista";
import { Buscador } from "@/componentes/panel/buscador";
import { Cargando } from "@/componentes/panel/cargando";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { EstadoVacio } from "@/componentes/panel/estado-vacio";
import { Insignia } from "@/componentes/panel/insignia";
import { PaginaPanel } from "@/componentes/panel/pagina-panel";
import { CeldaDoble, TablaLista, type ColumnaTabla } from "@/componentes/panel/tabla-lista";
import { cantidad } from "@/lib/cantidad";
import { buttonVariants } from "@/componentes/ui/button";
import { fechaConMes, fechaEnBolivia } from "@/lib/fechas";
import { puede, puedeVerModulo } from "@/lib/permisos";
import { exigirModulo } from "@/lib/sesion";
import { CalendarioMes, FranjaCalendario, leerDia, leerMes, ListaDelDia, tituloDelDia } from "@/componentes/panel/calendario-mes";
import { DatosDeFila, FilaLista } from "@/componentes/panel/fila-lista";
import { hastaProximos } from "@/modulos/mantenimientos/reglas";
import { CeldaConFoto, Miniatura } from "@/componentes/panel/miniatura";
import { textoIngresoAtrasado } from "@/modulos/inicio/reglas";
import { buscarReservas, datosAgenda, type ReservaTablero } from "@/modulos/agenda/consultas/tablero";
import { diaDeLaSemana, fechaCorta, NOMBRE_ESTADO_TRABAJO, textoServicio, TONO_ESTADO_TRABAJO } from "@/modulos/agenda/reglas";
import { conFotos, cotizacionesPorReservar, type FilaCotizacion } from "@/modulos/cotizaciones/consultas/lista";
import { bs, diasDesde, textoDias } from "@/modulos/cotizaciones/reglas";
import { puedeRecibirse, rutaTrabajo } from "@/modulos/ordenes/reglas";
import { aqui, conDesde } from "@/lib/volver";

export const metadata: Metadata = { title: "Reservas" };

// HU-29: las reservas (RF-38), el calendario de citas: las reservas por recibir (pedido 55; lo que está en el taller, en
// Taller). Dueño o encargado con "Agenda" (en el menú, "Reservas" desde el 30/11). 30/11: en un calendario como
// Mantenimientos (`?mes=`, `?dia=` y `?ver=` en la dirección), con "No llegaron" y "Por reservar" en franjas arriba y un
// buscador de reservas de cualquier mes (`?q=`); antes, la semana en columnas y una lista por semanas en el celular.
export default function PaginaAgenda({ searchParams }: PageProps<"/panel/reservas">) {
  return (
    <PaginaPanel tipo="lista">
      <EncabezadoPagina
        titulo="Reservas"
        accion={
          // Enlace con forma de botón: lleva a otra pantalla
          <Link href="/panel/reservas/nueva" className={cn(buttonVariants())}>
            <PlusIcon />
            <TextoAccion corto="Nueva">Nueva reserva</TextoAccion>
          </Link>
        }
      />
      <Suspense fallback={<Cargando />}>
        <Tablero searchParams={searchParams} />
      </Suspense>
    </PaginaPanel>
  );
}

const RUTA = "/panel/reservas";
/** Cuántas de "Por reservar" se ven antes de "Ver las N". */
const PRIMERAS = 10;
type Ver = "no-llegaron" | "por-reservar" | null;
const enlace = (mes: string, dia?: string | null, ver?: Ver) => {
  const q = new URLSearchParams({ mes });
  if (dia) q.set("dia", dia);
  if (ver) q.set("ver", ver);
  return `${RUTA}?${q.toString()}` as Route;
};

async function Tablero({ searchParams }: Pick<PageProps<"/panel/reservas">, "searchParams">) {
  const usuario = await exigirModulo("agenda");
  const conOrdenes = puedeVerModulo(usuario, "ordenes");
  const parametros = await searchParams;
  const q = typeof parametros.q === "string" ? parametros.q.trim() : "";
  // Pedido 43: lo que se abre desde aquí vuelve a este mes y este día (o a esta búsqueda)
  const desdeAqui = aqui(RUTA, parametros);
  const hoy = fechaEnBolivia();
  const conMontos = puedeVerModulo(usuario, "pagos") || puedeVerModulo(usuario, "cotizaciones");
  const ver: Ver = parametros.ver === "no-llegaron" || parametros.ver === "por-reservar" ? parametros.ver : null;
  return (
    <>
      {/* Fuera de lo que se recarga: al buscar, el campo no se vuelve a montar y no pierde el foco (como en Órdenes) */}
      <BarraLista buscador={<Buscador etiqueta="Buscar reservas por placa, cliente o teléfono" ejemplo="Cliente o placa" />} />
      <Suspense fallback={<Cargando />}>
        {q ? (
          <Resultados q={q} hoy={hoy} conOrdenes={conOrdenes} desde={desdeAqui} />
        ) : (
          <Calendario
            mes={leerMes(parametros.mes, hoy)}
            dia={leerDia(parametros.dia)}
            ver={ver}
            todas={parametros.todas === "1"}
            hoy={hoy}
            conOrdenes={conOrdenes}
            conMontos={conMontos}
            recibe={puede(usuario, "recibir_vehiculo")}
            desde={desdeAqui}
          />
        )}
      </Suspense>
    </>
  );
}

/**
 * Las reservas en un calendario (30/11, como Mantenimientos: la semana en columnas y la lista por semanas no se
 * entendían). Arriba, lo que pide atención en franjas: las que no llegaron (en rojo) y las cotizaciones aceptadas que
 * esperan fecha (en ámbar). El mes con los días que llega algo (y los ocupados por una reserva de varios días, más
 * suaves) y, al costado o debajo, lo del día tocado con "Reservar este día". Lo que está en el taller, en Taller.
 */
async function Calendario(props: { mes: string; dia: string | null; ver: Ver; todas: boolean; hoy: string; conOrdenes: boolean; conMontos: boolean; recibe: boolean; desde: string }) {
  const { mes, ver, todas, hoy, conOrdenes, conMontos, recibe, desde } = props;
  const primero = `${mes}-01`;
  const [a, m] = mes.split("-").map(Number);
  const ultimo = `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
  // Con la foto de cada una (04/12): la del vehículo o, de alguien sin registrar, la de la cotización
  // Sin un día tocado, la lista muestra las próximas (14/12, como antes del calendario): hoy y los 15 días siguientes,
  // aunque pasen al mes que viene. Los mismos 15 días de Mantenimientos
  const conProximas = !ver && !props.dia;
  const hasta = hastaProximos(hoy);
  const [datos, porReservar, proximas] = await Promise.all([
    datosAgenda(primero, ultimo),
    cotizacionesPorReservar().then(conFotos),
    conProximas ? datosAgenda(hoy, hasta).then((d) => d.reservas.filter((r) => r.inicio >= hoy && r.inicio <= hasta)) : [],
  ]);
  const noLlegaron = datos.reservas.filter((r) => r.inicio < hoy);
  const llegan = (d: string) => datos.reservas.filter((r) => r.inicio === d);
  const siguen = (d: string) => datos.reservas.filter((r) => r.inicio < d && d <= r.fin && r.inicio >= hoy);
  const cerrado = (d: string) => datos.diasCerrados.includes(diaDeLaSemana(d));
  // El día marcado: el de la dirección; si no, hoy (en el mes de hoy) o el primero del mes con algo
  const conAlgo = [...new Set(datos.reservas.map((r) => r.inicio))].filter((d) => d.startsWith(mes)).sort();
  const dia = props.dia?.startsWith(mes) ? props.dia : mes === hoy.slice(0, 7) ? hoy : (conAlgo[0] ?? primero);
  const aquiDia = conProximas ? enlace(mes) : enlace(mes, dia, ver);
  const fila = (r: ReservaTablero, conFecha: boolean, delDia = dia) => (
    <FilaReserva key={r.id} r={r} hoy={hoy} conFecha={conFecha} conOrdenes={conOrdenes} recibe={recibe} desde={desde} sigue={!conFecha && r.inicio < delDia} />
  );
  // Reservar un día: desde hoy, y si el taller abre
  const reservarDia = (d: string) =>
    d >= hoy &&
    !cerrado(d) && (
      <Link href={conDesde(`/panel/reservas/nueva?fecha=${d}`, aquiDia)} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
        <PlusIcon />
        Reservar este día
      </Link>
    );
  const ahora = new Date();
  const filaPorReservar = (c: FilaCotizacion) => ({
    href: conDesde(`/panel/reservas/nueva?cotizacion=${c.cotizacionId}`, aquiDia),
    // La de un interesado (P31b), sin placa todavía: su nombre
    titulo: c.placa ?? c.cliente,
    tituloGrande: true,
    accion: "Reservar",
    miniatura: c.miniatura ?? null,
    detalles: [c.interesado ? `${c.cliente}, sin registrar` : c.cliente, c.servicios, ...(conMontos ? [bs(c.total)] : []), `Aceptada ${textoDias(diasDesde(c.ultimoMovimientoAt, ahora))}`].filter(Boolean),
  });

  let lista: React.ReactNode;
  if (ver === "no-llegaron") {
    lista = (
      <ListaDelDia titulo={`No llegaron (${noLlegaron.length})`} rojo vacio="Todas las reservas llegaron en su día.">
        {noLlegaron.map((r) => fila(r, true))}
      </ListaDelDia>
    );
  } else if (ver === "por-reservar") {
    // La misma tarjeta que "No llegaron", con el título adentro (14/12: iba afuera, en ámbar). Las que esperan hace más
    // tiempo, primero; con muchas, las primeras y "Ver las N" al pie (30/11: la lista no tenía fin)
    const vistas = todas ? porReservar : porReservar.slice(0, PRIMERAS);
    lista = (
      <ListaDelDia
        titulo={`Por reservar (${porReservar.length})`}
        aviso
        vacio="Ninguna cotización aceptada espera fecha."
        pie={
          !todas &&
          porReservar.length > PRIMERAS && (
            <Link href={`${enlace(mes, dia, "por-reservar")}&todas=1` as Route} scroll={false} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
              Ver las {porReservar.length}
            </Link>
          )
        }
      >
        {vistas.map((c) => (
          <li key={c.cotizacionId}>
            <FilaLista {...filaPorReservar(c)} />
          </li>
        ))}
      </ListaDelDia>
    );
  } else if (conProximas) {
    // Una tarjeta por día, la misma que al tocar un día (14/12): hoy siempre, y después solo los días con algo. Una reserva
    // de varios días, solo el día que llega (dice hasta cuándo)
    const dias = [...new Set([hoy, ...proximas.map((r) => r.inicio)])].sort();
    lista = (
      <div className="flex flex-col gap-4">
        {dias.map((d) => (
          <ListaDelDia key={d} titulo={tituloDelDia(d, hoy)} accion={reservarDia(d)} vacio={cerrado(d) ? "El taller no abre hoy." : "Ninguna reserva hoy."}>
            {proximas.filter((r) => r.inicio === d).map((r) => fila(r, false, d))}
          </ListaDelDia>
        ))}
        {dias.length === 1 && <p className="px-1 text-sm text-tinta-suave">Nada más en los próximos 15 días.</p>}
      </div>
    );
  } else {
    const delDia = [...llegan(dia), ...siguen(dia)];
    const reservar = reservarDia(dia);
    lista = (
      <ListaDelDia
        titulo={tituloDelDia(dia, hoy)}
        accion={
          <span className="flex flex-wrap items-center gap-2">
            {reservar}
            {/* De vuelta a las próximas (14/12) */}
            <Link href={enlace(mes)} scroll={false} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
              <ArrowLeftIcon />
              Ver las próximas
            </Link>
          </span>
        }
        vacio={cerrado(dia) ? "El taller no abre este día." : "Ninguna reserva este día."}>
        {delDia.map((r) => fila(r, false))}
      </ListaDelDia>
    );
  }
  return (
    <>
      {noLlegaron.length > 0 && (
        <FranjaCalendario href={enlace(mes, dia, ver === "no-llegaron" ? null : "no-llegaron")} abierta={ver === "no-llegaron"} tono="peligro" icono={<TriangleAlertIcon className="size-4" aria-hidden />}>
          No llegaron: {cantidad(noLlegaron.length, "reserva", "reservas")}
        </FranjaCalendario>
      )}
      {porReservar.length > 0 && (
        <FranjaCalendario href={enlace(mes, dia, ver === "por-reservar" ? null : "por-reservar")} abierta={ver === "por-reservar"} tono="aviso" icono={<CalendarClockIcon className="size-4" aria-hidden />}>
          Por reservar: {cantidad(porReservar.length, "cotización", "cotizaciones")}
        </FranjaCalendario>
      )}
      <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_24rem] @4xl:gap-6">
        <CalendarioMes
          mes={mes}
          dia={ver || conProximas ? null : dia}
          hoy={hoy}
          cuantos={(d) => llegan(d).length}
          sigue={(d) => siguen(d).length > 0}
          cerrado={cerrado}
          enlace={(m2, d2) => enlace(m2, d2 ?? null)}
          nombre={(n) => cantidad(n, "reserva", "reservas")}
        />
        <div className="@4xl:sticky @4xl:top-4">{lista}</div>
      </div>
    </>
  );
}

/** Una reserva en la lista: (el día), la foto, la placa y el cliente, el servicio y cuánto dura; "Recibir" desde su día. */
function FilaReserva({ r, hoy, conFecha, conOrdenes, recibe, desde, sigue }: { r: ReservaTablero; hoy: string; conFecha: boolean; conOrdenes: boolean; recibe: boolean; desde: string; sigue: boolean }) {
  const dura = Math.round((Date.parse(r.fin) - Date.parse(r.inicio)) / 86_400_000) + 1;
  const atrasada = textoIngresoAtrasado(r.inicio, hoy);
  return (
    <li className="flex flex-col gap-3 px-4 py-3">
      <DatosDeFila href={conDesde(rutaTrabajo(r.id, r.estado, conOrdenes), desde)} etiqueta={`Ver la reserva: ${r.placa}, ${r.cliente}`}>
        <span className="flex items-center gap-3">
          {conFecha && (
            <span aria-hidden className={cn("flex w-10 shrink-0 flex-col items-center leading-tight", r.inicio < hoy && "text-peligro")}>
              <span className="text-lg font-bold tabular-nums">{Number(r.inicio.slice(8, 10))}</span>
              <span className="text-[0.6875rem] font-semibold tracking-wide uppercase">{new Date(`${r.inicio}T12:00:00Z`).toLocaleDateString("es-BO", { month: "short", timeZone: "UTC" }).replace(".", "")}</span>
            </span>
          )}
          <Miniatura url={r.miniatura ?? null} className="w-12" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="tt-placa">{r.placa}</span>
            <span className="truncate text-sm text-tinta-suave">{r.cliente}</span>
            {r.servicio && <span className="text-sm">{textoServicio(r)}</span>}
            <span className="text-sm">
              {atrasada ? (
                <span className="font-semibold text-peligro">{atrasada}</span>
              ) : sigue ? (
                <span className="text-tinta-suave">Sigue en el taller: llegó el {fechaConMes(r.inicio, hoy)}, hasta el {fechaConMes(r.fin, hoy)}</span>
              ) : dura > 1 ? (
                <span className="text-tinta-suave">
                  {dura} días, hasta el {fechaConMes(r.fin, hoy)}
                </span>
              ) : (
                <span className="text-tinta-suave">El mismo día</span>
              )}
            </span>
          </span>
        </span>
      </DatosDeFila>
      {recibe && !sigue && puedeRecibirse({ estado: r.estado, fechaInicio: r.inicio }, hoy) && (
        <Link href={conDesde(`/panel/ordenes/${r.id}/recibir`, desde)} className={cn(buttonVariants({ variant: "outline" }), "self-start")}>
          <ClipboardCheckIcon />
          Recibir vehículo
        </Link>
      )}
    </li>
  );
}

const COLUMNAS_RESULTADOS: ColumnaTabla[] = [
  { titulo: "Vehículo", ancho: "minmax(0,1fr)", movil: "titulo" },
  { titulo: "Fecha", ancho: "minmax(0,1.2fr)", movil: "detalle" },
  { titulo: "Servicio", ancho: "minmax(0,1.3fr)", movil: "detalle" },
  { titulo: "Estado", ancho: "7.5rem", movil: "estado" },
];

/** Las reservas que coinciden con la búsqueda, de cualquier semana: las que vienen primero y después las pasadas. */
async function Resultados({ q, hoy, conOrdenes, desde }: { q: string; hoy: string; conOrdenes: boolean; desde: string }) {
  const { reservas, hayMas } = await buscarReservas(q);
  if (reservas.length === 0) return <EstadoVacio>{`Ninguna reserva coincide con «${q}». Revisa la placa o el nombre.`}</EstadoVacio>;
  return (
    <>
      <ResumenLista>
        {cantidad(reservas.length, "reserva", "reservas")} con «{q}»{hayMas && ": se ven las primeras; escribe más para encontrar la que buscas"}
      </ResumenLista>
      <TablaLista
        etiqueta="Reservas encontradas"
        columnas={COLUMNAS_RESULTADOS}
        desde={desde}
        filas={reservas.map((r) => ({
          href: rutaTrabajo(r.id, r.estado, conOrdenes),
          celdas: [
            <CeldaConFoto key="v" miniatura={r.miniatura ?? null}>
              <CeldaDoble principal={r.placa} secundario={r.cliente} peso="placa" />
            </CeldaConFoto>,
            `${r.inicio === r.fin ? fechaCorta(r.inicio, hoy) : `${fechaCorta(r.inicio, hoy)} al ${fechaCorta(r.fin, hoy)}`}`,
            textoServicio(r),
            <Insignia key="e" tono={TONO_ESTADO_TRABAJO[r.estado]}>
              {NOMBRE_ESTADO_TRABAJO[r.estado]}
            </Insignia>,
          ],
        }))}
      />
    </>
  );
}
