"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ImageOffIcon } from "lucide-react";
import { avisarResultado } from "@/componentes/panel/avisos";
import { CabeceraTarjeta } from "@/componentes/panel/cabecera-seccion";
import { ENLACE_TEXTO } from "@/componentes/panel/enlace-texto";
import { Button } from "@/componentes/ui/button";
import type { EstadoFormulario } from "@/lib/formularios";
import { elegirParaPortada, quitarTrabajoDePortada } from "../acciones/galeria";
import { nombreDelTrabajo } from "../galeria";
import { Insignia } from "@/componentes/panel/insignia";
import { useCerrarModal } from "@/componentes/panel/modal-contexto";
import { ModalFormulario } from "@/componentes/panel/modal-formulario";
import { CancelarModal, PieModal } from "@/componentes/panel/modal-pie";
import { ItemGaleria, Miniatura } from "./galeria-comun";

// El antes y después de la portada (demo del 24/10): qué trabajo de la galería va al lado del lema, o ninguno.

/**
 * Pedido 64: en la pantalla de Portada (antes, arriba en la Galería), porque es parte de la portada. "Cambiar" abre los
 * trabajos que pueden ir (con antes y que se ven en el sitio) y, primero, "Ninguna foto". Sin elegir, el sitio muestra el
 * primero con antes (2B.1).
 */
export function PortadaElegida({ items, portadaId, sinTrabajo }: { items: ItemGaleria[]; portadaId: number | null; sinTrabajo: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const nombreDe = (item: ItemGaleria) => nombreDelTrabajo(item.descripcion, item.servicio, items.indexOf(item) + 1);
  const posibles = items.filter((i) => i.antes && i.enSitio);
  // Lo que se ve hoy en el sitio (lo calcula la página con la misma regla que el sitio)
  const enSitio = sinTrabajo ? null : (items.find((i) => i.id === portadaId) ?? null);
  return (
    // Recorrido visual (04/12): con la misma cabecera que "Textos, foto y video" (el título y "Cambiar" arriba); debajo,
    // en una fila también en el celular, la foto chica al lado de su nombre
    <section aria-labelledby="portada-titulo" className="tt-tarjeta-panel flex flex-col overflow-hidden">
      <CabeceraTarjeta id="portada" titulo="Antes y después">
        {posibles.length > 0 && (
          <Button type="button" variant="accion" onClick={() => setAbierto(true)} aria-label="Cambiar el antes y después de la portada">
            Cambiar
          </Button>
        )}
      </CabeceraTarjeta>
      <div className="flex items-center gap-3 p-4 sm:p-5">
        {enSitio?.antes && (
          <span className="grid aspect-[2/1] w-28 shrink-0 grid-cols-2 gap-px overflow-hidden rounded-sm sm:w-48">
            {/* Sin etiquetas: en una miniatura tan chica no entran, y el par se entiende solo */}
            <Miniatura foto={enSitio.antes} alt="" />
            <Miniatura foto={enSitio.despues} alt="" />
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {sinTrabajo ? (
            <p className="text-sm text-tinta-suave">Ninguna foto: la portada va con el título y la frase solos.</p>
          ) : enSitio ? (
            <p className="text-sm">{nombreDe(enSitio)}</p>
          ) : (
            <p className="text-sm text-tinta-suave">
              Hace falta un trabajo con foto de antes en la{" "}
              <Link href="/panel/sitio/galeria" className={ENLACE_TEXTO}>
                Galería
              </Link>
              .
            </p>
          )}
        </div>
      </div>
      <ModalFormulario tamano="mediano" titulo="Antes y después en la portada" abierto={abierto} alCambiar={setAbierto}>
        <ElegirPortada posibles={posibles} elegidaId={sinTrabajo ? null : (enSitio?.id ?? null)} nombreDe={nombreDe} />
      </ModalFormulario>
    </section>
  );
}

function ElegirPortada({ posibles, elegidaId, nombreDe }: { posibles: ItemGaleria[]; elegidaId: number | null; nombreDe: (item: ItemGaleria) => string }) {
  const cerrar = useCerrarModal();
  const [pendiente, iniciar] = useTransition();
  const elegir = (accion: () => Promise<EstadoFormulario>) =>
    iniciar(async () => {
      const r = await accion();
      avisarResultado(r);
      if (r.ok) cerrar();
    });
  const ninguna = (
    <>
      <span className="grid aspect-[2/1] w-28 shrink-0 place-items-center rounded-sm bg-fondo-panel text-tinta-suave">
        <ImageOffIcon className="size-5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <span className="text-sm font-semibold">Ninguna foto</span>
        <span className="text-xs text-tinta-suave">El título y la frase solos, sobre la foto del taller.</span>
      </span>
    </>
  );
  return (
    <>
      <p className="text-sm text-tinta-suave">Va arriba en la portada, al lado del título. Solo los trabajos con antes que se ven en el sitio.</p>
      <ul aria-label="Qué va en la portada" className="flex flex-col gap-2">
        <li>
          <Opcion actual={elegidaId === null} etiqueta="Ninguna foto en la portada" pendiente={pendiente} alElegir={() => elegir(quitarTrabajoDePortada)}>
            {ninguna}
          </Opcion>
        </li>
        {posibles.map((item) => {
          const nombre = nombreDe(item);
          return (
            <li key={item.id}>
              <Opcion actual={item.id === elegidaId} etiqueta={`Mostrar en la portada: ${nombre}`} pendiente={pendiente} alElegir={() => elegir(() => elegirParaPortada(item.id))}>
                <span className="grid aspect-[2/1] w-28 shrink-0 grid-cols-2 gap-px overflow-hidden rounded-sm">
                  <Miniatura foto={item.antes!} alt="" />
                  <Miniatura foto={item.despues} alt="" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col text-left">
                  <span className="text-xs font-semibold text-tinta-suave">{item.servicio}</span>
                  <span className="line-clamp-2 text-sm">{nombre}</span>
                </span>
              </Opcion>
            </li>
          );
        })}
      </ul>
      <PieModal>
        <CancelarModal />
      </PieModal>
    </>
  );
}

/** Una opción de la lista: la de ahora, marcada y sin tocar; las demás, un botón que la elige. */
function Opcion({ actual, etiqueta, pendiente, alElegir, children }: { actual: boolean; etiqueta: string; pendiente: boolean; alElegir: () => void; children: React.ReactNode }) {
  if (actual) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-tinta p-2">
        {children}
        <Insignia tono="exito">En la portada</Insignia>
      </div>
    );
  }
  return (
    <button
      type="button"
      disabled={pendiente}
      aria-label={etiqueta}
      onClick={alElegir}
      className="flex w-full items-center gap-3 rounded-lg border border-border p-2 hover:bg-superficie focus-visible:outline-2 focus-visible:outline-[var(--foco)] disabled:opacity-60"
    >
      {children}
    </button>
  );
}
