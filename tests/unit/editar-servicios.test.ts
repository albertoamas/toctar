import { expect, test } from "vitest";
import { firmaServicios, lineasEditadas, notaServicios, serviciosEditables } from "@/modulos/ordenes/reglas";

// P66: corregir los servicios de una reserva o una orden abierta.

const antes = [
  { varianteId: 1, descripcion: "Pulido (Básico)", precio: "450.00", esAdicional: false },
  { varianteId: 2, descripcion: "Lavado de motor", precio: "100.00", esAdicional: true },
];
const vigentes = new Map([
  [1, "Pulido (Básico)"],
  [3, "Lavado de interior (Premium)"],
]);
const igual = { antes: "0.00", despues: "0.00" };

test("se corrigen mientras no se entregó ni se canceló", () => {
  expect(["agendado", "recibido", "en_proceso", "listo"].every((e) => serviciosEditables(e as never))).toBe(true);
  expect(serviciosEditables("entregado")).toBe(false);
  expect(serviciosEditables("cancelado")).toBe(false);
});

test("lo que sigue conserva su descripción y si era adicional, aunque el servicio ya no se ofrezca", () => {
  const r = lineasEditadas(antes, [{ varianteId: 2, precio: "120.00" }, { varianteId: 1, precio: "450.00" }], new Map(), true, igual);
  expect(r.lineas).toEqual([
    { varianteId: 2, descripcion: "Lavado de motor", precio: "120.00", esAdicional: true },
    { varianteId: 1, descripcion: "Pulido (Básico)", precio: "450.00", esAdicional: false },
  ]);
  expect(r.faltan).toEqual([]);
  expect(r.cambios).toEqual(["cambió el precio de Lavado de motor"]);
});

test("uno nuevo toma la descripción vigente y es adicional solo si la orden ya se recibió", () => {
  const nuevas = [{ varianteId: 1, precio: "450.00" }, { varianteId: 3, precio: "300.00" }];
  expect(lineasEditadas(antes, nuevas, vigentes, false, igual).lineas[1]).toEqual({ varianteId: 3, descripcion: "Lavado de interior (Premium)", precio: "300.00", esAdicional: false });
  expect(lineasEditadas(antes, nuevas, vigentes, true, igual).lineas[1].esAdicional).toBe(true);
  expect(lineasEditadas(antes, nuevas, vigentes, true, { antes: "0.00", despues: "50.00" }).cambios).toEqual([
    "se quitó Lavado de motor",
    "se agregó Lavado de interior (Premium)",
    "cambió el descuento",
  ]);
});

test("uno nuevo que ya no se ofrece se marca para quitarlo", () => {
  expect(lineasEditadas(antes, [{ varianteId: 9, precio: "10.00" }], vigentes, false, igual).faltan).toEqual([0]);
});

test("sin cambios no hay nada que contar; otro orden, sí", () => {
  const mismas = antes.map(({ varianteId, precio }) => ({ varianteId, precio }));
  expect(lineasEditadas(antes, mismas, vigentes, false, igual).cambios).toEqual([]);
  expect(lineasEditadas(antes, [...mismas].reverse(), vigentes, false, igual).cambios).toEqual(["cambió el orden de los servicios"]);
  expect(notaServicios(["se quitó A", "cambió el descuento"])).toBe("Se corrigieron los servicios: se quitó A; cambió el descuento.");
});

test("la firma cambia con un precio, un servicio o el descuento", () => {
  const f = firmaServicios(antes, "0.00");
  expect(firmaServicios(antes, "0.00")).toBe(f);
  expect(firmaServicios([{ ...antes[0], precio: "451.00" }, antes[1]], "0.00")).not.toBe(f);
  expect(firmaServicios(antes, "10.00")).not.toBe(f);
});
