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
import { FormularioMantenimiento } from "@/modulos/catalogo/componentes/formulario-mantenimiento";
import { MasServicio } from "@/modulos/catalogo/componentes/mas-servicio";
import { OpcionesServicio } from "@/modulos/catalogo/componentes/opciones-servicio";
import { obtenerServicioCatalogo } from "@/modulos/catalogo/consultas";
import { mostrarMonto, precioDesde } from "@/modulos/catalogo/reglas";
import { Insignia } from "@/componentes/panel/insignia";
import { aqui, conDesde, volverDesde } from "@/lib/volver";

export const metadata: Metadata = { title: "Servicio del catálogo" };

// HU-19 y HU-20: un servicio del catálogo. Solo el dueño (RN-01). Rediseño del recorrido visual (04/12): la ficha se
// ordena como piensa el dueño, por opción. Arriba, el resumen (cuántas opciones y desde cuánto); lo principal,
// "Opciones y precios" (OpcionesServicio: una fila por opción, y al tocarla, una sola ventana con todo lo suyo); debajo,
// su mantenimiento. El nombre se cambia en "Más"; su página en el sitio (textos y foto), en Sitio web: "Más" lleva ahí.
// Antes: "Datos" (duración y mantenimiento), "Precios" con "Editar opciones" y "Editar precios", y lo de una opción en
// tres ventanas.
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
  // Recién creado y todavía sin precios: se abre la ventana de su primera opción. Si ya los tiene (se recargó la página
  // con ?creado=1 después de guardarlos), se ve como cualquier ficha
  const primera = s.variantes[0];
  const sinPrecios = !!primera && s.tamanos.length > 0 && s.tamanos.every((t) => primera.precios[t.id] === undefined);
  const cargarPrecios = !!creado && sinPrecios;
  const desactivadas = s.listaVariantes.filter((v) => !v.activo).map((v) => ({ id: v.id, nombre: v.nombre }));
  // El resumen, debajo del título: cuántas opciones y desde cuánto
  const desde = precioDesde(s.variantes.flatMap((v) => Object.values(v.precios)));
  const resumen = [
    s.variantes.length > 1 ? cantidad(s.variantes.length, "opción", "opciones") : null,
    desde ? `desde ${mostrarMonto(desde)} Bs` : null,
  ].filter(Boolean).join(", ");

  return (
    <PaginaPanel tipo="ficha">
      <EncabezadoPagina
        volver={volver}
        titulo={s.nombre}
        subtitulo={resumen ? <span className="text-tinta-suave">{resumen.charAt(0).toUpperCase() + resumen.slice(1)}.</span> : undefined}
        // Solo lo que pide atención (pulido 13.57, como en la lista): inactivo, u oculto en el sitio. Sale en el sitio si
        // está activo y su página se muestra (publico.ts pide las dos)
        estado={!s.activo ? <Insignia>Inactivo</Insignia> : !s.visibleSitio ? <Insignia>Oculto en el sitio</Insignia> : undefined}
        // En "Más": cambiar el nombre, su página del sitio y desactivarlo, con confirmación (hallazgo 1); inactivo,
        // "Reactivar servicio"
        accion={<MasServicio id={s.id} nombre={s.nombre} activo={s.activo} hrefSitio={conDesde(`/panel/sitio/servicios/${s.id}`, desdeAqui)} />}
      />
      {cargarPrecios && <AvisoFlotante mensaje="Servicio creado. Carga sus precios." />}

      {s.tamanos.length > 0 ? (
        <OpcionesServicio
          servicio={{ id: s.id, nombre: s.nombre, duracionDias: s.duracionDias }}
          opciones={s.variantes}
          desactivadas={desactivadas}
          tamanos={s.tamanos}
          abrirPrimera={cargarPrecios}
        />
      ) : (
        <Seccion id="opciones" titulo="Precios" sinRelleno>
          <p className="px-4 py-3 text-tinta-suave">
            Faltan los tamaños de vehículo.{" "}
            <Link href="/panel/configuracion/taller" className="font-semibold text-tinta underline">
              Agrégalos en Configuración
            </Link>
            .
          </p>
        </Seccion>
      )}

      <SeccionConEditar
        id="mantenimiento"
        titulo="Mantenimiento"
        etiquetaEditar="Editar mantenimiento"
        tituloModal="Mantenimiento"
        // A 1 rem del borde, como "Opciones y precios": los dos títulos alineados
        angosta
        claseRecuadro="p-4 sm:p-4"
        lectura={
          s.mantenimiento ? (
            <p>
              Al entregarlo, programa{" "}
              <span className="font-semibold">{s.mantenimiento.servicioId === s.id ? "este mismo servicio" : s.mantenimiento.servicio}</span> cada{" "}
              <span className="font-semibold">{cantidad(s.mantenimiento.meses, "mes", "meses")}</span>.
            </p>
          ) : (
            <p className="text-tinta-suave">No programa mantenimiento.</p>
          )
        }
      >
        <FormularioMantenimiento servicio={{ id: s.id, nombre: s.nombre, mantenimiento: s.mantenimiento }} servicios={s.serviciosParaMantenimiento} />
      </SeccionConEditar>
    </PaginaPanel>
  );
}
