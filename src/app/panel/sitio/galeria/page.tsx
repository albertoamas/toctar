import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { Cargando } from "@/componentes/panel/cargando";
import { exigirModulo } from "@/lib/sesion";
import { BotonSubirFotos, GaleriaPanel } from "@/modulos/sitio/componentes/galeria-panel";
import { listarGaleria, opcionesServicio, portadaSinTrabajo } from "@/modulos/sitio/consultas";
import { trabajoDePortada } from "@/modulos/sitio/galeria";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { PaginaPanel } from "@/componentes/panel/pagina-panel";

export const metadata: Metadata = { title: "Galería" };

// HU-09: galería de antes y después. Dueño o encargado con el permiso "sitio".
export default function PaginaGaleria() {
  // Una lista (recorrido visual, 04/12): el filtro, a la misma distancia del título que en las demás listas
  return (
    <PaginaPanel tipo="lista">
      {/* "Subir fotos" junto al título, como la acción principal de las demás pantallas (recorrido visual, 04/12) */}
      <EncabezadoPagina
        titulo="Galería"
        volver={{ href: "/panel/sitio", texto: "Sitio web" }}
        accion={
          <Suspense fallback={null}>
            <Subir />
          </Suspense>
        }
      />
      <Suspense fallback={<Cargando />}>
        <Contenido />
      </Suspense>
    </PaginaPanel>
  );
}

/** Los servicios, una vez por pedido aunque los lean el botón y la galería. */
const servicios = cache(async () => {
  await exigirModulo("sitio");
  return opcionesServicio();
});

async function Subir() {
  return <BotonSubirFotos servicios={await servicios()} />;
}

async function Contenido() {
  // Primero el permiso (lo pide `servicios`), después las fotos
  const lista = await servicios();
  const [items, sinTrabajo] = await Promise.all([listarGaleria(), portadaSinTrabajo()]);
  return (
    <GaleriaPanel
      servicios={lista}
      // El que de verdad se ve en la portada: el elegido o, si no hay, el primero con antes de lo que se ve en el sitio
      portadaId={trabajoDePortada(items.filter((i) => i.enSitio), sinTrabajo)?.id ?? null}
      items={items.map((i) => ({
        id: i.id,
        servicioId: i.servicioId,
        servicio: i.servicio,
        descripcion: i.descripcion,
        visible: i.visible,
        enSitio: i.enSitio,
        antes: i.antes,
        despues: i.despues,
      }))}
    />
  );
}
