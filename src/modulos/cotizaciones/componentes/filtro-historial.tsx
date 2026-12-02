"use client";

import { useSearchParams } from "next/navigation";
import { SelectorParametro } from "@/componentes/panel/selector-lista";

// "Estado: Todas ▾" en el historial de Cotizaciones (recorrido visual, 01/12): las aceptadas y las rechazadas juntas, o
// unas solas. Solo en esa pestaña; lee la dirección, así la barra no espera al servidor y el buscador no se vuelve a montar.

const OPCIONES = [
  { valor: "", texto: "Todas" },
  { valor: "aceptadas", texto: "Aceptadas" },
  { valor: "rechazadas", texto: "Rechazadas" },
];

export function FiltroHistorial() {
  if (useSearchParams().get("vista") !== "historial") return null;
  return <SelectorParametro titulo="Estado" etiqueta="Filtrar por estado" parametro="estado" opciones={OPCIONES} />;
}
