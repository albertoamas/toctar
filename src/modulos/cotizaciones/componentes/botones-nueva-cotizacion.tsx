import Link from "next/link";
import { GRIS_SIN_ELEGIR } from "@/componentes/panel/lista-con-nuevo";
import { PieFormulario } from "@/componentes/panel/pie-formulario";
import { Button, buttonVariants } from "@/componentes/ui/button";
import { conDesde } from "@/lib/volver";
import { PASO_CLIENTE, PASO_SERVICIOS } from "../pasos";

// El pie de Nueva cotización: el total (en Servicios) y los botones del paso ("Atrás", "Siguiente: …" o "Crear
// cotización"), fijo abajo en el celular y pegado abajo en la computadora mientras se baja (PieFormulario).

export function BotonesNuevaCotizacion({
  paso,
  primerPaso,
  clienteNuevo,
  volver,
  total,
  enviando,
  preparandoFoto,
  volverA,
  alSiguiente,
  sinElegir,
}: {
  paso: number;
  /** El primer paso de esta pantalla: el cliente o, con uno registrado, el vehículo. */
  primerPaso: number;
  clienteNuevo: boolean;
  volver?: string | null;
  /** El total de la cotización, para el paso de los servicios. */
  total: React.ReactNode;
  enviando: boolean;
  preparandoFoto: boolean;
  volverA: (paso: number) => void;
  /** "Siguiente: …": revisa el paso y sigue (o lleva al cliente registrado que se eligió). */
  alSiguiente: () => void;
  /** El cliente o el vehículo de la lista, todavía sin elegir. */
  sinElegir: boolean;
}) {
  return (
    <PieFormulario pegado>
      <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2">
        {paso === PASO_SERVICIOS && total}
        <div className="flex gap-2">
          {paso > primerPaso && (
            <Button type="button" variant="outline" disabled={enviando} onClick={() => volverA(paso - 1)}>
              Atrás
            </Button>
          )}
          {/* Con un cliente registrado, el vehículo es el primer paso de aquí: "Atrás" vuelve a buscar el cliente (20/11) */}
          {paso === primerPaso && !clienteNuevo && (
            <Link href={conDesde("/panel/cotizaciones/nueva", volver)} className={buttonVariants({ variant: "outline" })}>
              Atrás
            </Link>
          )}
          {/* Una key distinta en cada uno: si React reusara el botón, "Siguiente" se volvía "Crear cotización" durante
              el mismo toque y el navegador enviaba la cotización a medias */}
          {paso < PASO_SERVICIOS ? (
            <Button
              key="siguiente"
              type="button"
              // En gris hasta que se elige (24/11): el cliente (uno registrado o "Cliente nuevo") y el vehículo
              disabled={sinElegir}
              className={GRIS_SIN_ELEGIR}
              onClick={(ev) => {
                ev.preventDefault();
                alSiguiente();
              }}
            >
              {paso === PASO_CLIENTE ? "Siguiente: vehículo" : "Siguiente: servicios"}
            </Button>
          ) : (
            <Button key="crear" type="submit" disabled={enviando || preparandoFoto}>
              {preparandoFoto ? "Preparando la foto…" : enviando ? "Creando y generando el PDF…" : "Crear cotización"}
            </Button>
          )}
        </div>
      </div>
    </PieFormulario>
  );
}
