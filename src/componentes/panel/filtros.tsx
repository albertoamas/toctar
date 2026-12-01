"use client";

import type { Route } from "next";
import { SelectorLista } from "./selector-lista";

// Filtros de una lista del panel (pedido 26): los cortes dentro de una pestaña, cada uno con su cuenta ("En proceso 2").
// Cada filtro es un enlace (?estado=…), así se comparte y el botón atrás funciona. Las vistas de un módulo siguen siendo
// Pestanas. Sistema de listas (01/12): ya no son píldoras sino el botón de la barra, como "Ordenar" ("Estado: Todas ▾").

export type Filtro = { href: Route; texto: string; cuenta?: number; activo: boolean };

export function Filtros({ titulo, etiqueta, filtros }: { titulo: string; etiqueta: string; filtros: Filtro[] }) {
  return <SelectorLista titulo={titulo} etiqueta={etiqueta} opciones={filtros} />;
}
