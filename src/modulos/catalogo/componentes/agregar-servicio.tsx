"use client";

import { TextoAccion } from "@/componentes/panel/texto-accion";
import { useActionState, useRef, useState } from "react";
import { PlusIcon } from "lucide-react";
import { useFocoEnError } from "@/componentes/foco-en-error";
import { useHidratado } from "@/componentes/hidratado";
import { Campo } from "@/componentes/panel/campo";
import { ModalFormulario } from "@/componentes/panel/modal-formulario";
import { CancelarModal, PieModal } from "@/componentes/panel/modal-pie";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import type { EstadoFormulario } from "@/lib/formularios";
import { crearServicio } from "../acciones";
import { aSalvo } from "@/componentes/panel/avisos";

// HU-19: alta de un servicio con su nombre, en un modal desde la lista del catálogo (pulido 7.2). Al crearlo se abre su
// ficha con la ventana del "Precio general", donde se cargan sus precios y sus días (10/12: la duración ya no se pide
// aquí, se pedía dos veces seguidas); su página en el sitio se completa en Sitio web.
export function AgregarServicio() {
  const [abierto, setAbierto] = useState(false);
  const hidratado = useHidratado();
  return (
    <>
      <Button type="button" disabled={!hidratado} onClick={() => setAbierto(true)}>
        <PlusIcon />
        <TextoAccion corto="Nuevo">Nuevo servicio</TextoAccion>
      </Button>
      <ModalFormulario titulo="Nuevo servicio" abierto={abierto} alCambiar={setAbierto}>
        <FormularioNuevoServicio />
      </ModalFormulario>
    </>
  );
}

function FormularioNuevoServicio() {
  const [estado, accion, enviando] = useActionState<EstadoFormulario, FormData>(aSalvo(crearServicio), {});
  const e = estado.errores ?? {};
  const formulario = useRef<HTMLFormElement>(null);
  useFocoEnError(formulario, estado);
  return (
    <form ref={formulario} action={accion} className="flex flex-col gap-6" noValidate>
      <Campo id="nuevo-nombre" etiqueta="Nombre del servicio" error={e.nombre} ayuda="Como lo conocen los clientes.">
        <Input
          id="nuevo-nombre"
          name="nombre"
          autoComplete="off"
          defaultValue={estado.valores?.nombre}
          aria-invalid={!!e.nombre}
          aria-describedby={e.nombre ? "nuevo-nombre-error" : "nuevo-nombre-ayuda"}
        />
      </Campo>
      <PieModal>
        <Button type="submit" disabled={enviando}>
          {enviando ? "Creando…" : "Crear servicio"}
        </Button>
        <CancelarModal />
      </PieModal>
    </form>
  );
}
