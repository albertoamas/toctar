"use client";

import { useTransition } from "react";
import { ChevronRightIcon, FileTextIcon, LoaderCircleIcon } from "lucide-react";
import { useHidratado } from "@/componentes/hidratado";
import { avisarResultado } from "@/componentes/panel/avisos";
import { crearCotizacionDeTrabajo } from "../acciones/de-trabajo";

// P67: en «Datos» de una reserva o una orden que no salió de una cotización, una fila como «Ver la cotización» que la
// crea. Se queda en la pantalla, que se actualiza con «Ver la cotización» y «Enviar la cotización por WhatsApp». Se
// habilita al hidratar y, mientras se crea, no se vuelve a tocar: un doble toque no crea dos (también lo frena el servidor).

export function CrearCotizacionDeTrabajo({ trabajoId }: { trabajoId: number }) {
  const hidratado = useHidratado();
  const [creando, iniciar] = useTransition();

  function crear() {
    const datos = new FormData();
    datos.set("trabajoId", String(trabajoId));
    iniciar(async () => avisarResultado(await crearCotizacionDeTrabajo({}, datos)));
  }

  return (
    <button
      type="button"
      onClick={crear}
      disabled={!hidratado || creando}
      className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-fondo-panel focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-default disabled:hover:bg-transparent"
    >
      <span className="flex min-w-0 flex-1 items-center gap-2 font-semibold">
        {creando ? <LoaderCircleIcon aria-hidden className="size-4 shrink-0 animate-spin" /> : <FileTextIcon aria-hidden className="size-4 shrink-0" />}
        {creando ? "Creando la cotización…" : "Crear la cotización en PDF"}
      </span>
      <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-tinta-suave" />
    </button>
  );
}
