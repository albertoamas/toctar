"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { Route } from "next";
import { usePasosEnHistorial } from "@/componentes/panel/pasos-en-historial";
import { useFocoDePaso } from "@/componentes/panel/foco-de-paso";
import { MensajeError } from "@/componentes/panel/campo";
import { ParaQuien } from "@/componentes/panel/para-quien";
import type { EstadoCliente } from "@/modulos/clientes/acciones";
import { normalizarPlaca } from "@/modulos/clientes/reglas";
import { leerValores, PREFIJO_VEHICULO } from "@/modulos/clientes/valores";
import { PasosFlujo, type DestinoPaso } from "@/componentes/panel/pasos-flujo";
import { AvisoAlSalir } from "@/componentes/panel/cambios-sin-guardar";
import type { MetodoPago } from "@/db/esquema/trabajos";
import { leerMonto, mostrarMonto } from "@/modulos/catalogo/reglas";
import { calcularTotales } from "@/modulos/cotizaciones/reglas";
import type { Linea } from "@/modulos/cotizaciones/componentes/lineas-servicio";
import { useEnvioConComprobante } from "@/modulos/pagos/componentes/campo-comprobante";
import { agendarReserva } from "../acciones/agendar";
import {
  erroresClienteNuevo,
  erroresFecha,
  erroresServicios,
  erroresVehiculoNuevo,
  PASO_ADELANTO,
  PASO_CLIENTE,
  PASO_FECHA,
  PASO_SERVICIOS,
  PASO_VEHICULO,
  ANCLA,
  pasoDeAncla,
  pasoDeCampoReserva,
  pasosNuevaReserva,
} from "../pasos-reserva";
import { BotonesReserva } from "./botones-reserva";
import { useFechasReserva, useLineasReserva } from "./estado-reserva";
import { CamposOcultosReserva } from "./campos-ocultos-reserva";
import { PasoServiciosReserva } from "./paso-servicios-reserva";
import { PasosNuevoReserva } from "./pasos-nuevo-reserva";
import { ResumenReserva } from "./resumen-reserva";
import { SeccionAdelanto, type DejoAdelanto } from "./seccion-adelanto";
import { SeccionFechasReserva } from "./seccion-fechas-reserva";
import { ConResumen } from "@/componentes/panel/con-resumen";
import { NUEVO } from "@/componentes/panel/lista-con-nuevo";
import { useRouter } from "next/navigation";
import type { Origen } from "./tipos-reserva";
import { aSalvo } from "@/componentes/panel/avisos";

// HU-30: agendar una reserva (RF-36, RF-37). Las fechas sugieren la entrega con la mayor duración de los servicios
// (decisión del 20/10: es aproximada y se edita); pedido 55: sin espacio ni límite por día. El
// servidor vuelve a mirar todo y la base rechaza un cruce aunque dos personas reserven a la vez.
// Pulido 10.2: la hora y la nota plegadas (se usan a veces), sin las ayudas que repetían Configuración, y "Reservar" en
// PieFormulario: fijo abajo en el celular, con el total al lado en la reserva directa (como en Cotizar).
// Pedido 41 (etapas/P41-reserva-en-pasos.md): la reserva sin cotización son dos pasos de un mismo formulario, Servicios
// y Fecha y adelanto, con el indicador de los cuatro pasos y lo ya elegido arriba. Como en Nueva cotización, el paso va
// en la dirección (#servicios, #fecha), así el botón Atrás del celular vuelve al anterior, y un error de la acción
// vuelve al paso que lo tiene. Desde una cotización empieza en la fecha.
// Recorrido visual del 20/11 (a pedido del dueño): el adelanto, en su propio paso después de la fecha (#adelanto), para
// quien ve pagos. La fecha llega vacía salvo desde un día libre de la Agenda, y el adelanto pregunta "¿Dejó adelanto?"
// sin respuesta elegida: "Reservar" va solo en el último paso. El indicador de pasos va aquí, en los dos caminos.
// Cliente o vehículo nuevos (20/11, como en Nueva cotización, pedido 40): sus campos son los primeros pasos de este mismo
// formulario (#cliente, #vehiculo) y se registran recién con "Reservar", junto con la reserva: nada queda a medias.
// Pedido 31, parte 2 (P31b, 22/11): la cotización de un interesado empieza por esos mismos pasos, escritos con lo que se
// anotó al cotizar, y salta Servicios (son los de la cotización).

type Props = {
  /** La pantalla de origen (pedido 43): va en el formulario y la reserva creada vuelve ahí. */
  volver?: string | null;
  origen: Origen;
  /** Quien ve pagos registra el adelanto (RN-04); los demás agendan "sin adelanto". */
  conPagos: boolean;
  adelantoSugerido: string;
  hoy: string;
  fechaInicial: string;
  /** Lo ya elegido (el cliente y su vehículo) y sus avisos: en la reserva directa, debajo del indicador de pasos. */
  arriba?: React.ReactNode;
  /** Las cotizaciones del vehículo para reservar, en el paso Servicios: con ellas, la reserva sin cotización va plegada. */
  cotizaciones?: React.ReactNode;
  /** Desde una cotización elegida en el paso Servicios: a dónde vuelve "Atrás" (ese paso). */
  atras?: Route;
  /** A dónde lleva tocar en el indicador los pasos que se eligen por la dirección: el cliente, el vehículo y, desde una cotización, los servicios. */
  pasosHechos?: (DestinoPaso | undefined)[];
};

/** Para los pasos del cliente y el vehículo nuevos: el foco va al primer campo, no a "Buscar un cliente registrado". */
const PRIMER_CAMPO_NUEVO = 'input:not([type="hidden"]), select, textarea, button[role="radio"]';

export function FormularioReserva({ volver, origen, conPagos, adelantoSugerido, hoy, fechaInicial, arriba, cotizaciones, atras, pasosHechos }: Props) {
  const directa = origen.tipo === "directa";
  const nuevo = origen.nuevo;
  // Desde una cotización: en la fecha o, la de un interesado, en su cliente (o su vehículo, si ya es de un cliente)
  const inicial = origen.tipo === "directa" ? origen.pasoInicial : nuevo ? (nuevo.clienteNuevo ? PASO_CLIENTE : PASO_VEHICULO) : PASO_FECHA;
  /** La entrada del historial de cada paso: desde una cotización no hay Servicios (sus pasos se saltan uno). */
  const entrada = (p: number) => p - (!directa && p > PASO_SERVICIOS ? 1 : 0);
  /** El paso que sigue: desde una cotización, después del vehículo va la fecha. */
  const despuesDe = (p: number) => (!directa && p + 1 === PASO_SERVICIOS ? PASO_FECHA : p + 1);
  // Con el adelanto (quien ve pagos), el último paso es el suyo; si no, la fecha
  const ultimo = conPagos ? PASO_ADELANTO : PASO_FECHA;
  // Hay pasos que cambiar (y historial que escuchar) en la directa o si se sigue al adelanto
  const conPasos = directa || conPagos || !!nuevo;
  const [paso, setPaso] = useState<number>(inicial);
  // El paso a la vista, para los que escuchan el historial (sin esperar al próximo dibujo)
  const pasoActual = useRef<number>(inicial);
  // Los errores de "Siguiente" y la revisión de los servicios, atados al resultado de la acción con que se hicieron: con
  // un envío nuevo dejan de valer solos (sin reiniciarlos tras el await, que se dibujaba antes que el resultado)
  const [locales, setLocales] = useState<{ en: EstadoCliente | null; errores: Record<string, string> }>({ en: null, errores: {} });
  // Los pasos ya revisados con "Siguiente" desde el último envío: sus errores de la acción ya no valen
  const [revisados, setRevisados] = useState<{ en: EstadoCliente | null; pasos: Set<number> }>({ en: null, pasos: new Set() });
  // El cliente y el vehículo nuevos, para la línea "Para …" de los pasos siguientes: se leen del formulario al cambiar de paso
  const [resumen, setResumen] = useState<{ nombre: string; placa: string }>({ nombre: "", placa: "" });
  const errorAlLlegar = useRef(false);
  const formulario = useRef<HTMLFormElement>(null);

  // Lo que devuelve la acción: los errores de nuevo y, si son de los servicios, la pantalla vuelve a ellos (como
  // conAviso: al terminar la acción, no en un efecto). Lo que hace al terminar está más abajo (`alTerminar`): usa el
  // foco, que necesita el resultado de la acción
  const alTerminar = useRef<(r: EstadoCliente) => void>(() => {});
  const [estado, accion, enviando] = useActionState<EstadoCliente, FormData>(async (previo, datos) => {
    // A salvo de un corte de la red (02/12): sin errores por campo, `alTerminar` no cambia de paso
    const r = await aSalvo(agendarReserva)(previo, datos);
    alTerminar.current(r);
    return r;
  }, {});
  const foco = useFocoDePaso(formulario, paso, estado, paso < PASO_SERVICIOS ? PRIMER_CAMPO_NUEVO : undefined);

  /** Muestra un paso: lo que hace cada cambio de paso, venga de un botón o del historial. */
  function mostrar(destino: number) {
    pasoActual.current = destino;
    setPaso(destino);
    if (nuevo && formulario.current) {
      const valores = leerValores(new FormData(formulario.current));
      const placa = valores[`${PREFIJO_VEHICULO}placa`] ?? "";
      // Como los guarda el servidor
      setResumen({ nombre: (valores.nombre ?? "").trim(), placa: normalizarPlaca(placa) ?? placa.trim().toUpperCase() });
    }
    window.scrollTo({ top: 0 });
    foco.pedir(errorAlLlegar.current);
    errorAlLlegar.current = false;
  }

  /**
   * Volver a un paso anterior. Cada paso desde el primero es una entrada del historial, así que se retrocede (el botón
   * Atrás del celular hace lo mismo). Los servicios de un mantenimiento que empezó en la fecha son una entrada nueva.
   */
  function volverA(destino: number) {
    if (destino >= inicial) {
      const pasos = entrada(pasoActual.current) - entrada(destino);
      if (pasos > 0) window.history.go(-pasos);
      return;
    }
    window.history.pushState(window.history.state, "", `#${ANCLA[destino]}`);
    mostrar(destino);
  }

  useEffect(() => {
    alTerminar.current = (r) => {
      const errores = Object.keys(r.errores ?? {}).filter((c) => r.errores?.[c]);
      if (errores.length === 0) return;
      foco.esperar(r);
      // Al paso que tiene el error, el más temprano: el cliente, el vehículo, los servicios o la fecha
      const destino = Math.min(...errores.map(pasoDeCampoReserva));
      if (destino < pasoActual.current && (destino >= inicial || (directa && destino === PASO_SERVICIOS))) {
        errorAlLlegar.current = true;
        volverA(destino);
      } else foco.pedir(true);
    };
  });

  const { lineas, setLineas, opciones, tamanoNuevo, cambiarTamano, duraciones } = useLineasReserva(origen);
  const { fechaInicio, fechaFin, cambiarIngreso, cambiarEntrega } = useFechasReserva(fechaInicial, duraciones);
  const [nota, setNota] = useState("");
  // "¿Dejó adelanto?" sin respuesta elegida (20/11): un pago no se registra por un toque apurado
  const [dejo, setDejo] = useState<DejoAdelanto | "">("");
  const [adelanto, setAdelanto] = useState(mostrarMonto(adelantoSugerido));
  const [metodo, setMetodo] = useState<MetodoPago | "">("");
  // El comprobante del adelanto va achicado; con "Sin adelanto" no va
  const { comprobante, setComprobante, preparando, errorFoto, enviar } = useEnvioConComprobante(accion);

  // La misma cuenta que el servidor (centavos), no una suma de decimales
  const total =
    origen.tipo === "directa"
      ? calcularTotales(
          lineas.map((l) => leerMonto(l.precio) ?? "0"),
          "0",
        ).total
      : origen.total;

  // El resumen del costado en los pasos de la fecha y el adelanto, en la computadora
  const nombreLinea = (l: Linea, i: number) => opciones.find((o) => o.varianteId === l.varianteId)?.descripcion ?? `Servicio ${i + 1}`;
  const resumenFecha = (
    <ResumenReserva
      origen={origen}
      lineas={lineas}
      nombreLinea={nombreLinea}
      total={total}
      montoAdelanto={conPagos && dejo === "si" ? leerMonto(adelanto) : null}
      paso={paso}
      fechaInicio={fechaInicio}
      fechaFin={fechaFin}
    />
  );

  /** Los errores de un paso, con lo que tiene el formulario ahora: lo que se revisa al dejarlo con "Siguiente". */
  function erroresDelPaso(p: number): Record<string, string> {
    if (!formulario.current) return {};
    const valores = leerValores(new FormData(formulario.current));
    if (p === PASO_CLIENTE) return erroresClienteNuevo(valores);
    if (p === PASO_VEHICULO) return erroresVehiculoNuevo(valores);
    if (p === PASO_SERVICIOS) return erroresServicios(valores.lineas ?? "[]");
    if (p === PASO_FECHA) return erroresFecha({ fechaInicio, fechaFin });
    return {};
  }

  // El historial: Atrás y Adelante del navegador (o del celular) cambian de paso. Adelante revisa los pasos que salta
  usePasosEnHistorial(() => {
    const destino = pasoDeAncla(window.location.hash.slice(1)) ?? inicial;
    for (let p = pasoActual.current; p < destino; p = despuesDe(p)) {
      const errores = erroresDelPaso(p);
      if (Object.keys(errores).length === 0) continue;
      setLocales({ en: estado, errores });
      errorAlLlegar.current = true;
      window.history.back();
      return;
    }
    mostrar(destino);
  }, conPasos);

  function siguiente() {
    const errores = erroresDelPaso(paso);
    setLocales({ en: estado, errores });
    if (Object.keys(errores).length > 0) {
      foco.pedir(true);
      return;
    }
    setRevisados((r) => ({ en: estado, pasos: new Set(r.en === estado ? r.pasos : []).add(paso) }));
    const proximo = despuesDe(paso);
    window.history.pushState(window.history.state, "", `#${ANCLA[proximo]}`);
    mostrar(proximo);
  }

  // Los errores que se ven: los de la acción (salvo los de pasos ya revisados de nuevo) y los de "Siguiente". Lo mismo
  // con los datos repetidos: corregido el WhatsApp o la placa, ya no se ofrece "Usar a …"
  const yaRevisados = revisados.en === estado ? revisados.pasos : new Set<number>();
  const vigente = ([campo]: [string, unknown]) => !yaRevisados.has(pasoDeCampoReserva(campo));
  const e: Partial<Record<string, string>> = {
    ...Object.fromEntries(Object.entries(estado.errores ?? {}).filter(vigente)),
    ...(locales.en === estado ? locales.errores : {}),
  };
  const vista: EstadoCliente = { ...estado, errores: e as Record<string, string>, existentes: Object.fromEntries(Object.entries(estado.existentes ?? {}).filter(vigente)) };
  // El aviso de repetido lleva a reservarle a ese cliente, no a su ficha
  // Lo marcado en las listas (24/11): el cliente (uno registrado o NUEVO) y el vehículo; "Siguiente" lo confirma
  const [quien, setQuien] = useState<string | null>(nuevo?.nuevoMarcado ? NUEVO : null);
  const [cual, setCual] = useState<string | null>(nuevo?.otroMarcado ? NUEVO : nuevo?.vehiculos?.length === 1 ? String(nuevo.vehiculos[0].id) : null);
  const router = useRouter();
  const conCliente = nuevo?.conCliente;
  const usarExistente = conCliente ? (x: { id: number; nombre: string }) => ({ href: conCliente.replace("cliente=0", `cliente=${x.id}`) as Route, texto: `Usar a ${x.nombre}` }) : undefined;
  const nombreCliente = nuevo ? (nuevo.clienteNuevo ? (paso > PASO_CLIENTE ? resumen.nombre : "") : (nuevo.nombreCliente ?? "")) : "";
  const conErrorEnServicios = Object.keys(e).some((c) => pasoDeCampoReserva(c) === PASO_SERVICIOS && e[c]);
  // Con cotizaciones del vehículo, lo común es usar una: "Siguiente" aparece al empezar una sin cotización, y queda
  // aunque se quite el último servicio (así dice qué falta)
  // (la fila vacía con que empieza no cuenta: se empieza al abrir "Reserva sin cotización" o al elegir un servicio)
  const [armando, setArmando] = useState(origen.tipo === "directa" && (origen.lineasIniciales?.length ?? 0) > 0);
  const conSiguiente = !cotizaciones || armando || conErrorEnServicios;

  /** "Siguiente" del pie: en una lista, uno ya registrado sigue con sus datos, en su dirección; si no, el paso que sigue. */
  function siguienteDelPie() {
    if (paso === PASO_CLIENTE && nuevo?.clientes && quien && quien !== NUEVO && conCliente) {
      router.push(conCliente.replace("cliente=0", `cliente=${quien}`) as Route);
      return;
    }
    if (paso === PASO_VEHICULO && nuevo?.vehiculos && cual && cual !== NUEVO && nuevo.conVehiculo) {
      router.push(nuevo.conVehiculo.replace("vehiculo=0", `vehiculo=${cual}`) as Route);
      return;
    }
    siguiente();
  }

  return (
    <form
      ref={formulario}
      action={accion}
      onSubmit={(ev) => {
        // Reservar solo desde el último paso (un Enter en la fecha sigue al adelanto)
        if (paso !== ultimo) {
          ev.preventDefault();
          return;
        }
        enviar(ev, conPagos && dejo === "si");
      }}
      onKeyDown={(ev) => {
        // Enter en un campo de los servicios o de la fecha (sin ser el último paso) sigue al paso siguiente, no reserva
        if (ev.key !== "Enter" || paso === ultimo || !(ev.target instanceof HTMLInputElement)) return;
        ev.preventDefault();
        siguiente();
      }}
      className="flex flex-col gap-6"
      noValidate
    >
      {/* Los pasos hechos se tocan para volver (20/11): el cliente y el vehículo por la dirección; los servicios y la fecha,
          en esta misma pantalla */}
      <PasosFlujo
        pasos={pasosNuevaReserva(conPagos)}
        actual={paso}
        etiqueta="Pasos de la reserva"
        // Los pasos de este formulario se tocan para volver; los de antes (el cliente y el vehículo elegidos), por la dirección
        destinos={pasosNuevaReserva(conPagos).map((_, i) =>
          (i >= inicial && (directa || i !== PASO_SERVICIOS)) || (directa && i === PASO_SERVICIOS) ? { alTocar: () => volverA(i) } : pasosHechos?.[i],
        )}
      />
      {arriba}
      {/* Para quién es, con lo escrito en los pasos del cliente y el vehículo nuevos */}
      {nombreCliente && (
        <ParaQuien
          etiqueta="Reserva para"
          nombre={nombreCliente}
          placa={paso > PASO_VEHICULO ? resumen.placa : null}
          tamano={paso > PASO_VEHICULO ? nuevo?.tamanos.find((t) => String(t.id) === tamanoNuevo)?.nombre : null}
        />
      )}
      <AvisoAlSalir formulario={formulario} estado={estado} ademas={!!comprobante} />
      <CamposOcultosReserva origen={origen} volver={volver} />

      {estado.mensaje && !estado.ok && <MensajeError id="reserva-error">{estado.mensaje}</MensajeError>}

      {nuevo && (
        <PasosNuevoReserva
          nuevo={nuevo}
          paso={paso}
          directa={directa}
          vista={vista}
          quien={quien}
          alElegirQuien={setQuien}
          cual={cual}
          alElegirCual={setCual}
          usarExistente={usarExistente}
          alCambiarTamano={cambiarTamano}
        />
      )}

      {origen.tipo === "directa" && (
        <PasoServiciosReserva
          paso={paso}
          opciones={opciones}
          lineas={lineas}
          alCambiarLineas={(nuevas) => {
            setLineas(nuevas);
            if (nuevas.length > 0) setArmando(true);
          }}
          errores={e}
          cotizaciones={cotizaciones}
          armando={armando || conErrorEnServicios}
          alUsarCotizacion={() => {
            // Vuelve a la fila lista, sin tocar (no cuenta como servicio), y a la lista de cotizaciones
            setLineas([{ varianteId: 0, precio: "" }]);
            setArmando(false);
            // Sus errores, ya sin nada que corregir: los de "Siguiente" y los de la acción
            setLocales({ en: null, errores: {} });
            setRevisados((r) => ({ en: estado, pasos: new Set(r.en === estado ? r.pasos : []).add(PASO_SERVICIOS) }));
          }}
          alArmar={() => {
            setArmando(true);
            // El foco, al primer servicio: es lo que sigue
            requestAnimationFrame(() => formulario.current?.querySelector<HTMLSelectElement>(`[data-paso="${PASO_SERVICIOS}"] select`)?.focus());
          }}
        />
      )}

      <div data-paso={PASO_FECHA} hidden={paso !== PASO_FECHA} className="flex flex-col gap-6">
        <ConResumen etiqueta="Resumen de la reserva" resumen={paso === PASO_FECHA ? resumenFecha : null} tambienAngosto={ultimo === PASO_FECHA}>
          <SeccionFechasReserva
            hoy={hoy}
            fechaInicio={fechaInicio}
            fechaFin={fechaFin}
            alCambiarIngreso={cambiarIngreso}
            alCambiarEntrega={cambiarEntrega}
            nota={nota}
            alCambiarNota={setNota}
            errores={e}
          />
        </ConResumen>
      </div>

      {conPagos && (
        <div data-paso={PASO_ADELANTO} hidden={paso !== PASO_ADELANTO} className="flex flex-col gap-6">
          <ConResumen etiqueta="Resumen de la reserva" resumen={paso === PASO_ADELANTO ? resumenFecha : null} tambienAngosto>
            <SeccionAdelanto
              dejo={dejo}
              alCambiarDejo={setDejo}
              adelanto={adelanto}
              alCambiarAdelanto={setAdelanto}
              metodo={metodo}
              alCambiarMetodo={setMetodo}
              alCambiarComprobante={setComprobante}
              errores={e}
              errorFoto={errorFoto}
            />
          </ConResumen>
        </div>
      )}

      {(paso !== PASO_SERVICIOS || conSiguiente) && (
        <BotonesReserva
          paso={paso}
          ultimo={ultimo}
          inicial={inicial}
          directa={directa}
          nuevo={nuevo}
          total={total}
          enviando={enviando}
          preparando={preparando}
          atras={atras}
          pasosHechos={pasosHechos}
          volverA={volverA}
          alSiguiente={siguienteDelPie}
          sinElegir={(paso === PASO_CLIENTE && !!nuevo?.clientes && !quien) || (paso === PASO_VEHICULO && !!nuevo?.vehiculos && !cual)}
        />
      )}
    </form>
  );
}
