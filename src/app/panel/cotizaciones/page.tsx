import type { Metadata, Route } from "next";
import { redirect } from "next/navigation";
import { TextoAccion } from "@/componentes/panel/texto-accion";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "cn";
import { PlusIcon } from "lucide-react";
import { Cargando } from "@/componentes/panel/cargando";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { EstadoVacio } from "@/componentes/panel/estado-vacio";
import { PaginaPanel } from "@/componentes/panel/pagina-panel";
import { Pestanas } from "@/componentes/panel/pestanas";
import { buttonVariants } from "@/componentes/ui/button";
import { puedeVerModulo } from "@/lib/permisos";
import { exigirModulo } from "@/lib/sesion";
import { Buscador } from "@/componentes/panel/buscador";
import { obtenerParametros } from "@/modulos/configuracion/consultas";
import { ListaCotizaciones } from "@/modulos/cotizaciones/componentes/lista-cotizaciones";
import { TarjetasCotizaciones } from "@/modulos/cotizaciones/componentes/tarjetas-cotizaciones";
import { contarPorVista, listarCotizaciones } from "@/modulos/cotizaciones/consultas/lista";
import { Paginacion } from "@/componentes/panel/paginacion";
import { conPagina, leerPagina } from "@/lib/paginacion";
import { FiltroHistorial } from "@/modulos/cotizaciones/componentes/filtro-historial";
import { SelectorOrden } from "@/componentes/panel/selector-lista";
import { leerVista, NOMBRE_ESTADO, ESTADOS_HISTORIAL, ORDENES_LISTA, VISTAS, type EstadoHistorial, type Vista } from "@/modulos/cotizaciones/reglas";
import { BarraLista } from "@/componentes/panel/barra-lista";
import { aqui } from "@/lib/volver";

export const metadata: Metadata = { title: "Cotizaciones" };

// Pedido 23 (P23-cotizacion-directa.md §5): las cotizaciones por estado, con búsqueda por cliente, teléfono, placa o
// número. Las pendientes, las que llevan más tiempo sin respuesta primero (RF-35), con su aviso desde los días de
// Configuración. Dueño o encargado con "Cotizaciones" (RN-12: sin él, nada de precios).
export default function PaginaCotizaciones({ searchParams }: PageProps<"/panel/cotizaciones">) {
  return (
    <PaginaPanel tipo="lista">
      <EncabezadoPagina
        titulo="Cotizaciones"
        accion={
          // Enlace con forma de botón: lleva a otra pantalla
          <Link href="/panel/cotizaciones/nueva" className={cn(buttonVariants())}>
            <PlusIcon />
            <TextoAccion corto="Nueva">Nueva cotización</TextoAccion>
          </Link>
        }
      />
      {/* El orden de toda lista (BarraLista): las pestañas, la barra y la lista. Cada una en su Suspense: al buscar, el campo
          no se vuelve a montar y no pierde el foco */}
      <Suspense fallback={<div aria-hidden className="h-11 border-b border-border" />}>
        <PestanasConCuentas searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<div className="h-9 pointer-coarse:h-11" />}>
        <BarraLista buscador={<Buscador etiqueta="Buscar por cliente, teléfono, placa o número" ejemplo="Cliente, placa o número" />} filtros={<FiltroHistorial />} derecha={<SelectorOrden opciones={ORDENES_LISTA} />} />
      </Suspense>
      <Suspense fallback={<Cargando />}>
        <Lista searchParams={searchParams} />
      </Suspense>
    </PaginaPanel>
  );
}

const TITULOS: Record<Vista, string> = { pendientes: "Pendientes", reservar: "Por reservar", historial: "Historial" };
const VACIOS: Record<Vista, string> = {
  pendientes: "No hay cotizaciones pendientes.",
  reservar: "No hay cotizaciones por reservar.",
  historial: "Todavía no hay cotizaciones en el historial.",
};
/** Cómo se nombra una cotización de la pestaña al buscar sin resultados: "Ninguna cotización por reservar coincide…". */
const DE_LA_VISTA: Record<Vista, string> = { pendientes: "pendiente", reservar: "por reservar", historial: "del historial" };

const enlaceVista = (v: Vista) => (v === "pendientes" ? "/panel/cotizaciones" : `/panel/cotizaciones?vista=${v}`);

/**
 * Las pestañas; la cuenta, en las dos que piden algo, "Pendientes" y "Por reservar" (sistema de listas, 01/12: el
 * historial no la lleva, "Historial 118" no dice nada). Lo buscado la cambia. Leen la dirección: dentro de un Suspense.
 */
function PestanasCotizaciones({ vista, cantidades }: { vista: Vista; cantidades: Record<Vista, number> }) {
  return (
    <Pestanas
      etiqueta="Cotizaciones por estado"
      activa={enlaceVista(vista)}
      conservarBusqueda
      pestanas={VISTAS.map((v) => ({ href: enlaceVista(v), texto: TITULOS[v], cuenta: v === "historial" ? undefined : cantidades[v] }))}
    />
  );
}

async function PestanasConCuentas({ searchParams }: Pick<PageProps<"/panel/cotizaciones">, "searchParams">) {
  await exigirModulo("cotizaciones");
  const parametros = await searchParams;
  const q = typeof parametros.q === "string" ? parametros.q : "";
  return <PestanasCotizaciones vista={leerVista(parametros.vista, parametros.estado).vista} cantidades={await contarPorVista(q)} />;
}

async function Lista({ searchParams }: Pick<PageProps<"/panel/cotizaciones">, "searchParams">) {
  const usuario = await exigirModulo("cotizaciones");
  const parametros = await searchParams;
  const { vista, estado } = leerVista(parametros.vista, parametros.estado);
  // Una dirección de antes (`?vista=aceptadas` o `rechazadas`): a la de ahora, así la pestaña y el filtro la muestran
  if (parametros.vista === "aceptadas" || parametros.vista === "rechazadas") redirect(direccionNueva(vista, estado, parametros.q));
  const q = typeof parametros.q === "string" ? parametros.q : "";
  const [{ cotizaciones, total, pagina, paginas }, parametrosNegocio] = await Promise.all([listarCotizaciones({ vista, estado, q, pagina: leerPagina(parametros.pagina), antiguas: parametros.orden === "antiguas" }), obtenerParametros()]);
  const nombre = estado ? NOMBRE_ESTADO[ESTADOS_HISTORIAL[estado]].toLowerCase() : DE_LA_VISTA[vista];

  return (
    <>
      {cotizaciones.length === 0 ? (
        <EstadoVacio>{q.trim() ? `Ninguna cotización ${nombre} coincide con «${q.trim()}».` : estado ? `No hay cotizaciones ${estado} en el historial.` : VACIOS[vista]}</EstadoVacio>
      ) : (
        <>
          {/* Lo que espera algo (pendientes y por reservar), en tarjetas (recorrido visual del 22/11, como Órdenes); el
              historial, en tabla: compacto y de a páginas. Con las dos juntas, cada fila dice si se aceptó o se rechazó */}
          {vista === "historial" ? (
            <ListaCotizaciones
              cotizaciones={cotizaciones}
              umbral={parametrosNegocio.dias_cotizacion_sin_respuesta}
              conEstado={!estado}
              tituloTiempo={estado ? NOMBRE_ESTADO[ESTADOS_HISTORIAL[estado]] : undefined}
              desde={aqui("/panel/cotizaciones", parametros)}
            />
          ) : (
            <TarjetasCotizaciones
              cotizaciones={cotizaciones}
              umbral={parametrosNegocio.dias_cotizacion_sin_respuesta}
              desde={aqui("/panel/cotizaciones", parametros)}
              // «Reservar» en la tarjeta, para quien reserva (Agenda)
              conReservar={puedeVerModulo(usuario, "agenda")}
            />
          )}
          <Paginacion pagina={pagina} paginas={paginas} total={total} nombre={["cotización", "cotizaciones"]} enlace={(p) => conPagina("/panel/cotizaciones", parametros, p)} />
        </>
      )}
    </>
  );
}

function direccionNueva(vista: Vista, estado: EstadoHistorial | null, q: unknown): Route {
  const p = new URLSearchParams({ vista });
  if (estado) p.set("estado", estado);
  if (typeof q === "string" && q) p.set("q", q);
  return `/panel/cotizaciones?${p.toString()}` as Route;
}
