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
import { guardarMantenimientoServicio } from "../acciones";

// Pedido 21: el mantenimiento de un servicio, en su tarjeta de la ficha: el servicio que se agenda al entregarlo (puede ser
// él mismo) y cada cuántos meses; los campos aparecen al marcar la casilla. Va en el modal de "Editar" y lo cierra al
// guardar. El nombre se cambia en "Más" y los días, en cada opción (recorrido visual, 04/12).

type Props = {
  servicio: { id: number; nombre: string; mantenimiento: { servicioId: number; meses: number } | null };
  /** Los servicios activos para elegir su mantenimiento, este primero. */
  servicios: { id: number; nombre: string }[];
};

export function FormularioMantenimiento({ servicio: s, servicios }: Props) {
  const cerrar = useCerrarModal();
  const [estado, accion, enviando] = useActionState<EstadoFormulario, FormData>(
    conAviso(guardarMantenimientoServicio, (r) => r.ok && cerrar()),
    {},
  );
  const formulario = useRef<HTMLFormElement>(null);
  useFocoEnError(formulario, estado);
  const v = estado.valores;
  const e = estado.errores ?? {};
  // Controlados: los campos aparecen con la casilla, y nada se pierde tras un error
  const [conMantenimiento, setConMantenimiento] = useState(v ? v.conMantenimiento === "on" : !!s.mantenimiento);
  const [servicioMantenimiento, setServicioMantenimiento] = useState(v?.mantenimientoServicioId ?? String(s.mantenimiento?.servicioId ?? ""));
  const [meses, setMeses] = useState(v?.mantenimientoMeses ?? String(s.mantenimiento?.meses ?? ""));

  return (
    <form ref={formulario} action={accion} className="flex flex-col gap-6" noValidate aria-label="Mantenimiento">
      <input type="hidden" name="id" value={s.id} />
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
                    {x.id === s.id ? `Este mismo servicio (${s.nombre})` : x.nombre}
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
          {enviando ? "Guardando…" : "Guardar mantenimiento"}
        </Button>
        <CancelarModal />
      </PieModal>
    </form>
  );
}

