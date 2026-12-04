import { describe, expect, test } from "vitest";
import { colorVehiculo, correoEnMinusculas, modeloVehiculo, nombrePropio } from "@/lib/mayusculas";
import { esquemaCliente, esquemaVehiculo } from "@/modulos/clientes/esquemas";

// Pedido 65: mayúsculas parejas en nombres, modelos, colores y correos. Especificación:
// docs/08-desarrollo/etapas/P65-mayusculas-en-nombres.md §3.

describe("nombre de una persona", () => {
  test("cada palabra con mayúscula inicial, como sea que se escribió", () => {
    expect(["juan perez", "PEDRO", "rObErto", "  ana   maría  "].map(nombrePropio)).toEqual(["Juan Perez", "Pedro", "Roberto", "Ana María"]);
  });

  test("las partículas en minúscula, salvo como primera palabra", () => {
    expect(nombrePropio("ROBERTO DE LA FUENTE")).toBe("Roberto de la Fuente");
    expect(nombrePropio("maria de los angeles del castillo y rojas")).toBe("Maria de los Angeles del Castillo y Rojas");
    expect(nombrePropio("de la cruz juan")).toBe("De la Cruz Juan");
  });

  test("respeta las tildes y la ñ, con guiones, apóstrofos e iniciales", () => {
    expect(nombrePropio("ÁNGEL MUÑOZ")).toBe("Ángel Muñoz");
    expect(nombrePropio("josé pérez-lópez")).toBe("José Pérez-López");
    expect(nombrePropio("o'brien")).toBe("O'Brien");
    expect(nombrePropio("j.c. ÑANCUPIL")).toBe("J.C. Ñancupil");
    // Sin tilde, no se la agrega: solo cambian mayúsculas y minúsculas
    expect(nombrePropio("PEREZ")).toBe("Perez");
  });

  test("aplicarla dos veces da lo mismo", () => {
    for (const nombre of ["Roberto de la Fuente", "José Pérez-López", "O'Brien"]) expect(nombrePropio(nombrePropio(nombre))).toBe(nombrePropio(nombre));
  });
});

describe("vehículo", () => {
  test("el modelo, solo si está todo en minúsculas", () => {
    expect(["hilux", "corolla cross", "rav4", "x5"].map(modeloVehiculo)).toEqual(["Hilux", "Corolla Cross", "Rav4", "X5"]);
    expect(["CR-V", "RAV4", "Yaris", "HILUX", "4Runner"].map(modeloVehiculo)).toEqual(["CR-V", "RAV4", "Yaris", "HILUX", "4Runner"]);
  });

  test("el color, la primera letra en mayúscula y el resto en minúscula", () => {
    expect(["BLANCO", "blanco", "GRIS PLATA", "rojo Perla", "ámbar"].map(colorVehiculo)).toEqual(["Blanco", "Blanco", "Gris plata", "Rojo perla", "Ámbar"]);
  });
});

test("el correo, en minúsculas", () => {
  expect(correoEnMinusculas(" Juan.Perez@Gmail.COM ")).toBe("juan.perez@gmail.com");
});

test("los esquemas lo aplican al guardar", () => {
  const cliente = esquemaCliente.parse({ nombre: "PEDRO DE LA CRUZ", telefono: "71234567", correo: "Pedro@Gmail.com", nit: "", razonSocial: "TOCTAR S.R.L.", notas: "" });
  expect(cliente).toMatchObject({ nombre: "Pedro de la Cruz", correo: "pedro@gmail.com", razonSocial: "TOCTAR S.R.L." });
  const vehiculo = esquemaVehiculo.parse({ placa: "2849xkt", tamanoId: "1", marca: "Toyota", modelo: "hilux", color: "BLANCO", anio: "" });
  expect(vehiculo).toMatchObject({ placa: "2849XKT", modelo: "Hilux", color: "Blanco" });
});
