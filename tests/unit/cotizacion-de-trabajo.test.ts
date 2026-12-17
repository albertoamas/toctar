import { expect, test } from "vitest";
import { cotizacionDeTrabajo } from "@/modulos/cotizaciones/reglas";

// P67: la cotización de una reserva directa sale de lo que el trabajo ya tiene.

const lineas = [
  { varianteId: 7, descripcion: "Pulido", precio: "450.00" },
  { varianteId: 9, descripcion: "Lavado de motor", precio: "100.00" },
  // Sumada en la orden, del mismo servicio: también se cobra, no es una opción
  { varianteId: 7, descripcion: "Pulido", precio: "450.00" },
];

test("copia las líneas en su orden, con el tamaño y el precio sugerido de cada variante, sin opciones", () => {
  const c = cotizacionDeTrabajo(lineas, 3, new Map([[7, "400.00"]]), "0.00", "200.00");
  expect(c.lineas).toEqual([
    { varianteId: 7, tamanoId: 3, descripcion: "Pulido", precioSugerido: "400.00", precio: "450.00", orden: 0, grupoOpcion: null },
    { varianteId: 9, tamanoId: 3, descripcion: "Lavado de motor", precioSugerido: null, precio: "100.00", orden: 1, grupoOpcion: null },
    { varianteId: 7, tamanoId: 3, descripcion: "Pulido", precioSugerido: "400.00", precio: "450.00", orden: 2, grupoOpcion: null },
  ]);
  expect(c.descuento).toBe("0.00");
  expect(c.adelanto).toBe("200.00");
});

test("el descuento del trabajo se mantiene, y como mucho es el subtotal", () => {
  expect(cotizacionDeTrabajo(lineas, 3, new Map(), "50.00", "200.00").descuento).toBe("50.00");
  expect(cotizacionDeTrabajo(lineas, 3, new Map(), "2000.00", "0.00").descuento).toBe("1000.00");
});

test("el adelanto de Configuración no pasa el total", () => {
  const una = [{ varianteId: 9, descripcion: "Lavado de motor", precio: "100.00" }];
  expect(cotizacionDeTrabajo(una, 1, new Map(), "0.00", "200.00").adelanto).toBe("100.00");
  expect(cotizacionDeTrabajo(una, 1, new Map(), "30.00", "200.00").adelanto).toBe("70.00");
  expect(cotizacionDeTrabajo(una, 1, new Map(), "0.00", "50.00").adelanto).toBe("50.00");
});
