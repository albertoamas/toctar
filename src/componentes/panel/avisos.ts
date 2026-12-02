import { toast } from "sonner";
import type { EstadoFormulario } from "@/lib/formularios";

// Avisos del panel tras una acción: una sola regla para todas las pantallas.
// - Salió bien y hay mensaje → aviso de éxito.
// - Hay errores por campo → "Revisa los campos marcados." (el detalle va junto a cada campo).
// - Hay mensaje sin ok → aviso de error.

/** El éxito se lee de un vistazo; el error dura más, para que dé tiempo a leerlo. */
const DURACION = { exito: 3000, error: 6000 };

export function avisarResultado(r: EstadoFormulario) {
  if (r.ok) {
    if (r.mensaje) toast.success(r.mensaje, { duration: DURACION.exito });
  } else if (r.errores && Object.keys(r.errores).length > 0) {
    toast.error("Revisa los campos marcados.", { duration: DURACION.error });
  } else if (r.mensaje) {
    toast.error(r.mensaje, { duration: DURACION.error });
  }
}

type Accion<E extends EstadoFormulario> = (previo: E, datos: FormData) => Promise<E>;

/** Lo que se dice cuando el pedido no llegó al servidor o su respuesta no volvió (02/12: se cortaba la red). Si se cortó
 * después de guardar, quedó guardado: por eso "puede que no", y revisar antes de repetir (no duplicar una cotización). */
export const SIN_CONEXION = "Se cortó la conexión y puede que no se haya guardado. Revisa la lista antes de volver a intentar; lo que escribiste sigue aquí.";

/**
 * Si el error es de la red y no del servidor: el navegador no pudo mandar el pedido o no recibió la respuesta (cada
 * navegador lo dice a su modo), o lo que volvió no era de la app (la página de error de un proxy). Un error del
 * servidor llega con otro mensaje y sigue su camino.
 */
export function esCorteDeConexion(error: unknown): boolean {
  return (
    error instanceof Error &&
    /failed to fetch|load failed|networkerror|network request failed|fetch failed|unexpected response was received from the server/i.test(
      error.message,
    )
  );
}

/** Lo escrito en el formulario, para devolverlo: los campos se vuelven a llenar con `estado.valores`. */
function valoresDe(datos: FormData): Record<string, string> {
  const valores: Record<string, string> = {};
  for (const [clave, valor] of datos.entries()) if (typeof valor === "string") valores[clave] = valor;
  return valores;
}

/**
 * La acción a salvo de un corte de conexión, para useActionState: si el pedido no llega, en vez de la pantalla de error
 * (que borraba lo escrito) el formulario se queda como estaba, con el aviso de qué pasó. `avisar`: con su aviso
 * flotante (sin `conAviso`, que ya lo da).
 */
export function aSalvo<E extends EstadoFormulario>(accion: Accion<E>, avisar = true): Accion<E> {
  return async (previo, datos) => {
    try {
      return await accion(previo, datos);
    } catch (error) {
      if (!esCorteDeConexion(error)) throw error;
      if (avisar) toast.error(SIN_CONEXION, { duration: DURACION.error });
      return { ...previo, ok: false, errores: undefined, mensaje: SIN_CONEXION, valores: valoresDe(datos) } as E;
    }
  };
}

/**
 * La acción con su aviso, para useActionState. El aviso sale desde la acción y no desde un efecto:
 * si la página se recarga y el formulario se reemplaza, un efecto no alcanza a correr.
 * Genérica: conserva lo que la respuesta trae de más (por ejemplo, los clientes repetidos).
 */
export function conAviso<E extends EstadoFormulario>(accion: Accion<E>, alTerminar?: (r: E) => void): Accion<E> {
  return async (previo, datos) => {
    const resultado = await aSalvo(accion, false)(previo, datos);
    avisarResultado(resultado);
    alTerminar?.(resultado);
    return resultado;
  };
}
