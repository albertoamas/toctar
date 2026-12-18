"use client";

import { useState } from "react";
import { PencilIcon } from "lucide-react";
import { useHidratado } from "@/componentes/hidratado";
import { MensajeError } from "@/componentes/panel/campo";
import { CampoMonto } from "@/componentes/panel/campo-monto";
import { useFormularioEnModal } from "@/componentes/panel/modal-contexto";
import { ModalFormulario } from "@/componentes/panel/modal-formulario";
import { CancelarModal, PieModal } from "@/componentes/panel/modal-pie";
import { Button } from "@/componentes/ui/button";
import { leerMonto, mostrarMonto } from "@/modulos/catalogo/reglas";
import { LineasServicio, type Linea } from "@/modulos/cotizaciones/componentes/lineas-servicio";
import type { OpcionServicio } from "@/modulos/cotizaciones/consultas/servicios";
import { bs, calcularTotales, leerMontoOCero } from "@/modulos/cotizaciones/reglas";
import { editarServicios } from "../acciones/servicios";

// Pedido 66: corregir los servicios, los precios y el descuento de una reserva o una orden abierta. «Editar» sin fondo en
// la cabecera de Servicios (como «Registrar pago»); el modal usa el mismo editor de servicios que la cotización y la
// reserva directa, con el precio sugerido del tamaño del vehículo, y el total al pie, que se actualiza al escribir.

type Props = {
  id: number;
  opciones: OpcionServicio[];
  lineas: { varianteId: number; precio: string }[];
  descuento: string;
  /** Lo que se ve al abrir (`firmaServicios`): si alguien lo cambia mientras, no se pisa. */
  firma: string;
};

export function EditarServicios(props: Props) {
  const [abierto, setAbierto] = useState(false);
  const hidratado = useHidratado();
  return (
    <>
      <Button type="button" variant="accion" disabled={!hidratado} onClick={() => setAbierto(true)} aria-label="Editar servicios">
        <PencilIcon />
        Editar
      </Button>
      {/* sinTeclado: en el celular abre sin el primer menú marcado (18/12): se toca lo que se quiere corregir */}
      <ModalFormulario tamano="mediano" titulo="Editar servicios" abierto={abierto} alCambiar={setAbierto} sinTeclado>
        <Formulario {...props} />
      </ModalFormulario>
    </>
  );
}

const mostrar = (monto: string) => (monto === "0.00" ? "" : mostrarMonto(monto));

function Formulario({ id, opciones, lineas: iniciales, descuento: inicial, firma }: Props) {
  const { accion, enviando, formulario, e } = useFormularioEnModal(editarServicios);
  const [lineas, setLineas] = useState<Linea[]>(() => iniciales.map((l) => ({ varianteId: l.varianteId, precio: mostrarMonto(l.precio) })));
  const [descuento, setDescuento] = useState(mostrar(inicial));
  const totales = calcularTotales(
    lineas.map((l) => leerMonto(l.precio) ?? "0"),
    leerMontoOCero(descuento) ?? "0",
  );

  return (
    <form ref={formulario} action={accion} className="flex flex-col gap-5" noValidate aria-label="Editar servicios">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="firma" value={firma} />
      <LineasServicio opciones={opciones} lineas={lineas} onChange={setLineas} errores={e} />
      {/* El descuento y el total, en la columna de los precios de los servicios (18/12): la etiqueta a la izquierda, el monto
          a la derecha y con el mismo margen que el contenido de cada recuadro */}
      <div className="flex flex-col gap-1 px-3">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="descuento" className="text-sm font-medium">
            Descuento <span className="font-normal text-tinta-suave">(opcional)</span>
          </label>
          <CampoMonto id="descuento" name="descuento" value={descuento} onChange={(ev) => setDescuento(ev.target.value)} aria-invalid={!!e.descuento} aria-describedby={e.descuento ? "descuento-error" : undefined} />
        </div>
        {e.descuento && <MensajeError id="descuento-error">{e.descuento}</MensajeError>}
      </div>
      <p className="flex justify-between gap-4 border-t border-border px-3 pt-3 font-semibold" aria-live="polite">
        Total
        <span className="tabular-nums">{bs(totales.total)}</span>
      </p>
      <PieModal>
        <Button type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar servicios"}
        </Button>
        <CancelarModal />
      </PieModal>
    </form>
  );
}
