"use client";

import { useActionState, useRef, useTransition } from "react";
import { useFocoEnError } from "@/componentes/foco-en-error";
import { avisarResultado, conAviso } from "@/componentes/panel/avisos";
import { Campo, MensajeError } from "@/componentes/panel/campo";
import { CampoMonto } from "@/componentes/panel/campo-monto";
import { useCerrarModal } from "@/componentes/panel/modal-contexto";
import { CancelarModal, PieModal } from "@/componentes/panel/modal-pie";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import { Label } from "@/componentes/ui/label";
import { Textarea } from "@/componentes/ui/textarea";
import type { EstadoFormulario } from "@/lib/formularios";
import type { Tamano } from "@/modulos/configuracion/consultas";
import { cambiarEstadoVariante, guardarOpcion } from "../acciones";
import type { VarianteCatalogo } from "../consultas";
import { mostrarMonto, type Monto } from "../reglas";

// La ventana de una opción (recorrido visual, 04/12): todo lo suyo junto, en un solo "Guardar opción" (guardarOpcion).
// Antes eran tres ventanas: el nombre en "Editar opciones", los días en los datos del servicio y los precios en "Editar
// precios". Va en el modal de OpcionesServicio y lo cierra al guardar.
// - Agregar (sin `opcion`): nombre, descripción, precios y días, que empiezan con los del servicio.
// - Con una sola opción (`sola`), sin nombre ni descripción: sus precios y sus días son los del servicio (hallazgo 2).
// - "Desactivar opción", chico al final: no se borra (D-6), y se reactiva desde la ficha.
// Solo los campos (recorrido visual, 04/12): sin "Ver historial" ni líneas de ayuda; un precio vacío dice en el campo
// "Según evaluación". Los precios anteriores se siguen guardando (D-3).

type Props = {
  servicioId: number;
  opcion?: VarianteCatalogo;
  sola: boolean;
  puedeDesactivar: boolean;
  diasIniciales: number;
  tamanos: Tamano[];
};

export function FormularioOpcion({ servicioId, opcion, sola, puedeDesactivar, diasIniciales, tamanos }: Props) {
  const cerrar = useCerrarModal();
  const [estado, accion, enviando] = useActionState<EstadoFormulario, FormData>(
    conAviso(guardarOpcion, (r) => r.ok && cerrar()),
    {},
  );
  const formulario = useRef<HTMLFormElement>(null);
  useFocoEnError(formulario, estado);
  const v = estado.valores;
  const e = estado.errores ?? {};

  return (
    <form ref={formulario} action={accion} className="flex flex-col gap-6" noValidate aria-label={opcion ? `Opción ${opcion.nombre}` : "Nueva opción"}>
      <input type="hidden" name="servicioId" value={servicioId} />
      {opcion && <input type="hidden" name="id" value={opcion.id} />}
      {sola && opcion ? (
        <>
          <input type="hidden" name="nombre" value={opcion.nombre} />
          <input type="hidden" name="descripcion" value={opcion.descripcion ?? ""} />
        </>
      ) : (
        <>
          <Campo id="opcion-nombre" etiqueta="Nombre" error={e.nombre}>
            <Input id="opcion-nombre" name="nombre" autoComplete="off" defaultValue={v?.nombre ?? opcion?.nombre ?? ""} aria-invalid={!!e.nombre} className="max-w-sm" />
          </Campo>
          <Campo id="opcion-descripcion" etiqueta="Descripción" opcional error={e.descripcion}>
            <Textarea id="opcion-descripcion" name="descripcion" rows={2} placeholder="Ej.: Capa más densa, más años de protección" defaultValue={v?.descripcion ?? opcion?.descripcion ?? ""} aria-invalid={!!e.descripcion} />
          </Campo>
        </>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">Precios</legend>
        {/* Una fila por tamaño: el nombre a la izquierda y el monto a la derecha, alineados aunque el nombre ocupe dos líneas */}
        <div className="flex flex-col divide-y divide-border">
          {tamanos.map((t) => {
            const nombre = `precio-${t.id}`;
            const id = `opcion-${nombre}`;
            const vigente: Monto | undefined = opcion?.precios[t.id];
            return (
              <div key={t.id} className="flex flex-col gap-1 py-2">
                <div className="flex items-center justify-between gap-4">
                  <Label htmlFor={id} className="min-w-0 font-normal">
                    {t.nombre}
                  </Label>
                  {/* Ancho fijo: un nombre de dos líneas no achica el campo, y todos quedan en columna */}
                  <div className="w-40 shrink-0">
                    <CampoMonto
                      id={id}
                      name={nombre}
                      // Vacío, el mismo campo dice qué queda: sin la línea de ayuda (recorrido visual, 04/12)
                      placeholder="Según evaluación"
                      defaultValue={v ? v[nombre] : vigente ? mostrarMonto(vigente) : ""}
                      aria-invalid={!!e[nombre]}
                      aria-describedby={e[nombre] ? `${id}-error` : undefined}
                    />
                  </div>
                </div>
                {e[nombre] && <MensajeError id={`${id}-error`}>{e[nombre]}</MensajeError>}
              </div>
            );
          })}
        </div>
      </fieldset>

      {/* Los días, una fila como las de los precios */}
      <div className="-mt-4 flex flex-col gap-1 border-t border-border py-2">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="opcion-dias" className="min-w-0 font-normal">
            Días en el taller
          </Label>
          <div className="flex w-40 shrink-0 items-center gap-2">
            <Input id="opcion-dias" name="dias" inputMode="numeric" autoComplete="off" defaultValue={v?.dias ?? diasIniciales} aria-invalid={!!e.dias} aria-describedby={e.dias ? "opcion-dias-error" : undefined} />
            <span className="text-tinta-suave">días</span>
          </div>
        </div>
        {e.dias && <MensajeError id="opcion-dias-error">{e.dias}</MensajeError>}
      </div>

      {opcion && puedeDesactivar && <Desactivar servicioId={servicioId} opcion={opcion} alTerminar={cerrar} />}

      <PieModal>
        <Button type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : opcion ? (sola ? "Guardar precios" : "Guardar opción") : "Agregar opción"}
        </Button>
        <CancelarModal />
      </PieModal>
    </form>
  );
}

/** Deja de ofrecerse; no se borra (D-6): sus precios quedan y se reactiva desde la ficha. */
function Desactivar({ servicioId, opcion, alTerminar }: { servicioId: number; opcion: VarianteCatalogo; alTerminar: () => void }) {
  const [pendiente, iniciar] = useTransition();
  return (
    <div className="-mt-2">
      <Button
        type="button"
        variant="accion"
        className="text-rojo-texto hover:text-rojo-texto"
        disabled={pendiente}
        aria-label={`Desactivar ${opcion.nombre}`}
        onClick={() =>
          iniciar(async () => {
            const r = await cambiarEstadoVariante({ servicioId, id: opcion.id, activo: false });
            avisarResultado(r);
            if (r.ok) alTerminar();
          })
        }
      >
        {pendiente ? "Desactivando…" : "Desactivar opción"}
      </Button>
    </div>
  );
}

