"use client";

import type { Route } from "next";
import Link from "next/link";
import { ChevronDownIcon, EllipsisIcon } from "lucide-react";
import { cn } from "cn";
import { useHidratado } from "@/componentes/hidratado";
import { Button } from "@/componentes/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/componentes/ui/dropdown-menu";

// Menú "Más" de una ficha (skill pantallas-panel, §3): las acciones que se usan poco (desactivar, cancelar, anular)
// fuera de la vista, junto a la acción principal del encabezado. Cada opción abre su confirmación (un modal): lo
// destructivo nunca se hace con un solo toque. Se habilita al cargar la página, así un toque temprano no se pierde.
// No es menu-desplegable.tsx, que es la navegación del celular. `icono`: en una fila de una lista (cada pago), solo "⋯" sin
// fondo, para no repetir "Más" en cada fila; su nombre para el lector dice de cuál es.

/**
 * Lo que hace al elegirla, o `href`: un enlace que se abre en otra pestaña (el chat de WhatsApp), que sigue siendo un enlace.
 * `descarga`: el enlace baja un archivo en la misma pestaña (el PDF de una cotización). `mismaPestana`: otra pantalla del
 * panel, en la misma pestaña ("Su página en el sitio" desde el catálogo).
 */
export type AccionMas = { texto: string } & (
  | { alElegir: () => void; href?: never; descarga?: never; mismaPestana?: never }
  | { href: string; alElegir?: never; descarga?: boolean; mismaPestana?: false }
  | { href: Route; alElegir?: never; descarga?: never; mismaPestana: true }
);

type Props = {
  acciones: AccionMas[];
  /** Mientras una de sus acciones corre. */
  deshabilitado?: boolean;
  /** En el encabezado de una ficha (30/11): en el celular, solo "⋯" con borde (su nombre sigue siendo "Más"); desde 640 px, "Más ▾". */
  cortoEnCelular?: boolean;
} & ({ /** Con varios en la pantalla, de cuál es: "Más: Pulido en una Hilux". */ etiqueta?: string; icono?: false } | { etiqueta: string; icono: true });

export function MenuMas({ acciones, deshabilitado = false, etiqueta, icono = false, cortoEnCelular = false }: Props) {
  const hidratado = useHidratado();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button type="button" variant={icono ? "ghost" : "outline"} size={icono ? "icon" : "default"} disabled={!hidratado || deshabilitado} aria-label={etiqueta} className={icono ? "text-tinta-suave" : cortoEnCelular ? "max-sm:aspect-square max-sm:px-0" : undefined} />}
      >
        {icono ? (
          <EllipsisIcon />
        ) : (
          <>
            <span className={cn(cortoEnCelular && "max-sm:sr-only")}>Más</span>
            <ChevronDownIcon className={cn(cortoEnCelular && "max-sm:hidden")} />
            {cortoEnCelular && <EllipsisIcon className="sm:hidden" />}
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-48">
        {acciones.map((a) => (
          <DropdownMenuItem
            key={a.texto}
            onClick={a.alElegir}
            render={
              a.mismaPestana ? <Link href={a.href} /> : a.href ? a.descarga ? <a href={a.href} download /> : <a href={a.href} target="_blank" rel="noreferrer" /> : undefined
            }
            className="min-h-9 px-3 text-base pointer-coarse:min-h-11"
          >
            {a.texto}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
