import { PASOS_TRABAJO, PRIMER_PASO_SIN_COTIZACION } from "@/modulos/agenda/pasos";
import { PasosFlujo } from "./pasos-flujo";

// En qué paso está un trabajo, de la cotización a la entrega (pedido 31, etapas/P31-flujo-de-un-trabajo.md §7). Va
// arriba de la cotización, de la reserva y de la orden, con las barras de PasosFlujo. Una reserva sin cotización empieza
// en "Reservada".

export function PasosTrabajo(props: {
  paso: number;
  conCotizacion?: boolean;
  /** En el encabezado de la ficha. */
  compacto?: boolean;
  /** Con `compacto`: el estado en lugar del nombre del paso ("Recibida" en lugar de "En el taller"). */
  estado?: string;
}) {
  const { paso, conCotizacion = true, compacto, estado } = props;
  const desde = conCotizacion ? 0 : PRIMER_PASO_SIN_COTIZACION;
  return <PasosFlujo pasos={PASOS_TRABAJO.slice(desde)} actual={paso - desde} etiqueta="Pasos del trabajo" compacto={compacto} estado={estado} />;
}
