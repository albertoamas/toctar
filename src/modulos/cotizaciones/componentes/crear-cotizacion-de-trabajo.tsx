"use client";

import { useTransition } from "react";
import { ChevronRightIcon, FileTextIcon, LoaderCircleIcon, RefreshCwIcon } from "lucide-react";
import { useHidratado } from "@/componentes/hidratado";
import { avisarResultado } from "@/componentes/panel/avisos";
import { actualizarCotizacionDeTrabajo, crearCotizacionDeTrabajo } from "../acciones/de-trabajo";

// P67: en «Datos» de una reserva o una orden que no salió de una cotización, una fila como «Ver la cotización» que la
// crea. Se queda en la pantalla, que se actualiza con «Ver la cotización» y «Enviar la cotización por WhatsApp». Se
// habilita al hidratar y, mientras se crea, no se vuelve a tocar: un doble toque no crea dos (también lo frena el servidor).
// Pedido 66, con `actualizar`: la cotización ya no tiene los servicios del trabajo (se corrigieron) y la fila hace su
// versión siguiente.

const TEXTOS = {
  crear: { accion: crearCotizacionDeTrabajo, texto: "Crear la cotización en PDF", haciendo: "Creando la cotización…", Icono: FileTextIcon },
  actualizar: { accion: actualizarCotizacionDeTrabajo, texto: "Actualizar la cotización", haciendo: "Actualizando la cotización…", Icono: RefreshCwIcon },
};

export function CrearCotizacionDeTrabajo({ trabajoId, actualizar = false }: { trabajoId: number; actualizar?: boolean }) {
  const { accion, texto, haciendo, Icono } = TEXTOS[actualizar ? "actualizar" : "crear"];
  const hidratado = useHidratado();
  const [creando, iniciar] = useTransition();

  function crear() {
    const datos = new FormData();
    datos.set("trabajoId", String(trabajoId));
    iniciar(async () => avisarResultado(await accion({}, datos)));
  }

  return (
    <button
      type="button"
      onClick={crear}
      disabled={!hidratado || creando}
      className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-fondo-panel focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-default disabled:hover:bg-transparent"
    >
      <span className="flex min-w-0 flex-1 items-start gap-2">
        {creando ? <LoaderCircleIcon aria-hidden className="mt-1 size-4 shrink-0 animate-spin" /> : <Icono aria-hidden className="mt-1 size-4 shrink-0" />}
        <span className="flex flex-col">
          <span className="font-semibold">{creando ? haciendo : texto}</span>
          {actualizar && <span className="text-sm text-tinta-suave">No tiene los últimos cambios de los servicios.</span>}
        </span>
      </span>
      <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-tinta-suave" />
    </button>
  );
}
