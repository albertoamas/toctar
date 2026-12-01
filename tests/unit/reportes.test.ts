import { describe, expect, test, vi, afterEach } from "vitest";
import { esquemaAnularGasto, esquemaGasto } from "@/modulos/reportes/esquemas";
import { tramosPorHora, parametrosDelPeriodo, textoEje, clientesPorTramo, sumarPorTramo, tramosDe, acumuladoDesde, comparacionDelAcumulado, periodoDe, rangoValido, textoRango, bsRedondo, cambioPorcentual, escalaBonita, esMes, mesDe, nombreMes, primerDiaDeGastos, rangoDelMes, sumarMeses, tituloMes } from "@/modulos/reportes/reglas";

// Pedido 16 (P16-reportes-y-gastos.md §9): los meses de los gastos y el esquema de un gasto.

describe("los meses", () => {
  test("un mes va del día 1 al último, también en febrero y en uno bisiesto", () => {
    expect(rangoDelMes("2026-11")).toEqual({ inicio: "2026-11-01", fin: "2026-11-30" });
    expect(rangoDelMes("2026-12")).toEqual({ inicio: "2026-12-01", fin: "2026-12-31" });
    expect(rangoDelMes("2026-02")).toEqual({ inicio: "2026-02-01", fin: "2026-02-28" });
    expect(rangoDelMes("2028-02")).toEqual({ inicio: "2028-02-01", fin: "2028-02-29" });
  });

  test("se suman y restan meses cruzando el año", () => {
    expect(sumarMeses("2026-01", -1)).toBe("2025-12");
    expect(sumarMeses("2026-11", 2)).toBe("2027-01");
    expect(sumarMeses("2026-11", -6)).toBe("2026-05");
  });

  test("el mes de una fecha guardada en hora de Bolivia (un gasto del último día a las 23:30 es de ese mes)", () => {
    // La fecha ya es el día en Bolivia (fechaEnBolivia), no el instante en UTC, que sería del día siguiente
    expect(mesDe("2026-11-30")).toBe("2026-11");
  });

  test("solo un mes válido de la dirección", () => {
    expect(esMes("2026-11")).toBe(true);
    for (const raro of ["2026-13", "2026-1", "26-11", "1999-12", "2101-01", "", null, 202611]) expect(esMes(raro)).toBe(false);
  });

  test("su nombre", () => {
    expect(nombreMes("2026-11")).toBe("noviembre de 2026");
    expect(tituloMes("2026-01")).toBe("Enero de 2026");
  });

  test("se registran gastos desde el 1 de enero del año pasado", () => {
    expect(primerDiaDeGastos("2026-11-16")).toBe("2025-01-01");
  });
});

describe("el esquema de un gasto", () => {
  afterEach(() => vi.useRealTimers());
  const hoy = () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-16T15:00:00Z"));
  };
  const bueno = { categoriaId: "2", monto: "1180,50", metodo: "qr", fecha: "2026-11-12", detalle: "  Cera y microfibras  " };

  test("uno bien escrito, con el monto leído y el detalle sin espacios", () => {
    hoy();
    const r = esquemaGasto.safeParse(bueno);
    expect(r.success && r.data).toEqual({ categoriaId: 2, monto: "1180.50", metodo: "qr", fecha: "2026-11-12", detalle: "Cera y microfibras" });
  });

  test("sin detalle queda null", () => {
    hoy();
    const r = esquemaGasto.safeParse({ ...bueno, detalle: "" });
    expect(r.success && r.data.detalle).toBeNull();
  });

  test("cada error, con su mensaje", () => {
    hoy();
    const error = (cambio: Partial<typeof bueno>) => {
      const r = esquemaGasto.safeParse({ ...bueno, ...cambio });
      return r.success ? null : r.error.issues[0].message;
    };
    expect(error({ categoriaId: "" })).toBe("Elige qué se pagó.");
    expect(error({ monto: "" })).toBe("Escribe el monto del gasto.");
    expect(error({ monto: "0" })).toMatch(/^Revisa el monto/);
    expect(error({ metodo: "tarjeta" })).toBe("Elige cómo se pagó.");
    expect(error({ fecha: "2026-11-17" })).toBe("La fecha del gasto no puede ser futura.");
    expect(error({ fecha: "2024-12-31" })).toBe("Solo se registran gastos de este año o del pasado.");
    expect(error({ fecha: "2026-02-30" })).toBe("Elige el día del gasto.");
    expect(error({ detalle: "x".repeat(201) })).toBe("Hasta 200 caracteres.");
  });

  test("anular pide el motivo", () => {
    expect(esquemaAnularGasto.safeParse({ id: "5", motivo: " " }).success).toBe(false);
    expect(esquemaAnularGasto.safeParse({ id: "5", motivo: "Se cargó dos veces" }).success).toBe(true);
  });
});

describe("la ganancia del mes", () => {



  test("los montos redondos, con punto de miles y el signo de una pérdida", () => {
    expect(bsRedondo(11330)).toBe("11.330 Bs");
    expect(bsRedondo(1234567.6)).toBe("1.234.568 Bs");
    expect(bsRedondo(-250)).toBe("−250 Bs");
    expect(bsRedondo(0)).toBe("0 Bs");
  });
});

describe("las pestañas de Reportes", () => {
  test("el cambio en por ciento, sin comparación si el mes anterior fue cero", () => {
    expect(cambioPorcentual(18450, 16470)).toBe(12);
    expect(cambioPorcentual(900, 1000)).toBe(-10);
    expect(cambioPorcentual(500, 0)).toBeNull();
  });

  test("un eje con números redondos", () => {
    expect(escalaBonita(18450)).toEqual({ tope: 20000, paso: 5000 });
    expect(escalaBonita(42)).toEqual({ tope: 60, paso: 20 });
    expect(escalaBonita(0)).toEqual({ tope: 4, paso: 1 });
  });

  test("entregados, nuevos y los que volvieron de cada mes", () => {
    const entregas = [
      { clienteId: 1, dia: "2026-09-10" },
      { clienteId: 1, dia: "2026-10-05" }, // volvió (ya vino en septiembre)
      { clienteId: 2, dia: "2026-10-07" }, // nuevo
      { clienteId: 3, dia: "2026-10-08" },
      { clienteId: 3, dia: "2026-10-28" }, // vino dos veces en el mes: volvió
    ];
    expect(clientesPorTramo(entregas, [rangoDelMes("2026-09"), rangoDelMes("2026-10")].map((r) => ({ desde: r.inicio, hasta: r.fin })))).toEqual([
      { entregados: 1, volvieron: 0, nuevos: 1 },
      { entregados: 4, volvieron: 2, nuevos: 1 },
    ]);
  });
});

test("los ejes de cantidades van de a enteros", () => {
  expect(escalaBonita(1, 4, true)).toEqual({ tope: 1, paso: 1 });
  expect(escalaBonita(2, 4, true)).toEqual({ tope: 2, paso: 1 });
});

describe("los períodos", () => {
  const hoy = "2026-11-17"; // martes
  test("este mes, del 1 a hoy, contra los mismos días del mes pasado", () => {
    expect(periodoDe({}, hoy)).toMatchObject({ clave: "mes", inicio: "2026-11-01", fin: "2026-11-17", antes: { inicio: "2026-10-01", fin: "2026-10-17" }, titulo: "Del 1 al 17 de noviembre", vs: "vs. oct.", mes: "2026-11" });
    // El día 1, el día solo
    expect(periodoDe({}, "2026-12-01").titulo).toBe("1 de diciembre");
    expect(periodoDe({}, "2026-12-01").comparacion).toBe("comparado con el 1 de noviembre");
    // Un 31 contra un mes de 30 días: hasta su último día
    expect(periodoDe({}, "2026-12-31").antes).toEqual({ inicio: "2026-11-01", fin: "2026-11-30" });
  });
  test("esta semana contra la misma parte de la pasada", () => {
    expect(periodoDe({ periodo: "semana" }, hoy)).toMatchObject({ inicio: "2026-11-16", fin: hoy, antes: { inicio: "2026-11-09", fin: "2026-11-10" }, titulo: "Del 16 al 17 de noviembre" });
  });
  test("hoy, contra el mismo día de la semana pasada hasta la misma hora (Reportes v2)", () => {
    expect(periodoDe({ periodo: "hoy" }, hoy, "15:40")).toMatchObject({
      clave: "hoy", inicio: hoy, fin: hoy, antes: { inicio: "2026-11-10", fin: "2026-11-10" }, hastaHora: "15:40",
      titulo: "Hoy, 17 de noviembre", vs: "vs. el martes pasado", comparacion: "comparado con el martes 10 de noviembre hasta la misma hora",
    });
  });
  test("la línea bajo el título dice contra qué se compara", () => {
    expect(periodoDe({}, hoy).comparacion).toBe("comparado con el 1 al 17 de octubre");
    // Un mes entero contra otro, como mes (01/12)
    expect(periodoDe({ periodo: "mes-pasado" }, hoy).comparacion).toBe("comparado con septiembre");
  });
  test("el mes pasado entero contra el anterior", () => {
    expect(periodoDe({ periodo: "mes-pasado" }, hoy)).toMatchObject({ inicio: "2026-10-01", fin: "2026-10-31", antes: { inicio: "2026-09-01", fin: "2026-09-30" }, titulo: "Octubre de 2026", mes: "2026-10" });
  });
  test("un rango, contra el anterior del mismo largo; uno que no sirve, los últimos 30 días", () => {
    expect(periodoDe({ periodo: "rango", desde: "2026-10-10", hasta: "2026-10-19" }, hoy)).toMatchObject({ inicio: "2026-10-10", fin: "2026-10-19", antes: { inicio: "2026-09-30", fin: "2026-10-09" }, titulo: "Del 10 al 19 de octubre" });
    expect(periodoDe({ periodo: "rango", desde: "2026-11-20", hasta: "2026-11-01" }, hoy)).toMatchObject({ inicio: "2026-10-19", fin: hoy });
    expect(periodoDe({ periodo: "raro" }, hoy).clave).toBe("mes");
  });
  test("qué rangos sirven", () => {
    expect(rangoValido("2026-01-01", "2026-11-17", hoy)).toBe(true);
    for (const [d, h] of [["2026-11-18", "2026-11-18"], ["2026-11-10", "2026-11-01"], ["2024-01-01", "2026-11-17"], ["1999-12-31", "2000-01-02"], ["2026-02-30", "2026-03-01"], [1, 2]]) expect(rangoValido(d, h, hoy)).toBe(false);
  });
  test("cómo se escribe un rango", () => {
    expect(textoRango("2026-11-17", "2026-11-17")).toBe("17 de noviembre");
    expect(textoRango("2026-10-28", "2026-11-03")).toBe("Del 28 de octubre al 3 de noviembre");
    expect(textoRango("2025-12-20", "2026-01-05")).toBe("Del 20 de diciembre de 2025 al 5 de enero de 2026");
  });
});

describe("el acumulado de los ingresos", () => {
  test("suma día a día desde el inicio, y los días sin pagos repiten la suma", () => {
    const porDia = [{ fecha: "2026-10-31", total: 500 }, { fecha: "2026-11-01", total: 100 }, { fecha: "2026-11-03", total: 250 }];
    expect(acumuladoDesde(porDia, "2026-11-01", 4)).toEqual([100, 100, 350, 350]);
    expect(acumuladoDesde(porDia, "2026-10-31", 2)).toEqual([500, 600]);
    expect(acumuladoDesde([], "2026-11-01", 0)).toEqual([]);
  });
  test("este mes y esta semana, contra el anterior entero; lo demás, contra el del mismo largo", () => {
    const hoy = "2026-11-17";
    expect(comparacionDelAcumulado(periodoDe({}, hoy))).toEqual({ inicio: "2026-10-01", fin: "2026-10-31" });
    expect(comparacionDelAcumulado(periodoDe({ periodo: "semana" }, hoy))).toEqual({ inicio: "2026-11-09", fin: "2026-11-15" });
    expect(comparacionDelAcumulado(periodoDe({ periodo: "rango", desde: "2026-10-10", hasta: "2026-10-19" }, hoy))).toEqual({ inicio: "2026-09-30", fin: "2026-10-09" });
  });
});

describe("los tramos de las tendencias", () => {
  test("hasta un mes, por día (una semana, con el día de la semana)", () => {
    const semana = tramosDe("2026-11-16", "2026-11-17");
    expect(semana.unidad).toBe("dia");
    expect(semana.tramos).toEqual([
      { desde: "2026-11-16", hasta: "2026-11-16", corto: "lun 16", nombre: "16 de noviembre" },
      { desde: "2026-11-17", hasta: "2026-11-17", corto: "mar 17", nombre: "17 de noviembre" },
    ]);
    const mes = tramosDe("2026-10-01", "2026-10-31");
    expect(mes.tramos).toHaveLength(31);
    expect(mes.tramos[9].corto).toBe("10");
  });
  test("de 32 a 90 días, por semana de lunes a domingo, recortada a las fechas", () => {
    const { unidad, tramos } = tramosDe("2026-08-01", "2026-10-29");
    expect(unidad).toBe("semana");
    expect(tramos[0]).toEqual({ desde: "2026-08-01", hasta: "2026-08-02", corto: "1 ago", nombre: "Del 1 al 2 de agosto" });
    expect(tramos[1]).toMatchObject({ desde: "2026-08-03", hasta: "2026-08-09" });
    expect(tramos.at(-1)).toMatchObject({ desde: "2026-10-26", hasta: "2026-10-29" });
    // 91 días ya van por mes
    expect(tramosDe("2026-08-01", "2026-10-30").unidad).toBe("mes");
  });
  test("hoy, por hora", () => {
    expect(tramosPorHora("2026-11-17", 9, 11)).toEqual([
      { desde: "2026-11-17", hasta: "2026-11-17", corto: "9h", nombre: "De 9:00 a 10:00" },
      { desde: "2026-11-17", hasta: "2026-11-17", corto: "10h", nombre: "De 10:00 a 11:00" },
      { desde: "2026-11-17", hasta: "2026-11-17", corto: "11h", nombre: "De 11:00 a 12:00" },
    ]);
  });
  test("más, por mes, y el mes recortado lo dice", () => {
    const { unidad, tramos } = tramosDe("2026-06-01", "2026-11-17");
    expect(unidad).toBe("mes");
    expect(tramos.map((t) => t.corto)).toEqual(["Jun", "Jul", "Ago", "Sep", "Oct", "Nov"]);
    expect(tramos[0].nombre).toBe("Junio de 2026");
    expect(tramos.at(-1)).toEqual({ desde: "2026-11-01", hasta: "2026-11-17", corto: "Nov", nombre: "Del 1 al 17 de noviembre" });
  });
  test("se suma lo de cada tramo", () => {
    const tramos = [{ desde: "2026-11-01", hasta: "2026-11-02" }, { desde: "2026-11-03", hasta: "2026-11-09" }];
    expect(sumarPorTramo([{ fecha: "2026-11-02", total: 100 }, { fecha: "2026-11-03", total: 50 }, { fecha: "2026-11-09", total: 5 }, { fecha: "2026-11-10", total: 9 }], tramos)).toEqual([100, 55]);
  });
  test("6 meses: del día 1 de hace 5 meses a hoy, contra el mismo largo antes", () => {
    expect(periodoDe({ periodo: "6-meses" }, "2026-11-17")).toMatchObject({ inicio: "2026-06-01", fin: "2026-11-17", antes: { inicio: "2025-12-13", fin: "2026-05-31" }, vs: "vs. 6 meses anteriores", titulo: "Junio a noviembre de 2026", comparacion: "comparado con los 6 meses anteriores" });
    expect(periodoDe({ periodo: "6-meses" }, "2027-02-10").titulo).toBe("Septiembre de 2026 a febrero de 2027");
  });
});

describe("las etiquetas del eje de montos", () => {
  test("en miles, con coma, y con signo si es pérdida", () => {
    expect(textoEje(0)).toBe("0");
    expect(textoEje(800)).toBe("800");
    expect(textoEje(12500)).toBe("12,5 mil");
    expect(textoEje(-5000)).toBe("−5 mil");
  });
});

describe("el período en la dirección", () => {
  test("este mes no lleva nada; un rango lleva sus fechas; lo demás, su clave", () => {
    const hoy = "2026-11-17";
    expect(parametrosDelPeriodo(periodoDe({}, hoy))).toEqual([]);
    expect(parametrosDelPeriodo(periodoDe({ periodo: "mes-pasado" }, hoy))).toEqual([["periodo", "mes-pasado"]]);
    expect(parametrosDelPeriodo(periodoDe({ periodo: "rango", desde: "2026-08-01", hasta: "2026-10-31" }, hoy))).toEqual([
      ["periodo", "rango"],
      ["desde", "2026-08-01"],
      ["hasta", "2026-10-31"],
    ]);
  });
});
