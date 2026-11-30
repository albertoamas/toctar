import { cn } from "cn";

// El paso siguiente de una ficha de trabajo (Reserva, Orden; sistema-del-panel.md §3): recibir, empezar, marcar listo,
// avisar, entregar. Se toca de pie en el taller, con el celular en una mano: debajo del encabezado y grande, en el celular
// y en la computadora. El paso, rojo con `BOTON_PASO`; lo que acompaña al paso (entregar sin avisar, volver a avisar), al
// lado con borde y de tamaño normal. En el celular, uno debajo del otro.

/** El ancho del paso siguiente: a todo el ancho en el celular. Su alto es el tamaño `paso` del botón (56 px, también con el dedo). */
export const BOTON_PASO = "w-full sm:w-80";

export function PasoSiguiente({ children, enPie = false }: { children: React.ReactNode; /** En el pie fijo del celular (orden, 30/11): lado a lado. */ enPie?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center", enPie &&
          // Lado a lado y llenando el ancho; en un celular muy angosto, el de al lado baja a su fila antes que salirse
          "max-sm:w-full max-sm:flex-row max-sm:flex-wrap max-sm:items-stretch max-sm:gap-2 max-sm:*:flex-auto max-sm:[&_[data-slot=button]]:px-3 max-sm:[&_[data-slot=button]]:text-sm")}>
      {children}
    </div>
  );
}
