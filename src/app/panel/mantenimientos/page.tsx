import type { Metadata } from "next";
import { Alerta } from "@/componentes/panel/alerta";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "cn";
import { CalendarIcon, ChevronRightIcon } from "lucide-react";
import { AvisarPorWhatsApp } from "@/componentes/panel/avisar-whatsapp";
import { Cargando } from "@/componentes/panel/cargando";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { Paginacion } from "@/componentes/panel/paginacion";
import { conPagina, leerPagina } from "@/lib/paginacion";
import { EstadoVacio } from "@/componentes/panel/estado-vacio";
import { Pestanas } from "@/componentes/panel/pestanas";
import { buttonVariants } from "@/componentes/ui/button";
import { diaYHora, fechaCorta, fechaEnBolivia } from "@/lib/fechas";
import { puedeVerModulo } from "@/lib/permisos";
import { exigirModulo } from "@/lib/sesion";
import { enlaceWhatsApp } from "@/lib/whatsapp";
import { vehiculoEnLista } from "@/modulos/clientes/reglas";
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
  VISTAS_MANTENIMIENTOS,
  type VistaMantenimientos,
} from "@/modulos/mantenimientos/reglas";
import { enlaceTrabajo } from "@/modulos/ordenes/reglas";
import { mensajeMantenimiento } from "@/modulos/ordenes/mensajes";
import { Insignia } from "@/componentes/panel/insignia";
import { DatosDeFila, FilaConAcciones, ListaEnTarjeta } from "@/componentes/panel/fila-lista";
import { PaginaPanel } from "@/componentes/panel/pagina-panel";
import { CabeceraTarjeta, SIN_MARCO_INTERNO } from "@/componentes/panel/cabecera-seccion";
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
      <EncabezadoPagina titulo="Mantenimientos" />
      <Suspense fallback={<Cargando />}>
        <Listas searchParams={searchParams} />
      </Suspense>
    </PaginaPanel>
  );
}

const TITULOS: Record<VistaMantenimientos, string> = { "por-avisar": "Por avisar", "mas-adelante": "Más adelante", cerrados: "Cerrados" };
const enlace = (vista: VistaMantenimientos) => (vista === "por-avisar" ? "/panel/mantenimientos" : `/panel/mantenimientos?vista=${vista}`);
/** Su reserva u orden, si quien mira puede abrirla, y que vuelva a "Cerrados" (pedido 43). */
function trabajoCerrado(m: MantenimientoCerrado, ve: { ordenes: boolean; agenda: boolean }) {
  const t = m.trabajo && enlaceTrabajo(m.trabajo.id, m.trabajo.estado, ve);
  return t ? { ...t, href: conDesde(t.href, enlace("cerrados")) } : null;
}
const cantidad = (n: number) => (n === 1 ? "1 mantenimiento" : `${n} mantenimientos`);

async function Listas({ searchParams }: Pick<PageProps<"/panel/mantenimientos">, "searchParams">) {
  const usuario = await exigirModulo("mantenimientos");
  const parametros = await searchParams;
  const pedida = parametros.vista;
  const vista = VISTAS_MANTENIMIENTOS.find((v) => v === pedida) ?? "por-avisar";
  const hoy = fechaEnBolivia();
  // Las cantidades y la lista a la vez, no una detrás de otra
  const [cantidades, contenido] = await Promise.all([
    contarPorVista(hoy),
    vista === "cerrados"
      ? cerrados(hoy, { ordenes: puedeVerModulo(usuario, "ordenes"), agenda: puedeVerModulo(usuario, "agenda") }, leerPagina(parametros.pagina), (p) => conPagina("/panel/mantenimientos", parametros, p))
      : abiertos(vista, hoy, puedeVerModulo(usuario, "agenda") && puedeVerModulo(usuario, "pagos"), puedeVerModulo(usuario, "clientes")),
  ]);

  return (
    <>
      <Pestanas
        etiqueta="Mantenimientos"
        activa={enlace(vista)}
        pestanas={VISTAS_MANTENIMIENTOS.map((v) => ({ href: enlace(v), texto: TITULOS[v], cuenta: cantidades[v] }))}
      />
      {contenido}
    </>
  );
}

/**
 * "Por avisar" (vencidos y próximos) y "Más adelante" (por mes): las mismas filas. En "Más adelante" no se avisa: el
 * mensaje dice que ya le toca, y avisado antes de tiempo, no figuraría "Sin avisar" cuando de verdad le toque.
 */
async function abiertos(vista: "por-avisar" | "mas-adelante", hoy: string, puedeAgendar: boolean, verClientes: boolean) {
  const [lista, negocio, plantillas] = await Promise.all([
    vista === "por-avisar" ? mantenimientosPorAvisar(hoy) : mantenimientosMasAdelante(hoy),
    obtenerDatosPublicos(),
    obtenerPlantillas(),
  ]);
  if (lista.length === 0) {
    return <EstadoVacio>{vista === "por-avisar" ? `Nadie para avisar: ningún mantenimiento vencido ni que venza en los próximos ${DIAS_PROXIMOS} días.` : `Ninguno vence después de los próximos ${DIAS_PROXIMOS} días.`}</EstadoVacio>;
  }
  const mensaje = { plantilla: plantillas.mantenimiento, negocio: negocio.nombre };
  // Un mantenimiento no tiene ficha propia: la fila abre la del cliente, donde están sus mantenimientos y sus vehículos
  // (pulido final, 10/11: toda fila de una tabla abre algo), si quien mira ve Clientes
  const aCliente = (m: MantenimientoPorAvisar) =>
    verClientes ? { href: conDesde(`/panel/clientes/${m.clienteId}`, enlace(vista)), etiqueta: etiquetaAbierto(m, hoy, conAviso) } : {};
  const conAviso = vista === "por-avisar";
  const fila = (m: MantenimientoPorAvisar) => <Fila key={m.id} m={m} hoy={hoy} mensaje={mensaje} puedeAgendar={puedeAgendar} conAviso={conAviso} {...aCliente(m)} />;
  // En la computadora, una tabla con sus acciones, como Saldos (inventario-pantallas.md, cambio 1)
  const tabla = (titulo: string, elementos: MantenimientoPorAvisar[]) => (
    <TablaAcciones
      etiqueta={titulo}
      columnas={COLUMNAS}
      anchoAcciones={conAviso ? "21rem" : "11rem"}
      filas={elementos.map((m) => {
        return {
          clave: m.id,
          ...aCliente(m),
          celdas: [
            <CeldaConFoto key="c" miniatura={m.miniatura}>
              <CeldaDoble principal={m.cliente} secundario={vehiculoEnLista({ marca: m.marca, modelo: m.modelo, placa: m.placa })} peso="fuerte" />
            </CeldaConFoto>,
            <CeldaDoble key="m" principal={m.servicio} secundario={textoCadaMeses(m.intervaloMeses)} peso="normal" />,
            <span key="v" className="flex flex-col items-start gap-1">
              <span className="font-semibold tabular-nums">{fechaCorta(m.fechaProgramada, hoy)}</span>
              <Estado m={m} hoy={hoy} conAviso={conAviso} />
              <Avisado m={m} />
            </span>,
          ],
          acciones: <Acciones m={m} mensaje={mensaje} puedeAgendar={puedeAgendar} conAviso={conAviso} enTabla />,
        };
      })}
    />
  );

  if (vista === "mas-adelante") {
    return agruparPorMes(lista, (m) => m.fechaProgramada).map((g) => (
      <Seccion key={g.mes} titulo={g.titulo} cantidad={g.elementos.length} tabla={tabla(g.titulo, g.elementos)}>
        {g.elementos.map(fila)}
      </Seccion>
    ));
  }
  const vencidos = lista.filter((m) => seccionMantenimiento(m.fechaProgramada, hoy) === "vencido");
  const proximos = lista.filter((m) => seccionMantenimiento(m.fechaProgramada, hoy) === "proximo");
  return (
    <>
      {/* Una sección vacía no se muestra (pulido final, 10/11: "Vencidos (0)" con "Ninguno vencido." era lo primero que se
          veía); las dos vacías, ya lo dice el aviso de arriba */}
      {vencidos.length > 0 && (
        <Seccion titulo="Vencidos" cantidad={vencidos.length} tabla={tabla("Vencidos", vencidos)}>
          {vencidos.map(fila)}
        </Seccion>
      )}
      {proximos.length > 0 && (
        <Seccion titulo={`Próximos ${DIAS_PROXIMOS} días`} cantidad={proximos.length} tabla={tabla(`Próximos ${DIAS_PROXIMOS} días`, proximos)}>
          {proximos.map(fila)}
        </Seccion>
      )}
    </>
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
              <span key="p">{fechaCorta(m.fechaProgramada, hoy)}</span>,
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

// "Sin avisar" o cuándo se avisó va debajo de la fecha: así entran los tres botones desde una laptop de 1280
const COLUMNAS: ColumnaAcciones[] = [
  { titulo: "Cliente y vehículo", ancho: "minmax(0,1.3fr)" },
  { titulo: "Mantenimiento", ancho: "minmax(0,1.2fr)" },
  { titulo: "Vence", ancho: "minmax(0,1fr)" },
];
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
  const dia = fechaEnBolivia(m.avisadoAt);
  return (
    <span className="text-sm text-tinta-suave" title={completo}>
      <span aria-hidden>
        Avisado el {dia.slice(8, 10)}/{dia.slice(5, 7)}
      </span>
      <span className="sr-only">{completo}</span>
    </span>
  );
}

/** Lo que decide la fila, en insignias: cuándo vence (en ámbar si ya venció) y si falta avisar. */
function Estado({ m, hoy, conAviso }: { m: MantenimientoPorAvisar; hoy: string; conAviso: boolean }) {
  const texto = textoVencimiento(m.fechaProgramada, hoy);
  return (
    <span className="flex flex-wrap gap-1.5">
      <Insignia tono={seccionMantenimiento(m.fechaProgramada, hoy) === "vencido" ? "aviso" : undefined}>{texto.charAt(0).toUpperCase() + texto.slice(1)}</Insignia>
      {conAviso && !m.avisadoAt && <Alerta tipo="avisar">Sin avisar</Alerta>}
    </span>
  );
}

/** La tabla (`tabla`, desde @4xl) y, más angosto, las tarjetas (`children`). */
function Seccion({ titulo, cantidad: n, tabla, children }: { titulo: string; cantidad: number; tabla: React.ReactNode; children: React.ReactNode }) {
  return (
    // El lector oye la sección como "Vencidos, 2 mantenimientos"; a la vista, "Vencidos (2)"
    // Con el título adentro, como las demás secciones del panel (C7, 18/11); la tabla y las tarjetas, sin su propio marco
    <section aria-label={`${titulo}, ${cantidad(n)}`} className={cn("tt-tarjeta-panel flex flex-col overflow-hidden", SIN_MARCO_INTERNO)}>
      <CabeceraTarjeta
        angosta
        titulo={
          <>
            {titulo} <span className="tabular-nums text-tinta-suave">({n})</span>
          </>
        }
      />
      {tabla}
      <div className="@4xl:hidden">
        <ListaEnTarjeta etiqueta={titulo}>{children}</ListaEnTarjeta>
      </div>
    </section>
  );
}

function Fila(props: { m: MantenimientoPorAvisar; hoy: string; mensaje: { plantilla: string; negocio: string }; puedeAgendar: boolean; conAviso: boolean; href?: string; etiqueta?: string }) {
  const { m, hoy, mensaje, puedeAgendar, conAviso, href, etiqueta } = props;
  const vehiculo = { marca: m.marca, modelo: m.modelo, placa: m.placa };
  return (
    <FilaConAcciones>
      {/* Abre la ficha del cliente, como la fila de la tabla */}
      <DatosDeFila href={href} etiqueta={etiqueta}>
        <div className="flex min-w-0 flex-1 items-start justify-between gap-4">
          {/* La foto del vehículo a la izquierda (30/11): se recuerda el auto por la imagen */}
          <Miniatura url={m.miniatura} className="w-12" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold">{m.cliente}</span>
            <span className="text-sm text-tinta-suave">{vehiculoEnLista(vehiculo)}</span>
            {/* El servicio solo ("Pulido y nano cerámico"), el intervalo en gris: C7, 18/11 */}
            <span className="mt-1 text-sm">
              {m.servicio} <span className="text-tinta-suave">· {textoCadaMeses(m.intervaloMeses)}</span>
            </span>
            <span className="mt-1.5 flex flex-col items-start gap-1">
              <Estado m={m} hoy={hoy} conAviso={conAviso} />
              <Avisado m={m} />
            </span>
          </div>
          {/* La fecha es lo que ordena la lista: se lee primero, como el monto en Saldos pendientes */}
          <span className="tt-placa shrink-0 text-xl whitespace-nowrap">{fechaCorta(m.fechaProgramada, hoy)}</span>
          {href && <ChevronRightIcon className="size-5 shrink-0 self-center text-tinta-suave" aria-hidden />}
        </div>
      </DatosDeFila>
      <Acciones m={m} mensaje={mensaje} puedeAgendar={puedeAgendar} conAviso={conAviso} />
    </FilaConAcciones>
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
        <Link href={conDesde(`/panel/agenda/nueva?${agendar.toString()}`, enlace(conAviso ? "por-avisar" : "mas-adelante"))} className={cn(buttonVariants({ variant: "outline" }))}>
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
            <span className="text-sm">Mantenimiento de {m.servicio}</span>
            {m.nota && <span className="text-sm text-tinta-suave">Nota: {m.nota}</span>}
          </div>
          <span className="flex shrink-0 flex-col items-end">
            <span className="tt-placa text-xl whitespace-nowrap">{fechaCorta(m.fechaProgramada, hoy)}</span>
            <span className="text-sm whitespace-nowrap text-tinta-suave">programado</span>
          </span>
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
function etiquetaAbierto(m: MantenimientoPorAvisar, hoy: string, conAviso: boolean): string {
  const aviso = conAviso ? (m.avisadoAt ? ", avisado" : ", sin avisar") : "";
  return `Ver el cliente: ${m.cliente}, ${m.placa}, ${m.servicio}, ${textoVencimiento(m.fechaProgramada, hoy)}${aviso}`;
}

/** El de uno cerrado (a su reserva u orden): de quién, el servicio y cómo se cerró. */
function etiquetaCerrado(m: MantenimientoCerrado, trabajo: { texto: string } | null): string | undefined {
  return trabajo ? `${trabajo.texto}: ${m.cliente}, ${m.placa}, ${m.servicio}, ${NOMBRE_ESTADO_RECORDATORIO[m.estado].toLowerCase()}` : undefined;
}
