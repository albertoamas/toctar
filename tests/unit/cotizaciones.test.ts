import { expect, test } from "vitest";
import { erroresDe } from "@/lib/formularios";
import { fechaEnBolivia, sumarDias } from "@/lib/fechas";
import { esquemaCambioEstado, esquemaClienteElegido, esquemaNuevaVersion, esquemaPreciosNuevos, esquemaVehiculoElegido } from "@/modulos/cotizaciones/esquemas";
import {
  anioCotizacion,
  calcularTotales,
  gruposDeOpciones,
  totalesConOpciones,
  claveCorrelativo,
  descripcionLinea,
  esCodigoEnlace,
  estadoEnlace,
  diasDesde,
  fechaValidez,
  leerMontoOCero,
  modoDe,
  NOMBRE_ESTADO,
  numeroCotizacion,
  partirDescripcion,
  precioSugerido,
  rutaPdf,
  serviciosConOpciones,
  sinRespuesta,
  textoDias,
  sePuedeReservar,
  transicionPermitida,
  VISTAS,
  ESTADOS_HISTORIAL,
  leerVista,
} from "@/modulos/cotizaciones/reglas";

// Cotizaciones (HU-25, pedido 23): totales, número, precio sugerido, validez, la validación del formulario (RF-31,
// RN-02, RN-03) y el seguimiento (RF-30, RF-35).

test("calcularTotales suma en centavos, descuenta y nunca da negativo", () => {
  expect(calcularTotales(["450.00", "200.50"], "50.00")).toEqual({ subtotal: "650.50", descuento: "50.00", total: "600.50" });
  // Con coma flotante, 0,1 + 0,2 no da 0,3
  expect(calcularTotales(["0.10", "0.20"], "0.00").total).toBe("0.30");
  expect(calcularTotales(["100.00"], "150.00").total).toBe("0.00");
  expect(calcularTotales([], "0.00")).toEqual({ subtotal: "0.00", descuento: "0.00", total: "0.00" });
});

test("el número es año y correlativo de 4 cifras; el año es el de Bolivia", () => {
  expect(numeroCotizacion(2026, 42)).toBe("2026-0042");
  expect(numeroCotizacion(2026, 12345)).toBe("2026-12345");
  expect(claveCorrelativo(2026)).toBe("cotizacion-2026");
  // 31/12 a las 22:00 en La Paz ya es 1/1 en UTC: la cotización es del año que termina
  expect(anioCotizacion(new Date("2027-01-01T02:00:00Z"))).toBe(2026);
  expect(anioCotizacion(new Date("2027-01-01T04:30:00Z"))).toBe(2027);
});

test("precioSugerido: vigente, según evaluación o sin cargar", () => {
  const vigentes = new Map<number, string | null>([
    [1, "450.00"],
    [2, null],
  ]);
  expect(precioSugerido(vigentes, 1)).toEqual({ tipo: "monto", monto: "450.00" });
  expect(precioSugerido(vigentes, 2)).toEqual({ tipo: "evaluacion" });
  expect(precioSugerido(vigentes, 3)).toEqual({ tipo: "sin_cargar" });
});

test("la validez sugerida es hoy en Bolivia más los días de Configuración", () => {
  // 20/10 a las 23:30 en La Paz (ya 21/10 en UTC): la cuenta parte del 20
  expect(fechaValidez(new Date("2026-10-21T03:30:00Z"), 15)).toBe("2026-11-04");
});

test("la descripción copia servicio y variante; la variante «Única» no se repite", () => {
  // La opción entre paréntesis, sin guion largo (pulido 9.4)
  expect(descripcionLinea("Pulido y nano cerámico", "5 años")).toBe("Pulido y nano cerámico (5 años)");
  expect(descripcionLinea("Pulido de vidrios", "Única")).toBe("Pulido de vidrios");
});

test("la descripción se parte en servicio y opción para mostrarla en dos líneas", () => {
  expect(partirDescripcion("Pulido y nano cerámico (1 año)", "1 año")).toEqual({ servicio: "Pulido y nano cerámico", opcion: "1 año" });
  expect(partirDescripcion("Pulido de vidrios", "Única")).toEqual({ servicio: "Pulido de vidrios", opcion: null });
  // Los paréntesis del nombre no son la opción: solo se parte con la opción de la línea
  expect(partirDescripcion("Lavado (motor)", "Única")).toEqual({ servicio: "Lavado (motor)", opcion: null });
  expect(partirDescripcion("Lavado (motor) (Básico)", "Básico")).toEqual({ servicio: "Lavado (motor)", opcion: "Básico" });
  // Una opción renombrada después: el texto guardado queda entero
  expect(partirDescripcion("Pulido (1 año)", "Un año")).toEqual({ servicio: "Pulido (1 año)", opcion: null });
});

test("descuento y adelanto aceptan cero o vacío", () => {
  expect(["", "0", "0,00", "0.0"].map(leerMontoOCero)).toEqual(["0.00", "0.00", "0.00", "0.00"]);
  expect(leerMontoOCero("50,5")).toBe("50.50");
  expect(leerMontoOCero("-5")).toBeUndefined();
  expect(leerMontoOCero("1.250,00")).toBeUndefined();
});

const hoy = fechaEnBolivia();
const valida = {
  consultaId: "7",
  desde: "12",
  lineas: JSON.stringify([
    { varianteId: 3, precio: "450" },
    { varianteId: 4, precio: "200,50" },
  ]),
  descuento: "50",
  adelanto: "200",
  validaHasta: sumarDias(hoy, 15),
  modo: "fotos",
};

test("una versión nueva válida se lee con los montos normalizados (RN-02)", () => {
  expect(esquemaNuevaVersion.parse(valida)).toEqual({
    consultaId: 7,
    desde: 12,
    lineas: [
      { varianteId: 3, precio: "450.00" },
      { varianteId: 4, precio: "200.50" },
    ],
    descuento: "50.00",
    adelanto: "200.00",
    validaHasta: sumarDias(hoy, 15),
    modo: "fotos",
  });
  // Sin la versión que reemplaza no hay versión nueva
  expect(esquemaNuevaVersion.safeParse({ ...valida, desde: "" }).success).toBe(false);
});

const errores = (cambio: Partial<typeof valida>) => {
  const r = esquemaNuevaVersion.safeParse({ ...valida, ...cambio });
  return r.success ? {} : erroresDe(r.error);
};

test("cada línea necesita servicio y precio; los errores van a su fila", () => {
  expect(errores({ lineas: "[]" })).toEqual({ lineas: "Agrega al menos un servicio." });
  expect(errores({ lineas: JSON.stringify([{ varianteId: 3, precio: "450" }, { varianteId: 4, precio: "" }]) })).toEqual({ "lineas.1": "Escribe el precio." });
  expect(errores({ lineas: JSON.stringify([{ varianteId: 0, precio: "450" }]) })).toEqual({ "lineas.0": "Elige el servicio." });
  // Con el servicio elegido, lo que falta es su opción; y se avisa antes que el precio vacío
  expect(errores({ lineas: JSON.stringify([{ servicioId: 3, varianteId: 0, precio: "" }]) })["lineas.0"]).toBe("Elige la opción.");
  expect(errores({ lineas: JSON.stringify([{ varianteId: 3, precio: "0" }]) })["lineas.0"]).toMatch(/^Revisa el precio/);
  expect(errores({ lineas: "no es json" })).toEqual({ lineas: "No se pudo leer la lista de servicios. Recarga la página." });
});

test("descuento, adelanto y validez (RN-04, S-5)", () => {
  expect(errores({ descuento: "700" })).toEqual({ descuento: "El descuento no puede ser mayor que el subtotal." });
  expect(errores({ adelanto: "600.51" })).toEqual({ adelanto: "El adelanto no puede ser mayor que el total." });
  expect(errores({ adelanto: "600.50" })).toEqual({});
  expect(errores({ validaHasta: sumarDias(hoy, -1) })).toEqual({ validaHasta: "La validez no puede ser anterior a hoy." });
  expect(errores({ validaHasta: hoy })).toEqual({});
  // Una fecha que no existe la acepta Date.parse pero la rechaza la base
  expect(errores({ validaHasta: "2026-02-31" })).toEqual({ validaHasta: "Elige la fecha." });
  expect(errores({ validaHasta: sumarDias(hoy, 366) })).toEqual({ validaHasta: "La validez puede ser de hasta un año." });
});

test("cómo se cotizó es obligatorio: en persona o por fotos (RN-03)", () => {
  expect(errores({ modo: "" })).toEqual({ modo: "Elige cómo se cotizó." });
  expect(errores({ modo: "whatsapp" })).toEqual({ modo: "Elige cómo se cotizó." });
  expect(esquemaNuevaVersion.parse({ ...valida, modo: "persona" }).modo).toBe("persona");
  // La versión nueva arranca con el de la anterior
  expect([modoDe(true), modoDe(false)]).toEqual(["fotos", "persona"]);
});

test("la cotización nueva (pedido 23): el cliente es uno registrado o «nuevo», y sus precios se validan igual", () => {
  expect(esquemaClienteElegido.parse("12")).toBe(12);
  expect(esquemaClienteElegido.parse("nuevo")).toBe("nuevo");
  for (const malo of ["", "0", "-1", "abc", "1.5"]) expect(esquemaClienteElegido.safeParse(malo).error?.issues[0].message).toBe("Elige el cliente.");
  const { lineas, descuento, adelanto, validaHasta, modo } = valida;
  expect(esquemaPreciosNuevos.parse({ lineas, descuento, adelanto, validaHasta, modo }).modo).toBe("fotos");
  expect(erroresDe(esquemaPreciosNuevos.safeParse({ lineas, descuento, adelanto, validaHasta, modo: "" }).error!)).toEqual({ modo: "Elige cómo se cotizó." });
  expect(erroresDe(esquemaPreciosNuevos.safeParse({ lineas, descuento: "700", adelanto, validaHasta, modo }).error!)).toEqual({
    descuento: "El descuento no puede ser mayor que el subtotal.",
  });
});

test("el vehículo elegido es un id o «otro»", () => {
  expect(esquemaVehiculoElegido.parse("7")).toBe(7);
  expect(esquemaVehiculoElegido.parse("otro")).toBe("otro");
  for (const malo of ["", "0", "nuevo"]) expect(esquemaVehiculoElegido.safeParse(malo).error?.issues[0].message).toBe("Elige el vehículo.");
});

// Seguimiento (RF-30, RF-35): el estado vive en el encabezado de la cotización (D-12).

test("una pendiente se acepta (al agendar), se rechaza o recibe una versión; una rechazada vuelve a pendiente", () => {
  expect(transicionPermitida("cotizado", "confirmado")).toBe(true);
  expect(transicionPermitida("cotizado", "perdido")).toBe(true);
  expect(transicionPermitida("cotizado", "cotizado")).toBe(true); // una versión nueva
  expect(transicionPermitida("perdido", "cotizado")).toBe(true);
  expect(transicionPermitida("perdido", "perdido")).toBe(false);
  expect(transicionPermitida("perdido", "confirmado")).toBe(false);
  // Aceptada con reserva: no cambia desde la cotización (la cancela la agenda)
  for (const destino of ["consulto", "cotizado", "perdido"] as const) expect(transicionPermitida("confirmado", destino, true)).toBe(false);
  // Aceptada sin fecha (pedido 31): se rechaza o vuelve a pendiente, como una pendiente
  expect(transicionPermitida("confirmado", "perdido")).toBe(true);
  expect(transicionPermitida("confirmado", "cotizado")).toBe(true);
  expect(transicionPermitida("confirmado", "confirmado")).toBe(false);
  // Lo registrado antes del pedido 23 sin cotizar ya no se mueve
  for (const destino of ["cotizado", "perdido", "confirmado"] as const) expect(transicionPermitida("consulto", destino)).toBe(false);
});

test("se reserva la pendiente o la aceptada sin fecha (pedido 31); nunca dos veces", () => {
  expect(sePuedeReservar({ encabezado: "cotizado", version: "enviada", conReserva: false })).toBe(true);
  expect(sePuedeReservar({ encabezado: "confirmado", version: "aceptada", conReserva: false })).toBe(true);
  // Ya reservada, reemplazada por una versión nueva o rechazada: no
  expect(sePuedeReservar({ encabezado: "confirmado", version: "aceptada", conReserva: true })).toBe(false);
  expect(sePuedeReservar({ encabezado: "cotizado", version: "reemplazada", conReserva: false })).toBe(false);
  expect(sePuedeReservar({ encabezado: "perdido", version: "enviada", conReserva: false })).toBe(false);
});

test("los estados se llaman como en el taller: pendiente, aceptada y rechazada", () => {
  expect([NOMBRE_ESTADO.cotizado, NOMBRE_ESTADO.confirmado, NOMBRE_ESTADO.perdido]).toEqual(["Pendiente", "Aceptada", "Rechazada"]);
  expect(ESTADOS_HISTORIAL).toEqual({ aceptadas: "confirmado", rechazadas: "perdido" });
});

test("las pestañas van por lo que hay que hacer, y las direcciones de antes siguen sirviendo", () => {
  expect(VISTAS).toEqual(["pendientes", "reservar", "historial"]);
  expect(leerVista(undefined, undefined)).toEqual({ vista: "pendientes", estado: null });
  expect(leerVista("reservar", "rechazadas")).toEqual({ vista: "reservar", estado: null }); // el filtro, solo en el historial
  expect(leerVista("historial", "aceptadas")).toEqual({ vista: "historial", estado: "aceptadas" });
  expect(leerVista("historial", "__proto__")).toEqual({ vista: "historial", estado: null });
  expect(leerVista("__proto__", undefined)).toEqual({ vista: "pendientes", estado: null });
  // Las de antes: Aceptadas era lo que esperaba fecha (Inicio); Rechazadas, el historial filtrado
  expect(leerVista("aceptadas", undefined)).toEqual({ vista: "reservar", estado: null });
  expect(leerVista("rechazadas", undefined)).toEqual({ vista: "historial", estado: "rechazadas" });
});

test("los días se cuentan por fecha de Bolivia, no por horas", () => {
  const ahora = new Date("2026-10-20T15:00:00Z"); // 11:00 en La Paz
  expect(diasDesde(new Date("2026-10-20T04:30:00Z"), ahora)).toBe(0); // 00:30 de hoy
  expect(diasDesde(new Date("2026-10-20T03:30:00Z"), ahora)).toBe(1); // 23:30 de ayer
  expect(diasDesde(new Date("2026-10-11T15:00:00Z"), ahora)).toBe(9);
  expect(diasDesde(new Date("2026-10-21T15:00:00Z"), ahora)).toBe(0); // un reloj adelantado no da negativos
  expect([0, 1, 9].map(textoDias)).toEqual(["hoy", "hace 1 día", "hace 9 días"]);
});

test("una pendiente sin movimiento desde el umbral espera respuesta; las demás nunca", () => {
  expect(sinRespuesta("cotizado", 6, 7)).toBe(false);
  expect(sinRespuesta("cotizado", 7, 7)).toBe(true);
  expect(sinRespuesta("perdido", 30, 7)).toBe(false);
  expect(sinRespuesta("confirmado", 30, 7)).toBe(false);
  expect(sinRespuesta("consulto", 30, 7)).toBe(false);
});

test("rechazar pide el motivo; con «Otro», el detalle", () => {
  expect(esquemaCambioEstado.parse({ id: "3", accion: "rechazar", motivo: "precio", detalle: " " })).toEqual({ id: 3, accion: "rechazar", motivo: "precio", detalle: null });
  expect(esquemaCambioEstado.safeParse({ id: "3", accion: "rechazar", motivo: "", detalle: "" }).error?.issues[0].message).toBe("Elige el motivo.");
  expect(esquemaCambioEstado.safeParse({ id: "3", accion: "rechazar", motivo: "otro", detalle: "" }).error?.issues[0]).toMatchObject({ path: ["detalle"], message: "Cuenta qué pasó." });
  expect(esquemaCambioEstado.safeParse({ id: "3", accion: "rechazar", motivo: "precio", detalle: "x".repeat(301) }).error?.issues[0].message).toBe("Hasta 300 caracteres.");
  expect(esquemaCambioEstado.parse({ id: "3", accion: "reabrir" })).toEqual({ id: 3, accion: "reabrir" });
  expect(esquemaCambioEstado.safeParse({ id: "3", accion: "perder" }).success).toBe(false);
});

test("el PDF de una versión va dentro de su cotización", () => {
  expect(rutaPdf(7, 12)).toBe("/panel/cotizaciones/7/pdf/12");
});

test("las opciones del catálogo se agrupan por servicio, en su orden, para elegir el servicio y después la opción", () => {
  const opciones = [
    { servicioId: 2, servicio: "Pulido y nano cerámico", varianteId: 21 },
    { servicioId: 2, servicio: "Pulido y nano cerámico", varianteId: 22 },
    { servicioId: 1, servicio: "Pulido de vidrios", varianteId: 11 },
  ];
  expect(serviciosConOpciones(opciones).map((g) => [g.servicio, g.opciones.map((o) => o.varianteId)])).toEqual([
    ["Pulido y nano cerámico", [21, 22]],
    ["Pulido de vidrios", [11]],
  ]);
});

test("el enlace del cliente vale mientras la cotización vale (pedido 47)", () => {
  const v = (estado: "enviada" | "aceptada" | "reemplazada", rechazada = false) => ({ estado, validaHasta: "2026-11-25", rechazada });
  // Vigente: hasta su fecha de validez, inclusive
  expect(estadoEnlace(v("enviada"), "2026-11-25")).toBe("vale");
  expect(estadoEnlace(v("enviada"), "2026-11-26")).toBe("vencida");
  // Aceptada: siempre; reemplazada: nunca (tiene una versión nueva)
  expect(estadoEnlace(v("aceptada"), "2027-01-10")).toBe("vale");
  expect(estadoEnlace(v("reemplazada"), "2026-11-20")).toBe("reemplazada");
  // Rechazada (la consulta, perdida): nunca, aunque la versión siga vigente
  expect(estadoEnlace(v("enviada", true), "2026-11-20")).toBe("rechazada");
  // Solo se busca un código bien formado
  expect(esCodigoEnlace("0123456789abcdef0123456789abcdef")).toBe(true);
  for (const malo of ["", "abc", "0123456789ABCDEF0123456789ABCDEF", "0123456789abcdef0123456789abcdeg", "../../panel"]) expect(esCodigoEnlace(malo)).toBe(false);
});

// P63: opciones en una cotización (un servicio repetido: el cliente elige una)
test("un servicio repetido es un grupo de opciones; los que no se repiten, fijos", () => {
  expect(gruposDeOpciones([7, 3, 7, 7, 5])).toEqual([1, null, 1, 1, null]);
  expect(gruposDeOpciones([4, 9, 9, 4, null])).toEqual([1, 2, 2, 1, null]);
  expect(gruposDeOpciones([1, 2, 3])).toEqual([null, null, null]);
});

test("con opciones, el total es desde la más barata y, con un grupo, el de cada opción", () => {
  const lineas = [
    { precio: "300.00", grupo: null },
    { precio: "800.00", grupo: 1 },
    { precio: "1200.00", grupo: 1 },
    { precio: "1600.00", grupo: 1 },
  ];
  const t = totalesConOpciones(lineas, "100.00");
  expect(t).toMatchObject({ subtotal: "1100.00", descuento: "100.00", total: "1000.00", conOpciones: true, maximo: "1800.00" });
  expect(t.porOpcion).toEqual([
    { indice: 1, total: "1000.00" },
    { indice: 2, total: "1400.00" },
    { indice: 3, total: "1800.00" },
  ]);
  // Sin grupos, como calcularTotales
  expect(totalesConOpciones([{ precio: "300.00", grupo: null }, { precio: "200.50", grupo: null }], "0")).toMatchObject({ ...calcularTotales(["300.00", "200.50"], "0"), conOpciones: false, porOpcion: [] });
  // Dos grupos: desde y hasta, sin la tabla de combinaciones
  const dos = totalesConOpciones([{ precio: "100.00", grupo: 1 }, { precio: "150.00", grupo: 1 }, { precio: "40.00", grupo: 2 }, { precio: "60.00", grupo: 2 }], "0");
  expect(dos).toMatchObject({ total: "140.00", maximo: "210.00", porOpcion: [] });
});

test("una pendiente con opciones no se reserva hasta elegir; la aceptada sí", () => {
  expect(sePuedeReservar({ version: "enviada", encabezado: "cotizado", conReserva: false, conOpciones: true })).toBe(false);
  expect(sePuedeReservar({ version: "enviada", encabezado: "cotizado", conReserva: false, conOpciones: false })).toBe(true);
  expect(sePuedeReservar({ version: "aceptada", encabezado: "confirmado", conReserva: false })).toBe(true);
});

test("Aceptó lleva las opciones elegidas, sin repetir", () => {
  expect(esquemaCambioEstado.parse({ id: "4", accion: "aceptar", opciones: ["12", "15"] })).toEqual({ id: 4, accion: "aceptar", opciones: [12, 15] });
  expect(esquemaCambioEstado.parse({ id: "4", accion: "aceptar", opciones: [] })).toEqual({ id: 4, accion: "aceptar", opciones: [] });
  expect(esquemaCambioEstado.safeParse({ id: "4", accion: "aceptar", opciones: ["12", "12"] }).success).toBe(false);
});
