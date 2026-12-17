import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { cn } from "cn";
import { ImageUpIcon, KeyRoundIcon } from "lucide-react";
import { AvisoFlotante } from "@/componentes/panel/aviso-flotante";
import { AvisarPorWhatsApp } from "@/componentes/panel/avisar-whatsapp";
import { Seccion } from "@/componentes/panel/cabecera-seccion";
import { Cargando } from "@/componentes/panel/cargando";
import { FilaCliente, FilaCotizacion, FilaDato, FilaEnviarCotizacion, FilaVehiculo } from "@/componentes/panel/datos-en-bloques";
import { enviarCotizacionPorWhatsApp } from "@/modulos/cotizaciones/enviar";
import { CrearCotizacionDeTrabajo } from "@/modulos/cotizaciones/componentes/crear-cotizacion-de-trabajo";
import { rutaVehiculo } from "@/modulos/clientes/reglas";
import { AvisoFicha } from "@/componentes/panel/aviso-ficha";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { FotoVehiculo } from "@/modulos/clientes/componentes/foto-vehiculo";
import { fotoDeVehiculo } from "@/modulos/clientes/consultas";
import { PaginaPanel } from "@/componentes/panel/pagina-panel";
import { BOTON_PASO, PasoSiguiente } from "@/componentes/panel/paso-siguiente";
import { EspacioPie, PieFormulario } from "@/componentes/panel/pie-formulario";
import { PasosTrabajo } from "@/componentes/panel/pasos-trabajo";
import { Insignia } from "@/componentes/panel/insignia";
import { buttonVariants } from "@/componentes/ui/button";
import { diaLegible, diaYHora, fechaConMes, fechaEnBolivia, fechaYHoraCorta } from "@/lib/fechas";
import { puede, puedeVerModulo } from "@/lib/permisos";
import { exigirModulo } from "@/lib/sesion";
import { enlaceWhatsApp } from "@/lib/whatsapp";
import { pasoDelTrabajo } from "@/modulos/agenda/pasos";
import { NOMBRE_ESTADO_TRABAJO, TONO_ESTADO_TRABAJO } from "@/modulos/agenda/reglas";
import { mostrarMonto } from "@/modulos/catalogo/reglas";
import { detalleVehiculo } from "@/modulos/clientes/reglas";
import { obtenerDatosPublicos, obtenerPlantillas } from "@/modulos/configuracion/consultas";
import { opcionesDeServicio } from "@/modulos/cotizaciones/consultas/servicios";
import { ExtenderDesdeAviso, MasOrden } from "@/modulos/ordenes/componentes/acciones-orden";
import { EditarServicios } from "@/modulos/ordenes/componentes/editar-servicios";
import { HistorialOrden } from "@/modulos/ordenes/componentes/historial-orden";
import { EstadoOrden } from "@/modulos/ordenes/componentes/estado-orden";
import { ComoLlego } from "@/modulos/ordenes/componentes/como-llego";
import { FirmasDelCliente } from "@/modulos/ordenes/componentes/firma-cliente";
import { FotosOrden } from "@/modulos/ordenes/componentes/fotos-orden";
import { registrarAvisoListo } from "@/modulos/ordenes/acciones/estado";
import { avancesDeTrabajo, firmaDeTrabajo, revisionDeTrabajo, fotosDeTrabajo, obtenerOrden, publicadaDeOrden } from "@/modulos/ordenes/consultas";
import { mensajeListo } from "@/modulos/ordenes/mensajes";
import { firmaServicios, puedeQuitarFoto, esOrden, estaAbierta, estaAtrasada, pasosDeOrden, puedeExtenderse, puedePublicarse } from "@/modulos/ordenes/reglas";
import { MontosTrabajo } from "@/modulos/pagos/componentes/montos-trabajo";
import { valorVehiculo } from "@/modulos/clientes/componentes/datos-vehiculo";
import { aqui, conDesde, leerDesde, volverDesde } from "@/lib/volver";

export const metadata: Metadata = { title: "Orden" };

// HU-33 y HU-34: la orden (RF-40 a RF-42). El dueño y el encargado con "Órdenes" ven todas (pedido 32: sin técnico
// asignado); los precios y los pagos, solo con "Pagos" (RN-12). Arriba, el paso siguiente; después, cómo llegó, las fotos
// por etapa y la historia. Pulido 11.2: lo poco usado (extender la entrega, volver un paso) en "Más", con modales.
// C6 (sistema-del-panel.md §2 y §3): el paso siguiente, uno solo en rojo y grande debajo del encabezado (empezar, marcar
// listo, avisar, entregar); un solo WhatsApp a la vista; cada parte con su título arriba de su tarjeta.
export default function PaginaOrden({ params, searchParams }: PageProps<"/panel/ordenes/[id]">) {
  return (
    <PaginaPanel tipo="ficha">
      <Suspense fallback={<Cargando volver={{ href: "/panel/ordenes", texto: "Taller" }} />}>
        <Detalle params={params} searchParams={searchParams} />
      </Suspense>
    </PaginaPanel>
  );
}

async function Detalle({ params, searchParams }: Pick<PageProps<"/panel/ordenes/[id]">, "params" | "searchParams">) {
  const usuario = await exigirModulo("ordenes");
  const [{ id }, parametros] = await Promise.all([params, searchParams]);
  const { recibido, entregado, publicado } = parametros;
  if (!/^\d+$/.test(id)) notFound();
  const o = await obtenerOrden(Number(id), puedeVerModulo(usuario, "pagos"));
  if (!o) notFound();
  const verAgenda = puedeVerModulo(usuario, "agenda");
  const verCotizacion = puedeVerModulo(usuario, "cotizaciones");
  // Todavía es una reserva (o se canceló): se ve en la agenda, si quien entra la ve
  if (!esOrden(o.estado)) {
    if (!verAgenda) notFound();
    redirect(conDesde(`/panel/reservas/${o.id}`, leerDesde(parametros.volver)));
  }
  const verFicha = puedeVerModulo(usuario, "clientes");
  // Pedido 43: "Volver" a la pantalla de la que se vino; los enlaces que salen de aquí dicen que vienen de esta orden
  const volver = volverDesde(parametros.volver, { href: "/panel/ordenes", texto: "Taller" }, usuario);
  const desdeAqui = aqui(`/panel/ordenes/${o.id}`, parametros);
  const abierta = estaAbierta(o.estado);
  const hoy = fechaEnBolivia();
  const yo = Number(usuario.id);
  // Recién ahora, con el acceso verificado, se firman los enlaces de las fotos
  const conAviso = o.estado === "listo" && puede(usuario, "avisar_cliente");
  // Corregir, quitar o sumar servicios y el descuento (pedido 66; RF-43): quien ve los montos, con la orden abierta
  const conEditar = abierta && o.montos !== null;
  // Publicar sus fotos en la galería del sitio: solo el dueño, ya entregada (HU-41)
  const conGaleria = o.estado === "entregado" && puede(usuario, "publicar_en_galeria");
  // Pedido 67: su cotización, por WhatsApp desde aquí, para quien cotiza (como en la ficha de la cotización)
  const conEnvio = !!o.cotizacion?.tienePdf && o.cotizacion.alDia && puede(usuario, "cotizar");
  // Si los servicios se corrigieron después (pedido 66), primero se actualiza: no se manda la de antes
  const actualizarCotizacion = !!o.cotizacion && !o.cotizacion.alDia && puede(usuario, "cotizar");
  const [fotos, avances, negocio, plantillas, opciones, publicada, revision, firmaLlegada, firma, fotoAuto] = await Promise.all([
    fotosDeTrabajo(o.id),
    avancesDeTrabajo(o.id),
    conAviso || conEnvio ? obtenerDatosPublicos() : null,
    conAviso || conEnvio ? obtenerPlantillas() : null,
    conEditar ? opcionesDeServicio(o.tamanoId) : [],
    conGaleria ? publicadaDeOrden(o.id) : null,
    revisionDeTrabajo(o.id),
    firmaDeTrabajo(o.id, "recepcion"),
    o.estado === "entregado" ? firmaDeTrabajo(o.id, "entrega") : null,
    // La foto del vehículo en el encabezado (30/11), como en su ficha: se reconoce el auto en el taller
    fotoDeVehiculo(o.vehiculoId),
  ]);
  // Lista: el aviso al cliente por WhatsApp (HU-35) con el mensaje de Configuración (HU-40), con el saldo solo si
  // quien avisa lo ve
  const enviarCotizacion =
    conEnvio && o.cotizacion && negocio && plantillas
      ? enviarCotizacionPorWhatsApp({
          telefono: o.telefono,
          plantilla: plantillas.cotizacion,
          negocio: negocio.nombre,
          cliente: o.cliente,
          vehiculo: o,
          numero: o.cotizacion.numero,
          codigo: o.cotizacion.enlace,
        })
      : null;
  // (El negocio y las plantillas también vienen para mandar la cotización: el aviso, solo si está lista)
  const aviso = conAviso && negocio && plantillas
    ? {
        enlace: enlaceWhatsApp(
          o.telefono,
          mensajeListo({ plantilla: plantillas.listo, negocio: negocio.nombre, cliente: o.cliente, vehiculo: o, saldo: o.montos?.saldo.saldo ?? null }),
        ),
        avisado: o.avisadoListoAt ? `Avisado el ${diaYHora(o.avisadoListoAt)}${o.avisadoListoPor ? ` por ${o.avisadoListoPor}` : ""}` : null,
      }
    : null;
  // Una vez: ya publicada, se ordena u oculta en Sitio web > Galería (y si se quita de ahí, se puede volver a publicar)
  const sePuedePublicar = conGaleria && !publicada && puedePublicarse(o.estado, fotos.map((f) => f.etapa));
  const deEtapa = (etapa: (typeof fotos)[number]["etapa"]) =>
    fotos.filter((f) => f.etapa === etapa).map((f) => ({ ...f, puedeQuitar: puedeQuitarFoto(etapa, o.estado) && (usuario.rol === "dueno" || f.subidoPor === yo) }));
  const avisada = o.avisadoListoAt !== null;
  const { anterior } = pasosDeOrden(o.estado);
  const extender =
    puedeExtenderse(o.estado) && puede(usuario, "extender_entrega") ? { fechaInicio: o.fechaInicio, fechaFin: o.fechaFin, hoy } : undefined;
  const entregar = o.estado === "listo" && puede(usuario, "entregar_vehiculo");
  // Con "Avisar" en el encabezado, escribir sin el mensaje de aviso queda en "Más": un solo WhatsApp a la vista
  const escribirEnMas = abierta && aviso ? enlaceWhatsApp(o.telefono) : undefined;
  // "Más" solo si tiene algo que ofrecer (una recibida que no se puede extender no tiene nada)
  const conMas = (abierta && (!!anterior || !!extender)) || !!escribirEnMas;
  const detalle = detalleVehiculo(o);
  // El paso siguiente, uno solo en rojo y grande, y lo que lo acompaña con borde. Lista: avisar y, ya avisada, entregar
  // En el celular, fijo abajo al alcance del pulgar (prueba del 30/11); en la computadora, debajo del encabezado
  const paso = abierta && (
    <PasoSiguiente enPie>
      <EstadoOrden id={o.id} estado={o.estado} editable />
      {entregar && (avisada || !aviso) && <EnlaceEntregar id={o.id} desde={desdeAqui} principal />}
      {aviso && <AvisarPorWhatsApp enlace={aviso.enlace} avisado={aviso.avisado} conDetalle={false} grande registrarAction={registrarAvisoListo.bind(null, { id: o.id })} />}
      {entregar && aviso && !avisada && <EnlaceEntregar id={o.id} desde={desdeAqui} />}
    </PasoSiguiente>
  );
  // En el encabezado, lo demás: publicar ya entregada y "Más". Escribirle al cliente va en la fila del cliente, junto a su
  // número (20/11, como en la reserva: en el encabezado bajaba a otro renglón en el celular); con "Avisar" a la vista, en
  // "Más" (un solo WhatsApp a la vista, C6)
  const acciones = (
    <div className="flex flex-wrap gap-2">
      {sePuedePublicar && (
        <Link href={conDesde(`/panel/ordenes/${o.id}/publicar`, desdeAqui)} className={cn(buttonVariants({ variant: "outline" }))}>
          <ImageUpIcon />
          Publicar en la galería
        </Link>
      )}
      {conMas && <MasOrden id={o.id} anterior={anterior} extender={extender} avisada={avisada} escribir={escribirEnMas} />}
    </div>
  );
  // Debajo del título: cuándo se avisó y si ya está en la galería. Cuándo y quién la entregó (con saldo o no) está en el
  // historial, y el saldo que quedó, en la tarjeta de montos (pedido 45)
  const contexto = (aviso?.avisado || publicada) && (
    <>
      {aviso?.avisado}
      {publicada && (
        <>
          {aviso?.avisado && " "}
          <Link href="/panel/sitio/galeria" className="tt-area-toque underline underline-offset-4">
            Publicada en la galería ({publicada.fotos === 1 ? "1 foto" : `${publicada.fotos} fotos`}
            {publicada.visible ? "" : ", oculta"})
          </Link>
        </>
      )}
    </>
  );

  return (
    <>
      <EncabezadoPagina
        ficha
        volver={volver}
        titulo={o.placa}
        // Los pasos del trabajo (pedido 31) debajo del título (30/11): sin cotización, empiezan en "Reservada"
        // El estado en la línea de los pasos (30/11): "Paso 2 de 4 · Recibida", sin una insignia aparte
        pasos={
          o.estado !== "cancelado" && (
            <PasosTrabajo
              paso={pasoDelTrabajo({ trabajo: o.estado }) ?? 0}
              conCotizacion={o.consultaId !== null}
              compacto
              estado={o.estado === "recibido" || o.estado === "en_proceso" ? NOMBRE_ESTADO_TRABAJO[o.estado] : undefined}
            />
          )
        }
        imagen={<FotoVehiculo foto={fotoAuto} placa={o.placa} agregar={{ de: "orden", id: o.id }} />}
        // Sin subtítulo (30/11): el cliente y el vehículo ya están en Datos, y la foto dice qué auto es
        // El estado, solo si dice algo que los pasos no (20/11): "Recibida" o "En proceso" (los pasos los juntan en "En el
        // taller") y una cancelada (sin pasos). Lista y Entregada ya son su paso: se leían dos veces. Atrasada, en rojo
        // como en la lista y el inicio
        // Solo una cancelada lleva insignia (no tiene pasos). Recibida y En proceso van en los pasos; "Atrasada", en su aviso
        estado={o.estado === "cancelado" ? <Insignia tono={TONO_ESTADO_TRABAJO[o.estado]}>{NOMBRE_ESTADO_TRABAJO[o.estado]}</Insignia> : undefined}
        accion={acciones}
      >
        {contexto}
      </EncabezadoPagina>
      {/* Atrasada (30/11): un aviso debajo del encabezado, con desde cuándo y cómo seguir, en lugar de una insignia */}
      {estaAtrasada(o, hoy) && (
        <AvisoFicha titulo={`Atrasada desde el ${fechaConMes(o.fechaFin, hoy)}`} accion={extender && <ExtenderDesdeAviso id={o.id} extender={extender} />}>
          Avísale al cliente o extiende la entrega.
        </AvisoFicha>
      )}
      {paso && <PieFormulario sinEspacio>{paso}</PieFormulario>}
      {recibido && o.estado === "recibido" && <AvisoFlotante mensaje="Vehículo recibido. La orden está en «Recibidas»." />}
      {entregado && o.estado === "entregado" && (
        <AvisoFlotante mensaje={o.saldoAlEntregar && o.montos && o.autorizoSaldo ? `Vehículo entregado con saldo de ${mostrarMonto(o.saldoAlEntregar)} Bs.` : "Vehículo entregado."} />
      )}
      {publicado && publicada && <AvisoFlotante mensaje="Publicado en la galería. Lo ordenas u ocultas en Sitio web > Galería." />}

      {/* Principal y datos (§2), según el ancho del área de trabajo: a la izquierda el trabajo (cómo llegó, fotos y
          avances); a la derecha los datos y, debajo, los montos. En el celular, en ese orden: datos, trabajo y montos */}
      <div className="grid items-start gap-8 @4xl:grid-cols-[minmax(0,1fr)_24rem] @4xl:grid-rows-[auto_1fr]">
        <div className="@4xl:col-start-2 @4xl:row-start-1">
          {/* Pulido 13.49: en bloques, de lo que se mira primero (cuándo sale y dónde está) al cliente, el vehículo y la
              reserva; el cliente y la reserva son filas que se tocan, no enlaces subrayados sueltos al pie */}
          <Seccion id="datos" titulo="Datos" sinRelleno>
            {/* El nombre, en toda la tarjeta: lo que dice de la orden (también el cliente y el vehículo) */}
            <div role="group" aria-label="Datos de la orden" className="flex flex-col divide-y divide-border">
              {o.estado !== "entregado" && (
                // La entrega aproximada sirve mientras está en el taller; entregada, no va (30/11: el bloque vacío dejaba dos
                // líneas seguidas debajo de "Datos")
                <dl className="flex flex-col gap-2 px-4 py-3">
                  <FilaDato etiqueta="Entrega">
                    <span className="font-semibold">{diaLegible(o.fechaFin, hoy)}</span>
                    <span className="text-sm text-tinta-suave">aproximada</span>
                  </FilaDato>
                </dl>
              )}
              <FilaCliente href={verFicha ? conDesde(`/panel/clientes/${o.clienteId}`, desdeAqui) : null} nombre={o.cliente} telefono={o.telefono} conWhatsApp={!escribirEnMas} />
              {/* La ficha del vehículo, para quien ve Clientes (pedido 51) */}
              <FilaVehiculo href={verFicha ? conDesde(rutaVehiculo(o.clienteId, o.vehiculoId), desdeAqui) : null}>{valorVehiculo(detalle, o.tamano)}</FilaVehiculo>
              {/* Una pantalla por trabajo: recibido, la reserva ya no se abre (lleva aquí); lo que solo ella tenía viene a la
                  orden: su cotización, su nota y, en el historial, quién la reservó. Cuándo ingresó y quién lo recibió, en el
                  historial ("Vehículo recibido.", pedido 45) */}
              {o.cotizacion && verCotizacion && (
                <FilaCotizacion href={conDesde(`/panel/cotizaciones/${o.consultaId}`, desdeAqui)} numero={o.cotizacion.numero} version={o.cotizacion.version} />
              )}
              {enviarCotizacion && <FilaEnviarCotizacion href={enviarCotizacion} />}
              {actualizarCotizacion && <CrearCotizacionDeTrabajo trabajoId={o.id} actualizar />}
              {/* P67: la de una reserva directa, para mandarle el PDF al cliente; la crea quien cotiza */}
              {o.consultaId === null && puede(usuario, "cotizar") && <CrearCotizacionDeTrabajo trabajoId={o.id} />}
            </div>
          </Seccion>
          {o.nota && (
            <div className="mt-8">
              <Seccion id="nota" titulo="Nota de la reserva">
                <p className="whitespace-pre-line">{o.nota}</p>
              </Seccion>
            </div>
          )}
        </div>

        {/* En el celular esta columna se abre (contents) y el historial, que se consulta poco, va al final, después de los
            montos y las firmas (C7 fase 3); en la computadora queda en su columna. Cómo llegó y, enseguida, las fotos: es lo
            que se usa al trabajar (30/11) */}
        <div className="flex flex-col gap-8 @max-4xl:contents @4xl:col-start-1 @4xl:row-span-2 @4xl:row-start-1">
          <ComoLlego revision={revision} observaciones={o.observacionesIngreso} />
          {/* Con "Pagos", los servicios van con sus precios en el bloque de montos; si no, solo los nombres */}
          {!o.montos && (
            <Seccion id="servicios" titulo="Servicios">
              <ul className="list-disc pl-5">
                {o.servicios.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </Seccion>
          )}
          <Seccion id="fotos" titulo="Fotos">
            {/* Cerrada y sin ninguna: una línea, no dos */}
            {fotos.length === 0 && !abierta ? (
              <p className="text-tinta-suave">Sin fotos.</p>
            ) : (
              <div className="flex flex-col gap-5">
                {/* Pedido 27: dos momentos, inicio y final; los detalles de cómo llegó, con su foto, están en el checklist. Las
                    de ingreso y durante, de antes del pedido, se siguen viendo en su lugar del tiempo, sin subir más */}
                {deEtapa("ingreso").length > 0 && <FotosOrden trabajoId={o.id} etapa="ingreso" fotos={deEtapa("ingreso")} editable={false} textoVacio="" />}
                <FotosOrden trabajoId={o.id} etapa="antes" fotos={deEtapa("antes")} editable={abierta} textoVacio="Sin fotos de inicio." />
                {deEtapa("durante").length > 0 && <FotosOrden trabajoId={o.id} etapa="durante" fotos={deEtapa("durante")} editable={false} textoVacio="" />}
                <FotosOrden trabajoId={o.id} etapa="despues" fotos={deEtapa("despues")} editable={abierta} textoVacio="Sin fotos del final." />
              </div>
            )}
          </Seccion>
          {/* El historial empieza donde empieza el trabajo: cuando se reservó (lo más viejo, al final) */}
          <div className="@max-4xl:order-last">
            <HistorialOrden
              avances={[
                ...avances.map((a) => ({ id: a.id, nota: a.nota, autor: a.autor, cuando: fechaYHoraCorta(a.createdAt, hoy) })),
                { id: 0, nota: "Reservada.", autor: o.agendadaPor, cuando: fechaYHoraCorta(o.createdAt, hoy) },
              ]}
            />
          </div>
        </div>

        {/* Abierta también después de la entrega: una entregada con saldo se cobra aquí (RN-13, HU-37). Debajo, las firmas
            del cliente (30/11): una constancia que se consulta si hay un reclamo, chica y al final de los datos; en el
            celular, después de los montos y antes del historial */}
        {(o.montos || firmaLlegada || firma) && (
          <div className="flex flex-col gap-8 @4xl:col-start-2 @4xl:row-start-2">
            {o.montos && (
              <MontosTrabajo
                trabajoId={o.id}
                montos={o.montos}
                cerrado={false}
                hoy={hoy}
                editar={
                  conEditar && <EditarServicios id={o.id} opciones={opciones} lineas={o.montos.lineas} descuento={o.montos.descuento} firma={firmaServicios(o.montos.lineas, o.montos.descuento)} />
                }
              />
            )}
            <FirmasDelCliente llegada={firmaLlegada} entrega={firma} hoy={hoy} />
          </div>
        )}
      </div>
      {/* El lugar del paso siguiente, fijo abajo en el celular */}
      {paso && <EspacioPie />}
    </>
  );
}

/** "Entregar vehículo": un enlace con forma de botón que lleva a la entrega, con el saldo y el cobro. */
function EnlaceEntregar({ id, desde, principal }: { id: number; desde: string; principal?: boolean }) {
  return (
    <Link href={conDesde(`/panel/ordenes/${id}/entregar`, desde)} className={cn(buttonVariants({ variant: principal ? "default" : "outline", size: principal ? "paso" : "default" }), principal ? BOTON_PASO : "max-sm:h-auto max-sm:flex-none! max-sm:px-3")}>
      <KeyRoundIcon />
      {/* En el pie del celular, junto a "Avisar": corto, para que los dos entren */}
      Entregar<span className={cn(!principal && "max-sm:sr-only")}> vehículo</span>
    </Link>
  );
}
