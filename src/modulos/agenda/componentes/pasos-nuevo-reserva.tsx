import type { Route } from "next";
import { Buscador } from "@/componentes/panel/buscador";
import { ListaConNuevo, NUEVO } from "@/componentes/panel/lista-con-nuevo";
import { SeccionFormulario } from "@/componentes/panel/seccion-formulario";
import type { EstadoCliente } from "@/modulos/clientes/acciones";
import { CamposCliente, CamposVehiculo } from "@/modulos/clientes/componentes/campos";
import { PREFIJO_VEHICULO } from "@/modulos/clientes/valores";
import { PASO_CLIENTE, PASO_VEHICULO } from "../pasos-reserva";
import type { Nuevo } from "./tipos-reserva";

// Los pasos del cliente y el vehículo nuevos de Nueva reserva (20/11, como en Nueva cotización, pedido 40): se registran
// recién con "Reservar", junto con la reserva. Con un cliente sin elegir, la lista de clientes con "Cliente nuevo"; con un
// cliente registrado, sus vehículos con "Otro vehículo" (24/11). Los dos se llenan ahí mismo.

export function PasosNuevoReserva({
  nuevo,
  paso,
  directa,
  vista,
  quien,
  alElegirQuien,
  cual,
  alElegirCual,
  usarExistente,
  alCambiarTamano,
}: {
  nuevo: Nuevo;
  paso: number;
  directa: boolean;
  /** El estado de la acción con los errores que se ven. */
  vista: EstadoCliente;
  /** El cliente marcado en la lista (uno registrado o NUEVO). */
  quien: string | null;
  alElegirQuien: (clave: string) => void;
  /** El vehículo marcado en la lista (uno registrado o NUEVO). */
  cual: string | null;
  alElegirCual: (clave: string) => void;
  usarExistente?: (x: { id: number; nombre: string }) => { href: Route; texto: string };
  alCambiarTamano: (tamano: string) => void;
}) {
  const conListaClientes = !!nuevo.clientes;
  // Completo, como en Nueva cotización: placa y tamaño, y marca, modelo, año y color a la vista
  const camposVehiculo = (
    <CamposVehiculo
      estado={vista}
      iniciales={nuevo.iniciales}
      prefijo={PREFIJO_VEHICULO}
      tamanos={nuevo.tamanos}
      catalogo={nuevo.catalogo}
      enlaceExistente={usarExistente}
      alCambiarTamano={alCambiarTamano}
    />
  );
  return (
    <>
      {nuevo.clienteNuevo && (
        <div data-paso={PASO_CLIENTE} hidden={paso !== PASO_CLIENTE}>
          {/* La lista de clientes con "Cliente nuevo" que se llena ahí mismo (24/11), como en Nueva cotización */}
          <ListaConNuevo
            id="cliente"
            titulo="Cliente"
            encima={
              conListaClientes && (
                <div className="px-4 pt-4 sm:px-5">
                  <Buscador />
                </div>
              )
            }
            debajo={nuevo.clientes?.nota && <p className="border-t border-border px-4 py-3 text-sm text-tinta-suave">{nuevo.clientes.nota}</p>}
            etiqueta="Elegir cliente"
            opciones={(nuevo.clientes?.opciones ?? []).map((c) => ({ clave: String(c.id), titulo: c.titulo, detalle: c.detalle }))}
            nuevo={{ titulo: "Cliente nuevo", detalle: "Registrar a alguien que todavía no está" }}
            elegida={conListaClientes ? quien : NUEVO}
            alElegir={alElegirQuien}
          >
            <CamposCliente estado={vista} iniciales={nuevo.iniciales} plegar enlaceExistente={usarExistente} />
          </ListaConNuevo>
        </div>
      )}
      <div data-paso={PASO_VEHICULO} hidden={paso !== PASO_VEHICULO}>
        {nuevo.vehiculos ? (
          // Sus vehículos con "Otro vehículo" que se llena ahí mismo (24/11), como en Nueva cotización
          <ListaConNuevo
            id="vehiculo"
            titulo="Vehículo"
            etiqueta="Elegir vehículo"
            opciones={nuevo.vehiculos.map((v) => ({ clave: String(v.id), titulo: v.placa, esPlaca: true, detalle: v.detalle, miniatura: v.miniatura }))}
            nuevo={{ titulo: "Otro vehículo", detalle: "Registrar uno nuevo" }}
            elegida={cual}
            alElegir={alElegirCual}
          >
            {camposVehiculo}
          </ListaConNuevo>
        ) : (
          <SeccionFormulario titulo={nuevo.clienteNuevo || !directa ? "Vehículo" : "Otro vehículo"} claseContenido="gap-4">
            {nuevo.ayuda}
            {camposVehiculo}
          </SeccionFormulario>
        )}
      </div>
    </>
  );
}
