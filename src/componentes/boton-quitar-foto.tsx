import { cn } from "cn";
import { XIcon } from "lucide-react";

// La X para quitar una foto, arriba a la derecha sobre la foto (03/12, como en WhatsApp): la usan las fotos de los
// formularios del panel (ElegirFoto), las que ya están en el sitio (SubidaFoto, que pregunta antes) y las del formulario
// de reclamos del sitio público. Se ve de 28 px y se toca en 44 × 44 (pulido 2.8). En el panel, un círculo blanco con sombra;
// en el sitio, un cuadrado oscuro. Quien la usa pone la foto en un contenedor `relative`.

export function BotonQuitarFoto({
  etiqueta,
  alQuitar,
  deshabilitado = false,
  enSitio = false,
}: {
  /** Qué foto quita, para el lector de pantalla: "Quitar foto del comprobante". */
  etiqueta: string;
  alQuitar: () => void;
  deshabilitado?: boolean;
  /** En el sitio público, cuadrada: la marca no usa esquinas redondas. */
  enSitio?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={alQuitar}
      disabled={deshabilitado}
      aria-label={etiqueta}
      title={etiqueta}
      className="group absolute top-0 right-0 z-10 flex size-11 cursor-pointer items-start justify-end p-1.5 focus-visible:outline-none disabled:cursor-default disabled:opacity-0"
    >
      <span
        className={cn(
          "grid size-7 place-items-center transition-colors group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-[var(--foco)]",
          // En el panel, blanca como sus botones de contorno, con sombra: se despega de una foto clara o una oscura. En el
          // sitio (oscuro), negra y cuadrada, como la marca
          enSitio
            ? "rounded-none bg-negro/75 text-blanco ring-1 ring-blanco/80 group-hover:bg-negro"
            : "rounded-full border border-border bg-blanco text-tinta shadow-md group-hover:bg-fondo-panel",
        )}
      >
        <XIcon className="size-4" aria-hidden />
      </span>
    </button>
  );
}
