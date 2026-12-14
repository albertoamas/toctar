import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Cargando } from "@/componentes/panel/cargando";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { FotoVehiculo } from "@/modulos/clientes/componentes/foto-vehiculo";
import { fotoDeVehiculo } from "@/modulos/clientes/consultas";
import { PaginaPanel } from "@/componentes/panel/pagina-panel";
import { PasoConCostado } from "@/componentes/panel/con-resumen";
import { fechaEnBolivia, formatearFecha } from "@/lib/fechas";
import { puede, puedeVerModulo } from "@/lib/permisos";
import { exigirModulo } from "@/lib/sesion";
import { detalleVehiculo } from "@/modulos/clientes/reglas";
import { AvanceRecepcion, ChecklistRecepcion } from "@/modulos/ordenes/componentes/checklist-recepcion";
import { ResumenDelTrabajo } from "@/modulos/ordenes/componentes/resumen-del-trabajo";
import { FormularioRecepcion } from "@/modulos/ordenes/componentes/formulario-recepcion";
import { obtenerOrden, partesDelChecklist, revisionDeTrabajo } from "@/modulos/ordenes/consultas";
import { esOrden, puedeRecibirse } from "@/modulos/ordenes/reglas";
import { conDesde, leerDesde, sinElTrabajo, volverDesde } from "@/lib/volver";

export const metadata: Metadata = { title: "Recibir vehículo" };

// HU-33: recibir el vehículo (RF-40, CU-15). Dueño o encargado con "Órdenes", desde el día de ingreso de la reserva:
// el checklist de partes (pedido 12), con la foto de cada detalle (pedido 27: no hay otras fotos al recibir),
// y las observaciones. Al recibirlo, la reserva pasa a orden. Pulido 11.3 y pulido de Recibir (09/11): arriba, en un
// recuadro, quién, qué vehículo (para confirmar que es el auto correcto) y sus servicios; al final, "Recibir vehículo"
// grande (fijo abajo en el celular) con cuántas partes faltan.
export default function PaginaRecibir({ params, searchParams }: PageProps<"/panel/ordenes/[id]/recibir">) {
  return (
    <PaginaPanel tipo="formulario">
      <Suspense fallback={<Cargando />}>
        <Recepcion params={params} searchParams={searchParams} />
      </Suspense>
    </PaginaPanel>
  );
}

async function Recepcion({ params, searchParams }: Pick<PageProps<"/panel/ordenes/[id]/recibir">, "params" | "searchParams">) {
  const usuario = await exigirModulo("ordenes");
  if (!puede(usuario, "recibir_vehiculo")) redirect("/panel/sin-acceso");
  const verAgenda = puedeVerModulo(usuario, "agenda");
  const [{ id }, busqueda] = await Promise.all([params, searchParams]);
  if (!/^\d+$/.test(id)) notFound();
  const o = await obtenerOrden(Number(id), false);
  if (!o) notFound();
  // Ya recibida o cancelada: a su pantalla, con el origen de antes del trabajo (pedido 43)
  const origen = sinElTrabajo(String(busqueda.volver ?? ""), o.id);
  if (esOrden(o.estado)) redirect(conDesde(`/panel/ordenes/${o.id}`, origen));
  // Cancelada: no hay nada que recibir; se ve en la agenda, si quien entra la ve
  if (o.estado !== "agendado") {
    if (!verAgenda) notFound();
    redirect(conDesde(`/panel/reservas/${o.id}`, origen));
  }
  const hoy = fechaEnBolivia();
  const detalle = detalleVehiculo(o);
  const [partes, revision] = await Promise.all([partesDelChecklist(), revisionDeTrabajo(o.id)]);

  return (
    <>
      {/* Con la foto del vehículo (30/11): se confirma que se recibe el auto correcto */}
      <EncabezadoPagina titulo={`Recibir ${o.placa}`} imagen={<FotoVehiculo foto={await fotoDeVehiculo(o.vehiculoId)} placa={o.placa} chica />} volver={volverDesde(busqueda.volver, verAgenda ? { href: `/panel/reservas/${o.id}`, texto: "Reserva" } : { href: "/panel/ordenes", texto: "Órdenes" }, usuario)} />
      {!puedeRecibirse(o, hoy) ? (
        <p className="rounded-sm border border-aviso p-3">
          Esa reserva todavía no llega a su día de ingreso ({formatearFecha(o.fechaInicio)}): reprográmala.{" "}
          {verAgenda && (
            <Link href={`/panel/reservas/${o.id}`} className="font-semibold underline">
              Ir a la reserva
            </Link>
          )}
        </p>
      ) : (
        <>
          {/* El marco de los pasos del taller (C7 §5.3, 18/11): lo que se recibe al costado en la computadora y arriba en el
              celular; el checklist, como estaba */}
          <PasoConCostado
            etiqueta="Lo que se recibe"
            costado={<ResumenDelTrabajo cliente={o.cliente} vehiculo={[...detalle, o.tamano]} servicios={o.servicios} />}
          >
            <AvanceRecepcion>
              <ChecklistRecepcion trabajoId={o.id} partes={partes} revision={revision} />
              {/* Las que faltan: las activas sin revisar (una desactivada ya revisada no cuenta) */}
              <FormularioRecepcion
                trabajoId={o.id}
                volver={leerDesde(busqueda.volver)}
                faltan={partes.filter((p) => !revision.some((r) => r.parteId === p.id)).length}
                cliente={o.cliente}
                detalles={revision.filter((d) => d.estado === "detalle").map((d) => ({ parte: d.parte, tipo: d.tipo, nota: d.nota }))}
              />
            </AvanceRecepcion>
          </PasoConCostado>
        </>
      )}
    </>
  );
}
