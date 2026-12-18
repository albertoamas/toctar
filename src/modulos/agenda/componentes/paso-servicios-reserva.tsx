import { ArrowLeftIcon, PlusIcon } from "lucide-react";
import { SeccionFormulario } from "@/componentes/panel/seccion-formulario";
import { Button } from "@/componentes/ui/button";
import type { OpcionServicio } from "@/modulos/cotizaciones/consultas/servicios";
import { LineasServicio, type Linea } from "@/modulos/cotizaciones/componentes/lineas-servicio";
import { PASO_SERVICIOS } from "../pasos-reserva";

// El paso Servicios de la reserva directa (pedido 41). Con cotizaciones del vehículo: o se usa una, o se arma sin
// cotización. Al elegir "Reserva sin cotización", la lista de cotizaciones se va (20/11, a pedido del dueño: seguía arriba
// y confundía) y queda solo el formulario, con "Usar una de sus cotizaciones" para volver.

export function PasoServiciosReserva({
  paso,
  opciones,
  lineas,
  alCambiarLineas,
  errores,
  cotizaciones,
  armando,
  alUsarCotizacion,
  alArmar,
}: {
  paso: number;
  opciones: OpcionServicio[];
  lineas: Linea[];
  alCambiarLineas: (lineas: Linea[]) => void;
  errores: Partial<Record<string, string>>;
  /** Las cotizaciones del vehículo para reservar; sin ellas, solo los servicios. */
  cotizaciones?: React.ReactNode;
  /** Se está armando sin cotización (o sus servicios tienen errores): se ve el formulario. */
  armando: boolean;
  /** "Usar una de sus cotizaciones": deja lo armado y vuelve a la lista. */
  alUsarCotizacion: () => void;
  /** "Reserva sin cotización". */
  alArmar: () => void;
}) {
  const servicios = (
    <SeccionFormulario titulo="Servicios" claseContenido="gap-4">
      <LineasServicio opciones={opciones} lineas={lineas} onChange={alCambiarLineas} errores={errores} conFilaLista />
    </SeccionFormulario>
  );
  return (
    <div data-paso={PASO_SERVICIOS} hidden={paso !== PASO_SERVICIOS} className="flex flex-col gap-6">
      {!cotizaciones ? (
        servicios
      ) : armando ? (
        <>
          <div>
            <Button type="button" variant="accion" onClick={alUsarCotizacion}>
              <ArrowLeftIcon />
              Usar una de sus cotizaciones
            </Button>
          </div>
          {servicios}
        </>
      ) : (
        <>
          {cotizaciones}
          <div>
            <Button type="button" variant="outline" onClick={alArmar}>
              <PlusIcon />
              Reserva sin cotización
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
