import Link from "next/link";
import type { Route } from "next";
import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { buttonVariants } from "@/componentes/ui/button";

// Moverse de un mes a otro, igual en todo el panel (sistema de listas, 01/12): el mes y, a su lado, "Hoy" y las flechas.
// Lo usan los calendarios de Reservas y Mantenimientos (en su cabecera) y Gastos (en la barra, en el lugar del buscador).
// Una flecha que no lleva a ningún lado (antes del primer mes o después de hoy) queda apagada en su lugar, y "Hoy", si ya
// se está en él, marcado.

type Props = {
  titulo: string;
  /** A dónde lleva "Hoy"; `actual`: ya se está en hoy (se marca). */
  hoy: { href: Route; actual: boolean };
  anterior: Route | null;
  siguiente: Route | null;
  /** Sin el desplazamiento al principio (los calendarios: el día elegido se ve abajo). */
  sinDesplazar?: boolean;
  /** El nivel del título: en la cabecera de un calendario es un h2; en la barra, un párrafo. */
  comoTitulo?: boolean;
};

export function NavegadorMes({ titulo, hoy, anterior, siguiente, sinDesplazar, comoTitulo }: Props) {
  const scroll = sinDesplazar ? false : undefined;
  const Titulo = comoTitulo ? "h2" : "p";
  return (
    <div className="flex w-full items-center justify-between gap-2">
      <Titulo className="tt-titulo-seccion" aria-live={comoTitulo ? undefined : "polite"}>
        {titulo}
      </Titulo>
      <nav aria-label="Meses" className="flex items-center gap-1">
        <Link href={hoy.href} scroll={scroll} aria-current={hoy.actual ? "date" : undefined} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mr-1")}>
          Hoy
        </Link>
        <Flecha href={anterior} etiqueta="Mes anterior" scroll={scroll}>
          <ChevronLeftIcon />
        </Flecha>
        <Flecha href={siguiente} etiqueta="Mes siguiente" scroll={scroll}>
          <ChevronRightIcon />
        </Flecha>
      </nav>
    </div>
  );
}

function Flecha({ href, etiqueta, scroll, children }: { href: Route | null; etiqueta: string; scroll?: false; children: React.ReactNode }) {
  const clase = cn(buttonVariants({ variant: "ghost", size: "icon" }));
  return href ? (
    <Link href={href} scroll={scroll} aria-label={etiqueta} className={clase}>
      {children}
    </Link>
  ) : (
    <span aria-hidden className={cn(clase, "pointer-events-none opacity-40")}>
      {children}
    </span>
  );
}
