import type { AcabadoColor, ColorServicio } from "@/db/esquema/sitio";

// Pedido 56: el probador de colores de la página de un servicio (P56-probador-de-colores.md). Sin nada del servidor:
// lo usan el panel, el sitio y el navegador.

export const NOMBRE_ACABADO: Record<AcabadoColor, string> = { mate: "Mate", satinado: "Satinado", brillante: "Brillante" };

/**
 * Cómo se ve cada acabado en el dibujo del aro: cuánto marca la luz y cuánto reflejo tiene. Mate, apagado; brillante,
 * con un destello.
 */
export const LUZ_ACABADO: Record<AcabadoColor, { luz: number; reflejo: number }> = {
  mate: { luz: 0.22, reflejo: 0 },
  satinado: { luz: 0.45, reflejo: 0.12 },
  brillante: { luz: 0.6, reflejo: 0.45 },
};

/**
 * Pedido 61: al guardar los colores, la foto de cada uno solo puede ser una que ya tenía el servicio (las fotos se suben
 * aparte, una por color): una que llega de afuera se descarta, y una misma foto no queda en dos colores. Devuelve también
 * las fotos que ya no usa ningún color, para borrarlas.
 */
export function conFotosValidas(nuevos: ColorServicio[], anteriores: ColorServicio[]): { colores: ColorServicio[]; sobrantes: number[] } {
  const disponibles = new Set(anteriores.flatMap((c) => (c.fotoArchivoId ? [c.fotoArchivoId] : [])));
  const usadas = new Set<number>();
  const colores = nuevos.map((c) => {
    const foto = c.fotoArchivoId && disponibles.has(c.fotoArchivoId) && !usadas.has(c.fotoArchivoId) ? c.fotoArchivoId : null;
    if (foto) usadas.add(foto);
    return { nombre: c.nombre, hex: c.hex, acabado: c.acabado, ...(foto ? { fotoArchivoId: foto } : {}) };
  });
  return { colores, sobrantes: [...disponibles].filter((id) => !usadas.has(id)) };
}
