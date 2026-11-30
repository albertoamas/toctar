import { TriangleAlertIcon } from "lucide-react";

// Un aviso de una ficha, debajo del encabezado y a todo el ancho (30/11, primero en la orden: "Atrasada"). Un problema
// que pide hacer algo no va como insignia junto al título (alargaba el encabezado en el celular y no decía qué hacer):
// va aquí, con lo que pasó y, si la hay, la acción para resolverlo. Solo aparece cuando pasa.

export function AvisoFicha({ titulo, children, accion }: { titulo: string; children?: React.ReactNode; accion?: React.ReactNode }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-lg border border-peligro/25 bg-peligro-fondo px-4 py-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-peligro" aria-hidden />
        <div className="flex min-w-0 flex-col gap-0.5 text-sm">
          <p className="font-semibold text-peligro">{titulo}</p>
          {children && <p className="text-tinta-media">{children}</p>}
        </div>
      </div>
      {accion}
    </div>
  );
}
