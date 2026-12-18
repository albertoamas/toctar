import { CampoMonto } from "@/componentes/panel/campo-monto";
import { EditorLista } from "@/componentes/panel/editor-lista";
import { leerMonto, mostrarMonto } from "@/modulos/catalogo/reglas";
import type { OpcionServicio } from "../consultas/servicios";
import { MAXIMO_LINEAS, serviciosConOpciones, SIN_SERVICIOS, type Sugerencia } from "../reglas";
import { ElegirServicio, TITULO_CAMPO } from "./elegir-servicio";

// Componente de cliente: se usa dentro de otros componentes de cliente (recibe funciones como props).
// Servicios con su precio: los usan la cotización (HU-25) y la reserva directa (HU-30). Se elige el servicio y, si tiene
// varias opciones, cuál (ElegirServicio, pulido 9.4); entonces llega el precio vigente del tamaño del vehículo, y
// "según evaluación" o sin cargar lo dejan vacío para escribirlo. Viajan como JSON en el campo oculto "lineas"
// (EditorLista); el servidor los valida de nuevo.

/** `servicioId`: el servicio elegido mientras falta su opción (con la opción elegida, sale de ella). */
export type Linea = { servicioId?: number; varianteId: number; precio: string };

type Props = {
  opciones: OpcionServicio[];
  lineas: Linea[];
  onChange: (lineas: Linea[]) => void;
  errores: Partial<Record<string, string>>;
  /** La pantalla trae una fila lista para elegir (Nueva reserva): sola y sin tocar, no cuenta como un servicio. */
  conFilaLista?: boolean;
};

const sinTocar = (l: Linea) => !l.varianteId && !l.servicioId && !l.precio.trim();

/** Los servicios que cuentan: ninguno si todas las filas están sin tocar (lo que se envía con `conFilaLista`). */
function lineasQueCuentan(lineas: Linea[]): Linea[] {
  return lineas.every(sinTocar) ? [] : lineas;
}

/** De dónde sale el precio, cuando hace falta decirlo: sin precio en el catálogo, o uno distinto del sugerido (null: es el sugerido). */
const textoSugerencia = (s: Sugerencia, precio: string) =>
  s.tipo === "monto"
    ? leerMonto(precio) === s.monto
      ? null
      : `Sugerido: ${mostrarMonto(s.monto)} Bs`
    : s.tipo === "evaluacion"
      ? "Según evaluación: escribe el precio"
      : "Sin precio en el catálogo para este tamaño: escribe el precio";

export function LineasServicio({ opciones, lineas, onChange, errores: todos, conFilaLista }: Props) {
  // "Agrega al menos un servicio." se va en cuanto hay uno que cuenta, sin esperar a enviar (seguía debajo del servicio
  // elegido). Los de cada fila, y los que solo sabe el servidor, quedan hasta el próximo envío
  const errores = todos.lineas === SIN_SERVICIOS && lineasQueCuentan(lineas).length > 0 ? { ...todos, lineas: undefined } : todos;
  const opcion = (varianteId: number) => opciones.find((o) => o.varianteId === varianteId);
  const grupos = serviciosConOpciones(opciones);

  return (
    <EditorLista<Linea>
      nombre="lineas"
      etiqueta="Servicio"
      valor={lineas}
      onChange={onChange}
      nueva={() => ({ varianteId: 0, precio: "" })}
      maximo={MAXIMO_LINEAS}
      textoAgregar="Agregar servicio"
      errores={errores}
      enBloques
      vacia={conFilaLista ? sinTocar : undefined}
      fila={(l, cambiar, i, marca) => {
        const elegida = opcion(l.varianteId);
        const servicioId = elegida?.servicioId ?? l.servicioId ?? 0;
        // El error de la fila va al menú o campo que falta: el servicio, su opción o el precio
        const sinMarca = { "aria-invalid": false, "aria-describedby": undefined };
        const falta = !servicioId ? "servicio" : !elegida ? "opcion" : "precio";
        const sugerencia = elegida && textoSugerencia(elegida.sugerencia, l.precio);
        return (
          // Una sola regla para los tres campos (18/12): el título arriba, el mismo borde izquierdo y el mismo ancho. En
          // pantalla ancha, en columnas fijas (el servicio, su opción y el precio), alineadas entre un servicio y otro aunque
          // alguno no tenga opciones. El sugerido, solo si el precio es otro: repetido debajo de cada precio igual era ruido
          <div className="grid gap-3 @2xl:grid-cols-[minmax(0,1fr)_9rem_9rem] @2xl:items-start">
            <ElegirServicio
              grupos={grupos}
              servicioId={servicioId}
              varianteId={l.varianteId}
              onChange={({ servicioId: nuevo, opcion: o }) =>
                cambiar({ servicioId: nuevo || undefined, varianteId: o?.varianteId ?? 0, precio: o?.sugerencia.tipo === "monto" ? mostrarMonto(o.sugerencia.monto) : "" })
              }
              etiquetaServicio={`Servicio ${i + 1}`}
              etiquetaOpcion={`Opción del servicio ${i + 1}`}
              marcaServicio={falta === "servicio" ? marca : sinMarca}
              marcaOpcion={falta === "opcion" ? marca : sinMarca}
            />
            <label className="flex min-w-0 flex-col gap-2 @2xl:col-start-3">
              <span aria-hidden className={TITULO_CAMPO}>
                Precio
              </span>
              <CampoMonto completo aria-label={`Precio del servicio ${i + 1}`} value={l.precio} onChange={(ev) => cambiar({ ...l, precio: ev.target.value })} {...(falta === "precio" ? marca : sinMarca)} />
              {sugerencia && <span className="text-sm text-tinta-suave">{sugerencia}</span>}
            </label>
          </div>
        );
      }}
    />
  );
}
