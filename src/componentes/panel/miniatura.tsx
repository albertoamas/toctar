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
