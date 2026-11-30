import type { Metadata, Route } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "cn";
import { CalendarIcon, ChevronDownIcon, ChevronRightIcon, TriangleAlertIcon } from "lucide-react";
import { AvisarPorWhatsApp } from "@/componentes/panel/avisar-whatsapp";
import { Cargando } from "@/componentes/panel/cargando";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { Paginacion } from "@/componentes/panel/paginacion";
import { conPagina, leerPagina } from "@/lib/paginacion";
import { EstadoVacio } from "@/componentes/panel/estado-vacio";
import { BarraLista } from "@/componentes/panel/barra-lista";
import { Filtros } from "@/componentes/panel/filtros";
import { buttonVariants } from "@/componentes/ui/button";
import { diaYHora, fechaConMes, fechaEnBolivia } from "@/lib/fechas";
import { puedeVerModulo } from "@/lib/permisos";
import { exigirModulo } from "@/lib/sesion";
import { enlaceWhatsApp } from "@/lib/whatsapp";
import { rutaVehiculo, vehiculoEnLista } from "@/modulos/clientes/reglas";
import { obtenerDatosPublicos, obtenerPlantillas } from "@/modulos/configuracion/consultas";
import { avisarMantenimiento } from "@/modulos/mantenimientos/acciones";
import { NoLeInteresa } from "@/modulos/mantenimientos/componentes/no-le-interesa";
import {
  contarPorVista,
  mantenimientosCerrados,
  mantenimientosMasAdelante,
  mantenimientosPorAvisar,
  type MantenimientoCerrado,
  type MantenimientoPorAvisar,
} from "@/modulos/mantenimientos/consultas";
import {
  agruparPorMes,
  DIAS_PROXIMOS,
  textoCadaMeses,
  NOMBRE_ESTADO_RECORDATORIO,
  seccionMantenimiento,
  textoVencimiento,
} from "@/modulos/mantenimientos/reglas";
import { enlaceTrabajo } from "@/modulos/ordenes/reglas";
import { mensajeMantenimiento } from "@/modulos/ordenes/mensajes";
import { Insignia } from "@/componentes/panel/insignia";
import { DatosDeFila, ListaEnTarjeta } from "@/componentes/panel/fila-lista";
import { PaginaPanel } from "@/componentes/panel/pagina-panel";
import { TablaAcciones, type ColumnaAcciones } from "@/componentes/panel/tabla-acciones";
import { CeldaDoble } from "@/componentes/panel/tabla-lista";
import { CeldaConFoto, Miniatura } from "@/componentes/panel/miniatura";
import { conDesde } from "@/lib/volver";

export const metadata: Metadata = { title: "Mantenimientos" };

// HU-38: a quién le toca volver (RF-50, RN-08). El dueño o el encargado con "Mantenimientos". Los vencidos y los que
// vencen en los próximos 15 días, por fecha. Desde cada uno: avisar por WhatsApp (queda registrado), agendar (una
// reserva directa del cliente y su vehículo: lleva precios, así que solo para quien ve agenda y pagos) o cerrarlo.
// Pulido 12.2: las filas como en Saldos pendientes (acciones con borde, a la derecha en la computadora), "Sin avisar"
// en una insignia como en Órdenes y "No le interesa" sin fondo, con su modal.
// Pedido 20: todos los mantenimientos en tres pestañas (`?vista=`): "Por avisar" (lo de hoy, la tarea de la pantalla),
// "Más adelante" (los abiertos que vencen después, por mes, para planificar) y "Cerrados" (agendados y "No le
// interesa", el más reciente primero, sin acciones). Los de un cliente o vehículo desactivado, en ninguna.
export default function PaginaMantenimientos({ searchParams }: PageProps<"/panel/mantenimientos">) {
  return (
    <PaginaPanel tipo="lista">
      <Suspense fallback={<Cargando />}>
        <Listas searchParams={searchParams} />
      </Suspense>
    </PaginaPanel>
  );
}

/** Qué se ve en la línea de tiempo (30/11): por defecto, a quién falta avisar (la tarea del día). */
const MOSTRAR = { "sin-avisar": "Sin avisar", avisados: "Avisados", todos: "Todos" } as const;
type Mostrar = keyof typeof MOSTRAR;
const RUTA = "/panel/mantenimientos";
const enlace = (mostrar: Mostrar) => (mostrar === "sin-avisar" ? RUTA : `${RUTA}?mostrar=${mostrar}`);
const HISTORIAL = `${RUTA}?vista=cerrados`;
/** Su reserva u orden, si quien mira puede abrirla, y que vuelva al historial (pedido 43). */
function trabajoCerrado(m: MantenimientoCerrado, ve: { ordenes: boolean; agenda: boolean }) {
  const t = m.trabajo && enlaceTrabajo(m.trabajo.id, m.trabajo.estado, ve);
  return t ? { ...t, href: conDesde(t.href, HISTORIAL) } : null;
}
const cantidad = (n: number) => (n === 1 ? "1 mantenimiento" : `${n} mantenimientos`);

async function Listas({ searchParams }: Pick<PageProps<"/panel/mantenimientos">, "searchParams">) {
  const usuario = await exigirModulo("mantenimientos");
  const parametros = await searchParams;
  const hoy = fechaEnBolivia();
  // El historial (los cerrados), aparte: es consulta, no trabajo (30/11, antes la pestaña "Cerrados")
  if (parametros.vista === "cerrados") {
    return (
      <>
        <EncabezadoPagina titulo="Historial de mantenimientos" volver={{ href: RUTA, texto: "Mantenimientos" }} />
        {await cerrados(hoy, { ordenes: puedeVerModulo(usuario, "ordenes"), agenda: puedeVerModulo(usuario, "agenda") }, leerPagina(parametros.pagina), (p) => conPagina(RUTA, parametros, p))}
      </>
    );
  }
  const mostrar = (Object.keys(MOSTRAR) as Mostrar[]).find((m) => m === parametros.mostrar) ?? "sin-avisar";
  return (
    <>
      <EncabezadoPagina titulo="Mantenimientos" />
      {await lineaDeTiempo(mostrar, hoy, puedeVerModulo(usuario, "agenda") && puedeVerModulo(usuario, "pagos"), puedeVerModulo(usuario, "clientes"))}
    </>
  );
}

/**
 * Una sola línea de tiempo (30/11, a pedido del desarrollador: tres pestañas partían lo mismo y la frontera de los 15
 * días no se entendía), de lo más urgente a lo más lejano, con la forma de la Agenda del celular (el día a la izquierda):
 * "Atrasados" (en rojo) y "Próximos 15 días", con "Avisar"; después cada mes, plegado con su cantidad, solo con
 * "Reservar" (antes de los 15 días no se avisa: el mensaje dice que ya le toca). Arriba, sin avisar, avisados o todos;
 * al final, el historial.
 */
async function lineaDeTiempo(mostrar: Mostrar, hoy: string, puedeAgendar: boolean, verClientes: boolean) {
  const [porAvisar, masAdelante, cuentas, negocio, plantillas] = await Promise.all([
    mantenimientosPorAvisar(hoy),
    mantenimientosMasAdelante(hoy),
    contarPorVista(hoy),
    obtenerDatosPublicos(),
    obtenerPlantillas(),
  ]);
  const todos = [...porAvisar, ...masAdelante];
  const cuenta = { "sin-avisar": todos.filter((m) => !m.avisadoAt).length, avisados: todos.filter((m) => m.avisadoAt).length, todos: todos.length };
  const visibles = todos.filter((m) => (mostrar === "todos" ? true : mostrar === "avisados" ? !!m.avisadoAt : !m.avisadoAt));
  const mensaje = { plantilla: plantillas.mantenimiento, negocio: negocio.nombre };
  // La fila abre la ficha del vehículo, donde están sus mantenimientos y su historia (30/11; antes, la del cliente)
  const aVehiculo = (m: MantenimientoPorAvisar) =>
    verClientes ? { href: conDesde(rutaVehiculo(m.clienteId, m.vehiculoId), enlace(mostrar)), etiqueta: etiquetaAbierto(m, hoy) } : {};
  const fila = (m: MantenimientoPorAvisar) => (
    <FilaLinea key={m.id} m={m} hoy={hoy} mensaje={mensaje} puedeAgendar={puedeAgendar} conAviso={seccionMantenimiento(m.fechaProgramada, hoy) !== null} {...aVehiculo(m)} />
  );
  const atrasados = visibles.filter((m) => m.fechaProgramada < hoy);
  const proximos = visibles.filter((m) => seccionMantenimiento(m.fechaProgramada, hoy) === "proximo");
  const despues = agruparPorMes(
    visibles.filter((m) => seccionMantenimiento(m.fechaProgramada, hoy) === null),
    (m) => m.fechaProgramada,
  );
  const vacio = visibles.length === 0;
  return (
    <>
      {/* En la barra de las listas: en el celular, deslizable (en 360 px no entraban) */}
      <BarraLista filtros={<Filtros etiqueta="Mostrar" filtros={(Object.keys(MOSTRAR) as Mostrar[]).map((m) => ({ href: enlace(m) as Route, texto: MOSTRAR[m], cuenta: cuenta[m], activo: m === mostrar }))} />} />
      {vacio && (
        <EstadoVacio>{mostrar === "sin-avisar" ? "Nadie para avisar: todos los mantenimientos abiertos ya se avisaron." : mostrar === "avisados" ? "Todavía no se avisó ninguno." : "No hay mantenimientos abiertos."}</EstadoVacio>
      )}
      {atrasados.length > 0 && (
        <Tramo titulo="Atrasados" cantidad={atrasados.length} rojo>
          {atrasados.map(fila)}
        </Tramo>
      )}
      {proximos.length > 0 && (
        <Tramo titulo={`Próximos ${DIAS_PROXIMOS} días`} cantidad={proximos.length}>
          {proximos.map(fila)}
        </Tramo>
      )}
      {despues.map((g) => (
        <Tramo key={g.mes} titulo={g.titulo} cantidad={g.elementos.length} plegado>
          {g.elementos.map(fila)}
        </Tramo>
      ))}
      {cuentas.cerrados > 0 && (
        <Link href={HISTORIAL} className="tt-tarjeta-panel flex min-h-11 items-center justify-between gap-3 px-4 py-3 font-medium hover:bg-superficie/60">
          <span>
            Ver historial <span className="font-normal text-tinta-suave">({cuentas.cerrados === 1 ? "1 cerrado" : `${cuentas.cerrados} cerrados`})</span>
          </span>
          <ChevronRightIcon className="size-4 text-tinta-suave" aria-hidden />
        </Link>
      )}
    </>
  );
}

/** Un tramo de la línea de tiempo, en su tarjeta: los meses lejanos, plegados (se ve el ritmo: "Enero 2027 (8)"). */
function Tramo({ titulo, cantidad: n, rojo = false, plegado = false, children }: { titulo: string; cantidad: number; rojo?: boolean; plegado?: boolean; children: React.ReactNode }) {
  const cabecera = (
    <>
      <span className={cn("tt-titulo-sub", rojo && "text-peligro")}>
        {rojo && <TriangleAlertIcon className="mr-1.5 inline size-4 -translate-y-px" aria-hidden />}
        {titulo} <span className="font-normal tabular-nums text-tinta-suave">({n})</span>
      </span>
    </>
  );
  const lista = (
    <ul aria-label={`${titulo}, ${cantidad(n)}`} className="flex flex-col divide-y divide-border border-t border-border">
      {children}
    </ul>
  );
  if (plegado) {
    return (
      <details className="group tt-tarjeta-panel overflow-hidden">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 hover:bg-superficie/60 [&::-webkit-details-marker]:hidden">
          {cabecera}
          <ChevronDownIcon className="size-4 text-tinta-suave group-open:rotate-180" aria-hidden />
        </summary>
        {lista}
      </details>
    );
  }
  return (
    <section aria-label={`${titulo}, ${cantidad(n)}`} className="tt-tarjeta-panel overflow-hidden">
      <div className="flex min-h-12 items-center px-4 py-3">{cabecera}</div>
      {lista}
    </section>
  );
}

/** El día, a la izquierda, como en la Agenda: el número grande y el mes debajo (en rojo si ya venció). */
function Dia({ fecha, hoy }: { fecha: string; hoy: string }) {
  const mes = new Date(`${fecha}T12:00:00Z`).toLocaleDateString("es-BO", { month: "short", timeZone: "UTC" }).replace(".", "");
  const otroAnio = fecha.slice(0, 4) !== hoy.slice(0, 4);
  return (
    <span aria-hidden className={cn("flex w-11 shrink-0 flex-col items-center leading-tight", fecha < hoy && "text-peligro")}>
      <span className="text-xl font-bold tabular-nums">{Number(fecha.slice(8, 10))}</span>
      <span className="text-[0.6875rem] font-semibold tracking-wide uppercase">{mes}</span>
      {otroAnio && <span className="text-[0.6875rem] tabular-nums text-tinta-suave">{fecha.slice(0, 4)}</span>}
    </span>
  );
}

/**
 * Una fila de la línea de tiempo: el día, la foto, de quién y qué, cuándo (en rojo si ya venció) y si ya se le avisó; las
 * acciones a la derecha en la computadora y debajo en el celular. Toda la fila abre la ficha del vehículo.
 */
function FilaLinea(props: { m: MantenimientoPorAvisar; hoy: string; mensaje: { plantilla: string; negocio: string }; puedeAgendar: boolean; conAviso: boolean; href?: string; etiqueta?: string }) {
  const { m, hoy, mensaje, puedeAgendar, conAviso, href, etiqueta } = props;
  const texto = textoVencimiento(m.fechaProgramada, hoy);
  return (
    <li className="flex flex-col gap-3 px-4 py-3 @3xl:flex-row @3xl:items-center @3xl:gap-6">
      <DatosDeFila href={href} etiqueta={etiqueta}>
        <span className="flex items-center gap-3">
          <Dia fecha={m.fechaProgramada} hoy={hoy} />
          <Miniatura url={m.miniatura} className="w-12" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold">{m.cliente}</span>
            <span className="truncate text-sm text-tinta-suave">{vehiculoEnLista({ marca: m.marca, modelo: m.modelo, placa: m.placa })}</span>
            <span className="text-sm">
              {m.servicio} <span className="text-tinta-suave">· {textoCadaMeses(m.intervaloMeses)}</span>
            </span>
            <span className="text-sm">
              <span className={cn(m.fechaProgramada < hoy ? "font-semibold text-peligro" : "text-tinta-suave")}>{texto.charAt(0).toUpperCase() + texto.slice(1)}</span>
              {m.avisadoAt && (
                <>
                  <span className="text-tinta-suave"> · </span>
                  <Avisado m={m} />
                </>
              )}
            </span>
          </span>
        </span>
      </DatosDeFila>
      <Acciones m={m} mensaje={mensaje} puedeAgendar={puedeAgendar} conAviso={conAviso} />
    </li>
  );
}

/** Agendados (con su reserva) y "No le interesa" (con su nota): para consultar, sin acciones. */
/** "Cerrados", de a páginas (17/11). Cada fila vuelve a esta misma página (pedido 43). */
async function cerrados(hoy: string, ve: { ordenes: boolean; agenda: boolean }, pedida: number, enlacePagina: (p: number) => string) {
  const { cerrados: lista, total, pagina, paginas } = await mantenimientosCerrados(pedida);
  if (lista.length === 0) return <EstadoVacio>Todavía no hay mantenimientos reservados ni cerrados.</EstadoVacio>;
  return (
    <>
      {/* En la computadora, una tabla: toda la fila abre su reserva u orden, como Órdenes */}
      <TablaAcciones
        etiqueta="Cerrados"
        columnas={COLUMNAS_CERRADOS}
        filas={lista.map((m) => {
          const trabajo = trabajoCerrado(m, ve);
          return {
            clave: m.id,
            href: trabajo?.href,
            etiqueta: etiquetaCerrado(m, trabajo),
            celdas: [
              <CeldaConFoto key="c" miniatura={m.miniatura}>
              <CeldaDoble principal={m.cliente} secundario={vehiculoEnLista({ marca: m.marca, modelo: m.modelo, placa: m.placa })} peso="fuerte" />
            </CeldaConFoto>,
              <span key="m">{m.servicio}</span>,
              <span key="p">{fechaConMes(m.fechaProgramada, hoy)}</span>,
              <span key="e" className="flex flex-col items-start gap-1">
                <Insignia>{NOMBRE_ESTADO_RECORDATORIO[m.estado]}</Insignia>
                {m.nota && <span className="text-xs text-tinta-suave">Nota: {m.nota}</span>}
              </span>,
            ],
          };
        })}
      />
      <div className="@4xl:hidden">
        <ListaEnTarjeta etiqueta="Cerrados">
          {lista.map((m) => (
            <FilaCerrada key={m.id} m={m} hoy={hoy} ve={ve} />
          ))}
        </ListaEnTarjeta>
      </div>
      <Paginacion pagina={pagina} paginas={paginas} total={total} nombre={["mantenimiento", "mantenimientos"]} enlace={enlacePagina} />
    </>
  );
}

const COLUMNAS_CERRADOS: ColumnaAcciones[] = [
  { titulo: "Cliente y vehículo", ancho: "minmax(0,1.2fr)" },
  { titulo: "Mantenimiento", ancho: "minmax(0,1.2fr)" },
  { titulo: "Programado", ancho: "7rem" },
  { titulo: "Estado", ancho: "minmax(0,1fr)" },
];

/** "Avisado el 05/11, 10:30 por Ana", si ya se le avisó. */
function textoAvisado(m: MantenimientoPorAvisar): string | null {
  return m.avisadoAt ? `Avisado el ${diaYHora(m.avisadoAt)}${m.avisadoPor ? ` por ${m.avisadoPor}` : ""}` : null;
}

/**
 * En la fila, solo el día (C7, 18/11: la hora y quién, en una frase entera, alargaban cada fila a cinco renglones); lo
 * demás, al pasar el puntero y para el lector de pantalla.
 */
function Avisado({ m }: { m: MantenimientoPorAvisar }) {
  const completo = textoAvisado(m);
  if (!completo || !m.avisadoAt) return null;
  // "3 jun.", como en todo el panel (30/11; antes "03/06")
  const dia = fechaConMes(fechaEnBolivia(m.avisadoAt), fechaEnBolivia());
  return (
    <span className="text-sm text-tinta-suave" title={completo}>
      <span aria-hidden>Avisado el {dia}</span>
      <span className="sr-only">{completo}</span>
    </span>
  );
}

/** Avisar por WhatsApp, reservar y "No le interesa": en la tabla, en una fila; en la tarjeta, "No le interesa" debajo. */
function Acciones({ m, mensaje, puedeAgendar, conAviso, enTabla = false }: { m: MantenimientoPorAvisar; mensaje: { plantilla: string; negocio: string }; puedeAgendar: boolean; conAviso: boolean; enTabla?: boolean }) {
  const vehiculo = { marca: m.marca, modelo: m.modelo, placa: m.placa };
  const agendar = new URLSearchParams({ cliente: String(m.clienteId), vehiculo: String(m.vehiculoId), recordatorio: String(m.id) });
  const botones = (
    <>
      {conAviso && (
        <AvisarPorWhatsApp
          enlace={enlaceWhatsApp(m.telefono, mensajeMantenimiento({ ...mensaje, cliente: m.cliente, vehiculo, servicio: m.servicio }))}
          avisado={textoAvisado(m)}
          conDetalle={false}
          enLista
          registrarAction={avisarMantenimiento.bind(null, { id: m.id })}
        />
      )}
      {puedeAgendar && (
        <Link href={conDesde(`/panel/agenda/nueva?${agendar.toString()}`, RUTA)} className={cn(buttonVariants({ variant: "outline" }))}>
          <CalendarIcon />
          Reservar
        </Link>
      )}
    </>
  );
  // Las dos que se usan, a la vista, y "No le interesa", que se usa poco, en el "⋯" (C7, 18/11): en la tabla, en su
  // columna; en la tarjeta, las tres en un renglón
  const mas = <NoLeInteresa id={m.id} de={`${m.cliente}, ${m.placa}`} />;
  if (enTabla) {
    return (
      <>
        {botones}
        {mas}
      </>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {botones}
      {mas}
    </div>
  );
}

function FilaCerrada({ m, hoy, ve }: { m: MantenimientoCerrado; hoy: string; ve: { ordenes: boolean; agenda: boolean } }) {
  // Agendado: a su reserva, o a su orden si ya se recibió; hecho: a la orden que lo hizo (si quien mira puede abrirla)
  const trabajo = trabajoCerrado(m, ve);
  return (
    <li className="p-4">
      {/* Toda la fila abre su reserva u orden, como en Saldos (pulido final, 10/11: era un "Ver la orden" suelto debajo) */}
      <DatosDeFila href={trabajo?.href} etiqueta={etiquetaCerrado(m, trabajo)}>
        <div className="flex items-start justify-between gap-4">
          <Miniatura url={m.miniatura} className="w-12" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-semibold">{m.cliente}</span>
              <Insignia>{NOMBRE_ESTADO_RECORDATORIO[m.estado]}</Insignia>
            </span>
            <span className="text-sm text-tinta-suave">{vehiculoEnLista({ marca: m.marca, modelo: m.modelo, placa: m.placa })}</span>
            {/* El servicio solo y la fecha "17 nov." (30/11; antes "Mantenimiento de …" y "17/11 programado") */}
            <span className="text-sm">{m.servicio}</span>
            {m.nota && <span className="text-sm text-tinta-suave">Nota: {m.nota}</span>}
          </div>
          <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{fechaConMes(m.fechaProgramada, hoy)}</span>
          {trabajo && <ChevronRightIcon className="size-5 shrink-0 self-center text-tinta-suave" aria-hidden />}
        </div>
      </DatosDeFila>
    </li>
  );
}

/**
 * El nombre del enlace de un mantenimiento abierto (a la ficha del cliente), el mismo en la tabla y en la tarjeta: de
 * quién, cuándo vence y si falta avisar, así el lector de pantalla oye lo que decide la fila sin leerla entera.
 */
function etiquetaAbierto(m: MantenimientoPorAvisar, hoy: string): string {
  const aviso = m.avisadoAt ? ", avisado" : ", sin avisar";
  return `Ver el vehículo: ${m.placa}, ${m.cliente}, ${m.servicio}, ${textoVencimiento(m.fechaProgramada, hoy)}${aviso}`;
}

/** El de uno cerrado (a su reserva u orden): de quién, el servicio y cómo se cerró. */
function etiquetaCerrado(m: MantenimientoCerrado, trabajo: { texto: string } | null): string | undefined {
  return trabajo ? `${trabajo.texto}: ${m.cliente}, ${m.placa}, ${m.servicio}, ${NOMBRE_ESTADO_RECORDATORIO[m.estado].toLowerCase()}` : undefined;
}
