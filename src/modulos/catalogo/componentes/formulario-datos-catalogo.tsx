"use client";

import { useActionState, useRef, useState } from "react";
import { useFocoEnError } from "@/componentes/foco-en-error";
import { conAviso } from "@/componentes/panel/avisos";
import { Campo } from "@/componentes/panel/campo";
import { useCerrarModal } from "@/componentes/panel/modal-contexto";
import { CancelarModal, PieModal } from "@/componentes/panel/modal-pie";
import { Selector } from "@/componentes/panel/selector";
import { Button } from "@/componentes/ui/button";
import { Checkbox } from "@/componentes/ui/checkbox";
import { Input } from "@/componentes/ui/input";
import type { EstadoFormulario } from "@/lib/formularios";
import { guardarDatosCatalogo } from "../acciones";

// HU-19: nombre, duración, mantenimiento y si el servicio está activo en el catálogo. La duración, una por opción si tiene
// varias (recorrido visual, 04/12: estaba en los precios de cada opción, "Duración propia", lejos de la del servicio). Va en el modal de "Editar" de la
// ficha del servicio y lo cierra al guardar. Pedido 21: el mantenimiento es el servicio que se agenda (puede ser él
// mismo) y cada cuántos meses; los campos aparecen al marcar la casilla.

type Props = {
  servicio: {
    id: number;
    nombre: string;
    duracionDias: number;
    /** Con varias opciones, los días de cada una; con una, null (vale `duracionDias`). */
    duraciones: { id: number; nombre: string; dias: number }[] | null;
    mantenimiento: { servicioId: number; meses: number } | null;
  };
  /** Los servicios activos para elegir su mantenimiento, este primero. */
  servicios: { id: number; nombre: string }[];
};

export function FormularioDatosCatalogo({ servicio: s, servicios }: Props) {
  const cerrar = useCerrarModal();
  const [estado, accion, enviando] = useActionState<EstadoFormulario, FormData>(
    conAviso(guardarDatosCatalogo, (r) => r.ok && cerrar()),
    {},
  );
  const formulario = useRef<HTMLFormElement>(null);
  useFocoEnError(formulario, estado);
  const v = estado.valores;
  const e = estado.errores ?? {};
  // Controlados: los campos del mantenimiento aparecen con la casilla, y nada se pierde tras un error
  // El nombre que se está escribiendo: "Este mismo servicio (…)" lo sigue, no el guardado (hallazgo 3)
  const [nombreEscrito, setNombreEscrito] = useState(v?.nombre ?? s.nombre);
  const [conMantenimiento, setConMantenimiento] = useState(v ? v.conMantenimiento === "on" : !!s.mantenimiento);
  const [servicioMantenimiento, setServicioMantenimiento] = useState(v?.mantenimientoServicioId ?? String(s.mantenimiento?.servicioId ?? ""));
  const [meses, setMeses] = useState(v?.mantenimientoMeses ?? String(s.mantenimiento?.meses ?? ""));

  return (
    <form ref={formulario} action={accion} className="flex flex-col gap-6" noValidate aria-label="Datos del servicio">
      <input type="hidden" name="id" value={s.id} />
      <Campo id="nombre" etiqueta="Nombre del servicio" error={e.nombre}>
        <Input
          id="nombre"
          name="nombre"
          autoComplete="off"
          defaultValue={v?.nombre ?? s.nombre}
          onChange={(ev) => setNombreEscrito(ev.target.value)}
          aria-invalid={!!e.nombre}
          aria-describedby={e.nombre ? "nombre-error" : undefined}
          className="max-w-md"
        />
      </Campo>
      {s.duraciones ? (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-semibold">Duración estimada</legend>
          <p className="-mt-1 text-sm text-tinta-suave">Los días que ocupa cada opción en el taller. Solo sugiere la entrega al reservar.</p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {s.duraciones.map((d) => (
              <Campo key={d.id} id={`duracion-${d.id}`} etiqueta={d.nombre} error={e[`duracion-${d.id}`]}>
                <Dias id={`duracion-${d.id}`} valor={v?.[`duracion-${d.id}`] ?? d.dias} error={!!e[`duracion-${d.id}`]} />
              </Campo>
            ))}
          </div>
        </fieldset>
      ) : (
        <Campo
          id="duracionDias"
          etiqueta="Duración estimada"
          error={e.duracionDias}
          ayuda="Los días que suele ocupar un espacio. Solo sugiere la entrega al reservar."
        >
          <Dias id="duracionDias" valor={v?.duracionDias ?? s.duracionDias} error={!!e.duracionDias} />
        </Campo>
      )}

      <div className="flex flex-col gap-4">
        {/* El valor en un campo oculto propio: la casilla de base-ui se vacía al reiniciarse el formulario */}
        {conMantenimiento && <input type="hidden" name="conMantenimiento" value="on" />}
        <label className="flex cursor-pointer items-start gap-3">
          <Checkbox checked={conMantenimiento} onCheckedChange={(si) => setConMantenimiento(si === true)} className="mt-0.5" />
          <span className="flex flex-col">
            <span className="font-semibold">Programa un mantenimiento al entregarlo</span>
            {/* Hallazgo 3 de la prueba en celulares: cómo funciona, en una línea */}
            <span className="text-sm text-tinta-suave">Al entregar un vehículo con este servicio, se anota cuándo le toca y aparece en Mantenimientos para avisarle y reservarle.</span>
          </span>
        </label>
        {conMantenimiento && (
          <div className="flex flex-col gap-4 border-l-2 border-border pl-4">
            <Campo id="mantenimientoServicioId" etiqueta="Servicio de mantenimiento" error={e.mantenimientoServicioId}>
              <Selector
                id="mantenimientoServicioId"
                name="mantenimientoServicioId"
                value={servicioMantenimiento}
                onChange={(ev) => setServicioMantenimiento(ev.target.value)}
                aria-invalid={!!e.mantenimientoServicioId}
                aria-describedby={e.mantenimientoServicioId ? "mantenimientoServicioId-error" : undefined}
                className="max-w-md"
              >
                <option value="">Elige el servicio</option>
                {servicios.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.id === s.id ? `Este mismo servicio (${nombreEscrito.trim() || s.nombre})` : x.nombre}
                  </option>
                ))}
              </Selector>
            </Campo>
            <Campo id="mantenimientoMeses" etiqueta="Cada" error={e.mantenimientoMeses}>
              <div className="flex items-center gap-2">
                <Input
                  id="mantenimientoMeses"
                  name="mantenimientoMeses"
                  inputMode="numeric"
                  autoComplete="off"
                  value={meses}
                  onChange={(ev) => setMeses(ev.target.value)}
                  aria-invalid={!!e.mantenimientoMeses}
                  aria-describedby={e.mantenimientoMeses ? "mantenimientoMeses-error" : undefined}
                  className="max-w-24"
                />
                <span className="text-tinta-suave">meses</span>
              </div>
            </Campo>
          </div>
        )}
      </div>

      <PieModal>
        <Button type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar datos"}
        </Button>
        <CancelarModal />
      </PieModal>
    </form>
  );
}

/** Los días de una duración: el campo y "días" al lado. */
function Dias({ id, valor, error }: { id: string; valor: string | number; error: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Input id={id} name={id} inputMode="numeric" autoComplete="off" defaultValue={valor} aria-invalid={error} className="max-w-20" />
      <span className="text-tinta-suave">días</span>
    </div>
  );
}
