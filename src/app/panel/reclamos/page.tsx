import type { Metadata } from "next";
import { Suspense } from "react";
import { ImageIcon } from "lucide-react";
import { Cargando } from "@/componentes/panel/cargando";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { EstadoVacio } from "@/componentes/panel/estado-vacio";
import { PaginaPanel } from "@/componentes/panel/pagina-panel";
import { Pestanas } from "@/componentes/panel/pestanas";
import { TablaLista } from "@/componentes/panel/tabla-lista";
import { fechaConMes, fechaEnBolivia } from "@/lib/fechas";
import { exigirModulo } from "@/lib/sesion";
import { InsigniaEstado } from "@/modulos/reclamos/componentes/estado-reclamo";
import { listarReclamos } from "@/modulos/reclamos/consultas";
import { Paginacion } from "@/componentes/panel/paginacion";
import { conPagina, leerPagina } from "@/lib/paginacion";
import { aqui } from "@/lib/volver";

export const metadata: Metadata = { title: "Reclamos" };

// HU-17: reclamos que llegan desde el sitio, en una tabla (pedido 26): quién, la placa, qué pasó (el comienzo: es lo que
// dice si urge, recorrido visual del 01/12), cuándo, el servicio si lo indicó, las fotos y, en "Todos", el estado; toda la
// fila abre el reclamo. Dueño y encargado con el módulo "reclamos". Abre en "Pendientes", lo que hay que
// atender, como Cotizaciones (inventario-pantallas.md, cambio 4d); "Todos", con `?ver=todos`.
export default function PaginaReclamos({ searchParams }: PageProps<"/panel/reclamos">) {
  return (
    <PaginaPanel tipo="lista">
      <EncabezadoPagina titulo="Reclamos" />
      <Suspense fallback={<Cargando />}>
        <Lista searchParams={searchParams} />
      </Suspense>
    </PaginaPanel>
  );
}

async function Lista({ searchParams }: Pick<PageProps<"/panel/reclamos">, "searchParams">) {
  await exigirModulo("reclamos");
  const parametros = await searchParams;
  const { ver } = parametros;
  // Un enlace viejo con `?ver=pendientes` también abre los pendientes
  const soloPendientes = ver !== "todos";
  const { reclamos, total, pendientes, todos, pagina, paginas } = await listarReclamos({ soloPendientes, pagina: leerPagina(parametros.pagina) });
  const hoy = fechaEnBolivia();

  return (
    <>
      {/* Cuántos hay en cada una (pulido 5.1): los cuenta la base, no la página que se ve. Las dos con su número: con uno
          solo, en el celular quedaban a distinta altura (01/12) */}
      <Pestanas
        etiqueta="Filtrar reclamos"
        activa={soloPendientes ? "/panel/reclamos" : "/panel/reclamos?ver=todos"}
        pestanas={[
          { href: "/panel/reclamos", texto: "Pendientes", cuenta: pendientes },
          { href: "/panel/reclamos?ver=todos", texto: "Todos", cuenta: todos },
        ]}
      />
      {reclamos.length === 0 ? (
        <EstadoVacio>
          {soloPendientes ? "No hay reclamos pendientes." : "Todavía no llegó ningún reclamo. Llegan desde la página Garantía y reclamos del sitio."}
        </EstadoVacio>
      ) : (
        <TablaLista
          desde={aqui("/panel/reclamos", parametros)}
          etiqueta="Reclamos"
          columnas={[
            { titulo: "Nombre", ancho: "minmax(0,1fr)", movil: "titulo" },
            // En "Pendientes", la placa arriba a la derecha en el celular; en "Todos", ahí va el estado
            { titulo: "Placa", ancho: "6.5rem", movil: soloPendientes ? "estado" : "par" },
            { titulo: "Qué pasó", ancho: "minmax(0,2.4fr)", movil: "detalle" },
            { titulo: "Fecha", ancho: "5.5rem", movil: "par" },
            // Solo si alguno lo indicó o trae fotos: una columna de "No indicó" o vacía no decía nada
            { titulo: "Servicio", ancho: "minmax(0,1fr)", movil: "par", ocultarSiVacia: true },
            { titulo: "Fotos", ancho: "5rem", movil: "par", ocultarSiVacia: true },
            // En "Pendientes" todos lo son: el estado lo dice la pestaña
            ...(soloPendientes ? [] : [{ titulo: "Estado", ancho: "7rem", movil: "estado" as const }]),
          ]}
          filas={reclamos.map((r) => ({
            href: `/panel/reclamos/${r.id}`,
            celdas: [
              <span key="n" className="font-semibold">
                {r.nombre}
              </span>,
              <span key="p" className="tt-placa">
                {r.placa}
              </span>,
              // Dos renglones en el celular, uno en la tabla
              <span key="q" className="line-clamp-2 text-tinta @2xl:line-clamp-1">
                {r.descripcion}
              </span>,
              fechaConMes(fechaEnBolivia(r.createdAt), hoy),
              r.servicio,
              r.fotos > 0 ? (
                <span key="f" className="inline-flex items-center gap-1">
                  <ImageIcon className="size-4 text-tinta-suave" aria-hidden />
                  {r.fotos === 1 ? "1 foto" : `${r.fotos} fotos`}
                </span>
              ) : null,
              ...(soloPendientes ? [] : [<InsigniaEstado key="e" estado={r.estado} />]),
            ],
          }))}
        />
      )}
      <Paginacion pagina={pagina} paginas={paginas} total={total} nombre={["reclamo", "reclamos"]} enlace={(p) => conPagina("/panel/reclamos", parametros, p)} />
    </>
  );
}
