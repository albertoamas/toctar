import type { Metadata } from "next";
import { ChevronRightIcon, ClockIcon } from "lucide-react";
import { Suspense } from "react";
import { Cargando } from "@/componentes/panel/cargando";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { EstadoVacio } from "@/componentes/panel/estado-vacio";
import { DatosDeFila, FilaConAcciones, ListaEnTarjeta } from "@/componentes/panel/fila-lista";
import { PaginaPanel } from "@/componentes/panel/pagina-panel";
import { BotonWhatsApp } from "@/componentes/panel/datos-en-bloques";
import { Paginacion } from "@/componentes/panel/paginacion";
import { fechaCorta, fechaEnBolivia, textoHace } from "@/lib/fechas";
import { puedeVerModulo } from "@/lib/permisos";
import { exigirModulo } from "@/lib/sesion";
import { ajustarPagina, conPagina, leerPagina, POR_PAGINA } from "@/lib/paginacion";
import { mostrarMonto } from "@/modulos/catalogo/reglas";
import { Buscador } from "@/componentes/panel/buscador";
import { normalizarBusqueda, vehiculoEnLista } from "@/modulos/clientes/reglas";
import { obtenerDatosPublicos, obtenerPlantillas } from "@/modulos/configuracion/consultas";
import { calcularTotales } from "@/modulos/cotizaciones/reglas";
import { mensajeSaldo } from "@/modulos/ordenes/mensajes";
import { enlaceTrabajo } from "@/modulos/ordenes/reglas";
import { RegistrarPago } from "@/modulos/pagos/componentes/registrar-pago";
import { saldosPendientes } from "@/modulos/pagos/consultas";
import { filtrarSaldos, ORDENES_SALDOS, ordenarSaldos, type OrdenSaldos } from "@/modulos/pagos/reglas";
import { TablaAcciones } from "@/componentes/panel/tabla-acciones";
import { CeldaDoble } from "@/componentes/panel/tabla-lista";
import { CeldaConFoto } from "@/componentes/panel/miniatura";
import { BarraLista } from "@/componentes/panel/barra-lista";
import { ICONO_MODULO } from "@/componentes/panel/iconos-modulo";
import { TarjetaNumero } from "@/componentes/panel/tarjeta-numero";
import { cantidad } from "@/lib/cantidad";
import { SelectorOrden } from "@/componentes/panel/selector-lista";
import { aqui, conDesde } from "@/lib/volver";

export const metadata: Metadata = { title: "Saldos pendientes" };

// HU-37: quién debe todavía (RF-47). El dueño o el encargado con "Pagos". Las órdenes entregadas con saldo, la más
// antigua primero; desde cada una se le escribe al cliente por WhatsApp y se registra el pago ahí mismo (quien tiene
// "Pagos" y no "Órdenes" no podría cobrar desde la orden). "Ver la orden" (o la reserva) para quien puede abrirla.
// Pulido 12.1: en cada fila, WhatsApp y "Registrar pago" con borde (un rojo por fila competía con los demás) y
// "Ver la orden" como enlace; en la computadora, las acciones a la derecha del texto.
// Pedido 30: se busca por cliente, teléfono o placa y se ordena por la más antigua, el mayor monto o el cliente. El total
// por cobrar sigue arriba, de todas.
// Pulido final (10/11): en el celular cada fila ocupaba unos 255 px, con WhatsApp, "Registrar pago" y "Ver la orden"
// uno debajo del otro. Ahora el cliente, el auto y la fecha son el enlace a la orden (con "›", como toda fila del
// panel; sin enlace si quien mira no puede abrirla) y los dos botones van lado a lado.
// Recorrido visual (01/12): de a 25 por página (el total de arriba, de todas; se busca y se ordena antes de paginar); el
// WhatsApp con solo su ícono, como en las fichas; lo que dice a quién cobrar primero, cuánto hace que se entregó, arriba
// y la fecha abajo; en el celular, la antigüedad y los dos botones en una línea.
export default function PaginaSaldos({ searchParams }: PageProps<"/panel/pagos">) {
  return (
    <PaginaPanel tipo="lista">
      <EncabezadoPagina titulo="Saldos pendientes" />
      {/* Aparte de la lista: al buscar, el campo no se vuelve a montar y no pierde el foco */}
      <Suspense fallback={<div className="h-9 pointer-coarse:h-11" />}>
        <BarraLista buscador={<Buscador />} derecha={<SelectorOrden opciones={(Object.keys(ORDENES_SALDOS) as OrdenSaldos[]).map((o) => ({ valor: o, texto: ORDENES_SALDOS[o] }))} />} />
      </Suspense>
      <Suspense fallback={<Cargando />}>
        <Lista searchParams={searchParams} />
      </Suspense>
    </PaginaPanel>
  );
}

async function Lista({ searchParams }: Pick<PageProps<"/panel/pagos">, "searchParams">) {
  const usuario = await exigirModulo("pagos");
  const ve = { ordenes: puedeVerModulo(usuario, "ordenes"), agenda: puedeVerModulo(usuario, "agenda") };
  const parametros = await searchParams;
  // Pedido 43: la orden que se abre desde aquí vuelve a Saldos, con su búsqueda y su orden
  const desdeAqui = aqui("/panel/pagos", parametros);
  const enlaceDe = (id: number) => {
    const t = enlaceTrabajo(id, "entregado", ve);
    return t && { ...t, href: conDesde(t.href, desdeAqui) };
  };
  const q = typeof parametros.q === "string" ? parametros.q : "";
  // hasOwn y no `in`: `?orden=__proto__` no es un orden
  const orden: OrdenSaldos = typeof parametros.orden === "string" && Object.hasOwn(ORDENES_SALDOS, parametros.orden) ? (parametros.orden as OrdenSaldos) : "antiguas";
  const [todos, negocio, plantillas] = await Promise.all([saldosPendientes(), obtenerDatosPublicos(), obtenerPlantillas()]);
  if (todos.length === 0) return <EstadoVacio>Nadie debe nada.</EstadoVacio>;
  const hoy = fechaEnBolivia();
  // La misma cuenta en centavos que el resto de los montos, no una suma de decimales
  const { total } = calcularTotales(
    todos.map((s) => s.saldo),
    "0",
  );
  // La que se entregó hace más tiempo, de todas: a quién cobrar primero. Con una sola, repetiría la primera tarjeta
  const masAntigua = todos.length > 1 ? [...todos].sort((x, y) => x.entregadoAt.getTime() - y.entregadoAt.getTime())[0] : null;
  const encontrados = ordenarSaldos(filtrarSaldos(todos, normalizarBusqueda(q)), orden);
  const { pagina, paginas } = ajustarPagina(leerPagina(parametros.pagina), encontrados.length);
  const saldos = encontrados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  // En la tabla y en las tarjetas, el mismo botón de las fichas (solo el ícono), con el mensaje del saldo ya escrito
  const botonWhatsApp = (s: (typeof saldos)[number], vehiculo: { marca: string | null; modelo: string | null; placa: string }) => (
    <BotonWhatsApp
      telefono={s.telefono}
      nombre={s.cliente}
      mensaje={mensajeSaldo({ plantilla: plantillas.saldo, negocio: negocio.nombre, cliente: s.cliente, vehiculo, saldo: s.saldo })}
    />
  );

  return (
    <>
      {/* El resumen (recorrido visual, 01/12): el total y la más antigua en tarjetas de número, como el Inicio, en lugar de
          una línea suelta. El total es siempre el de todas; buscando, la nota dice cuántas se ven */}
      <section aria-label="Resumen de los saldos" className="grid grid-cols-2 gap-3 @4xl:grid-cols-4">
        <TarjetaNumero
          compacta
          icono={ICONO_MODULO.pagos}
          titulo="Por cobrar"
          valor={`${mostrarMonto(total)} Bs`}
          nota={`en ${cantidad(todos.length, "orden", "órdenes")}${q.trim() ? `; se ven ${encontrados.length}` : ""}`}
        />
        {masAntigua && (
          <TarjetaNumero
            compacta
            icono={ClockIcon}
            titulo="La más antigua"
            valor={textoHace(fechaEnBolivia(masAntigua.entregadoAt), hoy).replace(/^./, (l) => l.toUpperCase())}
            nota={masAntigua.cliente}
          />
        )}
      </section>

      {saldos.length === 0 ? (
        <EstadoVacio>Ningún saldo coincide con «{q.trim()}».</EstadoVacio>
      ) : (
        <>
          {/* En la computadora, una tabla con sus acciones, como las otras listas del panel (inventario-pantallas.md,
              cambio 1); más angosto, las tarjetas */}
          <TablaAcciones
            etiqueta="Órdenes con saldo"
            columnas={[
              { titulo: "Cliente y vehículo", ancho: "minmax(0,1fr)" },
              { titulo: "Entregada", ancho: "9rem" },
              { titulo: "Saldo", ancho: "7rem", alinear: "derecha" },
            ]}
            anchoAcciones="13rem"
            filas={saldos.map((s) => {
              const entregada = fechaEnBolivia(s.entregadoAt);
              const vehiculo = { marca: s.marca, modelo: s.modelo, placa: s.placa };
              const trabajo = enlaceDe(s.id);
              return {
                clave: s.id,
                href: trabajo?.href,
                etiqueta: etiquetaSaldo(s, trabajo, hoy),
                celdas: [
                  <CeldaConFoto key="c" miniatura={s.miniatura}>
                    <CeldaDoble principal={s.cliente} secundario={vehiculoEnLista(vehiculo)} peso="fuerte" />
                  </CeldaConFoto>,
                  <CeldaDoble key="e" principal={textoHace(entregada, hoy)} secundario={fechaCorta(entregada, hoy)} peso="normal" />,
                  <span key="s" className="font-semibold whitespace-nowrap tabular-nums">
                    {mostrarMonto(s.saldo)} Bs
                  </span>,
                ],
                acciones: (
                  <>
                    {botonWhatsApp(s, vehiculo)}
                    <RegistrarPago trabajoId={s.id} saldo={s.saldo} hoy={hoy} />
                  </>
                ),
              };
            })}
          />
          <div className="@4xl:hidden">
          <ListaEnTarjeta etiqueta="Órdenes con saldo">
            {saldos.map((s) => {
              const entregada = fechaEnBolivia(s.entregadoAt);
              const vehiculo = { marca: s.marca, modelo: s.modelo, placa: s.placa };
              const trabajo = enlaceDe(s.id);
              const datos = (
                <>
                  <div className="flex items-start justify-between gap-4">
                    <CeldaConFoto miniatura={s.miniatura}>
                      <span className="flex min-w-0 flex-col">
                        <span className="font-semibold">{s.cliente}</span>
                        <span className="text-sm text-tinta-suave">{vehiculoEnLista(vehiculo)}</span>
                      </span>
                    </CeldaConFoto>
                    <span className="flex shrink-0 items-center gap-1">
                      <span className="font-semibold whitespace-nowrap tabular-nums">{mostrarMonto(s.saldo)} Bs</span>
                      {/* La tarjeta se ve solo sin la tabla: lleva su "›" siempre */}
                      {trabajo && <ChevronRightIcon className="size-5 text-tinta-suave" aria-hidden />}
                    </span>
                  </div>
                </>
              );
              return (
                <FilaConAcciones key={s.id}>
                  {/* Qué abre y de quién, corto: el lector no lee toda la fila antes de decirlo */}
                  <DatosDeFila href={trabajo?.href} etiqueta={etiquetaSaldo(s, trabajo, hoy)}>
                    {datos}
                  </DatosDeFila>
                  {/* Cuánto hace que se entregó (lo que dice a quién cobrar primero) y los dos botones, en una línea; el
                      WhatsApp, solo el ícono (01/12). La fecha exacta, en la orden */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold">
                      <span className="sr-only">Entregada </span>
                      <span className="inline-block first-letter:uppercase">{textoHace(entregada, hoy)}</span>
                    </p>
                    <div className="flex items-center gap-2">
                      {botonWhatsApp(s, vehiculo)}
                      <RegistrarPago trabajoId={s.id} saldo={s.saldo} hoy={hoy} />
                    </div>
                  </div>
                </FilaConAcciones>
              );
            })}
          </ListaEnTarjeta>
          </div>
          <Paginacion pagina={pagina} paginas={paginas} total={encontrados.length} nombre={["orden", "órdenes"]} enlace={(p) => conPagina("/panel/pagos", parametros, p)} />
        </>
      )}
    </>
  );
}

/**
 * El nombre del enlace de una fila de Saldos, el mismo en la tabla y en la tarjeta: qué abre, de quién, cuánto debe y
 * desde cuándo. Corto, para que el lector de pantalla no lea toda la fila antes de decir qué hace.
 */
function etiquetaSaldo(s: { cliente: string; saldo: string; entregadoAt: Date }, trabajo: { texto: string } | null, hoy: string): string | undefined {
  return trabajo ? `${trabajo.texto}: ${s.cliente}, ${mostrarMonto(s.saldo)} Bs, entregada ${textoHace(fechaEnBolivia(s.entregadoAt), hoy)}` : undefined;
}
