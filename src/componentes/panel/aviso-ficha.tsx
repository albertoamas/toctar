import { BanIcon, ClockIcon, TriangleAlertIcon, type LucideIcon } from "lucide-react";
import { cn } from "cn";

// Un aviso de una ficha, debajo del encabezado y a todo el ancho (30/11, primero en la orden: "Atrasada"). Un problema
// que pide hacer algo no va como insignia junto al título (alargaba el encabezado en el celular y no decía qué hacer):
// va aquí, con lo que pasó y, si la hay, la acción para resolverlo. Solo aparece cuando pasa.
// Tres tonos (30/11): rojo para lo que salió mal (atrasada, venció, no llegó), ámbar para lo que hay que seguir (sin
// respuesta, debe) y gris para un estado (desactivado).

const TONOS = {
  peligro: { caja: "border-peligro/25 bg-peligro-fondo", texto: "text-peligro", Icono: TriangleAlertIcon },
  aviso: { caja: "border-aviso/25 bg-aviso-fondo", texto: "text-aviso", Icono: ClockIcon },
  neutro: { caja: "border-border bg-fondo-panel", texto: "text-tinta", Icono: BanIcon },
} as const;

export function AvisoFicha(props: {
  titulo: string;
  children?: React.ReactNode;
  accion?: React.ReactNode;
  tono?: keyof typeof TONOS;
  /** Otro ícono que el del tono ("Debe": un billete). */
  icono?: LucideIcon;
}) {
  const { titulo, children, accion, tono = "peligro", icono } = props;
  const { caja, texto } = TONOS[tono];
  const Icono = icono ?? TONOS[tono].Icono;
  return (
    <div role="status" className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-lg border px-4 py-3", caja)}>
      <div className="flex min-w-0 items-start gap-2.5">
        <Icono className={cn("mt-0.5 size-4 shrink-0", texto)} aria-hidden />
        <div className="flex min-w-0 flex-col gap-0.5 text-sm">
          <p className={cn("font-semibold", texto)}>{titulo}</p>
          {children && <p className="text-tinta-media">{children}</p>}
        </div>
      </div>
      {accion}
    </div>
  );
}
