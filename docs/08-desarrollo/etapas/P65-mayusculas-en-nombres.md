# P65 Mayúsculas parejas en nombres, modelos, colores y correos — especificación

- **Fase y semana:** después de la Entrega 2 · 03/12/2026
- **Estado:** cerrada
- **Historias:** HU-21 y HU-23 (clientes), HU-25 (cotizar a un interesado), HU-30 (reservar), HU-16 (reclamos),
  HU-02 (usuarios), HU-36 y pedido 60 (firmas)
- **Base:** registro de cambios, pedido 65

## 1. Objetivo
Los datos se guardaban tal como se escribían («juan perez», «PEDRO», «rObErto») y el mismo tipo de dato se veía
distinto en listas, cotizaciones, PDF y mensajes. Ahora se guardan con mayúsculas parejas, y lo ya guardado se corrige
una vez.

## 2. Alcance
- **Incluye:**
  - Nombres de personas: el cliente, el interesado que se cotiza, quien hace un reclamo, los usuarios y quien firma.
  - Del vehículo, el modelo y el color.
  - El correo del cliente.
- **No incluye, a propósito:**
  - La razón social: se factura tal como la escribe la empresa.
  - El usuario para ingresar: ya se guarda en minúsculas.
  - La placa y la marca: ya eran parejas.
  - Los textos largos: notas, motivos, descripciones y detalles.
  - Lo que el dueño arma para el sitio.
  - Lo que ya se envió o se firmó (ver §3).

## 3. Reglas que se cumplen
- **Nombre de una persona:** cada palabra con mayúscula inicial. «de», «del», «la», «las», «los» y «y» van en
  minúscula, salvo como primera palabra. También lleva mayúscula lo que sigue a un guion, un apóstrofo o un punto.
  - «ROBERTO DE LA FUENTE» → «Roberto de la Fuente»
  - «josé pérez-lópez» → «José Pérez-López»
  - «j.c. ÑANCUPIL» → «J.C. Ñancupil»
- **Modelo:** cambia solo si está todo en minúsculas («hilux» → «Hilux»). Con alguna mayúscula se respeta: «CR-V»,
  «RAV4».
- **Color:** la primera letra en mayúscula y el resto en minúscula («GRIS PLATA» → «Gris plata»).
- **Correo:** en minúsculas. El correo de los clientes no es único, así que no puede chocar con otro. El del negocio ya
  se guardaba así.
- **Lo que nunca cambia:**
  - No se agrega ni se quita una letra o una tilde: solo cambian mayúsculas, minúsculas y los espacios de más.
  - Aplicar la regla dos veces da lo mismo.
- **Lo enviado o firmado queda igual:**
  - Una cotización enviada no cambia (RN-02): su PDF y sus datos son una copia (`datos_documento`).
  - Las firmas ya hechas quedan como se escribieron.
- **Dónde vive la regla:** en un solo archivo, `src/lib/mayusculas.ts`, aplicado en los esquemas Zod al guardar. No se
  aplica mientras se escribe.

## 4. Datos
Migración `0064_mayusculas_en_nombres` (de datos, sin cambios de tablas).
- **Qué corrige, con la misma regla en SQL:**
  - `cliente.nombre` y `cliente.correo`
  - `vehiculo.modelo` y `vehiculo.color`
  - `consulta.interesado_nombre`
  - `reclamo.nombre`
  - `usuario.nombre`
- **La regla en SQL:** `initcap` más las partículas, con funciones temporales que se borran al terminar.
- **Escribe solo las filas que cambian,** sin tocar `updated_at`.
- **Si la base no sabe poner mayúscula a una letra con tilde** (un locale sin UTF-8), no cambia nada y sigue: el
  despliegue no se frena.

**Verificación antes de unir (03/12):**
- **Las dos reglas, la de SQL y la de TypeScript,** dan lo mismo en 49 casos difíciles: tildes, ñ, guiones, apóstrofos,
  iniciales, partículas al final, espacios de más, «CR-V», «4Runner».
- **La migración entera se ensayó sobre una copia de la base local:**
  - Hay la misma cantidad de filas.
  - Ninguna letra se perdió ni se agregó: en minúsculas, cada dato es igual a antes.
  - Teléfonos, placas y `updated_at` quedaron intactos.

## 5. Pantallas y rutas
No cambia ninguna pantalla. Lo guardado se ve con la regla aplicada al volver a la ficha o a la lista.

## 6. Acciones del servidor
Sin acciones nuevas. Los esquemas aplican la regla, así que vale para todas las acciones que guardan esos datos:
- crear y editar un cliente;
- el cliente nuevo al reservar o al cotizar, y el interesado;
- el cambio de dueño;
- un reclamo, un usuario y las firmas.

## 7. Componentes y diseño
Sin cambios.

## 8. Textos de la interfaz
Sin cambios.

## 9. Pruebas
- **Unitaria `mayusculas`:**
  - cada regla, con partículas, tildes, ñ, guiones e iniciales;
  - el modelo con mayúsculas que se respetan;
  - que aplicarla dos veces da lo mismo;
  - los esquemas de cliente y vehículo, incluida la razón social sin tocar.
- **De punta a punta:** las pruebas que escribían nombres en minúscula y esperaban leerlos igual, ajustadas a la forma
  ya ordenada.

## 10. Orden de trabajo
Una rama, `p65-mayusculas-nombres`, y un PR a `develop`. Se ve en `pruebas` antes de pasar a producción.

## 11. Criterio de salida
Antes de pasar a producción, el desarrollador corre `scripts/vista-previa-mayusculas.sql` (solo cuenta, termina en ROLLBACK) y saca una copia de la base desde el servidor (respaldo de Coolify o
`pg_dump`). Puede ver de antemano cuántas filas cambiarían con una consulta que solo lee: crea las mismas funciones en
`pg_temp`, que desaparecen al cerrar la sesión, y cuenta las filas con `IS DISTINCT FROM`. Los nombres no se copian a
ningún lado.

## 12. Decisiones abiertas
Ninguna: el dueño aprobó las tres decisiones del 03/12.
- Corregir lo ya guardado.
- Las partículas en minúscula.
- Los correos en minúsculas.
