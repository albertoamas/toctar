import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AvisoFlotante } from "@/componentes/panel/aviso-flotante";
import { Cargando } from "@/componentes/panel/cargando";
import { EncabezadoPagina } from "@/componentes/panel/encabezado-pagina";
import { PaginaPanel } from "@/componentes/panel/pagina-panel";
import { Seccion } from "@/componentes/panel/cabecera-seccion";
import { SeccionConEditar } from "@/componentes/panel/seccion-con-editar";
import { cantidad } from "@/lib/cantidad";
import { exigirModulo } from "@/lib/sesion";
import { FormularioDatosCatalogo } from "@/modulos/catalogo/componentes/formulario-datos-catalogo";
import { MasServicio } from "@/modulos/catalogo/componentes/mas-servicio";
import { PreciosServicio } from "@/modulos/catalogo/componentes/precios-servicio";
import { EditarVariantes } from "@/modulos/catalogo/componentes/variantes-servicio";
import { obtenerServicioCatalogo } from "@/modulos/catalogo/consultas";
import { duracionEfectiva, textoDias } from "@/modulos/catalogo/reglas";
import { FilaDato } from "@/componentes/panel/datos-en-bloques";
import { Insignia } from "@/componentes/panel/insignia";
import { aqui, conDesde, volverDesde } from "@/lib/volver";

export const metadata: Metadata = { title: "Servicio del catálogo" };

// HU-19 y HU-20: datos, variantes y precios de un servicio. Solo el dueño (RN-01). Una ficha en lectura (pulido 7.3,
// skill pantallas-panel): arriba, los datos (cuánto dura y qué mantenimiento programa); debajo, los precios
// (PreciosServicio, pulido 13.57: una tabla en la computadora y píldoras por variante en el celular), cada variante con su
// "Editar" en un modal. Las variantes se editan
// desde el título de Precios: sus nombres ya son los de cada recuadro (inventario-pantallas.md, cambio 4b: tenían su
// propia tarjeta, que los repetía).
// Su página en el sitio (textos y foto) se edita en Sitio web: "Más" lleva ahí.
export default function PaginaServicioCatalogo({ params, searchParams }: PageProps<"/panel/catalogo/[id]">) {
  return (
    <section className="flex flex-col gap-6">
      <Suspense fallback={<Cargando volver={{ href: "/panel/catalogo", texto: "Catálogo y precios" }} />}>
        <Detalle params={params} searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Detalle({ params, searchParams }: Pick<PageProps<"/panel/catalogo/[id]">, "params" | "searchParams">) {
  const usuario = await exigirModulo("catalogo");
  const [{ id }, busqueda] = await Promise.all([params, searchParams]);
  const { creado } = busqueda;
  const numero = Number(id);
  if (!Number.isInteger(numero) || numero <= 0) notFound();
  const s = await obtenerServicioCatalogo(numero);
  if (!s) notFound();
  // Pedido 43: "Volver" al Catálogo (con "Inactivos") o a su página del sitio si se vino de ahí
  const volver = volverDesde(busqueda.volver, { href: "/panel/catalogo", texto: "Catálogo y precios" }, usuario);
  const desdeAqui = aqui(`/panel/catalogo/${s.id}`, busqueda);
  // s.variantes son las activas (con sus precios); listaVariantes, todas
  const desactivadas = s.listaVariantes.length - s.variantes.length;
  // Recién creado y todavía sin precios: se abren los de su primera variante. Si ya los tiene (se recargó la página con
  // ?creado=1 después de guardarlos), se ve como cualquier ficha
  const primera = s.variantes[0];
  const sinPrecios = !!primera && s.tamanos.length > 0 && s.tamanos.every((t) => primera.precios[t.id] === undefined);
  const cargarPrecios = !!creado && sinPrecios;
  // La duración, aquí y solo aquí (recorrido visual, 04/12): con varias opciones, la de cada una; con una, la del servicio
  const duraciones = s.variantes.length > 1 ? s.variantes.map((v) => ({ id: v.id, nombre: v.nombre, dias: duracionEfectiva(s, v) })) : null;
  // En lectura, una por opción solo si alguna tarda distinto; si no, una vez (recorrido visual, 04/12: cinco "1 día" iguales)
  const distintas = duraciones && new Set(duraciones.map((d) => d.dias)).size > 1 ? duraciones : null;

  return (
    <PaginaPanel tipo="ficha">
      <EncabezadoPagina
        volver={volver}
        titulo={s.nombre}
        // Solo lo que pide atención (pulido 13.57, como en la lista): inactivo, u oculto en el sitio. Sale en el sitio si
        // está activo y su página se muestra (publico.ts pide las dos)
        estado={!s.activo ? <Insignia>Inactivo</Insignia> : !s.visibleSitio ? <Insignia>Oculto en el sitio</Insignia> : undefined}
        // En "Más": su página del sitio y desactivarlo, con confirmación (hallazgo 1); inactivo, "Reactivar servicio"
        accion={<MasServicio id={s.id} nombre={s.nombre} activo={s.activo} hrefSitio={conDesde(`/panel/sitio/servicios/${s.id}`, desdeAqui)} />}
      />
      {cargarPrecios && <AvisoFlotante mensaje="Servicio creado. Carga sus precios." />}

      {/* Recorrido visual (04/12): como la orden y la cotización, lo principal a la izquierda (los precios, a lo que se
          viene) y los datos en una columna angosta a la derecha; antes, Datos a todo el ancho con tres renglones. En el
          celular, Datos arriba (es corto) y Precios debajo */}
      <div className="grid items-start gap-8 @4xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="@4xl:col-start-2 @4xl:row-start-1">
        <SeccionConEditar
          id="datos"
          titulo="Datos"
          etiquetaEditar="Editar datos del servicio"
          tituloModal="Datos del servicio"
          // En bloques, como los Datos de la orden (DatosEnBloques; pulido 13.57: era una lista con todo en una línea, "Él mismo,
          // cada 3 meses"). Lo que decide, en negrita
          claseRecuadro="gap-0 p-0 sm:p-0"
          // Las filas, a 1 rem del borde: el título "Datos", alineado con ellas y con "Precios" (recorrido visual, 04/12)
          angosta
          lectura={
            <div role="group" aria-label="Datos del servicio" className="flex flex-col divide-y divide-border">
              <dl className="px-4 py-3">
                <FilaDato etiqueta="Duración">
                  {distintas ? (
                    <span className="grid grid-cols-[auto_auto] justify-start gap-x-4 gap-y-1">
                      {distintas.map((d) => (
                        <span key={d.id} className="contents">
                          <span>{d.nombre}</span>
                          <span className="font-semibold">{textoDias(d.dias)}</span>
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="font-semibold">{textoDias(duraciones?.[0].dias ?? s.duracionDias)}</span>
                  )}
                </FilaDato>
              </dl>
              <div className="flex flex-col gap-2 px-4 py-3">
                <p className="text-sm font-semibold text-tinta-suave">Mantenimiento</p>
                {s.mantenimiento ? (
                  <dl className="flex flex-col gap-2">
                    <FilaDato etiqueta="Servicio">
                      <span className="font-semibold">{s.mantenimiento.servicioId === s.id ? "Este mismo servicio" : s.mantenimiento.servicio}</span>
                    </FilaDato>
                    <FilaDato etiqueta="Cada">
                      <span className="font-semibold">{cantidad(s.mantenimiento.meses, "mes", "meses")}</span>
                    </FilaDato>
                  </dl>
                ) : (
                  <p>No programa mantenimiento.</p>
                )}
              </div>
              {/* Solo lo que pide atención: activo, no dice nada (como en la lista, pulido 7.1) */}
              {!s.activo && (
                <dl className="px-4 py-3">
                  <FilaDato etiqueta="Catálogo">
                    <span className="font-semibold">Inactivo</span>
                    <span className="text-sm text-tinta-suave">No se cotiza, no se reserva ni sale en el sitio.</span>
                  </FilaDato>
                </dl>
              )}
            </div>
          }
        >
          <FormularioDatosCatalogo
            servicio={{ id: s.id, nombre: s.nombre, duracionDias: s.duracionDias, duraciones, mantenimiento: s.mantenimiento }}
            servicios={s.serviciosParaMantenimiento}
          />
        </SeccionConEditar>
        </div>
        <div className="min-w-0 @4xl:col-start-1 @4xl:row-start-1">
        {s.variantes.length > 0 && s.tamanos.length > 0 ? (
          // Los precios (pulido 13.57): con su título, "Editar opciones" y, con varias, "Editar precios"
          <PreciosServicio
            servicio={s.nombre}
            variantes={s.variantes}
            tamanos={s.tamanos}
            abrirPrimera={cargarPrecios}
            acciones={<EditarVariantes servicioId={s.id} variantes={s.listaVariantes} />}
            nota={desactivadas > 0 && <VariantesDesactivadas cuantas={desactivadas} />}
          />
        ) : (
          <Seccion
            id="precios" titulo="Precios"
            sinRelleno
            accion={
              <>
                <EditarVariantes servicioId={s.id} variantes={s.listaVariantes} />
              </>
            }
          >
            {s.variantes.length === 0 ? (
              <p className="px-4 py-3 text-tinta-suave">
                {desactivadas > 0 ? "Sin opciones activas: reactiva una en «Editar opciones»." : "Sin opciones: agrega al menos una en «Editar opciones»."}
              </p>
            ) : (
              <p className="px-4 py-3 text-tinta-suave">
                {/* Sin tamaños no hay precios: las variantes se nombran aquí */}
                {new Intl.ListFormat("es").format(s.variantes.map((v) => v.nombre))}.{" "}
                Faltan los tamaños de vehículo.{" "}
                <Link href="/panel/configuracion/taller" className="font-semibold text-tinta underline">
                  Agrégalos en Configuración
                </Link>
                .
              </p>
            )}
          </Seccion>
        )}
        </div>
      </div>
    </PaginaPanel>
  );
}

/** Las desactivadas no tienen columna ni tarjeta: se dice cuántas hay, así no parece que se perdieron. */
function VariantesDesactivadas({ cuantas }: { cuantas: number }) {
  return (
    <p className="text-sm text-tinta-suave">
      {cantidad(cuantas, "opción desactivada", "opciones desactivadas")}: se reactiva{cuantas > 1 && "n"} en «Editar opciones».
    </p>
  );
}
