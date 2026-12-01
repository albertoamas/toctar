import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Seccion } from "@/componentes/panel/cabecera-seccion";
import { FilaCliente, FilaDato, FilaVehiculo } from "@/componentes/panel/datos-en-bloques";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { PaginaPanel } from "@/componentes/panel/pagina-panel";
import { Cargando } from "@/componentes/panel/cargando";
import { PasoSiguiente } from "@/componentes/panel/paso-siguiente";
import { fechaConMes, fechaEnBolivia, formatearFecha, formatearFechaHora } from "@/lib/fechas";
import { puedeVerModulo } from "@/lib/permisos";
import { exigirModulo } from "@/lib/sesion";
import { conDesde, volverDesde } from "@/lib/volver";
import { rutaVehiculo } from "@/modulos/clientes/reglas";
import { AtenderReclamo } from "@/modulos/reclamos/componentes/atender-reclamo";
import { InsigniaEstado } from "@/modulos/reclamos/componentes/estado-reclamo";
import { FotosReclamo } from "@/modulos/reclamos/componentes/fotos-reclamo";
import { obtenerReclamo, vehiculoDelReclamo } from "@/modulos/reclamos/consultas";
import { mensajeAlCliente } from "@/modulos/reclamos/reglas";

export const metadata: Metadata = { title: "Reclamo" };

// HU-17: datos y fotos de un reclamo; escribirle al cliente y marcarlo como atendido. C6 (sistema-del-panel.md §2 y §3)
// y recorrido visual (01/12): "Marcar como atendido" es el paso siguiente (con su nota en un modal); a la izquierda la
// historia, lo que mandó el cliente (qué pasó y sus fotos) y, ya atendido, cómo se atendió; a la derecha sus datos en
// bloques, como en la orden: el cliente con el WhatsApp al lado (con el saludo ya escrito), el vehículo (si su placa está
// registrada, lleva a su ficha, con sus órdenes) y, solo si los indicó, el servicio y la fecha del trabajo.
export default function PaginaReclamo({ params, searchParams }: PageProps<"/panel/reclamos/[id]">) {
  return (
    <PaginaPanel tipo="ficha">
      <Suspense fallback={<Cargando volver={{ href: "/panel/reclamos", texto: "Reclamos" }} />}>
        <Detalle params={params} searchParams={searchParams} />
      </Suspense>
    </PaginaPanel>
  );
}

async function Detalle({ params, searchParams }: Pick<PageProps<"/panel/reclamos/[id]">, "params" | "searchParams">) {
  const usuario = await exigirModulo("reclamos");
  const [{ id }, busqueda] = await Promise.all([params, searchParams]);
  // Pedido 43: "Volver" a la pantalla de la que se vino (Reclamos con su pestaña, o Inicio)
  const volver = volverDesde(busqueda.volver, { href: "/panel/reclamos", texto: "Reclamos" }, usuario);
  const numero = Number(id);
  if (!Number.isInteger(numero) || numero <= 0) notFound();
  const r = await obtenerReclamo(numero);
  if (!r) notFound();
  const hoy = fechaEnBolivia();
  const recibido = fechaEnBolivia(r.createdAt);
  // El vehículo, si la placa está registrada y quien mira puede abrir su ficha
  const auto = puedeVerModulo(usuario, "clientes") ? await vehiculoDelReclamo(r.placa) : null;
  const desdeAqui = `/panel/reclamos/${r.id}`;

  return (
    <>
      <EncabezadoPagina
        titulo={r.nombre}
        estado={<InsigniaEstado estado={r.estado} />}
        volver={volver}
        // Debajo del título, el dato útil (sistema-del-panel.md §2, C7 fase 3): la placa y cuándo llegó
        subtitulo={`${r.placa} · ${fechaConMes(recibido, hoy)}`}
      />
      {/* El paso siguiente, grande y a todo el ancho en el celular, como en Reserva, Orden y Cotización (C7 fase 3) */}
      {r.estado === "pendiente" && (
        <PasoSiguiente>
          <AtenderReclamo id={r.id} grande />
        </PasoSiguiente>
      )}

      <div className="grid items-start gap-8 @4xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex flex-col gap-8 @4xl:col-start-1 @4xl:row-start-1">
          <Seccion id="que-paso" titulo="Qué pasó">
            <p className="whitespace-pre-line">{r.descripcion}</p>
          </Seccion>
          {/* Sin fotos, no ocupa una sección para decirlo */}
          {r.fotos.length > 0 && (
            <Seccion id="fotos" titulo="Fotos">
              <FotosReclamo fotos={r.fotos} />
            </Seccion>
          )}
          {/* La respuesta, debajo de lo que pasó: se lee como una historia */}
          {r.estado !== "pendiente" && (
            <Seccion id="atencion" titulo="Atención">
              <div className="flex flex-col gap-1">
                <p className="whitespace-pre-line">{r.notaAtencion}</p>
                <p className="text-sm text-tinta-suave">
                  {r.atendidoPor ?? "Usuario borrado"}
                  {r.atendidoAt && `, ${formatearFechaHora(r.atendidoAt)}`}
                </p>
              </div>
            </Seccion>
          )}
        </div>

        {/* En el celular, primero los datos (quién y qué auto), después la historia */}
        <div className="@max-4xl:order-first @4xl:col-start-2 @4xl:row-start-1">
          <Seccion id="datos" titulo="Datos" sinRelleno>
            <div role="group" aria-label="Datos del reclamo" className="flex flex-col divide-y divide-border">
              {/* No es un cliente registrado: sin ficha a la que ir; el WhatsApp, al lado, con el saludo ya escrito */}
              <FilaCliente href={null} nombre={r.nombre} telefono={r.telefono} conWhatsApp mensaje={mensajeAlCliente(r.nombre, formatearFecha(recibido))} />
              {auto ? (
                <FilaVehiculo href={conDesde(rutaVehiculo(auto.clienteId, auto.id), desdeAqui)}>
                  <span className="font-semibold">{r.placa}</span>
                  {auto.detalle.length > 0 && <span>{auto.detalle.join(" ")}</span>}
                </FilaVehiculo>
              ) : (
                <dl className="flex flex-col gap-2 px-4 py-3">
                  <FilaDato etiqueta="Placa">
                    <span className="font-semibold">{r.placa}</span>
                  </FilaDato>
                </dl>
              )}
              {(r.servicio || r.fechaAproximada) && (
                <dl className="flex flex-col gap-2 px-4 py-3">
                  {r.servicio && <FilaDato etiqueta="Servicio">{r.servicio}</FilaDato>}
                  {r.fechaAproximada && <FilaDato etiqueta="Trabajo">{`${formatearFecha(r.fechaAproximada)} (aproximada)`}</FilaDato>}
                </dl>
              )}
            </div>
          </Seccion>
        </div>
      </div>
    </>
  );
}
