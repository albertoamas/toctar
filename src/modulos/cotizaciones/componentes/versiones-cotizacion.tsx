import { cn } from "cn";
import { ChevronDownIcon, FileTextIcon } from "lucide-react";
import { buttonVariants } from "@/componentes/ui/button";
import { fechaConMes, fechaEnBolivia } from "@/lib/fechas";
import type { FilaVersion } from "../consultas/ficha";
import { bs, nombreArchivoPdf, rutaPdf } from "../reglas";
import { MasPdf } from "./compartir-pdf";
import { GenerarPdf } from "./generar-pdf";

// El precio de una cotización (RN-02): la versión que vale (la vigente o la aceptada) con sus servicios, el total, hasta
// cuándo vale, si fue por fotos (RN-03), quién la hizo y su PDF, que se ve, se comparte con el menú del teléfono (HU-27)
// o se descarga. Pedido 47: «Enviar por WhatsApp» (el chat del cliente con el mensaje y el enlace al PDF).
// 30/11: la tarjeta es la cotización misma, con su número de título. «Ver PDF» y «⋯» (compartir, descargar, enviar por
// WhatsApp) en su cabecera (`AccionesCotizacion`), como «Registrar pago» en la orden; los servicios y el total como
// «Servicios» y «Pagos» de la orden; versión, validez, si fue por fotos y quién la hizo, en una línea en chico; y las
// versiones anteriores plegadas, una por línea, con su PDF (lo que se envió). Que venció lo dice el aviso de la ficha.

type Props = {
  consultaId: number;
  versiones: FilaVersion[];
  /** El chat del cliente con el mensaje y el enlace, por versión: solo las que se mandan (valen y tienen PDF). */
  enviar: Map<number, string>;
  /** La versión cuyo «Enviar por WhatsApp» ya está a la vista, junto a «Aceptó»: aquí no se repite. */
  enviarArriba?: number | null;
  /** Quien cotiza genera el PDF que falte (el de la que vale, solo al abrir la ficha). */
  conGenerar: boolean;
};

/** La versión que vale: la vigente o la aceptada; las demás son las anteriores (reemplazadas). */
const versionActual = (versiones: FilaVersion[]) => versiones.find((v) => v.estado !== "reemplazada") ?? versiones[0];
const tituloPdf = (v: FilaVersion) => `Cotización ${v.numero}${v.version > 1 ? `, versión ${v.version}` : ""}`;

/** En la cabecera de la tarjeta: «Ver PDF» y su «⋯». Sin PDF, se genera solo al abrir (sale de lo copiado al cotizarla). */
export function AccionesCotizacion({ consultaId, versiones, enviar, enviarArriba, conGenerar }: Props) {
  const actual = versionActual(versiones);
  const ruta = rutaPdf(consultaId, actual.id);
  if (!actual.tienePdf) return conGenerar ? <GenerarPdf cotizacionId={actual.id} automatico /> : null;
  return (
    <span className="flex items-center gap-1">
      {/* La ruta lleva al enlace firmado; en otra pestaña, para volver a la ficha */}
      <a href={ruta} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline" }), "max-sm:aspect-square max-sm:px-0")}>
        <FileTextIcon />
        {/* En el celular, solo el ícono: entra junto al número aunque sea largo ("2026-0017-R") */}
        <span className="max-sm:sr-only">Ver PDF</span>
      </a>
      <MasPdf
        ruta={ruta}
        nombre={nombreArchivoPdf(actual.numero, actual.version)}
        titulo={tituloPdf(actual)}
        conCompartir
        enviar={enviarArriba !== actual.id ? enviar.get(actual.id) : undefined}
        etiqueta={`Opciones del PDF${versiones.length > 1 ? ` de la versión ${actual.version}` : ""}`}
      />
    </span>
  );
}

export function VersionesCotizacion({ consultaId, versiones, conGenerar }: Pick<Props, "consultaId" | "versiones" | "conGenerar">) {
  const hoy = fechaEnBolivia();
  const actual = versionActual(versiones);
  const anteriores = versiones.filter((v) => v !== actual);
  const vencida = actual.estado === "enviada" && actual.validaHasta < hoy;
  const datos = [
    versiones.length > 1 && `Versión ${actual.version}`,
    `${vencida ? "Venció" : "Vale hasta"} el ${fechaConMes(actual.validaHasta, hoy)}`,
    actual.esEstimado ? "Por fotos (estimado)" : "En persona",
    `Hecha el ${fechaConMes(fechaEnBolivia(actual.createdAt), hoy)} por ${actual.autor}`,
  ].filter(Boolean);
  return (
    // Dentro de la tarjeta de su sección: sin otra tarjeta adentro
    <div className="flex flex-col divide-y divide-border">
      {/* Lo cotizado, como en el PDF y en "Servicios" de la orden: cada servicio con su opción en gris y su precio */}
      {actual.lineas.length > 0 && (
        <>
          <h3 className="sr-only">Servicios</h3>
          <dl className="flex flex-col divide-y divide-border">
            {actual.lineas.map((l, i) => (
              <div key={i} className="flex justify-between gap-4 px-4 py-3">
                <dt className="flex min-w-0 flex-col">
                  {l.servicio}
                  {l.opcion && <span className="text-sm text-tinta-suave">{l.opcion}</span>}
                </dt>
                <dd className="shrink-0 tabular-nums">{bs(l.precio)}</dd>
              </div>
            ))}
            {Number(actual.descuento) > 0 && (
              <div className="flex justify-between gap-4 px-4 py-3">
                <dt className="text-tinta-suave">Descuento</dt>
                <dd className="shrink-0 tabular-nums">−{bs(actual.descuento)}</dd>
              </div>
            )}
          </dl>
        </>
      )}
      {/* El total, como en "Pagos" de la orden */}
      <div className="flex items-baseline justify-between gap-4 px-4 py-3">
        <span className="font-semibold">Total</span>
        <span className="text-lg font-bold tabular-nums">{bs(actual.total)}</span>
      </div>
      <p className="px-4 py-3 text-xs text-tinta-suave">{datos.join(" · ")}</p>

      {/* Las anteriores, plegadas: ya no valen, quedan como se enviaron */}
      {anteriores.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium hover:bg-fondo-panel [&::-webkit-details-marker]:hidden">
            <ChevronDownIcon className="size-4 text-tinta-suave group-open:rotate-180" aria-hidden />
            {anteriores.length === 1 ? "Ver la versión anterior" : `Ver las ${anteriores.length} versiones anteriores`}
          </summary>
          <ul aria-label="Versiones anteriores" className="flex flex-col divide-y divide-border border-t border-border">
            {anteriores.map((v) => {
              const rutaV = rutaPdf(consultaId, v.id);
              return (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 text-sm text-tinta-suave">
                  <span>
                    <span className="font-medium text-tinta">Versión {v.version}</span> · <span className="tabular-nums">{bs(v.total)}</span> ·{" "}
                    {fechaConMes(fechaEnBolivia(v.createdAt), hoy)}
                  </span>
                  {v.tienePdf ? (
                    <span className="flex items-center gap-1">
                      <a href={rutaV} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "ghost" }))}>
                        <FileTextIcon />
                        Ver PDF
                      </a>
                      <MasPdf ruta={rutaV} nombre={nombreArchivoPdf(v.numero, v.version)} titulo={tituloPdf(v)} conCompartir={false} etiqueta={`Opciones del PDF de la versión ${v.version}`} />
                    </span>
                  ) : (
                    conGenerar && <GenerarPdf cotizacionId={v.id} />
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}
