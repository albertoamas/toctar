import { cn } from "cn";
import { Input } from "@/componentes/ui/input";
import { ANCHO_DATO } from "@/componentes/panel/anchos";

// Monto en bolivianos: el número y "Bs" después, como en Configuración (pulido 6.3). Acepta coma o punto decimal;
// lo valida el servidor (src/modulos/catalogo/reglas.ts, leerMonto). Lo usan el catálogo y, después, las cotizaciones.
// `completo`: del ancho de los campos de al lado (los de un servicio, 18/12), en lugar del ancho corto de un monto.
export function CampoMonto({ completo = false, ...props }: React.ComponentProps<typeof Input> & { completo?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2", completo && "w-full")}>
      {/* "0,00" como ejemplo del formato, nunca como valor (C7, 18/11) */}
      <Input inputMode="decimal" autoComplete="off" placeholder="0,00" {...props} className={completo ? "min-w-0 flex-1" : ANCHO_DATO.monto} />
      <span className="text-tinta-suave">Bs</span>
    </div>
  );
}
