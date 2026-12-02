import Link from "next/link";
import { cn } from "cn";
import { ArrowRightIcon } from "lucide-react";
import type { ServicioPublico } from "@/modulos/sitio/publico";
import { FotoOReemplazo } from "./foto-o-reemplazo";
import { FotoResponsiva } from "./foto-responsiva";

// Componente TarjetaServicio del Design System (HU-10). Sin precios (RN-10). Toda la tarjeta se toca.
// Una sola en todo el sitio (pulido de Servicios, 21/11): la portada, la lista de Servicios y "Otros servicios" al pie de
// cada servicio. La foto entera con el nombre encima, sobre un degradado oscuro, y una flecha en la esquina (antes, una
// caja gris con "Ver el servicio" repetido, y otra distinta en la portada). `principal`, más grande y con su resumen: el
// primero de la lista y los dos primeros de la portada.
/** Lo que ocupa la foto: la destacada, media pantalla desde la tableta; las demás, de dos a cuatro por fila. */
const TAMANO_PRINCIPAL = "(min-width: 768px) 50vw, 100vw";
const TAMANO_COMUN = "(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw";

export function TarjetaServicio({ servicio, nivel = 3, principal = false }: { servicio: ServicioPublico; nivel?: 2 | 3; principal?: boolean }) {
  const Titulo = nivel === 2 ? "h2" : "h3";
  return (
    <article className={cn("tt-tarjeta tt-tarjeta--foto", principal && "tt-tarjeta--principal")}>
      <div className="tt-tarjeta__media">
        {/* Con sus versiones (02/12, PageSpeed): el navegador baja la del tamaño que ocupa; antes la destacada bajaba la de
            1600 px para mostrarla a unos 600 */}
        {servicio.foto ? (
          <FotoResponsiva foto={servicio.foto} alt="" sizes={principal ? TAMANO_PRINCIPAL : TAMANO_COMUN} className="size-full object-cover" />
        ) : (
          <FotoOReemplazo foto={null} alt="" />
        )}
      </div>
      <div className="tt-tarjeta__cuerpo">
        <Titulo className="tt-tarjeta__titulo">{servicio.nombre}</Titulo>
        <p className="tt-tarjeta__resumen">{servicio.resumen}</p>
        <span aria-hidden className="tt-tarjeta__flecha">
          <ArrowRightIcon className="size-5" />
        </span>
      </div>
      {/* Fuera del cuerpo: así cubre toda la tarjeta y no solo el texto */}
      <Link href={`/servicios/${servicio.slug}`} className="tt-tarjeta__enlace" aria-label={`Ver el servicio: ${servicio.nombre}`} />
    </article>
  );
}
