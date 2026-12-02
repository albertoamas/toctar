"use client";

import { useActionState, useCallback, useRef, useState } from "react";
import { ClipboardCheckIcon } from "lucide-react";
import { useFocoEnError } from "@/componentes/foco-en-error";
import { Campo, MensajeError } from "@/componentes/panel/campo";
import { AvisoAlSalir } from "@/componentes/panel/cambios-sin-guardar";
import { PieFormulario } from "@/componentes/panel/pie-formulario";
import { BOTON_PASO } from "@/componentes/panel/paso-siguiente";
import { Button } from "@/componentes/ui/button";
import { Textarea } from "@/componentes/ui/textarea";
import type { EstadoFormulario } from "@/lib/formularios";
import { recibirVehiculo } from "../acciones/recepcion";
import type { TipoDetalle } from "@/db/esquema/trabajos";
import { NOMBRE_DETALLE } from "../reglas";
import { FirmaDelCliente } from "./firma-del-cliente";
import { useFaltanChecklist } from "./checklist-recepcion";
import { aSalvo } from "@/componentes/panel/avisos";

// HU-33: recibir el vehículo (RF-40). Cómo llegó lo dice el checklist (pedido 12), con la foto de cada detalle; aquí van
// las observaciones (pedido 32: sin técnico asignado). El servidor no recibe con partes del checklist sin revisar.
// Pedido 60: al final, el cliente firma que el vehículo llega como dice el checklist (lo anotado, arriba del recuadro), o
// "El cliente no puede firmar" con el motivo, como al entregar.

/** Un detalle anotado en el checklist, para lo que firma el cliente. */
type DetalleAnotado = { parte: string; tipo: TipoDetalle | null; nota: string | null };

export function FormularioRecepcion(props: {
  trabajoId: number;
  /** Partes del checklist sin revisar. */
  faltan: number;
  /** De dónde se vino: la orden recibida vuelve ahí (pedido 43). */
  volver: string | null;
  /** El nombre del cliente: quien suele firmar. */
  cliente: string;
  /** Las partes con un detalle (rayón, golpe…): lo que el cliente firma. */
  detalles: DetalleAnotado[];
}) {
  const { trabajoId, faltan, volver, cliente, detalles } = props;
  // La firma vive en el estado (no es un campo del formulario): se suma al enviar, como archivo
  const [firma, setFirma] = useState<Blob | null>(null);
  const alCambiarFirma = useCallback((f: Blob | null) => setFirma(f), []);
  const [estado, accion, enviando] = useActionState<EstadoFormulario, FormData>(aSalvo(async (previo, datos) => {
    if (firma && !datos.get("sinFirma")) datos.set("firma", new File([firma], "firma.png", { type: "image/png" }));
    return recibirVehiculo(previo, datos);
  }), {});
  const formulario = useRef<HTMLFormElement>(null);
  useFocoEnError(formulario, estado);
  const e = estado.errores ?? {};
  const faltanAhora = useFaltanChecklist(faltan);
  // Controlado: React reinicia el formulario al terminar la acción y así lo escrito no se pierde tras un error
  const [observaciones, setObservaciones] = useState("");

  return (
    <form ref={formulario} action={accion} className="flex flex-col gap-6" noValidate aria-label="Recibir vehículo">
      <input type="hidden" name="id" value={trabajoId} />
      {volver && <input type="hidden" name="volver" value={volver} />}
      {estado.mensaje && !estado.ok && <MensajeError id="recepcion-error">{estado.mensaje}</MensajeError>}
      {/* Las observaciones en su tarjeta y el botón fuera, al pie, como en los otros pasos (C7 §5.3, 18/11) */}
      <div className="tt-formulario-panel">
        <Campo id="observaciones" etiqueta="Observaciones" opcional error={e.observaciones} ayuda="Lo que no está en el checklist: objetos que deja el cliente, lo que pidió…">
          <Textarea
            id="observaciones"
            name="observaciones"
            rows={4}
            value={observaciones}
            onChange={(ev) => setObservaciones(ev.target.value)}
            aria-invalid={!!e.observaciones}
            aria-describedby={e.observaciones ? "observaciones-error" : "observaciones-ayuda"}
          />
        </Campo>
      </div>
      <FirmaDelCliente cliente={cliente} etiquetaNombre="Nombre de quien deja el vehículo" ayudaMotivo="Por ejemplo: lo dejó un chofer." alCambiarFirma={alCambiarFirma} errores={e}>
        <LoQueFirma detalles={detalles} />
      </FirmaDelCliente>
      {/* En el celular, fijo abajo: a mano aunque el teclado esté abierto en las observaciones (pulido 11.3) */}
      <AvisoAlSalir formulario={formulario} estado={estado} ademas={!!firma} />
      <PieFormulario>
        {/* El paso que cierra el flujo, grande como el paso siguiente de Reserva y Orden (pulido de Recibir, 09/11). No se
            desactiva: tocado antes, el servidor dice qué falta; al lado, cuántas quedan */}
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <Button type="submit" size="paso" disabled={enviando} className={BOTON_PASO}>
            <ClipboardCheckIcon />
            {enviando ? "Recibiendo…" : "Recibir vehículo"}
          </Button>
          {faltanAhora > 0 && (
            <p className="text-sm text-tinta-suave">
              {faltanAhora === 1 ? "Falta 1 parte del checklist" : `Faltan ${faltanAhora} partes del checklist`}
            </p>
          )}
        </div>
      </PieFormulario>
    </form>
  );
}

/** Lo que el cliente firma: las partes con un detalle, o que llega sin ninguno. */
function LoQueFirma({ detalles }: { detalles: DetalleAnotado[] }) {
  if (detalles.length === 0) return <p className="text-sm text-tinta-suave">Firma que el vehículo llega sin detalles en el checklist.</p>;
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <p className="text-tinta-suave">Firma que el vehículo llega con {detalles.length === 1 ? "este detalle" : "estos detalles"}:</p>
      <ul aria-label="Detalles que firma el cliente" className="list-disc pl-5">
        {detalles.map((d, i) => (
          <li key={i}>
            <span className="font-semibold">{d.parte}</span>: {d.tipo === "otro" && d.nota ? d.nota : d.tipo ? NOMBRE_DETALLE[d.tipo].toLowerCase() : "detalle"}
          </li>
        ))}
      </ul>
    </div>
  );
}
