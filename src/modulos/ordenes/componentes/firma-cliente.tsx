import Image from "next/image";
import { AbrirFoto } from "@/componentes/panel/abrir-foto";
import { Seccion } from "@/componentes/panel/cabecera-seccion";
import type { FotoVisor } from "@/componentes/panel/visor-fotos";
import { fechaConMes, fechaEnBolivia } from "@/lib/fechas";
import type { FirmaCliente } from "../consultas";

// Las firmas del cliente en la orden, en una tarjeta chica (30/11): al dejar el vehículo (pedido 60) y al llevárselo
// (pedido 13), una fila cada una con la firma en miniatura (en grande al tocarla; el visor pasa de una a otra), quién y
// cuándo, o que no firmó y el motivo. Son una constancia que se consulta si hay un reclamo: van al final de la columna de
// los datos. La que todavía no pasó no se muestra. La firma no es un precio: la ve todo el que trabaja la orden (RN-12).

type Props = { llegada: FirmaCliente | null; entrega: FirmaCliente | null; hoy: string };

export function FirmasDelCliente({ llegada, entrega, hoy }: Props) {
  const filas = [
    { momento: "Al dejarlo", firma: llegada },
    { momento: "Al llevárselo", firma: entrega },
  ].flatMap((f) => (f.firma ? [{ momento: f.momento, firma: f.firma }] : []));
  if (filas.length === 0) return null;
  const quienYCuando = (f: FirmaCliente) => [f.nombre, f.cuando && fechaConMes(fechaEnBolivia(f.cuando), hoy)].filter(Boolean).join(" · ");
  const conImagen = filas.filter((f) => f.firma.imagen);
  const fotos: FotoVisor[] = conImagen.map((f) => ({ ...f.firma.imagen!, alt: `Firma de ${f.firma.nombre ?? "el cliente"}`, leyenda: `${f.momento}: ${quienYCuando(f.firma)}` }));

  return (
    <Seccion id="firmas" titulo="Firmas del cliente" sinRelleno>
      <ul aria-label="Firmas del cliente" className="flex flex-col divide-y divide-border">
        {filas.map((f) => (
          <li key={f.momento} className="flex items-center gap-3 px-4 py-3">
            {f.firma.imagen ? (
              <AbrirFoto
                fotos={fotos}
                indice={conImagen.indexOf(f)}
                titulo="Firmas del cliente"
                etiqueta={`Ver la firma en grande: ${f.momento.toLowerCase()}`}
                className="shrink-0 rounded-sm border border-border bg-fondo p-1"
              >
                <Image src={f.firma.imagen.miniatura} alt={`Firma de ${f.firma.nombre ?? "el cliente"}`} width={96} height={40} unoptimized className="h-10 w-24 object-contain" />
              </AbrirFoto>
            ) : (
              <span className="flex h-[50px] w-[106px] shrink-0 items-center justify-center rounded-sm border border-dashed border-border text-xs text-tinta-suave">Sin firma</span>
            )}
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-semibold">{f.momento}</span>
              <span className="text-sm break-words text-tinta-suave">{f.firma.imagen ? quienYCuando(f.firma) : `${f.firma.motivo}`}</span>
            </span>
          </li>
        ))}
      </ul>
    </Seccion>
  );
}
