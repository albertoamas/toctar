import Image from "next/image";
import { ImageOffIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * La miniatura de una fila o tarjeta (la foto del vehículo, la de un servicio): 4:3 y, sin foto, el recuadro con su
 * ícono. Decorativa: lo que identifica (la placa, el nombre) va al lado, en texto.
 */
export function Miniatura({ url, className }: { url: string | null; className?: string }) {
  return (
    <span className={cn("flex aspect-[4/3] w-16 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-superficie", className)}>
      {url ? <Image src={url} alt="" width={64} height={48} unoptimized className="size-full object-cover" /> : <ImageOffIcon className="size-5 text-tinta-suave" aria-hidden />}
    </span>
  );
}

/**
 * Una celda con la foto del vehículo a la izquierda (30/11): en las listas de cotizaciones, entregadas, saldos y
 * mantenimientos, el personal se acuerda del auto por la imagen. En la tabla y en el celular, igual.
 */
export function CeldaConFoto({ miniatura, children }: { miniatura: string | null; children: React.ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Miniatura url={miniatura} className="w-12" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}
