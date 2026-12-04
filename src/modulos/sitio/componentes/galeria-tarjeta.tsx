"use client";

import { useRef, useState, useTransition } from "react";
import { EyeOffIcon, PencilIcon } from "lucide-react";
import { useFocoEnError } from "@/componentes/foco-en-error";
import { avisarResultado } from "@/componentes/panel/avisos";
import { useCelular } from "@/componentes/panel/celular";
import { Campo, MensajeError } from "@/componentes/panel/campo";
import { ElegirFoto } from "@/componentes/panel/elegir-foto";
import { AvisoFoto } from "@/componentes/panel/guia-foto";
import { achicarFoto, medidasDeFoto } from "@/componentes/panel/subida-foto";
import { avisosDeGaleria } from "@/lib/formato-fotos";
import { Selector } from "@/componentes/panel/selector";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import type { EstadoFormulario } from "@/lib/formularios";
import { nombreDelTrabajo } from "../galeria";
import { cambiarVisibilidadGaleria, eliminarGaleriaItem, guardarGaleriaItem, moverGaleriaItem } from "../acciones/galeria";
import { Insignia } from "@/componentes/panel/insignia";
import { MenuMas, type AccionMas } from "@/componentes/panel/menu-mas";
import { useCambioFueraDelFormulario, useCerrarModal } from "@/componentes/panel/modal-contexto";
import { ModalFormulario } from "@/componentes/panel/modal-formulario";
import { CancelarModal, PieModal } from "@/componentes/panel/modal-pie";
import { ItemGaleria, Miniatura, Servicio } from "./galeria-comun";
import { useVistaDe } from "./galeria-subir";

// Galería (HU-09): la tarjeta de cada trabajo, con editar, ordenar, ocultar y eliminar.

export function Tarjeta({
  item,
  servicios,
  primero,
  ultimo,
  ordenable,
  enPortada,
  numero,
  alAbrir,
}: {
  item: ItemGaleria;
  servicios: Servicio[];
  primero: boolean;
  ultimo: boolean;
  ordenable: boolean;
  enPortada: boolean;
  numero: number;
  alAbrir: () => void;
}) {
  const nombre = nombreDelTrabajo(item.descripcion, item.servicio, numero);
  // En el celular, dos por renglón (recorrido visual, 04/12): tocar la foto abre "Editar", que es lo que se hace, y "Más"
  // es un ícono. En la computadora, la foto se ve en grande y los botones están a la vista
  const celular = useCelular();
  const [editando, setEditando] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [pendiente, iniciar] = useTransition();
  const ejecutar = (accion: () => Promise<EstadoFormulario>) => iniciar(async () => avisarResultado(await accion()));
  // Lo que se usa poco, en "Más" (skill pantallas-panel, §3): ordenar, ocultar y eliminar (pulido 13.17)
  const acciones: AccionMas[] = [
    ...(ordenable && !primero ? [{ texto: "Mover antes", alElegir: () => ejecutar(() => moverGaleriaItem({ id: item.id, direccion: "subir" })) }] : []),
    ...(ordenable && !ultimo ? [{ texto: "Mover después", alElegir: () => ejecutar(() => moverGaleriaItem({ id: item.id, direccion: "bajar" })) }] : []),
    {
      texto: item.visible ? "Ocultar del sitio" : "Mostrar en el sitio",
      alElegir: () => ejecutar(() => cambiarVisibilidadGaleria({ id: item.id, visible: !item.visible })),
    },
    { texto: "Eliminar foto", alElegir: () => setEliminando(true) },
  ];

  return (
    <li className={`flex flex-col overflow-hidden tt-tarjeta-panel ${item.visible ? "" : "opacity-70"}`}>
      {/* Mismo recuadro (2:1) con par o con foto sola: las tarjetas quedan parejas. La sola se recorta solo aquí. Se toca
          para verla en grande */}
      <span className="relative">
        <button
          type="button"
          onClick={celular ? () => setEditando(true) : alAbrir}
          aria-label={celular ? `Editar: ${nombre}` : `Ver en grande: ${nombre}`}
          className={`grid aspect-[2/1] w-full sm:cursor-zoom-in focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--foco)] ${item.antes ? "grid-cols-2 gap-px" : ""}`}
        >
          {item.antes && <Miniatura foto={item.antes} alt={`Antes: ${nombre}`} etiqueta="Antes" />}
          <Miniatura foto={item.despues} alt={item.antes ? `Después: ${nombre}` : nombre} etiqueta={item.antes ? "Después" : undefined} />
        </button>
        {/* Lo que no se ve en el sitio, sobre la foto: se nota de un vistazo */}
        {!item.visible && (
          <span className="pointer-events-none absolute top-1.5 right-1.5 flex items-center gap-1 rounded-sm bg-negro/80 px-1.5 py-0.5 text-xs font-semibold text-blanco">
            <EyeOffIcon className="size-3.5" aria-hidden />
            Oculta
          </span>
        )}
      </span>
      <div className="flex flex-1 flex-col gap-2 p-3 max-sm:gap-1 max-sm:p-2">
        <span className="flex items-start gap-1">
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1 text-xs font-semibold text-tinta-suave max-sm:pt-1">
            {item.servicio}
            {enPortada && <Insignia tono="exito">En la portada</Insignia>}
          </span>
          {celular && <MenuMas acciones={acciones} deshabilitado={pendiente} etiqueta={`Más: ${nombre}`} icono />}
        </span>
        <span className="line-clamp-2 text-sm">{item.descripcion || <span className="text-tinta-suave">Sin descripción (n.º {numero})</span>}</span>
        <span className="mt-auto flex flex-wrap items-center gap-2 pt-1 max-sm:hidden">
          <Button type="button" variant="outline" aria-label={`Editar: ${nombre}`} onClick={() => setEditando(true)}>
            <PencilIcon />
            Editar
          </Button>
          {!celular && <MenuMas acciones={acciones} deshabilitado={pendiente} etiqueta={`Más: ${nombre}`} />}
        </span>
      </div>
      <ModalFormulario tamano="mediano" titulo="Editar trabajo" abierto={editando} alCambiar={setEditando}>
        <EditarItem item={item} servicios={servicios} enPortada={enPortada} />
      </ModalFormulario>
      <ModalFormulario titulo="¿Eliminar esta foto?" abierto={eliminando} alCambiar={setEliminando}>
        <EliminarItem itemId={item.id} />
      </ModalFormulario>
    </li>
  );
}

/**
 * Editar un trabajo (pedido 64: también sus fotos). Cada foto se ve como está y se cambia con "Tomar otra" o "Elegir otra";
 * la de antes, además, se quita con la X (queda la del resultado sola). La del resultado no se quita: todo trabajo la
 * tiene. Las nuevas se achican en el navegador antes de subir, como al subir.
 */
function EditarItem({ item, servicios, enPortada }: { item: ItemGaleria; servicios: Servicio[]; enPortada: boolean }) {
  const cerrar = useCerrarModal();
  const [antes, setAntes] = useState<File | null>(null);
  const [despues, setDespues] = useState<File | null>(null);
  const [sinAntes, setSinAntes] = useState(false);
  const vistaAntes = useVistaDe(antes);
  const vistaDespues = useVistaDe(despues);
  // Las medidas de las fotos nuevas, para los mismos avisos que al subir; las guardadas ya las tienen
  const [medidas, setMedidas] = useState<Record<"antes" | "despues", { ancho: number; alto: number } | null>>({ antes: null, despues: null });
  const ultima = useRef<Record<"antes" | "despues", File | null>>({ antes: null, despues: null });
  const [etapa, setEtapa] = useState<"preparando" | "subiendo" | null>(null);
  const [estado, setEstado] = useState<EstadoFormulario>({});
  const [, iniciar] = useTransition();
  const e = estado.errores ?? {};
  const prefijo = `galeria-${item.id}`;
  const formulario = useRef<HTMLFormElement>(null);
  useFocoEnError(formulario, estado);
  // Las fotos no son campos del formulario: cambiadas, el modal pregunta antes de cerrarse sin querer
  useCambioFueraDelFormulario(!!antes || !!despues || sinAntes);

  async function elegir(lado: "antes" | "despues", archivo: File | null) {
    if (lado === "antes") {
      setAntes(archivo);
      setSinAntes(!archivo);
    } else setDespues(archivo);
    ultima.current[lado] = archivo;
    setMedidas((m) => ({ ...m, [lado]: null }));
    const leidas = archivo ? await medidasDeFoto(archivo) : null;
    if (ultima.current[lado] === archivo) setMedidas((m) => ({ ...m, [lado]: leidas }));
  }

  const guardada = (foto: ItemGaleria["antes"]) => (foto?.ancho && foto.alto ? { ancho: foto.ancho, alto: foto.alto } : null);
  const medidasAntes = antes ? medidas.antes : sinAntes ? null : guardada(item.antes);
  const medidasDespues = despues ? medidas.despues : guardada(item.despues);
  const conAntes = !!antes || (!sinAntes && !!item.antes);

  async function enviar(evento: React.SyntheticEvent<HTMLFormElement, SubmitEvent>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setEtapa("preparando");
    if (despues) datos.set("despues", await achicarFoto(despues));
    if (antes) datos.set("antes", await achicarFoto(antes));
    if (sinAntes && item.antes) datos.set("quitarAntes", "1");
    setEtapa("subiendo");
    iniciar(async () => {
      try {
        const r = await guardarGaleriaItem({}, datos);
        setEstado(r);
        avisarResultado(r);
        if (r.ok) cerrar();
      } catch {
        setEstado({ mensaje: "No se pudieron guardar los cambios. Revisa tu conexión y vuelve a intentar." });
      } finally {
        setEtapa(null);
      }
    });
  }

  return (
    <form ref={formulario} onSubmit={enviar} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="id" value={item.id} />
      {/* Lado a lado desde la tableta, como al subir */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold">
            Antes <span className="font-normal text-tinta-suave">(opcional)</span>
          </span>
          <ElegirFoto
            id={`${prefijo}-antes`}
            de="del antes"
            vista={vistaAntes ?? (sinAntes ? null : (item.antes?.url ?? null))}
            alElegir={(f) => void elegir("antes", f)}
            quitable={conAntes}
            error={e.antes}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold">Después</span>
          <ElegirFoto id={`${prefijo}-despues`} de="del después" vista={vistaDespues ?? item.despues.url} alElegir={(f) => f && void elegir("despues", f)} quitable={false} error={e.despues} />
        </div>
      </div>
      {enPortada && !conAntes && <AvisoFoto>Este trabajo está en la portada: sin la foto de antes, sale de ella.</AvisoFoto>}
      {avisosDeGaleria(medidasAntes, medidasDespues).map((aviso) => (
        <AvisoFoto key={aviso}>{aviso}</AvisoFoto>
      ))}

      <Campo id={`${prefijo}-servicio`} etiqueta="Servicio" error={e.servicioId}>
        {/* La key: tras un error, el selector vuelve al servicio que se había elegido */}
        <Selector
          key={estado.valores?.servicioId ?? item.servicioId}
          id={`${prefijo}-servicio`}
          name="servicioId"
          defaultValue={estado.valores?.servicioId ?? item.servicioId}
          aria-invalid={!!e.servicioId}
          aria-describedby={e.servicioId ? `${prefijo}-servicio-error` : undefined}
        >
          {servicios.map((s) => (
            <option key={s.id} value={s.id}>{s.nombre}</option>
          ))}
        </Selector>
      </Campo>
      <Campo id={`${prefijo}-descripcion`} etiqueta="Descripción" opcional error={e.descripcion} ayuda='La leen Google y los lectores de pantalla, y se ve debajo de la foto si va en la portada.'>
        <Input
          key={estado.valores?.descripcion ?? item.descripcion}
          id={`${prefijo}-descripcion`}
          name="descripcion"
          autoComplete="off"
          defaultValue={estado.valores?.descripcion ?? item.descripcion}
          aria-invalid={!!e.descripcion}
          aria-describedby={e.descripcion ? `${prefijo}-descripcion-error` : `${prefijo}-descripcion-ayuda`}
        />
      </Campo>
      {estado.mensaje && !estado.ok && <MensajeError id={`${prefijo}-error`}>{estado.mensaje}</MensajeError>}
      <PieModal>
        <Button type="submit" disabled={etapa !== null}>
          {etapa === "preparando" ? "Preparando fotos…" : etapa === "subiendo" ? "Guardando…" : "Guardar trabajo"}
        </Button>
        {/* Mientras achica y sube, no se cierra: se perdería la subida a medias */}
        <CancelarModal enviando={etapa !== null} />
      </PieModal>
    </form>
  );
}

function EliminarItem({ itemId }: { itemId: number }) {
  const cerrar = useCerrarModal();
  const [pendiente, iniciar] = useTransition();
  return (
    <>
      <p>No se puede deshacer. Si solo quieres que no se vea en el sitio, ocúltala.</p>
      <PieModal>
        <Button
          type="button"
          variant="destructive"
          disabled={pendiente}
          onClick={() =>
            iniciar(async () => {
              const r = await eliminarGaleriaItem(itemId);
              avisarResultado(r);
              if (r.ok) cerrar();
            })
          }
        >
          {pendiente ? "Eliminando…" : "Eliminar foto"}
        </Button>
        <CancelarModal focoInicial />
      </PieModal>
    </>
  );
}
