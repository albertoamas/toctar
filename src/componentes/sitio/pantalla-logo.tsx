// La pantalla negra con el monograma al entrar al sitio por la portada (22/12): las dos T se juntan y la pantalla se abre
// con un corte a 60°, en poco más de un segundo. Una vez por visita (pestaña), y nunca con "reducir movimiento". Encima de la página,
// que carga debajo mientras tanto; no recibe toques y va oculta para los lectores de pantalla.
// El script corre antes de pintar y marca <html data-presentacion>: sin JavaScript no hay pantalla que quede tapando. La
// marca se saca al terminar, así no se repite al volver a la portada con un enlace. El estilo, en globals.css.

/** Lo que dura la entrada completa (la pantalla y, detrás, la de la portada), con margen. */
const DURACION_MS = 2500;

const MARCAR = `try{if(!sessionStorage.getItem("tt-presentacion")&&!matchMedia("(prefers-reduced-motion: reduce)").matches){sessionStorage.setItem("tt-presentacion","1");var h=document.documentElement;h.dataset.presentacion="";setTimeout(function(){delete h.dataset.presentacion},${DURACION_MS})}}catch(e){}`;

export function PantallaLogo() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: MARCAR }} />
      <div aria-hidden className="tt-presentacion">
        {/* El monograma sobre oscuro (public/marca), en el código para mover cada T por su lado */}
        <svg viewBox="0 0 398 293" className="w-32 overflow-visible md:w-44">
          <path className="tt-presentacion__t fill-blanco" d="M112.99 202.99L82.84 150.64L137.00 52.76L27.52 52.76L0.00 3.73L0.00 0.00L398.00 0.00L369.50 53.24L197.58 53.24Z" />
          <path className="tt-presentacion__t tt-presentacion__t--roja fill-rojo" d="M163.82 292.97L134.00 239.15L217.90 90.24L348.00 90.24L318.50 142.99L249.05 142.99Z" />
        </svg>
      </div>
    </>
  );
}
