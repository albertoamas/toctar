import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { cn } from "cn";
import { ClipboardCheckIcon } from "lucide-react";
import { AvisoFlotante } from "@/componentes/panel/aviso-flotante";
import { Seccion } from "@/componentes/panel/cabecera-seccion";
import { Cargando } from "@/componentes/panel/cargando";
import { AvisoFicha } from "@/componentes/panel/aviso-ficha";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { EspacioPie, PieFormulario } from "@/componentes/panel/pie-formulario";
import { FotoVehiculo } from "@/modulos/clientes/componentes/foto-vehiculo";
import { fotoDeVehiculo } from "@/modulos/clientes/consultas";
import { Insignia } from "@/componentes/panel/insignia";
import { FilaCliente, FilaCotizacion, FilaDato, FilaEnviarCotizacion, FilaVehiculo } from "@/componentes/panel/datos-en-bloques";
import { obtenerDatosPublicos, obtenerPlantillas } from "@/modulos/configuracion/consultas";
import { enviarCotizacionPorWhatsApp } from "@/modulos/cotizaciones/enviar";
import { CrearCotizacionDeTrabajo } from "@/modulos/cotizaciones/componentes/crear-cotizacion-de-trabajo";
import { rutaVehiculo } from "@/modulos/clientes/reglas";
import { PaginaPanel, PartesIguales } from "@/componentes/panel/pagina-panel";
import { BOTON_PASO, PasoSiguiente } from "@/componentes/panel/paso-siguiente";
import { PasosTrabajo } from "@/componentes/panel/pasos-trabajo";
import { buttonVariants } from "@/componentes/ui/button";
import { diaLegible, fechaConDia, fechaConMes, fechaEnBolivia } from "@/lib/fechas";
import { puede, puedeVerModulo } from "@/lib/permisos";
import { exigirModulo } from "@/lib/sesion";
import { MasReserva, ReprogramarDesdeAviso } from "@/modulos/agenda/componentes/acciones-reserva";
import { obtenerReserva } from "@/modulos/agenda/consultas/reserva";
import { pasoDelTrabajo } from "@/modulos/agenda/pasos";
import { NOMBRE_ESTADO_TRABAJO, TONO_ESTADO_TRABAJO } from "@/modulos/agenda/reglas";
import { detalleVehiculo } from "@/modulos/clientes/reglas";
import { esOrden, firmaServicios, puedeRecibirse, serviciosEditables } from "@/modulos/ordenes/reglas";
import { EditarServicios } from "@/modulos/ordenes/componentes/editar-servicios";
import { opcionesDeServicio } from "@/modulos/cotizaciones/consultas/servicios";
import { MontosTrabajo } from "@/modulos/pagos/componentes/montos-trabajo";
import { valorVehiculo } from "@/modulos/clientes/componentes/datos-vehiculo";
import { aqui, conDesde, sinElTrabajo, volverDesde } from "@/lib/volver";

export const metadata: Metadata = { title: "Reserva" };

// HU-30: una reserva. Con "Pagos" (o el dueño), sus servicios, el total, lo pagado y el saldo. HU-31: reprogramarla o
// cancelarla mientras está agendada. HU-32: registrar y anular pagos, con el comprobante; una cancelada, sin acciones.
// HU-33: desde su día de ingreso, "Recibir vehículo" (con "Órdenes"). Recibida, es una orden: quien ve las órdenes va a
// ella (una pantalla por trabajo, pulido 13.52); quien no, sigue viendo la reserva para cobrar.
// Pulido 10.3 (skill pantallas-panel): el paso siguiente en el encabezado (recibir), reprogramar y cancelar en "Más" con
// sus modales, y "Registrar pago" sin fondo en la cabecera de Pagos.
// C6 (sistema-del-panel.md §2, "Principal y datos"): los montos en la columna ancha; los datos y la nota, cada uno con su
// título arriba de su tarjeta, en la angosta. Sin Pagos no hay montos: los datos toman el lugar y no queda un hueco.
export default function PaginaReserva({ params, searchParams }: PageProps<"/panel/reservas/[id]">) {
  return (
    <PaginaPanel tipo="ficha">
      <Suspense fallback={<Cargando volver={{ href: "/panel/reservas", texto: "Reservas" }} />}>
        <Detalle params={params} searchParams={searchParams} />
      </Suspense>
    </PaginaPanel>
  );
}

async function Detalle({ params, searchParams }: Pick<PageProps<"/panel/reservas/[id]">, "params" | "searchParams">) {
  const usuario = await exigirModulo("agenda");
  const [{ id }, parametros] = await Promise.all([params, searchParams]);
  const { agendada } = parametros;
  if (!/^\d+$/.test(id)) notFound();
  const conPagos = puedeVerModulo(usuario, "pagos");
  const r = await obtenerReserva(Number(id), conPagos);
  if (!r) notFound();
  // La foto del vehículo en el encabezado (30/11), como en su ficha: se sabe qué auto llega
  const foto = await fotoDeVehiculo(r.vehiculoId);
  const verFicha = puedeVerModulo(usuario, "clientes");
  const verCotizacion = puedeVerModulo(usuario, "cotizaciones");
  const unDia = r.fechaInicio === r.fechaFin;
  const hoy = fechaEnBolivia();
  const cancelada = r.estado === "cancelado";
  // Agendada y su día de ingreso ya pasó: el auto no llegó (en la agenda va hoy, en rojo)
  const noLlego = r.estado === "agendado" && r.fechaInicio < hoy;
  const verOrdenes = puedeVerModulo(usuario, "ordenes");
  const orden = esOrden(r.estado);
  // Pedido 43: "Volver" a la pantalla de la que se vino; los enlaces que salen de aquí dicen que vienen de esta reserva
  const volver = volverDesde(parametros.volver, { href: "/panel/reservas", texto: "Reservas" }, usuario);
  const desdeAqui = aqui(`/panel/reservas/${r.id}`, parametros);

  const detalle = detalleVehiculo(r);
  // Los días con su nombre (recorrido visual del 20/11): "11/12/2026" obligaba a pensar qué día era
  const dia = (fecha: string) => diaLegible(fecha, hoy);
  // Una pantalla por trabajo: recibido, quien ve las órdenes trabaja en la orden (lo que solo tenía la reserva, también
  // está ahí). Quien no las ve (agenda y cobra) sigue aquí, para ver su saldo y cobrarlo
  if (orden && verOrdenes) redirect(conDesde(`/panel/ordenes/${r.id}`, sinElTrabajo(String(parametros.volver ?? ""), r.id)));
  // El paso siguiente, uno solo, en el encabezado: recibir el vehículo desde su día de ingreso. Reprogramar y cancelar, en
  // "Más", mientras siga agendada
  const principal = puede(usuario, "recibir_vehiculo") && puedeRecibirse(r, hoy) && (
    // Enlace con forma de botón: lleva a la recepción, con el checklist
    <Link href={conDesde(`/panel/ordenes/${r.id}/recibir`, desdeAqui)} className={cn(buttonVariants({ size: "paso" }), BOTON_PASO)}>
      <ClipboardCheckIcon />
      Recibir vehículo
    </Link>
  );

  // Pulido 13.51, como en la orden y la cotización: en bloques, de lo que se mira primero (cuándo y dónde) al cliente, una
  // fila que lleva a su ficha, y el vehículo; al pie y en chico, cuándo y quién la reservó (una reserva no tiene historial)
  // y su cotización como otra fila
  // Sin Cotizaciones, ni se nombra la cotización
  const cotizacion = verCotizacion && r.consultaId !== null ? r.cotizacion : null;
  // P67: la de una reserva directa, para mandarle el PDF al cliente; la crea quien cotiza
  // Corregir servicios, precios y descuento (pedido 66): quien ve los montos, mientras no se entregó ni se canceló
  const editar = r.montos && serviciosEditables(r.estado) ? await opcionesDeServicio(r.tamanoId) : null;
  const crearCotizacion = !cancelada && r.consultaId === null && puede(usuario, "cotizar");
  // Y su cotización, por WhatsApp desde aquí (pedido 67), como en la ficha de la cotización. Si los servicios se
  // corrigieron después (pedido 66), primero se actualiza: no se manda la de antes
  const actualizarCotizacion = !cancelada && !!cotizacion && !cotizacion.alDia && puede(usuario, "cotizar");
  const conEnvio = !cancelada && !!cotizacion?.tienePdf && cotizacion.alDia && puede(usuario, "cotizar");
  const [negocio, plantillas] = conEnvio ? await Promise.all([obtenerDatosPublicos(), obtenerPlantillas()]) : [null, null];
  const enviarCotizacion =
    cotizacion && negocio && plantillas
      ? enviarCotizacionPorWhatsApp({
          telefono: r.telefono,
          plantilla: plantillas.cotizacion,
          negocio: negocio.nombre,
          cliente: r.cliente,
          vehiculo: r,
          numero: cotizacion.numero,
          codigo: cotizacion.enlace,
        })
      : null;
  const datos = (
    <Seccion id="datos" titulo="Datos" sinRelleno>
      <div role="group" aria-label="Datos de la reserva" className="flex flex-col divide-y divide-border">
        <dl className="flex flex-col gap-2 px-4 py-3">
          <FilaDato etiqueta="Ingresa">
            <span className="font-semibold">{dia(r.fechaInicio)}</span>
          </FilaDato>
          {/* Entregada, la entrega aproximada ya no sirve (como en la orden) */}
          {r.estado !== "entregado" && (
            <FilaDato etiqueta="Entrega">
              {unDia ? (
                <span className="font-semibold">El mismo día</span>
              ) : (
                <>
                  <span className="font-semibold">{dia(r.fechaFin)}</span>
                  <span className="text-sm text-tinta-suave">aproximada</span>
                </>
              )}
            </FilaDato>
          )}
        </dl>
        {/* Con su WhatsApp al lado del número (20/11): en el encabezado bajaba a otro renglón en el celular */}
        <FilaCliente href={verFicha ? conDesde(`/panel/clientes/${r.clienteId}`, desdeAqui) : null} nombre={r.cliente} telefono={r.telefono} conWhatsApp />
        {/* La placa ya está en el título: el vehículo dice su modelo y su tamaño */}
        {/* La ficha del vehículo, para quien ve Clientes (pedido 51) */}
        <FilaVehiculo href={verFicha ? conDesde(rutaVehiculo(r.clienteId, r.vehiculoId), desdeAqui) : null}>{valorVehiculo(detalle, r.tamano)}</FilaVehiculo>
        <p className="px-4 py-3 text-sm text-tinta-suave">
          {/* Sin la hora: no aporta (20/11) */}
          Reservada el {fechaConMes(fechaEnBolivia(r.createdAt), hoy)} por {r.agendadaPor}
        </p>
        {cotizacion && <FilaCotizacion href={conDesde(`/panel/cotizaciones/${r.consultaId}`, desdeAqui)} numero={cotizacion.numero} version={cotizacion.version} />}
        {enviarCotizacion && <FilaEnviarCotizacion href={enviarCotizacion} />}
        {actualizarCotizacion && <CrearCotizacionDeTrabajo trabajoId={r.id} actualizar />}
        {crearCotizacion && <CrearCotizacionDeTrabajo trabajoId={r.id} />}
      </div>
    </Seccion>
  );
  const nota = r.nota && (
    <Seccion id="nota" titulo="Nota">
      <p className="whitespace-pre-line">{r.nota}</p>
    </Seccion>
  );

  return (
    <>
      <EncabezadoPagina
        ficha
        volver={volver}
        titulo={r.placa}
        imagen={<FotoVehiculo foto={foto} placa={r.placa} agregar={{ de: "reserva", id: r.id }} />}
        // Sin subtítulo (30/11, como la orden): el cliente y el vehículo ya están en Datos. Los pasos del trabajo (pedido 31),
        // debajo del título: una reserva sin cotización empieza en "Reservada"; una cancelada no avanza
        pasos={!cancelada && <PasosTrabajo paso={pasoDelTrabajo({ trabajo: r.estado }) ?? 0} conCotizacion={r.consultaId !== null} compacto />}
        // El estado, solo cuando no están los pasos (una cancelada): con ellos, "Reservada" se leía dos veces (20/11)
        estado={cancelada ? <Insignia tono={TONO_ESTADO_TRABAJO[r.estado]}>{NOMBRE_ESTADO_TRABAJO[r.estado]}</Insignia> : undefined}
        // Arriba, solo "Más": escribirle por WhatsApp va en la fila del cliente (20/11)
        accion={
          r.estado === "agendado" && (
            <MasReserva id={r.id} fechaInicio={r.fechaInicio} fechaFin={r.fechaFin} hoy={hoy} pagado={r.montos?.saldo.pagado ?? null} />
          )
        }
      >
        {cancelada && r.motivoCancelacion ? `Cancelada: ${r.motivoCancelacion}` : orden && !verOrdenes ? "Ya se recibió: es una orden del taller." : null}
      </EncabezadoPagina>
      {/* No llegó en su día (30/11): un aviso con desde cuándo y cómo seguir, como "Atrasada" en la orden */}
      {noLlego && (
        <AvisoFicha
          titulo={`No llegó: debía ingresar el ${fechaConMes(r.fechaInicio, hoy)}`}
          accion={<ReprogramarDesdeAviso id={r.id} fechaInicio={r.fechaInicio} fechaFin={r.fechaFin} hoy={hoy} pagado={r.montos?.saldo.pagado ?? null} />}
        >
          Escríbele al cliente o reprograma la reserva.
        </AvisoFicha>
      )}
      {/* El paso siguiente (§3): recibir el vehículo. En el celular, fijo abajo al alcance del pulgar (30/11, como la orden) */}
      {principal && (
        <PieFormulario sinEspacio>
          <PasoSiguiente enPie>{principal}</PasoSiguiente>
        </PieFormulario>
      )}
      {/* Solo mientras siga agendada: tras cancelarla (o en un enlace viejo) ya no corresponde */}
      {agendada && r.estado === "agendado" && (
        <AvisoFlotante mensaje={`Reservada para el ${fechaConDia(r.fechaInicio).toLowerCase()}.`} />
      )}

      {r.montos ? (
        // Principal y datos (§2), según el ancho del área de trabajo como Cotización. En el celular, primero cuándo, dónde y
        // quién: es lo que el taller mira al abrir una reserva; los montos los ve solo quien tiene Pagos
        <div className="grid items-start gap-8 @4xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="flex flex-col gap-8 @4xl:col-start-2 @4xl:row-start-1">
            {datos}
            {nota}
          </div>
          <div className="flex flex-col gap-8 @4xl:col-start-1 @4xl:row-start-1">
            {/* Solo una cancelada queda sin acciones: una entregada con saldo se sigue cobrando (RN-13) */}
            <MontosTrabajo
              trabajoId={r.id}
              montos={r.montos}
              cerrado={cancelada}
              hoy={hoy}
              editar={editar && <EditarServicios id={r.id} opciones={editar} lineas={r.montos.lineas} descuento={r.montos.descuento} firma={firmaServicios(r.montos.lineas, r.montos.descuento)} />}
            />
          </div>
        </div>
      ) : (
        // Sin Pagos: los datos y la nota de a dos, sin una tarjeta de 1000 px ni un hueco al lado
        <PartesIguales>
          {datos}
          {nota}
        </PartesIguales>
      )}
      {/* El lugar del paso siguiente, fijo abajo en el celular */}
      {principal && <EspacioPie />}
    </>
  );
}
