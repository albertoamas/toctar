import type { Origen } from "./tipos-reserva";

// Lo que Nueva reserva le manda a la acción sin mostrarlo: de dónde viene (la cotización, o el cliente, el vehículo y el
// mantenimiento de la directa), a dónde vuelve al crearla (pedido 43) y si el cliente o el vehículo se registran con ella.

export function CamposOcultosReserva({ origen, volver }: { origen: Origen; volver?: string | null }) {
  const nuevo = origen.nuevo;
  return (
    <>
      <input type="hidden" name="origen" value={origen.tipo} />
      {volver && <input type="hidden" name="volver" value={volver} />}
      {origen.tipo === "cotizacion" ? (
        <input type="hidden" name="cotizacionId" value={origen.cotizacionId} />
      ) : (
        <>
          {origen.clienteId && <input type="hidden" name="clienteId" value={origen.clienteId} />}
          {origen.vehiculoId && <input type="hidden" name="vehiculoId" value={origen.vehiculoId} />}
          {origen.recordatorioId && <input type="hidden" name="recordatorioId" value={origen.recordatorioId} />}
        </>
      )}
      {nuevo && <input type="hidden" name={nuevo.clienteNuevo ? "clienteNuevo" : "vehiculoNuevo"} value="1" />}
    </>
  );
}
