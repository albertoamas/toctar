// Pedido 65: los nombres y datos que escribe el personal o el público se guardan con mayúsculas parejas ("juan perez",
// "PEDRO" y "rObErto" se veían distintos en listas, cotizaciones y mensajes). Se aplica al guardar, en los esquemas Zod
// (no mientras se escribe), y una vez a lo ya guardado (migración 0064, con la misma regla en SQL: initcap).
// Solo cambian mayúsculas y minúsculas, y los espacios de más: nunca se agrega ni se quita una letra o una tilde.

/** Las partículas de un nombre van en minúscula, salvo como primera palabra: "Roberto de la Fuente". */
const PARTICULAS = new Set(["de", "del", "la", "las", "los", "y"]);

const espacios = (texto: string) => texto.trim().replace(/\s+/g, " ");

/**
 * Como `initcap` de PostgreSQL: mayúscula la primera letra o número de cada tramo (lo que sigue a un espacio, un guion,
 * un apóstrofo o un punto) y minúscula el resto: "pérez-lópez" → "Pérez-López", "o'brien" → "O'Brien", "j.c." → "J.C.".
 */
function inicialesEnMayuscula(texto: string): string {
  return texto.toLocaleLowerCase("es").replace(/(^|[^\p{L}\p{N}])([\p{L}\p{N}])/gu, (_, antes: string, letra: string) => antes + letra.toLocaleUpperCase("es"));
}

/** Nombre de una persona: "ROBERTO DE LA FUENTE" → "Roberto de la Fuente". */
export function nombrePropio(texto: string): string {
  return inicialesEnMayuscula(espacios(texto))
    .split(" ")
    .map((palabra, i) => (i > 0 && PARTICULAS.has(palabra.toLocaleLowerCase("es")) ? palabra.toLocaleLowerCase("es") : palabra))
    .join(" ");
}

/**
 * Modelo de un vehículo: solo si está todo en minúsculas ("hilux" → "Hilux"). Con alguna mayúscula se respeta, porque
 * hay modelos que se escriben así: "CR-V", "X5", "RAV4".
 */
export function modeloVehiculo(texto: string): string {
  const limpio = espacios(texto);
  return limpio === limpio.toLocaleLowerCase("es") ? inicialesEnMayuscula(limpio) : limpio;
}

/** Color de un vehículo: la primera letra en mayúscula y el resto en minúscula ("GRIS PLATA" → "Gris plata"). */
export function colorVehiculo(texto: string): string {
  const limpio = espacios(texto).toLocaleLowerCase("es");
  return limpio.charAt(0).toLocaleUpperCase("es") + limpio.slice(1);
}

/** Un correo, en minúsculas: "Juan.Perez@Gmail.com" → "juan.perez@gmail.com". */
export function correoEnMinusculas(texto: string): string {
  return texto.trim().toLocaleLowerCase("es");
}
