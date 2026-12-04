import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleHelpIcon, ExternalLinkIcon, HouseIcon, ImagesIcon, LayoutTemplateIcon, MapPinIcon, ShieldCheckIcon, UsersIcon } from "lucide-react";
import { Cargando } from "@/componentes/panel/cargando";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { PaginaPanel } from "@/componentes/panel/pagina-panel";
import { TarjetasSeccion } from "@/componentes/panel/tarjetas-seccion";
import { buttonVariants } from "@/componentes/ui/button";
import { cn } from "cn";
import { exigirModulo } from "@/lib/sesion";

export const metadata: Metadata = { title: "Sitio web" };

// Sitio web (pedido 26): "¿Qué quieres cambiar?" con una tarjeta por cada parte del sitio. Cada página del sitio
// (portada, nosotros, contacto) es su propia tarjeta: el dueño entra directo a sus textos. Dueño o encargado con el
// permiso "sitio".
// Recorrido visual (04/12): Portada, Servicios y Galería primero (la galería, que se cambia cada semana, estaba en el
// puesto 6), después las páginas que casi no se tocan; "Ver el sitio" arriba (era el único camino del panel al sitio, fuera de la ficha de un servicio), y Servicios con
// el ícono de una página (la etiqueta era la misma de "Catálogo y precios" en el menú).
export default function PaginaSitioWeb() {
  return (
    <PaginaPanel tipo="portada">
      <Suspense fallback={<Cargando />}>
        <Contenido />
      </Suspense>
    </PaginaPanel>
  );
}

async function Contenido() {
  await exigirModulo("sitio");
  return (
    <>
      <EncabezadoPagina
        titulo="Sitio web"
        accion={
          <a href="/" target="_blank" rel="noopener" className={cn(buttonVariants({ variant: "outline" }))}>
            <ExternalLinkIcon />
            Ver el sitio
          </a>
        }
      >
        ¿Qué quieres cambiar?
      </EncabezadoPagina>
      <TarjetasSeccion
        etiqueta="Partes del sitio web"
        tarjetas={[
          { href: "/panel/sitio/textos?pagina=inicio", icono: HouseIcon, titulo: "Portada", descripcion: "El título, la frase, la foto del taller y el antes y después." },
          { href: "/panel/sitio/servicios", icono: LayoutTemplateIcon, titulo: "Servicios", descripcion: "La página de cada servicio: textos, fotos y su orden." },
          { href: "/panel/sitio/galeria", icono: ImagesIcon, titulo: "Galería", descripcion: "Las fotos de antes y después de los trabajos." },
          { href: "/panel/sitio/textos?pagina=nosotros", icono: UsersIcon, titulo: "Nosotros", descripcion: "La historia del taller y la foto del equipo." },
          { href: "/panel/sitio/textos?pagina=contacto", icono: MapPinIcon, titulo: "Contacto", descripcion: "El texto de la página de contacto." },
          { href: "/panel/sitio/preguntas", icono: CircleHelpIcon, titulo: "Preguntas frecuentes", descripcion: "Las preguntas y respuestas que se ven en el sitio." },
          // Pedido 49: al final, como en el pie del sitio
          { href: "/panel/sitio/textos?pagina=privacidad", icono: ShieldCheckIcon, titulo: "Privacidad", descripcion: "Qué datos guarda el taller y para qué." },
        ]}
      />
    </>
  );
}
