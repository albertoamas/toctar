"use client";

import { useTransition } from "react";
import { ChevronRightIcon, FileTextIcon, LoaderCircleIcon } from "lucide-react";
import { useHidratado } from "@/componentes/hidratado";
import { avisarResultado } from "@/componentes/panel/avisos";
import { crearCotizacionDeTrabajo } from "../acciones/de-trabajo";

// P67: en «Datos» de una reserva o una orden que no salió de una cotización, una fila como «Ver la cotización» que la crea
// y lleva a su ficha (con el PDF y «Enviar por WhatsApp»). Se habilita al hidratar y, mientras se crea, no se vuelve a
// tocar: un doble toque no crea dos (también lo frena el servidor).

export function CrearCotizacionDeTrabajo({ trabajoId, volver }: { trabajoId: number; /** A dónde vuelve la cotización. */ volver: string }) {
  const hidratado = useHidratado();
  const [creando, iniciar] = useTransition();

  function crear() {
    const datos = new FormData();
    datos.set("trabajoId", String(trabajoId));
    datos.set("volver", volver);
    // Si sale bien, la acción lleva a la cotización; si no, dice por qué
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
