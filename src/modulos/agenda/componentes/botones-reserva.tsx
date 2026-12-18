import { cn } from "cn";
import Link from "next/link";
import type { Route } from "next";
import { GRIS_SIN_ELEGIR } from "@/componentes/panel/lista-con-nuevo";
import { PieFormulario } from "@/componentes/panel/pie-formulario";
import type { DestinoPaso } from "@/componentes/panel/pasos-flujo";
import { Button, buttonVariants } from "@/componentes/ui/button";
import { mostrarMonto } from "@/modulos/catalogo/reglas";
import { PASO_ADELANTO, PASO_CLIENTE, PASO_FECHA, PASO_SERVICIOS, PASO_VEHICULO } from "../pasos-reserva";
import type { Nuevo } from "./tipos-reserva";

// El pie de Nueva reserva: el total y los botones del paso ("Atrás", "Siguiente: …" o "Reservar"), fijo abajo en el
// celular y pegado abajo en la computadora mientras se baja (PieFormulario). Qué paso sigue lo decide el formulario.

export function BotonesReserva({
  paso,
  ultimo,
  inicial,
  directa,
  nuevo,
  total,
  enviando,
  preparando,
  atras,
  pasosHechos,
  volverA,
  alSiguiente,
  sinElegir,
}: {
  paso: number;
  /** El paso que reserva: el adelanto (quien ve pagos) o la fecha. */
  ultimo: number;
  /** El paso con que empezó el formulario. */
  inicial: number;
  directa: boolean;
  nuevo?: Nuevo;
  /** El total, si quien reserva ve montos. */
  total: string | null;
  enviando: boolean;
  preparando: boolean;
  atras?: Route;
  pasosHechos?: (DestinoPaso | undefined)[];
  volverA: (paso: number) => void;
  /** "Siguiente: …": revisa el paso y sigue (o, en una lista, lleva al ya registrado que se eligió). */
  alSiguiente: () => void;
  /** En los pasos del cliente y el vehículo con su lista: todavía no se eligió ninguno. */
  sinElegir: boolean;
}) {
  const atrasBoton = (destino: number) => (
    <Button type="button" variant="outline" disabled={enviando} onClick={() => volverA(destino)}>
      Atrás
    </Button>
  );
  const siguiente = (key: string, texto: string, extra?: { disabled: boolean; className: string }) => (
    <Button
      key={key}
      type="button"
      {...extra}
      onClick={(ev) => {
        ev.preventDefault();
        alSiguiente();
      }}
    >
      {texto}
    </Button>
  );
  return (
    <PieFormulario pegado>
      <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2">
        {/* El total de la reserva directa, a la vista mientras se cargan los precios */}
        {/* Desde los servicios, siempre (también en 0 Bs): que aparezca al elegir el primero corría los botones (20/11).
            Después de ellos, a la derecha; en el celular, sin la palabra "Total" para que entre en el renglón (el pie
            en dos renglones tapaba el formulario) */}
        {total !== null && paso >= PASO_SERVICIOS && (
          // En la fecha, con el resumen al costado (computadora), el total ya está ahí
          <p className={cn("order-last ml-auto flex items-baseline gap-2", paso >= PASO_FECHA && "@4xl:hidden")}>
            <span className="text-tinta-suave max-sm:sr-only">Total</span>
            <span className="text-lg font-bold tabular-nums">{mostrarMonto(total)} Bs</span>
          </p>
        )}
        <div className="flex gap-2">
          {/* Atrás cuando se llegó a la fecha desde los servicios (hallazgo 10): en la directa y en el mantenimiento que
              empezó en ellos, vuelve atrás en el historial; desde una cotización elegida en Servicios, a ese paso
              (atras). Un mantenimiento que ya empieza en la fecha no lo lleva: su Atrás agregaba pasos falsos al
              historial del celular; vuelve con "Cambiar" en Servicios */}
          {paso === PASO_ADELANTO && atrasBoton(PASO_FECHA)}
          {/* El vehículo nuevo: al cliente nuevo o, con un cliente registrado, a elegir otro de sus vehículos */}
          {paso === PASO_VEHICULO && nuevo?.clienteNuevo && atrasBoton(PASO_CLIENTE)}
          {paso === PASO_VEHICULO && nuevo && !nuevo.clienteNuevo && nuevo.volverAElegir && (
            <Link href={nuevo.volverAElegir} className={buttonVariants({ variant: "outline" })}>
              Atrás
            </Link>
          )}
          {paso === PASO_SERVICIOS && nuevo && atrasBoton(PASO_VEHICULO)}
          {/* En los servicios, al vehículo (20/11): "Atrás" en todos los pasos, para que volver no sea adivinar */}
          {paso === PASO_SERVICIOS && !nuevo && pasosHechos?.[1] && "href" in pasosHechos[1] && (
            <Link href={pasosHechos[1].href} className={buttonVariants({ variant: "outline" })}>
              Atrás
            </Link>
          )}
          {/* La de un interesado (P31b): de la fecha, al vehículo (no hay Servicios) */}
          {!directa && nuevo && paso === PASO_FECHA && atrasBoton(PASO_VEHICULO)}
          {directa && paso === PASO_FECHA && inicial <= PASO_SERVICIOS && atrasBoton(PASO_SERVICIOS)}
          {!directa && atras && paso === PASO_FECHA && (
            // Mientras se reserva no se sale: la reserva se crearía sin que la persona lo vea
            <Link
              href={atras}
              aria-disabled={enviando || undefined}
              className={cn(buttonVariants({ variant: "outline" }), enviando && "pointer-events-none opacity-50")}
            >
              Atrás
            </Link>
          )}
          {/* Una key distinta en cada uno: si React reusara el botón, "Siguiente" se volvía "Reservar" durante el
              mismo toque y el navegador enviaba la reserva a medias (lo mismo que en Nueva cotización, pedido 40) */}
          {paso < PASO_SERVICIOS ? (
            // En gris hasta que se elige (24/11): el cliente y el vehículo de las listas
            siguiente(`siguiente-${paso}`, paso === PASO_CLIENTE ? "Siguiente: vehículo" : directa ? "Siguiente: servicios" : "Siguiente: fecha", {
              disabled: sinElegir,
              className: GRIS_SIN_ELEGIR,
            })
          ) : paso === PASO_SERVICIOS ? (
            siguiente("siguiente", "Siguiente: fecha")
          ) : paso !== ultimo ? (
            siguiente("siguiente-adelanto", "Siguiente: adelanto")
          ) : (
            <Button key="reservar" type="submit" disabled={enviando || preparando}>
              {preparando ? "Preparando foto…" : enviando ? "Reservando…" : "Reservar"}
            </Button>
          )}
        </div>
      </div>
    </PieFormulario>
  );
}
