"use client";

import { useEffect, useState, useTransition } from "react";
import { cn } from "cn";
import { ImagePlusIcon } from "lucide-react";
import { useHidratado } from "@/componentes/hidratado";
import { avisarResultado, esCorteDeConexion, SIN_CONEXION } from "@/componentes/panel/avisos";
import { ElegirFoto } from "@/componentes/panel/elegir-foto";
import { ModalFormulario } from "@/componentes/panel/modal-formulario";
import { CancelarModal, PieModal } from "@/componentes/panel/modal-pie";
import { achicarFoto } from "@/componentes/panel/subida-foto";
import { BYTES_MAXIMOS_FOTO } from "@/lib/formato-fotos";
import { agregarFotoDesdeEncabezado } from "../acciones";
import { ERROR_FOTO_VEHICULO } from "../reglas";

// El recuadro "Sin foto" del encabezado de una reserva, una orden o una cotización, como botón (11/12): abre "Tomar foto"
// y "Elegir de la galería", y la foto se guarda al elegirla, sin salir de la pantalla. Antes había que ir a la ficha del
// cliente, al vehículo y a "Editar" (unos 7 toques), o esperar a la primera foto de la orden.

export type DeEncabezado = { de: "reserva" | "orden" | "cotizacion"; id: number };

export function AgregarFotoVehiculo({ de, id, placa, caja }: DeEncabezado & { placa: string; caja: string }) {
  const [abierto, setAbierto] = useState(false);
  const [vista, setVista] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [guardando, iniciar] = useTransition();
  const [preparando, setPreparando] = useState(false);
  // Se sube al elegirla: necesita JavaScript
  const listo = useHidratado();
  const ocupado = preparando || guardando;
  // La vista previa ocupa memoria mientras exista
  useEffect(() => () => void (vista && URL.revokeObjectURL(vista)), [vista]);

  function cambiar(abrir: boolean) {
    if (ocupado) return;
    setAbierto(abrir);
    if (!abrir) {
      setVista(null);
      setError(undefined);
    }
  }

  async function elegir(archivo: File | null) {
    setError(undefined);
    if (!archivo) return setVista(null);
    setVista(URL.createObjectURL(archivo));
    setPreparando(true);
    // Una de celular pesa 4 a 12 MB: va achicada
    const foto = await achicarFoto(archivo);
    setPreparando(false);
    if (foto.size > BYTES_MAXIMOS_FOTO) {
      setVista(null);
      return setError(ERROR_FOTO_VEHICULO);
    }
    const datos = new FormData();
    datos.set("de", de);
    datos.set("id", String(id));
    datos.set("foto", foto);
    iniciar(async () => {
      try {
        const r = await agregarFotoDesdeEncabezado({}, datos);
        if (r.ok) {
          setAbierto(false);
          setVista(null);
          avisarResultado(r);
          return;
        }
        setVista(null);
        if (r.errores?.foto) setError(r.errores.foto);
        else {
          setAbierto(false);
          avisarResultado(r);
        }
      } catch (e) {
        setVista(null);
        setError(esCorteDeConexion(e) ? SIN_CONEXION : "No se pudo subir la foto. Vuelve a intentar.");
      }
    });
  }

  return (
    <>
      <button
        type="button"
        disabled={!listo}
        onClick={() => cambiar(true)}
        aria-label={`Agregar foto de ${placa}`}
        className={cn(
          caja,
          "flex-col gap-0.5 px-1 text-center border border-dashed border-border text-tinta-suave transition-colors hover:border-tinta-suave hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--foco)]",
        )}
      >
        <ImagePlusIcon className="size-5" aria-hidden />
        {/* En el celular el recuadro mide 80 × 60 px: "Agregar foto" iba en dos renglones, pegado a los bordes (17/12). El
            ícono con el + y el borde punteado ya dicen que se agrega; el lector de pantalla oye el aria-label completo */}
        <span className="text-xs leading-tight font-medium">
          <span className="sm:hidden">Foto</span>
          <span className="hidden sm:inline">Agregar foto</span>
        </span>
      </button>
      <ModalFormulario titulo="Foto del vehículo" abierto={abierto} alCambiar={cambiar}>
        <div className="flex flex-col gap-5">
          {ocupado && vista ? (
            <div className="flex flex-col gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- la vista previa local (blob:) */}
              <img src={vista} alt={`Foto de ${placa}`} className="block aspect-[4/3] w-full max-w-xs rounded-lg border border-border object-cover opacity-70" />
              <p role="status" className="text-sm text-tinta-suave">
                Guardando foto…
              </p>
            </div>
          ) : (
            <ElegirFoto id={`foto-${de}-${id}`} de={`de ${placa}`} vista={null} alElegir={(f) => void elegir(f)} quitable={false} error={error} />
          )}
          <PieModal>
            <CancelarModal enviando={ocupado} />
          </PieModal>
        </div>
      </ModalFormulario>
    </>
  );
}
