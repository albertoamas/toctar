import Link from "next/link";
import type { Route } from "next";
import { CalendarIcon } from "lucide-react";
import { Alerta } from "@/componentes/panel/alerta";
import { Miniatura } from "@/componentes/panel/miniatura";
import { buttonVariants } from "@/componentes/ui/button";
import { cantidad } from "@/lib/cantidad";
import { fechaConMes, fechaEnBolivia } from "@/lib/fechas";
import { conDesde } from "@/lib/volver";
import { mostrarMonto } from "@/modulos/catalogo/reglas";
import { resumenServicios } from "@/modulos/ordenes/reglas";
import type { FilaCotizacion } from "../consultas/lista";
import { diasDesde, sinRespuesta, textoDias } from "../reglas";

// Pendientes y Por reservar en tarjetas (recorrido visual del 22/11, como "En el taller" de Órdenes; 01/12: las aceptadas
// con su reserva pasaron al historial, en tabla). Sin barra de pasos (23/11): una cotización no avanza por pasos parejos.
// Tres renglones (01/12, eran cinco con un pie aparte): la foto, la placa y el total; el cliente y sus servicios; y hace
// cuánto se envió o se aceptó (pasado el plazo de Configuración, «Sin respuesta» en ámbar; vencida, en rojo) con
// «Reservar», la única acción de la lista (se hace todos los días), para quien ve la Agenda. Toda la tarjeta abre la
// cotización.

type Props = {
  cotizaciones: FilaCotizacion[];
  /** Días sin respuesta desde los que una pendiente se resalta (Configuración, RF-35). */
  umbral: number;
  /** Esta lista, para "Volver" (pedido 43). */
  desde: string;
  /** Quien ve la Agenda reserva desde la tarjeta. */
  conReservar: boolean;
};

export function TarjetasCotizaciones({ cotizaciones, umbral, desde, conReservar }: Props) {
  const ahora = new Date();
  const hoy = fechaEnBolivia(ahora);
  return (
    <ul aria-label="Cotizaciones" className="grid grid-cols-1 gap-3 @3xl:grid-cols-2">
      {cotizaciones.map((c) => (
        // min-w-0: el modelo no se parte; sin esto, la tarjeta pedía su ancho entero y se salía en el celular
        <li key={c.id} className="flex min-w-0">
          <Tarjeta
            c={c}
            umbral={umbral}
            hoy={hoy}
            ahora={ahora}
            href={conDesde(`/panel/cotizaciones/${c.id}`, desde)}
            reservar={conReservar && c.sinFecha ? conDesde(`/panel/reservas/nueva?cotizacion=${c.cotizacionId}`, desde) : null}
          />
        </li>
      ))}
    </ul>
  );
}

function Tarjeta({ c, umbral, hoy, ahora, href, reservar }: { c: FilaCotizacion; umbral: number; hoy: string; ahora: Date; href: Route; reservar: Route | null }) {
  const dias = diasDesde(c.ultimoMovimientoAt, ahora);
  const aceptada = c.estado === "confirmado";
  // Lo que hay que mirar (paleta del 23/11): la pestaña ya dice el estado, así que va la alerta si la hay (con su ícono);
  // si no, hace cuánto, en gris. «Sin fecha» ya no: en «Por reservar» lo dice la pestaña (01/12)
  const marca =
    !aceptada && sinRespuesta(c.estado, dias, umbral) ? (
      <Alerta tipo="tiempo">Sin respuesta hace {cantidad(dias, "día", "días")}</Alerta>
    ) : (
      <span className="text-tinta-suave first-letter:uppercase">{aceptada ? `Aceptada ${textoDias(dias)}` : dias === 0 ? "Enviada hoy" : `Enviada ${textoDias(dias)}`}</span>
    );
  // Vencida, el precio ya no vale y se manda una versión nueva; mientras vale, no se dice (01/12: era un renglón de más)
  const vencida = !aceptada && c.validaHasta < hoy;
  return (
    // Toda la tarjeta abre la cotización con un enlace que la cubre; «Reservar» va encima, con su propio enlace (un
    // enlace dentro de otro no vale)
    <div className="tt-tarjeta-panel relative flex w-full min-w-0 flex-col gap-3 p-4 has-[a[data-tarjeta]:hover]:bg-fondo-panel/60 sm:p-5">
      <div className="flex items-start gap-3">
        {/* La foto del vehículo a la izquierda (30/11), como en el taller: se recuerda el auto por la imagen, más que por la placa */}
        {c.miniatura !== undefined && <Miniatura url={c.miniatura} />}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {/* Lo que identifica y lo que vale, en el mismo renglón; el modelo, entero al lado de la placa o, si no entra, debajo
              (antes se partía en dos: «Toyota / Corolla») */}
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0">
              <Link
                href={href}
                data-tarjeta
                className="flex min-w-0 flex-wrap items-baseline gap-x-2 after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
              >
                {c.placa && <span className="tt-placa shrink-0 text-lg font-semibold">{c.placa}</span>}
                {/* De un interesado (P31b): todavía no está en Clientes */}
                {(c.vehiculo || c.interesado) && <span className="max-w-full truncate text-sm text-tinta-suave">{c.interesado ? "Sin registrar" : c.vehiculo}</span>}
              </Link>
            </p>
            <span className="shrink-0 font-semibold tabular-nums">
              {c.conOpciones && <span className="mr-1 text-sm font-normal text-tinta-suave">desde</span>}
              {mostrarMonto(c.total)} Bs
            </span>
          </div>
          {/* Con varios servicios, el primero y cuántos más; todos, al pasar el mouse y en la ficha */}
          <p className="text-sm text-tinta-suave" title={c.listaServicios.length > 1 ? c.servicios : undefined}>
            <span className="font-medium text-tinta">{c.cliente}</span>
            {c.listaServicios.length > 0 && ` · ${resumenServicios(c.listaServicios)}`}
          </p>
        </div>
      </div>
      {/* El estado y, si la hay, la única acción, a todo el ancho (también bajo la foto): en el celular entran juntos. El
          número sigue en la ficha, el historial y el buscador */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-sm">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {marca}
          {vencida && <span className="font-semibold text-peligro">Venció el {fechaConMes(c.validaHasta, hoy)}</span>}
        </span>
        {reservar && (
          <Link href={reservar} className={buttonVariants({ variant: "outline", className: "relative z-10" })}>
            <CalendarIcon />
            Reservar
          </Link>
        )}
      </div>
    </div>
  );
}
