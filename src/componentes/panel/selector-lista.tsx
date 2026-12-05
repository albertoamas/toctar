"use client";

import Link from "next/link";
import type { Route } from "next";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDownIcon } from "lucide-react";
import { useHidratado } from "@/componentes/hidratado";
import { Button } from "@/componentes/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/componentes/ui/dropdown-menu";
import { direccion, useDestinoPendiente } from "./navegacion-pendiente";

// Sistema de listas (01/12, sistema-del-panel.md §4b): todo lo que recorta o reordena una lista es el mismo control, un
// botón "Qué: lo elegido ▾" con su lista de opciones, a la izquierda de la barra (BarraLista). Antes eran píldoras para
// los filtros, una píldora suelta a la derecha para los desactivados y este botón solo para ordenar: tres formas para lo
// mismo, y en el celular las píldoras se salían de la pantalla. Cada opción es un enlace, así se comparte y Atrás funciona.

export type OpcionSelector = { href: Route; texto: string; cuenta?: number; activo: boolean };

/** El botón y su lista. `titulo` va antes de lo elegido ("Estado:", "Ordenar:"); la lista dice cuántos hay en cada opción. */
export function SelectorLista({ titulo, etiqueta, opciones }: { titulo: string; etiqueta?: string; opciones: OpcionSelector[] }) {
  const hidratado = useHidratado();
  // La opción tocada se marca al instante, sin esperar al servidor (NavegacionPendiente, 17/11)
  const destino = useDestinoPendiente();
  const tocada = destino ? opciones.find((o) => direccion(o.href) === destino) : undefined;
  const elegida = tocada ?? opciones.find((o) => o.activo) ?? opciones[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="outline" disabled={!hidratado} aria-label={etiqueta ? `${etiqueta}: ${elegida.texto}` : undefined} />}>
        <span className="text-tinta-suave">{titulo}:</span> {elegida.texto}
        {elegida.cuenta !== undefined && <span className="text-tinta-suave tabular-nums">{elegida.cuenta}</span>}
        <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-48">
        {opciones.map((o) => (
          <DropdownMenuItem
            key={o.href}
            render={<Link href={o.href} aria-current={o === elegida ? "true" : undefined} />}
            className="flex min-h-9 justify-between gap-6 px-3 text-base pointer-coarse:min-h-11 aria-[current=true]:font-semibold"
          >
            <span>{o.texto}</span>
            {o.cuenta !== undefined && <span className="text-tinta-suave tabular-nums">{o.cuenta}</span>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Las opciones de un parámetro de la dirección (`?orden=`, `?ver=`), sin perder lo buscado; la primera, sin parámetro. */
function useOpcionesDeParametro(parametro: string, opciones: { valor: string; texto: string }[]): OpcionSelector[] {
  const ruta = usePathname();
  const actuales = useSearchParams();
  const actual = actuales.get(parametro);
  return opciones.map((o, i) => {
    const siguientes = new URLSearchParams(actuales);
    siguientes.delete("pagina");
    if (i === 0) siguientes.delete(parametro);
    else siguientes.set(parametro, o.valor);
    const consulta = siguientes.toString();
    return { href: (consulta ? `${ruta}?${consulta}` : ruta) as Route, texto: o.texto, activo: i === 0 ? !opciones.some((x) => x.valor === actual) : actual === o.valor };
  });
}

/**
 * "Ver: Activos ▾" (con "Desactivados"): en Clientes, Usuarios y Catálogo, por `?ver=` (01/12: antes una píldora sola a la
 * derecha, que en la computadora dejaba la fila vacía). Lee la dirección: va dentro de un Suspense.
 */
export function SelectorVer({ valor, parametro = "ver" }: { valor: string; parametro?: string }) {
  const opciones = useOpcionesDeParametro(parametro, [
    { valor: "", texto: "Activos" },
    { valor, texto: "Desactivados" },
  ]);
  return <SelectorLista titulo="Ver" opciones={opciones} />;
}

/**
 * Un filtro por un parámetro de la dirección ("Estado: Todas ▾" por `?estado=`), sin cuentas: la primera opción, sin
 * parámetro. Lee la dirección: va dentro de un Suspense.
 */
export function SelectorParametro({ titulo, etiqueta, parametro, opciones }: { titulo: string; etiqueta: string; parametro: string; opciones: { valor: string; texto: string }[] }) {
  return <SelectorLista titulo={titulo} etiqueta={etiqueta} opciones={useOpcionesDeParametro(parametro, opciones)} />;
}

/** "Ordenar: Más antiguas ▾" por `?orden=`; la primera opción es la de siempre. Lee la dirección: va dentro de un Suspense. */
export function SelectorOrden({ opciones, parametro = "orden" }: { opciones: { valor: string; texto: string }[]; parametro?: string }) {
  return <SelectorLista titulo="Ordenar" opciones={useOpcionesDeParametro(parametro, opciones)} />;
}

/**
 * El mismo botón "Qué: lo elegido ▾", para elegir sin cambiar la dirección: lo que se ve dentro de una ficha ("Opción:
 * 1 año ▾" en los precios de un servicio, recorrido visual del 04/12; antes, píldoras). `alElegir` decide si cambia.
 */
export function SelectorEleccion({ titulo, etiqueta, opciones, valor, alElegir, describe }: {
  titulo: string;
  etiqueta: string;
  opciones: { valor: number; texto: string }[];
  valor: number;
  alElegir: (valor: number) => void;
  /** Un aviso junto al botón (por qué no cambió). */
  describe?: string;
}) {
  const hidratado = useHidratado();
  const elegida = opciones.find((o) => o.valor === valor) ?? opciones[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="outline" disabled={!hidratado} aria-label={`${etiqueta}: ${elegida.texto}`} aria-describedby={describe} className="max-w-full" />}>
        <span className="text-tinta-suave">{titulo}:</span> <span className="truncate">{elegida.texto}</span>
        <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-48">
        {opciones.map((o) => (
          <DropdownMenuItem
            key={o.valor}
            aria-current={o === elegida ? "true" : undefined}
            onClick={() => alElegir(o.valor)}
            className="flex min-h-9 px-3 text-base pointer-coarse:min-h-11 aria-[current=true]:font-semibold"
          >
            {o.texto}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
