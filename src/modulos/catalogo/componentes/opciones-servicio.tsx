"use client";

import { useState, useTransition } from "react";
import { cn } from "cn";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { Alerta } from "@/componentes/panel/alerta";
import { avisarResultado } from "@/componentes/panel/avisos";
import { Seccion } from "@/componentes/panel/cabecera-seccion";
import { useHidratado } from "@/componentes/hidratado";
import { ModalFormulario } from "@/componentes/panel/modal-formulario";
import { OrdenarLista } from "@/componentes/panel/ordenar-lista";
import { ESTILO_ENCABEZADO_TABLA } from "@/componentes/panel/tabla-lista";
import { Button } from "@/componentes/ui/button";
import type { Tamano } from "@/modulos/configuracion/consultas";
import { cambiarEstadoVariante, moverVariante } from "../acciones";
import type { VarianteCatalogo } from "../consultas";
import { duracionEfectiva, mostrarMonto, textoDias, type Monto } from "../reglas";
import { FormularioOpcion } from "./formulario-opcion";

// Las opciones de un servicio y sus precios (HU-19, HU-20; recorrido visual del 04/12, rediseño de la ficha). El dueño
// piensa por opción ("el de 1 año cuesta desde 700 y está listo en un día"): cada opción es una fila, como en las listas
// del panel, y al tocarla se abre UNA ventana con todo lo suyo (nombre, descripción, precios y días). Antes, lo de una
// opción estaba repartido en tres ventanas: "Editar opciones", "Editar precios" y los datos del servicio.
// - En la computadora, una tabla: las opciones en filas y los tamaños en columnas, para comparar.
// - En el celular, una fila corta por opción, todas a la vista: el nombre y su descripción; "Cambiar orden" y "Agregar
//   opción", al pie.
// - Con una sola opción (la "Única" de un servicio nuevo), sus precios y sus días, sin la palabra "Única" (hallazgo 2).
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
  const montos = (o: VarianteCatalogo) => tamanos.map((t) => o.precios[t.id]).filter((m): m is Monto => m !== undefined);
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
  const titulo = enVentana === "nueva" ? "Nueva opción" : opcion ? (varias ? opcion.nombre : `Precios de ${servicio.nombre}`) : "Opción";

  return (
    <Seccion
      id="opciones"
      titulo={varias ? "Opciones y precios" : "Precios"}
      sinRelleno
      accion={
        <div className="flex flex-wrap items-center gap-2">
          {/* Con una sola, "Editar" de sus precios y días; con varias, cada fila se toca */}
          {!varias && opciones[0] && (
            <Button type="button" variant="outline" disabled={!hidratado} onClick={() => setAbierta(opciones[0].id)}>
              Editar
            </Button>
          )}
          {/* Con varias, en el celular van al pie de la lista: junto al título quedaban apretados (recorrido visual, 04/12) */}
          <div className={cn("flex gap-2", varias && "hidden @4xl:flex")}>{acciones}</div>
        </div>
      }
    >
      {opciones.length === 0 ? (
        <p className="px-4 py-3 text-tinta-suave">{desactivadas.length > 0 ? "Sin opciones activas: reactiva una o agrega otra." : "Sin opciones: agrega al menos una."}</p>
      ) : varias ? (
        <>
          {/* Computadora: todas juntas, para comparar, como las tablas del panel */}
          <div className="hidden overflow-x-auto @4xl:block">
            <table className="w-full text-left text-sm tabular-nums">
              <caption className="sr-only">Precios de cada opción por tamaño de vehículo</caption>
              <thead className={ESTILO_ENCABEZADO_TABLA}>
                <tr>
                  <th scope="col" className="px-4 py-2.5">
                    Opción
                  </th>
                  {tamanos.map((t) => (
                    <th key={t.id} scope="col" className="max-w-32 px-3 py-2.5 text-right align-bottom">
                      {t.nombre}
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-2.5 text-right align-bottom">
                    Días
                  </th>
                  <th aria-hidden className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {opciones.map((o) => {
                  const sinPrecios = montos(o).length === 0;
                  return (
                    // Toda la fila abre su ventana: el botón del nombre la cubre (after:inset-0)
                    <tr key={o.id} className="relative hover:bg-superficie/60">
                      <th scope="row" className="px-4 py-3 align-top font-normal">
                        <BotonOpcion opcion={o} disabled={!hidratado} alTocar={() => setAbierta(o.id)} />
                      </th>
                      {sinPrecios ? (
                        <td colSpan={tamanos.length} className="px-3 py-3 text-right align-top">
                          <Alerta tipo="falta">Sin precios cargados</Alerta>
                        </td>
                      ) : (
                        tamanos.map((t) => (
                          <td key={t.id} className="px-3 py-3 text-right align-top">
                            <Precio monto={o.precios[t.id]} />
                          </td>
                        ))
                      )}
                      <td className="px-3 py-3 text-right align-top whitespace-nowrap">{textoDias(dias(o))}</td>
                      <td className="py-3 pr-3 align-top text-tinta-suave">
                        <ChevronRightIcon aria-hidden className="size-4" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Celular: una fila corta por opción, todas a la vista. Solo el nombre y su descripción (recorrido visual, 04/12:
              el rango de precios y los días sobraban); los precios, al tocarla. Lo que falta, sí se avisa */}
          <ul aria-label="Opciones" className="flex flex-col divide-y divide-border @4xl:hidden">
            {opciones.map((o) => (
              <li key={o.id} className="relative flex items-center justify-between gap-3 px-4 py-3 hover:bg-superficie/60">
                <BotonOpcion opcion={o} disabled={!hidratado} alTocar={() => setAbierta(o.id)} />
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
      ) : (
        // Una sola opción: sus precios por tamaño y sus días, como los del servicio
        <dl className="flex flex-col divide-y divide-border px-4">
          {tamanos.map((t) => (
            <div key={t.id} className="flex min-w-0 items-baseline justify-between gap-4 py-2.5">
              <dt className="text-tinta-suave">{t.nombre}</dt>
              <dd className="shrink-0 text-right tabular-nums">
                <Precio monto={opciones[0].precios[t.id]} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {/* Los días, en una frase aparte: como una fila más de la lista se confundían con otro precio (recorrido visual, 04/12) */}
      {!varias && opciones[0] && (
        <p className="border-t border-border px-4 py-3 text-tinta-suave">
          Tarda <span className="font-semibold text-tinta">{textoDias(dias(opciones[0]))}</span> en el taller.
        </p>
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
function BotonOpcion({ opcion, disabled, alTocar }: { opcion: VarianteCatalogo; disabled: boolean; alTocar: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={alTocar}
      aria-label={`Editar ${opcion.nombre}`}
      className="flex min-h-9 min-w-0 flex-col items-start justify-center gap-0.5 text-left outline-none pointer-coarse:min-h-11 after:absolute after:inset-0 focus-visible:after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-tinta focus-visible:after:ring-inset"
    >
      <span className="font-semibold text-tinta">{opcion.nombre}</span>
      {opcion.descripcion && <span className="line-clamp-2 text-sm text-tinta-suave">{opcion.descripcion}</span>}
    </button>
  );
}

/** Un precio: el monto en negrita; "Según evaluación" en gris; sin cargar, resaltado (es lo que falta). */
function Precio({ monto }: { monto: Monto | undefined }) {
  if (monto === undefined) return <Alerta tipo="falta">Sin cargar</Alerta>;
  if (monto === null) return <span className="text-tinta-suave">Según evaluación</span>;
  return <span className="font-semibold whitespace-nowrap">{mostrarMonto(monto)} Bs</span>;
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
