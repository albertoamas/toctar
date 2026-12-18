import { CabeceraTarjeta } from "@/componentes/panel/cabecera-seccion";
import { FilaResumen } from "@/componentes/panel/con-resumen";
import { leerMonto, mostrarMonto } from "@/modulos/catalogo/reglas";
import type { Linea } from "@/modulos/cotizaciones/componentes/lineas-servicio";
import { PASO_FECHA } from "../pasos-reserva";
import { textoDia } from "../reglas";
import type { Origen } from "./tipos-reserva";

// El resumen del costado en los pasos de la fecha y el adelanto, en la computadora (ConResumen, C7 §5.2): los servicios
// elegidos (en la directa), el total, el adelanto y lo que falta al entregar. Los montos, solo para quien los ve (el total
// es null si no). Desde el último paso, también la fecha elegida (20/11, en lugar de la tarjeta "Fecha").

/** "miércoles 30 de diciembre": el día en medio de una frase. */
const minuscula = (texto: string) => texto.charAt(0).toLowerCase() + texto.slice(1);

const centavos = (monto: string) => Math.round(Number(monto) * 100);

export function ResumenReserva({
  origen,
  lineas,
  nombreLinea,
  total,
  montoAdelanto,
  paso,
  fechaInicio,
  fechaFin,
}: {
  origen: Origen;
  lineas: Linea[];
  nombreLinea: (l: Linea, i: number) => string;
  total: string | null;
  /** El adelanto escrito, si se dejó (y quien reserva ve pagos). */
  montoAdelanto?: string | null;
  paso: number;
  fechaInicio: string;
  fechaFin: string;
}) {
  const conTotal = total !== null && total !== "0.00";
  const faltaAlEntregar = conTotal && montoAdelanto ? ((centavos(total) - centavos(montoAdelanto)) / 100).toFixed(2) : null;
  const textoFecha =
    fechaInicio && fechaFin ? `${fechaInicio === fechaFin ? `El ${minuscula(textoDia(fechaInicio))}` : `Del ${minuscula(textoDia(fechaInicio))} al ${minuscula(textoDia(fechaFin))}`}` : null;
  return (
    <section aria-labelledby="resumen-reserva-titulo" className="tt-tarjeta-panel flex flex-col">
      <CabeceraTarjeta id="resumen-reserva" titulo="Resumen" />
      <dl className="flex flex-col gap-2 p-4 sm:p-5">
        {origen.tipo === "cotizacion" && (
          <>
            <p className="text-sm text-tinta-suave">De la cotización {origen.numero}</p>
            {origen.lineas.map((l, i) => (
              <FilaResumen key={i} etiqueta={l.descripcion} valor={l.precio ? `${mostrarMonto(l.precio)} Bs` : ""} />
            ))}
          </>
        )}
        {origen.tipo === "directa" &&
          lineas.map((l, i) => <FilaResumen key={i} etiqueta={nombreLinea(l, i)} valor={conTotal ? `${mostrarMonto(leerMonto(l.precio) ?? "0")} Bs` : ""} />)}
        {conTotal && <FilaResumen etiqueta="Total" valor={`${mostrarMonto(total)} Bs`} fuerte separada={origen.tipo === "directa"} />}
        {montoAdelanto && <FilaResumen etiqueta="Adelanto" valor={`${mostrarMonto(montoAdelanto)} Bs`} suave />}
        {faltaAlEntregar && Number(faltaAlEntregar) > 0 && <FilaResumen etiqueta="Falta al entregar" valor={`${mostrarMonto(faltaAlEntregar)} Bs`} suave />}
        {paso > PASO_FECHA && textoFecha && (
          // En su renglón: puede ser larga ("Del miércoles 30 de diciembre al jueves 31 de diciembre")
          <div className="flex flex-col gap-0.5 border-t border-border pt-2 text-sm">
            <dt className="text-tinta-suave">Fecha</dt>
            <dd>{textoFecha}</dd>
          </div>
        )}
        {origen.tipo === "cotizacion" && !origen.aceptada && <p className="text-sm text-tinta-suave">Al reservar, la cotización queda aceptada.</p>}
      </dl>
    </section>
  );
}
