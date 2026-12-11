"use client";

import { useState, useTransition } from "react";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { Alerta } from "@/componentes/panel/alerta";
import { avisarResultado } from "@/componentes/panel/avisos";
import { Seccion } from "@/componentes/panel/cabecera-seccion";
import { useHidratado } from "@/componentes/hidratado";
import { ModalFormulario } from "@/componentes/panel/modal-formulario";
import { OrdenarLista } from "@/componentes/panel/ordenar-lista";
import { Button } from "@/componentes/ui/button";
import type { Tamano } from "@/modulos/configuracion/consultas";
import { cambiarEstadoVariante, moverVariante } from "../acciones";
import type { VarianteCatalogo } from "../consultas";
import { duracionEfectiva } from "../reglas";
import { FormularioOpcion } from "./formulario-opcion";

// Las opciones de un servicio y sus precios (HU-19, HU-20; recorrido visual del 04/12, rediseño de la ficha). El dueño
// piensa por opción ("el de 1 año cuesta desde 700 y está listo en un día"): cada opción es una fila, como en las listas
// del panel, y al tocarla se abre UNA ventana con todo lo suyo (nombre, descripción, precios y días). Antes, lo de una
// opción estaba repartido en tres ventanas: "Editar opciones", "Editar precios" y los datos del servicio.
// - Siempre igual, con una opción o con varias (10/12): una fila corta por opción, el nombre y su descripción, en el
//   celular y en la computadora. "Cambiar orden" (con dos o más) y "Agregar opción", al pie en el celular.
// - La "Única" de un servicio sin opciones se llama "Precio general" (10/12): su ventana, sin nombre ni descripción,
//   tiene los precios y los días del servicio (hallazgo 2).
// Al dueño se le dice "opción"; en la base, variante.

type Props = {
  servicio: { id: number; nombre: string; duracionDias: number };
  /** Las activas, con sus precios. */
  opciones: VarianteCatalogo[];
  desactivadas: { id: number; nombre: string }[];
  tamanos: Tamano[];
  /** Recién creado y sin precios: su ventana se abre al cargar. */
  abrirPrimera: boolean;
};

/** La opción de la ventana: una que existe, o "nueva". */
type EnVentana = number | "nueva" | null;

export function OpcionesServicio({ servicio, opciones, desactivadas, tamanos, abrirPrimera }: Props) {
  const hidratado = useHidratado();
  // Hasta que la persona toque algo, la primera si empieza abierta (al cargar: el diálogo pone el foco en su primer campo)
  const [abierta, setAbierta] = useState<EnVentana | undefined>(undefined);
  const enVentana: EnVentana = abierta === undefined ? (abrirPrimera && hidratado ? (opciones[0]?.id ?? null) : null) : abierta;
  const opcion = typeof enVentana === "number" ? opciones.find((o) => o.id === enVentana) : undefined;
  const varias = opciones.length > 1;
  const dias = (o: VarianteCatalogo) => duracionEfectiva(servicio, o);
  const acciones = (
    <>
      {varias && (
        <OrdenarLista
          elementos={opciones.map((o) => ({ id: o.id, nombre: o.nombre }))}
          mover={({ id, direccion }) => moverVariante({ servicioId: servicio.id, id, direccion })}
          etiqueta="Orden de las opciones"
          titulo="Orden de las opciones"
          descripcion="En este orden salen al cotizar y en la página del servicio."
        />
      )}
      <Button type="button" variant="outline" disabled={!hidratado} onClick={() => setAbierta("nueva")}>
        <PlusIcon />
        Agregar opción
      </Button>
    </>
  );
  /** Lo que ve el dueño: la "Única", sola, es el precio general del servicio. */
  const nombreDe = (o: VarianteCatalogo) => (!varias && o.nombre === "Única" ? "Precio general" : o.nombre);
  // "Editar opción" y no su nombre: el nombre ya está en el primer campo (10/12, se leía dos veces)
  const titulo = enVentana === "nueva" ? "Nueva opción" : opcion ? (varias ? "Editar opción" : nombreDe(opcion)) : "Opción";

  return (
    <Seccion
      id="opciones"
      titulo="Opciones y precios"
      sinRelleno
      // En el celular van al pie de la lista: junto al título quedaban apretados (recorrido visual, 04/12)
      accion={<div className="hidden gap-2 @4xl:flex">{acciones}</div>}
    >
      {opciones.length === 0 ? (
        <p className="px-4 py-3 text-tinta-suave">{desactivadas.length > 0 ? "Sin opciones activas: reactiva una o agrega otra." : "Sin opciones: agrega al menos una."}</p>
      ) : (
        <>
          {/* Una fila corta por opción, todas a la vista: solo el nombre y su descripción; los precios, al tocarla. Lo que
              falta, sí se avisa. También en la computadora (10/12): antes era una tabla de precios por tamaño, más cargada */}
          <ul aria-label="Opciones" className="flex flex-col divide-y divide-border">
            {opciones.map((o) => (
              <li key={o.id} className="relative flex items-center justify-between gap-3 px-4 py-3 hover:bg-superficie/60">
                <BotonOpcion nombre={nombreDe(o)} descripcion={o.descripcion} disabled={!hidratado} alTocar={() => setAbierta(o.id)} />
                <div className="flex shrink-0 items-center gap-2">
                  {tamanos.some((t) => o.precios[t.id] === undefined) && <Alerta tipo="falta">Faltan precios</Alerta>}
                  <ChevronRightIcon aria-hidden className="size-4 text-tinta-suave" />
                </div>
              </li>
            ))}
          </ul>
          {/* Al pie, en el celular: cada botón con su espacio; si no entran lado a lado (iPhone, letra grande), uno debajo del otro */}
          <div className="flex flex-wrap gap-2 border-t border-border p-4 @4xl:hidden [&>*]:min-w-fit [&>*]:flex-1">{acciones}</div>
        </>
      )}

      {desactivadas.length > 0 && <Desactivadas servicioId={servicio.id} desactivadas={desactivadas} />}

      <ModalFormulario tamano="mediano" titulo={titulo} abierto={enVentana === "nueva" || !!opcion} alCambiar={(a) => !a && setAbierta(null)}>
        {(enVentana === "nueva" || opcion) && (
          <FormularioOpcion
            key={opcion?.id ?? "nueva"}
            servicioId={servicio.id}
            opcion={opcion}
            // Con una sola (y no es una nueva), sin nombre ni descripción: son los del servicio
            sola={!!opcion && !varias}
            puedeDesactivar={!!opcion && varias}
            diasIniciales={opcion ? dias(opcion) : servicio.duracionDias}
            tamanos={tamanos}
          />
        )}
      </ModalFormulario>
    </Seccion>
  );
}

/**
 * El nombre de la opción y su descripción; el botón cubre toda la fila (after:inset-0), que abre su ventana. Mide lo
 * mismo que los demás botones del panel (36 px con mouse, 44 con el dedo), aunque la fila ya sea más grande.
 */
function BotonOpcion({ nombre, descripcion, disabled, alTocar }: { nombre: string; descripcion: string | null; disabled: boolean; alTocar: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={alTocar}
      aria-label={`Editar ${nombre}`}
      className="flex min-h-9 min-w-0 flex-col items-start justify-center gap-0.5 text-left outline-none pointer-coarse:min-h-11 after:absolute after:inset-0 focus-visible:after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-tinta focus-visible:after:ring-inset"
    >
      <span className="font-semibold text-tinta">{nombre}</span>
      {descripcion && <span className="line-clamp-2 text-sm text-tinta-suave">{descripcion}</span>}
    </button>
  );
}

/** Las desactivadas no tienen fila: se nombran, con su "Reactivar", así no parece que se perdieron. */
function Desactivadas({ servicioId, desactivadas }: { servicioId: number; desactivadas: { id: number; nombre: string }[] }) {
  const hidratado = useHidratado();
  const [pendiente, iniciar] = useTransition();
  return (
    <div className="flex flex-col gap-1 border-t border-border px-4 py-3">
      <p className="text-sm text-tinta-suave">{desactivadas.length === 1 ? "Opción desactivada:" : "Opciones desactivadas:"}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {desactivadas.map((d) => (
          <li key={d.id} className="flex items-center gap-1">
            <span>{d.nombre}</span>
            <Button
              type="button"
              variant="accion"
              disabled={!hidratado || pendiente}
              aria-label={`Reactivar ${d.nombre}`}
              onClick={() => iniciar(async () => avisarResultado(await cambiarEstadoVariante({ servicioId, id: d.id, activo: true })))}
            >
              Reactivar
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
