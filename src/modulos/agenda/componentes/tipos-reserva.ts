import type { Route } from "next";
import type { CatalogoVehiculos } from "@/modulos/clientes/catalogo-vehiculos";
import type { Tamano } from "@/modulos/configuracion/consultas";
import type { OpcionServicio } from "@/modulos/cotizaciones/consultas/servicios";
import type { Linea } from "@/modulos/cotizaciones/componentes/lineas-servicio";

// Lo que recibe Nueva reserva (formulario-reserva.tsx): de dónde viene (una cotización o directa) y, si el cliente o el
// vehículo son nuevos, lo que hace falta para registrarlos en sus pasos.

export type Origen =
  | {
      tipo: "cotizacion";
      cotizacionId: number;
      duraciones: number[];
      /** Para la barra de abajo; null sin permiso de ver montos. */
      total: string | null;
      /** "2026-0101" o "2026-0101, versión 2": de dónde vienen los servicios, en el resumen. */
      numero: string;
      aceptada: boolean;
      /** Sus servicios, para el resumen; el precio es null sin permiso de ver montos. */
      lineas: { descripcion: string; precio: string | null }[];
      /** La de un interesado (P31b): su cliente y su vehículo se registran en los primeros pasos. */
      nuevo?: Nuevo;
    }
  | {
      tipo: "directa";
      /** null cuando se registra ahí mismo (`nuevo`). */
      clienteId: number | null;
      vehiculoId: number | null;
      opciones: OpcionServicio[];
      /** Cliente o vehículo nuevos, escritos en sus pasos (20/11). */
      nuevo?: Nuevo;
      recordatorioId?: number | null;
      /** Las líneas con que llega (un mantenimiento, con su servicio ya elegido: pedido 21). */
      lineasIniciales?: Linea[];
      /** El cliente o el vehículo si son nuevos; si no, servicios o, si ya llega con servicios con precio, la fecha (`pasoInicialReserva`). */
      pasoInicial: number;
    };

export type Nuevo = {
  /** El cliente también es nuevo; si no, solo el vehículo, de un cliente registrado. */
  clienteNuevo: boolean;
  /** El cliente registrado al que se le agrega el vehículo. */
  nombreCliente?: string;
  tamanos: Tamano[];
  catalogo: CatalogoVehiculos;
  /** Los servicios para cada tamaño: los del vehículo nuevo, según el tamaño elegido. */
  opcionesPorTamano: Record<number, OpcionServicio[]>;
  /** "Buscar un cliente registrado" o, con un cliente registrado, "Atrás" a sus vehículos. Sin él (un interesado), no hay. */
  volverAElegir?: Route;
  /** La reserva con un cliente ya registrado, con `cliente=0` en lugar de su id: el aviso de repetido ofrece usarlo. Sin
   * él (un interesado: su cotización no se reserva con otro), el aviso lleva a la ficha de ese cliente. */
  conCliente?: string;
  /** Lo que llega escrito en los pasos del cliente y el vehículo (lo anotado de un interesado). */
  iniciales?: Record<string, string>;
  /** Arriba del paso del vehículo (la foto de cuando cotizó el interesado). */
  ayuda?: React.ReactNode;
  /** La reserva con un vehículo ya registrado, con `vehiculo=0` en lugar de su id: elegir uno de la lista lleva ahí. */
  conVehiculo?: string;
  /** Sin cliente (24/11): la lista para elegirlo, con "Cliente nuevo" que se llena ahí mismo. */
  clientes?: { opciones: { id: number; titulo: string; detalle: string }[]; nota: string | null };
  nuevoMarcado?: boolean;
  /** Con un cliente registrado (24/11): sus vehículos, con "Otro vehículo" que se llena ahí mismo. */
  vehiculos?: { id: number; placa: string; detalle: string; miniatura: string | null }[];
  otroMarcado?: boolean;
};
