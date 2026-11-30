import type { Route } from "next";
import Link from "next/link";
import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { buttonVariants } from "@/componentes/ui/button";
import { mesYAnio } from "@/lib/fechas";
import { DIA_CORTO, diaDeLaSemana } from "@/modulos/agenda/reglas";

// El calendario de un mes del panel (30/11, Mantenimientos y Reservas): siete columnas desde el lunes, "Hoy" y las
// flechas arriba. Cada día es un enlace (la vista va en la dirección). Un día con algo, en rojo suave con cuántos (en la
// computadora una pastilla, en el celular un punto); un día ocupado por algo que empezó antes ("sigue"), en un tono más
// suave; un día que el taller no abre, en gris con "Cerrado".

/** "2026-12" más o menos meses. */
function otroMes(mes: string, delta: number): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Un mes de la dirección ("2026-12") o, si no sirve, el de hoy. */
export const leerMes = (texto: unknown, hoy: string) => (typeof texto === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(texto) ? texto : hoy.slice(0, 7));

/** Un día de la dirección ("2026-12-03"), si es válido. */
export const leerDia = (texto: unknown) => (typeof texto === "string" && /^\d{4}-\d{2}-\d{2}$/.test(texto) && !Number.isNaN(Date.parse(texto)) ? texto : null);

const NOMBRE_DIA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"] as const;

/** "Hoy, Lunes 30 de noviembre" o "Miércoles 3 de diciembre". */
export const tituloDelDia = (dia: string, hoy: string) =>
  `${dia === hoy ? "Hoy, " : ""}${NOMBRE_DIA[diaDeLaSemana(dia) - 1]} ${Number(dia.slice(8, 10))} de ${mesYAnio(dia).split(" ")[0].toLowerCase()}`;

type Props = {
  mes: string;
  /** El día marcado (o ninguno, si se mira otra lista). */
  dia: string | null;
  hoy: string;
  /** Cuántos hay ese día (0: nada). */
  cuantos: (dia: string) => number;
  /** Ocupado por algo que empezó antes (una reserva de varios días). */
  sigue?: (dia: string) => boolean;
  /** El taller no abre ese día. */
  cerrado?: (dia: string) => boolean;
  /** A dónde lleva tocar un día, y "Hoy" y las flechas. */
  enlace: (mes: string, dia?: string) => Route;
  /** Lo que se cuenta, para el lector: "2 reservas". */
  nombre: (n: number) => string;
};

export function CalendarioMes({ mes, dia, hoy, cuantos, sigue = () => false, cerrado = () => false, enlace, nombre }: Props) {
  const primero = `${mes}-01`;
  const [a, m] = mes.split("-").map(Number);
  const diasDelMes = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const huecos = diaDeLaSemana(primero) - 1;
  const titulo = mesYAnio(primero);
  const dias = Array.from({ length: diasDelMes }, (_, k) => `${mes}-${String(k + 1).padStart(2, "0")}`);
  return (
    <section aria-label={`Calendario de ${titulo}`} className="tt-tarjeta-panel overflow-hidden">
      {/* El mes a la izquierda; "Hoy" y las flechas a la derecha */}
      <div className="flex items-center justify-between gap-2 border-b border-border py-2 pr-2 pl-4">
        <h2 className="tt-titulo-seccion">{titulo}</h2>
        <span className="flex items-center gap-1">
          <Link href={enlace(hoy.slice(0, 7), hoy)} scroll={false} aria-current={dia === hoy ? "date" : undefined} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mr-1")}>
            Hoy
          </Link>
          <Link href={enlace(otroMes(mes, -1))} scroll={false} aria-label="Mes anterior" className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}>
            <ChevronLeftIcon />
          </Link>
          <Link href={enlace(otroMes(mes, 1))} scroll={false} aria-label="Mes siguiente" className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}>
            <ChevronRightIcon />
          </Link>
        </span>
      </div>
      <div className="grid grid-cols-7 gap-px bg-border @4xl:gap-1 @4xl:bg-transparent @4xl:p-2">
        {DIA_CORTO.map((d) => (
          <span key={d} aria-hidden className="bg-fondo py-1.5 text-center text-xs font-semibold text-tinta-suave @4xl:bg-transparent">
            {d}
          </span>
        ))}
        {Array.from({ length: huecos }, (_, k) => (
          <span key={`h${k}`} aria-hidden className="bg-fondo @4xl:bg-transparent" />
        ))}
        {dias.map((d) => {
          const n = cuantos(d);
          const ocupado = n === 0 && sigue(d);
          const sinAbrir = n === 0 && !ocupado && cerrado(d);
          const elegido = d === dia;
          const esHoy = d === hoy;
          return (
            <Link
              key={d}
              href={enlace(mes, d)}
              scroll={false}
              aria-current={elegido ? "date" : undefined}
              aria-label={`${Number(d.slice(8))}${esHoy ? ", hoy" : ""}${n ? `, ${nombre(n)}` : sinAbrir ? ", cerrado" : ""}`}
              className={cn(
                "flex min-h-11 flex-col items-center justify-center gap-1 bg-fondo py-1.5 hover:bg-fondo-panel",
                "@4xl:min-h-20 @4xl:items-start @4xl:justify-start @4xl:rounded-md @4xl:border @4xl:border-border @4xl:p-1.5",
                d < hoy && "text-tinta-suave",
                n > 0 && "bg-peligro-fondo text-peligro @4xl:border-peligro/30",
                ocupado && "bg-peligro-fondo/50",
                sinAbrir && "bg-fondo-panel text-tinta-suave",
                elegido && (n > 0 || ocupado ? "@4xl:border-tinta" : "bg-neutro-fondo @4xl:border-tinta @4xl:bg-fondo-panel"),
              )}
            >
              <span className={cn("grid size-7 place-items-center rounded-full text-sm tabular-nums", esHoy && "bg-tinta font-bold text-fondo", elegido && !esHoy && "font-bold")}>{Number(d.slice(8))}</span>
              {/* En el celular, un punto (y cuántos, si son varios) */}
              {n > 0 && (
                <span aria-hidden className="flex items-center gap-1 text-xs font-semibold text-peligro @4xl:hidden">
                  <span className="size-2 rounded-full bg-peligro" />
                  {n > 1 && <span className="tabular-nums">{n}</span>}
                </span>
              )}
              {/* En la computadora, una pastilla roja con cuántos; un día cerrado lo dice */}
              {n > 0 && (
                <span aria-hidden className="mt-auto hidden min-w-7 self-center rounded-full bg-peligro px-2 py-0.5 text-center text-xs font-bold text-fondo tabular-nums @4xl:block">
                  {n}
                </span>
              )}
              {sinAbrir && (
                <span aria-hidden className="mt-auto hidden self-center text-xs @4xl:block">
                  Cerrado
                </span>
              )}
            </Link>
          );
        })}
        {/* Hasta completar la última semana: en el celular, sin huecos grises */}
        {Array.from({ length: (7 - ((huecos + diasDelMes) % 7)) % 7 }, (_, k) => (
          <span key={`f${k}`} aria-hidden className="bg-fondo @4xl:bg-transparent" />
        ))}
      </div>
    </section>
  );
}

/** La lista del día marcado (o de otra vista), en su tarjeta, con una acción opcional en la cabecera. */
export function ListaDelDia({ titulo, rojo = false, accion, vacio, children }: { titulo: string; rojo?: boolean; accion?: React.ReactNode; vacio?: string; children: React.ReactNode[] }) {
  return (
    <section aria-label={titulo} className="tt-tarjeta-panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <h2 className={cn("tt-titulo-sub py-0.5", rojo && "text-peligro")}>{titulo}</h2>
        {accion}
      </div>
      {children.length === 0 ? (
        <p className="px-4 py-3 text-tinta-suave">{vacio}</p>
      ) : (
        <ul aria-label={titulo} className="flex flex-col divide-y divide-border">
          {children}
        </ul>
      )}
    </section>
  );
}

/** Una franja de aviso arriba del calendario, que abre su lista ("No llegaron", "Por reservar", "Atrasados"). */
export function FranjaCalendario({ href, abierta, tono, icono, children }: { href: Route; abierta: boolean; tono: "peligro" | "aviso"; icono: React.ReactNode; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={abierta ? "true" : undefined}
      className={cn(
        "flex min-h-12 items-center justify-between gap-3 rounded-lg border px-4 py-3 font-semibold",
        tono === "peligro" ? "border-peligro/25 bg-peligro-fondo text-peligro hover:bg-peligro-fondo/70" : "border-aviso/25 bg-aviso-fondo text-aviso hover:bg-aviso-fondo/70",
      )}
    >
      <span className="flex items-center gap-2">
        {icono}
        {children}
      </span>
      <span className="shrink-0 text-sm whitespace-nowrap">{abierta ? "Ver el día" : "Ver ›"}</span>
    </Link>
  );
}
