// La barra de una lista del panel (inventario-pantallas.md, "Una barra para todas las listas"; 10/11): cada lista ponía
// su buscador, sus filtros y su orden a su manera y en distinto orden. Ahora todas en el mismo: debajo del encabezado y
// de las pestañas (las vistas), una fila con el buscador (o el período) primero y, a su lado, los botones de la lista
// en este orden: filtros ("Estado: Todas ▾"), "Ordenar" y "Ver: Activos ▾" (SelectorLista). Sistema de listas (01/12):
// todo a la izquierda; antes "Ordenar" y "Desactivados" iban a la derecha y en la computadora dejaban la fila vacía a la
// altura del título. En el celular, el buscador a lo ancho y los botones debajo, en una fila que se parte si no entra.
// Una lista que no necesita una pieza no la pone: nunca la cambia de lugar. Sin estado: se usa desde el servidor.

export function BarraLista({ buscador, filtros, derecha }: { buscador?: React.ReactNode; filtros?: React.ReactNode; derecha?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
      {buscador && <div className="w-full sm:w-80">{buscador}</div>}
      {(filtros || derecha) && (
        <div className="flex flex-wrap items-center gap-2">
          {filtros}
          {derecha}
        </div>
      )}
    </div>
  );
}

/** El resumen de la lista, entre la barra y la tabla: "980 Bs por cobrar en 2 órdenes", "3 de 12" al buscar. */
export function ResumenLista({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-tinta-suave">{children}</p>;
}
