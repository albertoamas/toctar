"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { HistoryIcon } from "lucide-react";
import { useFocoEnError } from "@/componentes/foco-en-error";
import { avisarResultado, conAviso } from "@/componentes/panel/avisos";
import { Campo, MensajeError } from "@/componentes/panel/campo";
import { CampoMonto } from "@/componentes/panel/campo-monto";
import { useCerrarModal } from "@/componentes/panel/modal-contexto";
import { ModalFormulario } from "@/componentes/panel/modal-formulario";
import { CancelarModal, PieModal } from "@/componentes/panel/modal-pie";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import { Label } from "@/componentes/ui/label";
import { Textarea } from "@/componentes/ui/textarea";
import { formatearFechaHora } from "@/lib/fechas";
import type { EstadoFormulario } from "@/lib/formularios";
import type { Tamano } from "@/modulos/configuracion/consultas";
import { cambiarEstadoVariante, guardarOpcion, verHistorialPrecios } from "../acciones";
import type { CambioPrecio, VarianteCatalogo } from "../consultas";
import { mostrarMonto, type Monto } from "../reglas";

// La ventana de una opción (recorrido visual, 04/12): todo lo suyo junto, en un solo "Guardar opción" (guardarOpcion).
// Antes eran tres ventanas: el nombre en "Editar opciones", los días en los datos del servicio y los precios en "Editar
// precios". Va en el modal de OpcionesServicio y lo cierra al guardar.
// - Agregar (sin `opcion`): nombre, descripción, precios y días, que empiezan con los del servicio.
// - Con una sola opción (`sola`), sin nombre ni descripción: sus precios y sus días son los del servicio (hallazgo 2).
// - "Desactivar opción", al final y aparte del pie: no se borra (D-6), y se reactiva desde la ficha.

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
          <Campo id="opcion-descripcion" etiqueta="Descripción" opcional error={e.descripcion} ayuda="Se ve en la página del servicio. Ej.: Capa más densa, más años de protección.">
            <Textarea id="opcion-descripcion" name="descripcion" rows={2} defaultValue={v?.descripcion ?? opcion?.descripcion ?? ""} aria-invalid={!!e.descripcion} />
          </Campo>
        </>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">Precios por tamaño</legend>
        {/* El historial se consulta, no guarda: junto a la ayuda, y en el pie solo guardar o cancelar */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-sm text-tinta-suave">Vacío: «Según evaluación», cuando depende de ver el vehículo.</p>
          {opcion && <Historial variante={opcion} />}
        </div>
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
                      // Vacío: el campo dice si está "según evaluación" o "sin cargar"
                      placeholder={vigente === null ? "Según evaluación" : vigente === undefined ? "Sin cargar" : undefined}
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

      <Campo id="opcion-dias" etiqueta="Días en el taller" error={e.dias} ayuda="Solo sugiere la entrega al reservar.">
        <div className="flex items-center gap-2">
          <Input id="opcion-dias" name="dias" inputMode="numeric" autoComplete="off" defaultValue={v?.dias ?? diasIniciales} aria-invalid={!!e.dias} className="max-w-24" />
          <span className="text-tinta-suave">días</span>
        </div>
      </Campo>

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
    <div className="flex flex-col items-start gap-1 border-t border-border pt-4">
      <Button
        type="button"
        variant="destructive"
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
      <p className="text-sm text-tinta-suave">Deja de ofrecerse. Sus precios se guardan y se puede reactivar.</p>
    </div>
  );
}

function Historial({ variante }: { variante: VarianteCatalogo }) {
  const [cambios, setCambios] = useState<CambioPrecio[] | null>(null);
  const [cargando, iniciar] = useTransition();
  const [abierto, setAbierto] = useState(false);
  const [fallo, setFallo] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="accion"
        onClick={() => {
          setAbierto(true);
          setFallo(false);
          // Un error aquí no puede llegar a la pantalla de error: atrás están los precios que se estaban escribiendo
          iniciar(async () => {
            try {
              setCambios(await verHistorialPrecios(variante.id));
            } catch {
              setFallo(true);
            }
          });
        }}
      >
        <HistoryIcon />
        Ver historial
      </Button>
      <ModalFormulario tamano="mediano" titulo={`Historial de precios: ${variante.nombre}`} abierto={abierto} alCambiar={setAbierto}>
        <p className="text-sm text-tinta-suave">Cada cambio queda guardado; los anteriores no se borran.</p>
        {fallo ? (
          <MensajeError id="historial-error">No se pudo cargar el historial. Revisa tu conexión y vuelve a intentar.</MensajeError>
        ) : cargando || cambios === null ? (
          <p className="text-sm text-tinta-suave">Cargando…</p>
        ) : cambios.length === 0 ? (
          <p className="text-sm text-tinta-suave">Todavía no hay cambios de precio.</p>
        ) : (
          <ol aria-label="Cambios de precio" className="flex flex-col divide-y divide-border">
            {cambios.map((c) => (
              <li key={c.id} className="flex flex-col gap-0.5 py-2">
                <span className="font-semibold">{c.tamano}</span>
                <span>
                  {c.anterior === undefined ? "Sin cargar" : textoMonto(c.anterior)} → {textoMonto(c.monto)}
                </span>
                <span className="text-sm text-tinta-suave">
                  {formatearFechaHora(new Date(c.fecha))}, {c.autor}
                </span>
              </li>
            ))}
          </ol>
        )}
        <PieModal>
          <CancelarModal texto="Listo" />
        </PieModal>
      </ModalFormulario>
    </>
  );
}

const textoMonto = (monto: Monto) => (monto === null ? "Según evaluación" : `${mostrarMonto(monto)} Bs`);
