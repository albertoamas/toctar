import { useState } from "react";
import { Campo, MensajeError } from "@/componentes/panel/campo";
import { CabeceraTarjeta } from "@/componentes/panel/cabecera-seccion";
import { PanelFirma } from "@/componentes/panel/panel-firma";
import { Checkbox } from "@/componentes/ui/checkbox";
import { Input } from "@/componentes/ui/input";
import { Textarea } from "@/componentes/ui/textarea";

// La tarjeta "Firma del cliente" de Recibir (pedido 60) y Entregar (pedido 13): el recuadro para firmar con el dedo, el
// nombre de quien firma (llega el del cliente; se cambia si viene otra persona) y, en chico, "El cliente no puede firmar"
// con el motivo. La imagen no es un campo del formulario: el formulario la recibe con `alCambiarFirma` y la suma al
// enviar; el nombre, la casilla y el motivo sí van en él (firmaNombre, sinFirma, sinFirmaMotivo).

type Props = {
  /** El nombre del cliente: quien suele firmar. */
  cliente: string;
  /** "Nombre de quien recibe", "Nombre de quien deja el vehículo". */
  etiquetaNombre: string;
  /** La ayuda del motivo: "Por ejemplo: retiró otra persona." */
  ayudaMotivo: string;
  alCambiarFirma: (firma: Blob | null) => void;
  errores: Record<string, string | undefined>;
  /** Lo que el cliente firma, arriba del recuadro (al recibir, lo anotado en el checklist). */
  children?: React.ReactNode;
};

export function FirmaDelCliente({ cliente, etiquetaNombre, ayudaMotivo, alCambiarFirma, errores: e, children }: Props) {
  const [sinFirma, setSinFirma] = useState(false);
  // Controlados: React reinicia el formulario al terminar la acción y así nada se pierde tras un error
  const [nombre, setNombre] = useState(cliente);
  const [motivo, setMotivo] = useState("");

  return (
    // El título adentro de la tarjeta, como el resto del paso (sistema-del-panel.md §2, 18/11)
    <section aria-labelledby="firma-titulo" className="tt-tarjeta-panel flex flex-col">
      {/* Sin la frase de ayuda (21/11): "Firme aquí" ya va dentro del recuadro */}
      <CabeceraTarjeta id="firma" titulo="Firma del cliente" />
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        {children}
        {sinFirma && <input type="hidden" name="sinFirma" value="on" />}
        {!sinFirma && (
          <>
            <PanelFirma alCambiar={alCambiarFirma} etiqueta="Recuadro para la firma del cliente" invalido={!!e.firma} describedBy={e.firma ? "firma-error" : undefined} />
            {e.firma && <MensajeError id="firma-error">{e.firma}</MensajeError>}
            <Campo id="firmaNombre" etiqueta={etiquetaNombre} error={e.firmaNombre}>
              <Input
                id="firmaNombre"
                name="firmaNombre"
                value={nombre}
                onChange={(ev) => setNombre(ev.target.value)}
                autoComplete="off"
                aria-invalid={!!e.firmaNombre}
                aria-describedby={e.firmaNombre ? "firmaNombre-error" : undefined}
                className="max-w-md"
              />
            </Campo>
          </>
        )}
        {/* La excepción, en chico (21/11): antes pesaba lo mismo que la firma */}
        <label htmlFor="sinFirma" className="flex min-h-11 cursor-pointer items-center gap-3 self-start text-sm text-tinta-suave">
          <Checkbox
            id="sinFirma"
            checked={sinFirma}
            onCheckedChange={(si) => {
              setSinFirma(si === true);
              // La firma que había no se envía: al volver, el recuadro empieza vacío
              if (si) alCambiarFirma(null);
            }}
          />
          <span>El cliente no puede firmar</span>
        </label>
        {sinFirma && (
          <Campo id="sinFirmaMotivo" etiqueta="Motivo" error={e.sinFirmaMotivo} ayuda={ayudaMotivo}>
            <Textarea
              id="sinFirmaMotivo"
              name="sinFirmaMotivo"
              rows={2}
              value={motivo}
              onChange={(ev) => setMotivo(ev.target.value)}
              aria-invalid={!!e.sinFirmaMotivo}
              aria-describedby={e.sinFirmaMotivo ? "sinFirmaMotivo-error" : "sinFirmaMotivo-ayuda"}
            />
          </Campo>
        )}
      </div>
    </section>
  );
}
