"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import type { z } from "zod";
import { db } from "@/db";
import { cliente, consulta, consultaArchivo, vehiculo } from "@/db/esquema";
import { eliminarFoto, guardarFoto } from "@/lib/fotos";
import { erroresDe, indiceUnicoViolado } from "@/lib/formularios";
import { exigirAccion } from "@/lib/sesion";
import { clienteConTelefono } from "@/modulos/clientes/consultas";
import { esquemaVehiculo } from "@/modulos/clientes/esquemas";
import { conMarcaDeLaLista, descartarFotoVehiculo, type EstadoCliente, type Existentes, revisarVehiculo, subirFotoVehiculo } from "@/modulos/clientes/servidor";
import { camposConPrefijo, erroresConPrefijo, leerValores, PREFIJO_VEHICULO } from "@/modulos/clientes/valores";
import { obtenerParametros } from "@/modulos/configuracion/consultas";
import { conDesde, leerDesde } from "@/lib/volver";
import { entradaPrecios, ERROR_FOTO_INTERESADO, esquemaClienteElegido, esquemaInteresado, esquemaPreciosNuevos, esquemaVehiculoElegido } from "../esquemas";
import { CLIENTE_NUEVO, VEHICULO_OTRO } from "../reglas";
import { escribirVersion, numeroNuevo, prepararLineas } from "../servidor";
import { conPdf, despuesDeCambiar, PEDIDO_ILEGIBLE } from "./comun";

/**
 * Nueva cotización (pedido 23): a un cliente registrado, con uno de sus vehículos o uno que se agrega; a alguien nuevo,
 * como interesado (pedido 31, parte 2, P31b-cotizacion-rapida.md): su nombre, su WhatsApp, la placa, el tamaño y, si se
 * quiere, una foto, sin registrarlo en Clientes (se registra al reservar). Con un WhatsApp o una placa que ya son de un
 * cliente, se ofrece usarlo (RF-23). Y la versión 1 con sus precios. Todo en una transacción: o queda todo, o nada.
 */
export async function crearCotizacion(_previo: EstadoCliente, datos: FormData): Promise<EstadoCliente> {
  const autor = await exigirAccion("cotizar");
  const valores = leerValores(datos);
  const errores: Record<string, string> = {};

  // El cliente va en un campo oculto: si llega alterado, no hay nada que mostrar junto a un campo
  const delCliente = esquemaClienteElegido.safeParse(valores.cliente ?? "");
  if (!delCliente.success) return { mensaje: PEDIDO_ILEGIBLE };
  const elegido = delCliente.data;
  // Los precios aparte: aunque falte uno, se muestran juntos los errores del cliente, del vehículo y de la cotización
  const entrada = esquemaPreciosNuevos.safeParse(entradaPrecios(datos));
  if (!entrada.success) Object.assign(errores, erroresDe(entrada.error));

  // Alguien nuevo, como interesado (P31b): nombre, WhatsApp, la placa y el tamaño
  let interesado: z.output<typeof esquemaInteresado> | null = null;
  if (elegido === CLIENTE_NUEVO) {
    const c = esquemaInteresado.safeParse(valores);
    if (c.success) interesado = c.data;
    else Object.assign(errores, erroresDe(c.error));
  }

  // Vehículo de un cliente registrado: uno suyo u "otro"
  let vehiculoId: number | null = null;
  let nuevoVehiculo: z.output<typeof esquemaVehiculo> | null = null;
  let eleccionVehiculo: number | typeof VEHICULO_OTRO | null = null;
  if (elegido !== CLIENTE_NUEVO) {
    const v = esquemaVehiculoElegido.safeParse(valores.vehiculo ?? "");
    if (v.success) eleccionVehiculo = v.data;
    else errores.vehiculo = v.error.issues[0].message;
  }
  if (eleccionVehiculo === VEHICULO_OTRO) {
    const n = esquemaVehiculo.safeParse(camposConPrefijo(valores, PREFIJO_VEHICULO));
    if (n.success) nuevoVehiculo = n.data;
    else Object.assign(errores, erroresConPrefijo(erroresDe(n.error), PREFIJO_VEHICULO));
  } else vehiculoId = eleccionVehiculo;
  if (!entrada.success || Object.keys(errores).length > 0) return { errores, valores };
  const precios = entrada.data;

  // Lo que el esquema no sabe: que el cliente y su vehículo existan y estén activos, y los repetidos (RF-23). El tamaño
  // del vehículo da los precios sugeridos que se copian en cada línea
  const existentes: Existentes = {};
  let tamanoId = nuevoVehiculo?.tamanoId ?? interesado?.interesadoTamanoId ?? 0;
  if (typeof elegido === "number") {
    const [c] = await db.select({ id: cliente.id }).from(cliente).where(and(eq(cliente.id, elegido), eq(cliente.activo, true)));
    if (!c) return { mensaje: "Ese cliente ya no está activo. Elige otro.", valores };
    if (vehiculoId) {
      const [suyo] = await db
        .select({ tamanoId: vehiculo.tamanoId })
        .from(vehiculo)
        .where(and(eq(vehiculo.id, vehiculoId), eq(vehiculo.clienteId, elegido), eq(vehiculo.activo, true)));
      if (suyo) tamanoId = suyo.tamanoId;
      else errores.vehiculo = "Elige el vehículo.";
    }
  } else if (interesado) {
    const conTelefono = await clienteConTelefono(interesado.telefono);
    if (conTelefono) {
      errores.telefono = `Ese número ya es de ${conTelefono.nombre}.`;
      existentes.telefono = conTelefono;
    }
    // Su placa ya es de un cliente (P31b): se ofrece cotizarle a él. Con los nombres de campo del interesado
    const deVehiculo: Record<string, string> = {};
    const existenteVehiculo: Existentes = {};
    await revisarVehiculo({ placa: interesado.interesadoPlaca, tamanoId: interesado.interesadoTamanoId }, "", deVehiculo, existenteVehiculo);
    if (deVehiculo.placa) errores.interesadoPlaca = deVehiculo.placa;
    if (existenteVehiculo.placa) existentes.interesadoPlaca = existenteVehiculo.placa;
    if (deVehiculo.tamanoId) errores.interesadoTamanoId = deVehiculo.tamanoId;
  }
  if (nuevoVehiculo) await revisarVehiculo(nuevoVehiculo, PREFIJO_VEHICULO, errores, existentes);
  if (Object.keys(errores).length > 0) return { errores, valores, existentes };

  const [preparadas, parametros] = await Promise.all([prepararLineas(precios.lineas, tamanoId, precios), obtenerParametros()]);
  if ("errores" in preparadas) return { errores: preparadas.errores, valores };

  const autorId = Number(autor.id);
  // La foto del vehículo del interesado (P31b), privada: se sube antes de la transacción y se borra si no se guarda
  let fotoId: number | null = null;
  if (interesado) {
    try {
      const foto = await guardarFoto(datos.get("foto"), { carpeta: "consultas", miniatura: true, autorId, privado: true });
      if (foto.ok) fotoId = foto.archivoId;
      else if (foto.motivo === "invalida") return { errores: { foto: ERROR_FOTO_INTERESADO }, valores };
    } catch (error) {
      console.error("No se pudo guardar la foto de la cotización", error);
      return { errores: { foto: "No se pudo subir la foto. Vuelve a intentar o sigue sin ella." }, valores };
    }
  }
  // La foto de "Otro vehículo" (pedido 58), si vino
  const fotoVehiculo = nuevoVehiculo ? await subirFotoVehiculo(datos, PREFIJO_VEHICULO, autorId) : { archivoId: null };
  if ("error" in fotoVehiculo) {
    if (fotoId) await eliminarFoto(fotoId).catch((e) => console.error("No se pudo borrar la foto de la cotización", e));
    return { errores: { [`${PREFIJO_VEHICULO}foto`]: fotoVehiculo.error }, valores };
  }
  let ids: { consulta: number; cliente: number | null; version: number };
  try {
    ids = await db.transaction(async (tx) => {
      // Al interesado no se lo registra (P31b): la consulta guarda lo suyo y la cotización sale igual
      if (interesado) {
        const [encabezado] = await tx
          .insert(consulta)
          .values({
            estado: "cotizado",
            interesadoNombre: interesado.nombre,
            interesadoTelefono: interesado.telefono,
            interesadoPlaca: interesado.interesadoPlaca,
            interesadoTamanoId: interesado.interesadoTamanoId,
            createdBy: autorId,
          })
          .returning({ id: consulta.id });
        if (fotoId) await tx.insert(consultaArchivo).values({ consultaId: encabezado.id, archivoId: fotoId, orden: 0 });
        const version = await escribirVersion(tx, {
          consultaId: encabezado.id,
          numero: await numeroNuevo(tx),
          version: 1,
          precios,
          lineas: preparadas.lineas,
          parametros,
          autorId,
        });
        return { consulta: encabezado.id, cliente: null, version };
      }
      const clienteId = elegido as number;
      // Un cliente al que se le cotiza sube en la lista de recientes de Clientes
      await tx.update(cliente).set({ updatedAt: sql`now()` }).where(eq(cliente.id, clienteId));
      if (nuevoVehiculo) {
        const [v] = await tx
          .insert(vehiculo)
          .values({ ...(await conMarcaDeLaLista(tx, nuevoVehiculo)), fotoArchivoId: fotoVehiculo.archivoId, clienteId, createdBy: autorId })
          .returning({ id: vehiculo.id });
        vehiculoId = v.id;
      } else {
        // Sigue siendo de ese cliente, con el vehículo bloqueado: un cambio de dueño a la vez no deja una cotización del
        // anterior que ese cambio no llegó a cerrar (pedido 37)
        const [suyo] = await tx
          .select({ id: vehiculo.id })
          .from(vehiculo)
          .where(and(eq(vehiculo.id, vehiculoId!), eq(vehiculo.clienteId, clienteId), eq(vehiculo.activo, true)))
          .for("no key update");
        if (!suyo) throw new VehiculoCambio();
      }
      // El encabezado, ya pendiente: agrupa las versiones y lleva el estado (D-12)
      const [encabezado] = await tx
        .insert(consulta)
        .values({ clienteId, vehiculoId: vehiculoId!, estado: "cotizado", createdBy: autorId })
        .returning({ id: consulta.id });
      const version = await escribirVersion(tx, {
        consultaId: encabezado.id,
        numero: await numeroNuevo(tx),
        version: 1,
        precios,
        lineas: preparadas.lineas,
        parametros,
        autorId,
      });
      return { consulta: encabezado.id, cliente: clienteId, version };
    });
  } catch (error) {
    if (fotoId) await eliminarFoto(fotoId).catch((e) => console.error("No se pudo borrar la foto de la cotización", e));
    await descartarFotoVehiculo(fotoVehiculo.archivoId);
    if (error instanceof VehiculoCambio) return { errores: { vehiculo: "Elige el vehículo." }, valores };
    // Dos personas registrando lo mismo a la vez: lo frena el índice único
    const indice = indiceUnicoViolado(error);
    if (indice === "cliente_telefono_unico") return { errores: { telefono: "Ese número ya está registrado. Busca al cliente." }, valores };
    if (indice === "vehiculo_placa_unica") return { errores: { [`${PREFIJO_VEHICULO}placa`]: "Esa placa ya está registrada. Busca al cliente." }, valores };
    throw error;
  }

  const pdf = await conPdf(ids.version, autorId);
  despuesDeCambiar(ids.consulta, ids.cliente);
  if (ids.cliente) revalidatePath("/panel/clientes");
  // Vuelve a donde se empezó (pedido 43) y reemplaza al formulario en el historial: "atrás" no vuelve a él
  redirect(conDesde(`/panel/cotizaciones/${ids.consulta}?creada=1${pdf ? "" : "&sinpdf=1"}`, leerDesde(datos.get("volver"))), RedirectType.replace);
}

/** El vehículo elegido cambió de dueño o se desactivó mientras se cotizaba (pedido 37): se deshace la transacción. */
class VehiculoCambio extends Error {}
