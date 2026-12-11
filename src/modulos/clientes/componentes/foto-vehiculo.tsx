import Image from "next/image";
import { cn } from "cn";
import { ImageOffIcon } from "lucide-react";
import { AbrirFoto } from "@/componentes/panel/abrir-foto";
import type { UrlsFoto } from "@/lib/fotos";
import { AgregarFotoVehiculo, type DeEncabezado } from "./agregar-foto-vehiculo";

// La foto de un vehículo en el encabezado de su ficha (pedido 58, P58-foto-del-vehiculo.md): para saber cuál es de un
// vistazo. Como las miniaturas de las listas (4:3, con el ícono si no tiene), más grande; se toca y se abre en el visor.
// Sin foto, el recuadro: se carga en "Editar" o sola con la primera foto de su próxima orden. En el encabezado de una
// reserva, una orden o una cotización (`agregar`, 11/12), el recuadro es "Agregar foto" y se carga ahí mismo.

const CAJA = "flex aspect-[4/3] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-superficie sm:w-28";

/** `chica`: en el celular, 64 px en lugar de 80 (recibir y entregar, 30/11: con el verbo, el título no entraba en un renglón). */
export function FotoVehiculo({ foto, placa, chica = false, agregar }: { foto: UrlsFoto | null; placa: string; chica?: boolean; agregar?: DeEncabezado }) {
  const caja = cn(CAJA, chica ? "w-16" : "w-20");
  if (!foto && agregar) return <AgregarFotoVehiculo {...agregar} placa={placa} caja={caja} />;
  if (!foto)
    return (
      <span className={caja} role="img" aria-label="Sin foto">
        <ImageOffIcon className="size-6 text-tinta-suave" aria-hidden />
      </span>
    );
  return (
    <AbrirFoto fotos={[{ ...foto, alt: `Foto de ${placa}` }]} indice={0} titulo={placa} etiqueta={`Ver la foto de ${placa}`} className="shrink-0 rounded-lg">
      <span className={caja}>
        <Image src={foto.miniatura} alt={`Foto de ${placa}`} width={112} height={84} unoptimized className="size-full object-cover" />
      </span>
    </AbrirFoto>
  );
}
