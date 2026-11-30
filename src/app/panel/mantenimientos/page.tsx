import type { Metadata, Route } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "cn";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, TriangleAlertIcon } from "lucide-react";
import { AvisarPorWhatsApp } from "@/componentes/panel/avisar-whatsapp";
import { Cargando } from "@/componentes/panel/cargando";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { Paginacion } from "@/componentes/panel/paginacion";
import { conPagina, leerPagina } from "@/lib/paginacion";
import { EstadoVacio } from "@/componentes/panel/estado-vacio";
import { buttonVariants } from "@/componentes/ui/button";
import { diaYHora, fechaConMes, fechaEnBolivia, mesYAnio } from "@/lib/fechas";
import { DIA_CORTO, diaDeLaSemana } from "@/modulos/agenda/reglas";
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

const RUTA = "/panel/mantenimientos";
const HISTORIAL = `${RUTA}?vista=cerrados`;
/** Su reserva u orden, si quien mira puede abrirla, y que vuelva al historial (pedido 43). */
function trabajoCerrado(m: MantenimientoCerrado, ve: { ordenes: boolean; agenda: boolean }) {
  const t = m.trabajo && enlaceTrabajo(m.trabajo.id, m.trabajo.estado, ve);
  return t ? { ...t, href: conDesde(t.href, HISTORIAL) } : null;
}
const cantidad = (n: number) => (n === 1 ? "1 mantenimiento" : `${n} mantenimientos`);
/** Un mes de la dirección ("2026-12") o, si no sirve, el de hoy. */
const leerMes = (texto: unknown, hoy: string) => (typeof texto === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(texto) ? texto : hoy.slice(0, 7));
/** Un día de la dirección ("2026-12-03"), si es válido. */
const leerDia = (texto: unknown) => (typeof texto === "string" && /^\d{4}-\d{2}-\d{2}$/.test(texto) && !Number.isNaN(Date.parse(texto)) ? texto : null);
const enlaceMes = (mes: string, dia?: string | null, atrasados = false) => {
  const q = new URLSearchParams({ mes });
  if (dia) q.set("dia", dia);
  if (atrasados) q.set("ver", "atrasados");
  return `${RUTA}?${q.toString()}` as Route;
};
/** "2026-12" más o menos meses. */
function otroMes(mes: string, delta: number): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
const NOMBRE_DIA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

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
  return (
    <>
      <EncabezadoPagina titulo="Mantenimientos" />
      {await calendario({
        mes: leerMes(parametros.mes, hoy),
        dia: leerDia(parametros.dia),
        verAtrasados: parametros.ver === "atrasados",
        hoy,
        puedeAgendar: puedeVerModulo(usuario, "agenda") && puedeVerModulo(usuario, "pagos"),
        verClientes: puedeVerModulo(usuario, "clientes"),
      })}
    </>
  );
}

/**
 * Mantenimientos en un calendario (30/11, elegido entre cinco prototipos: el dueño lo usa sobre todo en la computadora).
 * Arriba, los atrasados en una franja roja que se abre (lo más urgente, y no caben en un mes); el mes con los días que
 * vence algo (en la computadora, con los nombres; en el celular, un punto) y, al costado o debajo, la lista del día
 * elegido con sus acciones. "Avisar" solo hasta 15 días antes (el mensaje dice que ya le toca); al final, el historial.
 */
async function calendario(o: { mes: string; dia: string | null; verAtrasados: boolean; hoy: string; puedeAgendar: boolean; verClientes: boolean }) {
  const { mes, verAtrasados, hoy, puedeAgendar, verClientes } = o;
  const [porAvisar, masAdelante, cuentas, negocio, plantillas] = await Promise.all([
    mantenimientosPorAvisar(hoy),
    mantenimientosMasAdelante(hoy),
    contarPorVista(hoy),
    obtenerDatosPublicos(),
    obtenerPlantillas(),
  ]);
  const abiertos = [...porAvisar, ...masAdelante];
  const atrasados = abiertos.filter((m) => m.fechaProgramada < hoy);
  const porDia = new Map<string, MantenimientoPorAvisar[]>();
  for (const m of abiertos) if (m.fechaProgramada >= hoy) porDia.set(m.fechaProgramada, [...(porDia.get(m.fechaProgramada) ?? []), m]);
  // El día elegido: el de la dirección; si no, hoy (en el mes de hoy) o el primero del mes con algo
  const delMes = [...porDia.keys()].filter((d) => d.startsWith(mes)).sort();
  const dia = o.dia?.startsWith(mes) ? o.dia : mes === hoy.slice(0, 7) ? hoy : (delMes[0] ?? `${mes}-01`);
  const mensaje = { plantilla: plantillas.mantenimiento, negocio: negocio.nombre };
  const aqui = enlaceMes(mes, dia, verAtrasados);
  // La fila abre la ficha del vehículo, donde están sus mantenimientos y su historia (30/11; antes, la del cliente)
  const aVehiculo = (m: MantenimientoPorAvisar) => (verClientes ? { href: conDesde(rutaVehiculo(m.clienteId, m.vehiculoId), aqui), etiqueta: etiquetaAbierto(m, hoy) } : {});
  const fila = (m: MantenimientoPorAvisar, conFecha: boolean) => (
    <FilaMantenimiento key={m.id} m={m} hoy={hoy} conFecha={conFecha} mensaje={mensaje} puedeAgendar={puedeAgendar} conAviso={seccionMantenimiento(m.fechaProgramada, hoy) !== null} desde={aqui} {...aVehiculo(m)} />
  );
  const delDia = porDia.get(dia) ?? [];
  const proximos = abiertos.filter((m) => m.fechaProgramada > dia).slice(0, 5);
  const tituloDia = `${dia === hoy ? "Hoy, " : ""}${NOMBRE_DIA[diaDeLaSemana(dia) - 1]} ${Number(dia.slice(8, 10))} de ${mesYAnio(dia).split(" ")[0].toLowerCase()}`;
  const lista = verAtrasados ? (
    <ListaDelDia titulo={`Atrasados (${atrasados.length})`} rojo>
      {atrasados.map((m) => fila(m, true))}
    </ListaDelDia>
  ) : delDia.length > 0 ? (
    <ListaDelDia titulo={tituloDia}>{delDia.map((m) => fila(m, false))}</ListaDelDia>
  ) : (
    // Un día sin nada no deja la lista vacía: muestra lo que viene, con su fecha
    <ListaDelDia titulo={`${tituloDia}: nada vence`} subtitulo="Lo próximo" vacio="No hay mantenimientos que vengan.">
      {proximos.map((m) => fila(m, true))}
    </ListaDelDia>
  );
  return (
    <>
      {atrasados.length > 0 && (
        <Link
          href={enlaceMes(mes, dia, !verAtrasados)}
          scroll={false}
          aria-current={verAtrasados ? "true" : undefined}
          className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-peligro/25 bg-peligro-fondo px-4 py-3 font-semibold text-peligro hover:bg-peligro-fondo/70"
        >
          <span className="flex items-center gap-2">
            <TriangleAlertIcon className="size-4" aria-hidden />
            Atrasados: {cantidad(atrasados.length)}
          </span>
          <span className="text-sm">{verAtrasados ? "Ver el día" : "Ver ›"}</span>
        </Link>
      )}
      <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_24rem] @4xl:gap-6">
        <Mes mes={mes} dia={verAtrasados ? null : dia} hoy={hoy} porDia={porDia} />
        <div className="@4xl:sticky @4xl:top-4">{lista}</div>
      </div>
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

/** El mes: siete columnas desde el lunes. En la computadora, cada día con los nombres; en el celular, un punto. */
function Mes({ mes, dia, hoy, porDia }: { mes: string; dia: string | null; hoy: string; porDia: Map<string, MantenimientoPorAvisar[]> }) {
  const primero = `${mes}-01`;
  const [a, m] = mes.split("-").map(Number);
  const diasDelMes = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const huecos = diaDeLaSemana(primero) - 1;
  const titulo = mesYAnio(primero);
  const dias = Array.from({ length: diasDelMes }, (_, k) => `${mes}-${String(k + 1).padStart(2, "0")}`);
  return (
    <section aria-label={`Calendario de ${titulo}`} className="tt-tarjeta-panel overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-border px-2 py-2">
        <Link href={enlaceMes(otroMes(mes, -1))} scroll={false} aria-label="Mes anterior" className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}>
          <ChevronLeftIcon />
        </Link>
        <h2 className="tt-titulo-seccion">{titulo}</h2>
        <Link href={enlaceMes(otroMes(mes, 1))} scroll={false} aria-label="Mes siguiente" className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}>
          <ChevronRightIcon />
        </Link>
      </div>
      <div className="grid grid-cols-7 gap-px bg-border @4xl:gap-1 @4xl:bg-transparent @4xl:p-2">
        {DIA_CORTO.map((d) => (
          <span key={d} aria-hidden className="bg-fondo py-1.5 text-center text-xs font-semibold text-tinta-suave @4xl:bg-transparent">
            {d}
          </span>
        ))}
        {Array.from({ length: huecos }, (_, k) => (
          <span key={`h${k}`} aria-hidden className="bg-fondo @4xl:bg-transparent" />
        ))}
        {dias.map((d) => {
          const items = porDia.get(d) ?? [];
          const elegido = d === dia;
          const esHoy = d === hoy;
          const pasado = d < hoy;
          return (
            <Link
              key={d}
              href={enlaceMes(mes, d)}
              scroll={false}
              aria-current={elegido ? "date" : undefined}
              aria-label={`${Number(d.slice(8))}${esHoy ? ", hoy" : ""}${items.length ? `, ${cantidad(items.length)}` : ""}`}
              className={cn(
                "flex min-h-11 flex-col items-center justify-center gap-1 bg-fondo py-1.5 hover:bg-fondo-panel",
                "@4xl:min-h-24 @4xl:items-stretch @4xl:justify-start @4xl:rounded-md @4xl:border @4xl:border-border @4xl:p-1.5",
                elegido && "bg-neutro-fondo @4xl:border-tinta @4xl:bg-fondo-panel",
                pasado && "text-tinta-suave",
              )}
            >
              <span className={cn("grid size-7 place-items-center rounded-full text-sm tabular-nums", esHoy && "bg-tinta font-bold text-fondo", elegido && !esHoy && "font-bold")}>{Number(d.slice(8))}</span>
              {/* En el celular, un punto; en la computadora, los nombres (hasta tres y cuántos más) */}
              {items.length > 0 && <span aria-hidden className="size-1.5 rounded-full bg-rojo @4xl:hidden" />}
              {items.length > 0 && (
                <span aria-hidden className="hidden min-w-0 flex-col gap-0.5 @4xl:flex">
                  {items.slice(0, 3).map((x) => (
                    <span key={x.id} className={cn("truncate rounded-sm px-1 text-xs", x.avisadoAt ? "bg-neutro-fondo text-tinta-media" : "bg-info-fondo text-info")}>
                      {x.cliente.split(" ")[0]}
                    </span>
                  ))}
                  {items.length > 3 && <span className="px-1 text-xs text-tinta-suave">+{items.length - 3} más</span>}
                </span>
              )}
            </Link>
          );
        })}
        {/* Hasta completar la última semana: en el celular, sin huecos grises */}
        {Array.from({ length: (7 - ((huecos + diasDelMes) % 7)) % 7 }, (_, k) => (
          <span key={`f${k}`} aria-hidden className="bg-fondo @4xl:bg-transparent" />
        ))}
      </div>
    </section>
  );
}

/** La lista del día elegido (o la de los atrasados), en su tarjeta. */
function ListaDelDia({ titulo, subtitulo, rojo = false, vacio, children }: { titulo: string; subtitulo?: string; rojo?: boolean; vacio?: string; children: React.ReactNode[] }) {
  return (
    <section aria-label={titulo} className="tt-tarjeta-panel overflow-hidden">
      <h2 className={cn("tt-titulo-sub border-b border-border px-4 py-3", rojo && "text-peligro")}>{titulo}</h2>
      {subtitulo && children.length > 0 && <p className="border-b border-border bg-fondo-panel px-4 py-2 text-sm font-semibold text-tinta-suave">{subtitulo}</p>}
      {children.length === 0 ? (
        <p className="px-4 py-3 text-tinta-suave">{vacio}</p>
      ) : (
        <ul aria-label={titulo} className="flex flex-col divide-y divide-border">
          {children}
        </ul>
      )}
    </section>
  );
}

/** El día de un atrasado, a la izquierda (en la lista del día no hace falta: es ese día). */
function Dia({ fecha, hoy }: { fecha: string; hoy: string }) {
  const mes = new Date(`${fecha}T12:00:00Z`).toLocaleDateString("es-BO", { month: "short", timeZone: "UTC" }).replace(".", "");
  return (
    <span aria-hidden className={cn("flex w-10 shrink-0 flex-col items-center leading-tight", fecha < hoy && "text-peligro")}>
      <span className="text-lg font-bold tabular-nums">{Number(fecha.slice(8, 10))}</span>
      <span className="text-[0.6875rem] font-semibold tracking-wide uppercase">{mes}</span>
    </span>
  );
}

/** Una fila: (el día), la foto, de quién y qué, cuándo y si ya se avisó; las acciones debajo. Abre la ficha del vehículo. */
function FilaMantenimiento(props: { m: MantenimientoPorAvisar; hoy: string; conFecha: boolean; mensaje: { plantilla: string; negocio: string }; puedeAgendar: boolean; conAviso: boolean; desde: string; href?: string; etiqueta?: string }) {
  const { m, hoy, conFecha, mensaje, puedeAgendar, conAviso, desde, href, etiqueta } = props;
  const texto = textoVencimiento(m.fechaProgramada, hoy);
  return (
    <li className="flex flex-col gap-3 px-4 py-3">
      <DatosDeFila href={href} etiqueta={etiqueta}>
        <span className="flex items-center gap-3">
          {conFecha && <Dia fecha={m.fechaProgramada} hoy={hoy} />}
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
      <Acciones m={m} mensaje={mensaje} puedeAgendar={puedeAgendar} conAviso={conAviso} desde={desde} />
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
function Acciones({ m, mensaje, puedeAgendar, conAviso, desde = RUTA, enTabla = false }: { m: MantenimientoPorAvisar; mensaje: { plantilla: string; negocio: string }; puedeAgendar: boolean; conAviso: boolean; /** La vista de la que se viene: "Volver" lleva ahí (el día o los atrasados). */ desde?: string; enTabla?: boolean }) {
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
        <Link href={conDesde(`/panel/agenda/nueva?${agendar.toString()}`, desde)} className={cn(buttonVariants({ variant: "outline" }))}>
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
