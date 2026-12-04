# P64 Galería: cambiar las fotos de un trabajo y el antes y después en Portada — especificación

- **Fase y semana:** después de la Entrega 2 · 03/12/2026
- **Estado:** cerrada
- **Historias:** HU-09 (galería del panel), HU-10 (portada)
- **Base:** RF-12, pedido de la demo del 24/10 (el comparador de la portada), pulido 13.17

## 1. Objetivo
El dueño cambia la foto de antes o de después de un trabajo ya subido sin borrarlo, puede dejar la portada sin ninguna
foto de la galería y elige ese antes y después desde la pantalla de Portada, donde se ve.

## 2. Alcance
- **Incluye:**
  - Cambiar las fotos en «Editar trabajo». También quitarle el antes, para que quede la foto del resultado sola.
  - La opción «Ninguna foto» para la portada.
  - Mover la elección de la Galería a Portada.
- **No incluye:** el comparador del sitio, que se ve igual que antes.

## 3. Reglas que se cumplen
- **Todo trabajo tiene foto del resultado (RF-12).** El después se cambia, pero no se quita: en «Editar», esa foto no
  lleva X. En la base ya era obligatoria (`foto_despues_id not null`).
- **El comparador necesita antes y después.** Si se le quita el antes al trabajo elegido para la portada, deja de estar
  elegido en la misma escritura (`galeria_item_portada_con_antes`). Antes de guardar se avisa: «Este trabajo está en la
  portada: sin la foto de antes, sale de ella».
- **Una foto reemplazada no queda suelta.** Se borra del almacenamiento después de guardar, como al eliminar un
  trabajo. Si falla el guardado, se borran las nuevas ya subidas (auditoría QA-06).
- **«Ninguna foto» gana a la regla de siempre (2B.1).** Sin ella, va el trabajo elegido o, si no hay, el primero con
  antes. Con ella, ninguno. Se deshace al elegir un trabajo.

## 4. Datos
- **`contenido_pagina.sin_trabajo_en_portada`:** boolean, no nulo, `false` por defecto. Solo cuenta la fila de la
  portada (`inicio`), igual que la foto y el video. Migración `0063_portada_sin_trabajo`.
- **Sin datos iniciales.** Con `false`, la portada sigue como estaba.

## 5. Pantallas y rutas
- **`/panel/sitio/textos?pagina=inicio` (Portada):**
  - Debajo de «Textos, foto y video», una tarjeta nueva, **«Antes y después»**. Muestra la miniatura del par y su
    nombre, o «Ninguna foto», y tiene el botón «Cambiar».
  - «Cambiar» abre un modal con «Ninguna foto» primero y después los trabajos que pueden ir. El de ahora va marcado
    con «En la portada».
  - Si no hay ningún trabajo con antes, la tarjeta enlaza a la Galería.
- **`/panel/sitio/galeria`:**
  - Ya no tiene la sección «En la portada». La tarjeta del trabajo que va en la portada mantiene su insignia.
  - En «Editar trabajo» se ven las dos fotos, con «Tomar otra» y «Elegir otra». El antes lleva además la X.
  - Muestra los mismos avisos de forma que al subir.

## 6. Acciones del servidor
- **`guardarGaleriaItem`:** recibe además los archivos `antes` y `despues` (opcionales) y `quitarAntes`.
  - Primero sube las fotos nuevas y después actualiza la fila. Al final borra las fotos reemplazadas.
  - Si la foto no se puede guardar, responde «No se pudo guardar la foto…» (`ERROR_FOTO`), junto al lado que falló.
- **`quitarTrabajoDePortada` (nueva):** desmarca el trabajo elegido y marca la portada sin trabajo, en una transacción.
  - Responde «Listo: la portada va sin foto de la galería.».
- **`elegirParaPortada`:** además desmarca «Ninguna foto», en la misma transacción.
- **Permisos y caché:** las tres piden el módulo «sitio» y renuevan el sitio (`galeriaCambiada`), que ahora también
  renueva la pantalla de Portada.

## 7. Componentes y diseño
- **`PortadaElegida`** (`galeria-portada.tsx`) pasa a Portada y calcula sola los nombres de los trabajos.
- **`EditarItem`** usa `ElegirFoto` (con la X del pulido 13.87), `AvisoFoto` y `avisosDeGaleria`, como al subir.

## 8. Textos de la interfaz
- **Tarjeta de Portada:**
  - Título «Antes y después».
  - Sin foto: «Ninguna foto: la portada va con el título y la frase solos.».
  - Sin trabajos con antes: «Hace falta un trabajo con foto de antes en la Galería.».
- **Modal:**
  - Título «Antes y después en la portada».
  - «Ninguna foto» / «El título y la frase solos, sobre la foto del taller.».
- **Portada del panel:** «El título, la frase, la foto del taller y el antes y después.».
- **Galería en el panel:** «Las fotos de antes y después de los trabajos.».

## 9. Pruebas
- **Unitaria (`sitio-galeria`):** con «Ninguna foto» no hay comparador, aunque haya un trabajo elegido.
- **hu-09:**
  - Se le agrega el antes a un trabajo y se cambia el después; la foto vieja se borra.
  - El trabajo conserva su orden.
  - El después no tiene X; la X quita el antes.
- **hu-10:**
  - La elección se hace en Portada.
  - Con «Ninguna foto», la portada del sitio no tiene comparador y la Galería no muestra la insignia.
  - Elegir un trabajo lo vuelve a poner.

## 10. Orden de trabajo
Una rama, `p64-galeria-portada`, y un PR a `develop`.

## 11. Criterio de salida
Las pruebas pasan en celular y computadora. Las capturas de Portada, del modal y de «Editar trabajo» van en el PR.

## 12. Decisiones abiertas
Ninguna.
