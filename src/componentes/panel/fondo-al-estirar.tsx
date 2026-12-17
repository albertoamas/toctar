"use client";

import { useEffect } from "react";

// El color del hueco al estirar la página en el celular (el rebote del iPhone). iOS no dibuja nada de la página ahí: lo
// pinta liso con el fondo del documento. Uno solo no sirve para los dos bordes: arriba tiene que ser el negro de la barra
// y abajo, el gris del panel. Por eso se marca <html data-estirar-arriba> mientras se está en la mitad de arriba de la
// página, y globals.css pone el fondo en negro con esa marca (solo hasta 1023 px, donde está la barra negra). El fondo
// solo se ve en ese hueco: la página lo tapa entero. Probado en un iPhone el 17/12: un bloque negro fuera de la pantalla,
// encima de la barra, no se veía.

const MARCA = "data-estirar-arriba";

export function FondoAlEstirar() {
  useEffect(() => {
    const raiz = document.documentElement;
    let cuadro = 0;
    const medir = () => {
      cuadro = 0;
      const maximo = raiz.scrollHeight - window.innerHeight;
      raiz.toggleAttribute(MARCA, maximo <= 0 || window.scrollY < maximo / 2);
    };
    // Una vez por cuadro, como mucho: el desplazamiento avisa muchas veces por segundo
    const pedir = () => {
      if (!cuadro) cuadro = requestAnimationFrame(medir);
    };
    medir();
    window.addEventListener("scroll", pedir, { passive: true });
    window.addEventListener("resize", pedir);
    return () => {
      window.removeEventListener("scroll", pedir);
      window.removeEventListener("resize", pedir);
      cancelAnimationFrame(cuadro);
      raiz.removeAttribute(MARCA);
    };
  }, []);
  return null;
}
