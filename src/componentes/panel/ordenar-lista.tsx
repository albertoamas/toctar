import { useState, useTransition } from "react";
import { ArrowUpDownIcon, ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useHidratado } from "@/componentes/hidratado";
import { avisarResultado } from "@/componentes/panel/avisos";
import { ModalFormulario } from "@/componentes/panel/modal-formulario";
import { CancelarModal, PieModal } from "@/componentes/panel/modal-pie";
import { cn } from "cn";
import { Insignia } from "@/componentes/panel/insignia";
import { Button } from "@/componentes/ui/button";
import type { EstadoFormulario } from "@/lib/formularios";
import type { Direccion } from "@/lib/orden";

// Componente de cliente: se usa dentro de otros componentes de cliente (recibe funciones como props).
// "Cambiar orden" de una lista del panel (pulido 13.21; también Preguntas frecuentes, 13.24): ordenar es poco frecuente,
// así que las flechas no van en cada fila sino en este modal, apiladas y en gris como en el editor de listas. Cada
// movimiento se guarda al momento ("Listo" cierra).

type Props = {
  /** `oculto`: tiene su lugar pero no sale en el sitio; se marca. */
  elementos: { id: number; nombre: string; oculto?: boolean }[];
  /** La acción del servidor que mueve uno. */
  mover: (datos: { id: number; direccion: Direccion }) => Promise<EstadoFormulario>;
  /** De qué es: "Orden de los servicios". */
  etiqueta: string;
  /** Dónde se usa ese orden; por defecto, el sitio. */
  descripcion?: string;
  /** El título del modal; por defecto, "Orden en el sitio". */
  titulo?: string;
};

export function OrdenarLista({ elementos, mover, etiqueta, descripcion = "En este orden salen en el sitio. Las ocultas guardan su lugar.", titulo = "Orden en el sitio" }: Props) {
  const hidratado = useHidratado();
  const [abierto, setAbierto] = useState(false);
  const [pendiente, iniciar] = useTransition();
  const moverUno = (id: number, direccion: Direccion) => {
    if (pendiente) return;
    iniciar(async () => {
      const r = await mover({ id, direccion });
      // Si sale bien no hace falta aviso: la lista se reordena a la vista
      if (!r.ok) avisarResultado(r);
    });
  };

  return (
    <>
      <Button type="button" variant="outline" disabled={!hidratado} onClick={() => setAbierto(true)}>
        <ArrowUpDownIcon />
        Cambiar orden
      </Button>
      <ModalFormulario titulo={titulo} abierto={abierto} alCambiar={setAbierto}>
        <p className="text-sm text-tinta-suave">{descripcion}</p>
        <ol aria-label={etiqueta} className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {elementos.map((e, i) => (
            <li key={e.id} className="flex items-center gap-2 py-1 pr-1 pl-3">
              <span aria-hidden className="w-5 shrink-0 text-right text-sm text-tinta-suave tabular-nums">
                {i + 1}.
              </span>
              <span className={cn("flex min-w-0 flex-1 flex-wrap items-center gap-x-2", e.oculto && "text-tinta-suave")}>
                {e.nombre}
                {e.oculto && <Insignia>Oculta</Insignia>}
              </span>
              <FlechasOrden nombre={e.nombre} primero={i === 0} ultimo={i === elementos.length - 1} alMover={(direccion) => moverUno(e.id, direccion)} />
            </li>
          ))}
        </ol>
        <PieModal>
          <CancelarModal texto="Listo" />
        </PieModal>
      </ModalFormulario>
    </>
  );
}

/**
 * Subir y bajar de una fila, lado a lado y con aire entre los dos (recorrido visual, 04/12: pegados parecían un solo
 * botón partido y con el dedo se tocaba el otro). La usan "Cambiar orden" y las listas de Configuración.
 */
export function FlechasOrden({ nombre, primero, ultimo, alMover, className }: { nombre: string; primero: boolean; ultimo: boolean; alMover: (direccion: Direccion) => void; className?: string }) {
  return (
    <span className={cn("flex shrink-0 gap-2 text-tinta-suave", className)}>
      <Flecha nombre={nombre} direccion="subir" tope={primero} alTocar={() => alMover("subir")} />
      <Flecha nombre={nombre} direccion="bajar" tope={ultimo} alTocar={() => alMover("bajar")} />
    </span>
  );
}

/**
 * aria-disabled y no disabled: un botón deshabilitado pierde el foco, y con el teclado habría que volver a buscar la
 * fila después de cada movimiento (como en el visor de fotos). En el tope, se atenúa y no hace nada.
 */
function Flecha({ nombre, direccion, tope, alTocar }: { nombre: string; direccion: Direccion; tope: boolean; alTocar: () => void }) {
  const Icono = direccion === "subir" ? ChevronUpIcon : ChevronDownIcon;
  return (
    <Button
      type="button"
      variant="accion"
      size="icon"
      aria-disabled={tope || undefined}
      aria-label={`${direccion === "subir" ? "Subir" : "Bajar"} ${nombre}`}
      onClick={() => !tope && alTocar()}
      className="aria-disabled:cursor-default aria-disabled:opacity-40"
    >
      <Icono />
    </Button>
  );
}
