import "server-only";

import { urlSitio } from "@/lib/sitio";
import { enlaceWhatsApp } from "@/lib/whatsapp";
import { mensajeCotizacion } from "@/modulos/ordenes/mensajes";
import { rutaEnlace } from "./reglas";

/**
 * «Enviar por WhatsApp» de una versión (pedido 47): al número del cliente, con la plantilla de Configuración > Mensajes y
 * el enlace para que vea el PDF. Lo usan la ficha de la cotización y, desde el pedido 67, la reserva y la orden.
 */
export function enviarCotizacionPorWhatsApp(d: Omit<Parameters<typeof mensajeCotizacion>[0], "enlace"> & { telefono: string; codigo: string }): string {
  const { telefono, codigo, ...mensaje } = d;
  return enlaceWhatsApp(telefono, mensajeCotizacion({ ...mensaje, enlace: `${urlSitio()}${rutaEnlace(codigo)}` }));
}
