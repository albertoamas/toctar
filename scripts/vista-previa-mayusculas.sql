-- Pedido 65: vista previa de la migración 0064 (mayúsculas en nombres). SOLO LEE: crea las mismas funciones en pg_temp
-- (desaparecen al cerrar la sesión) y cuenta cuántas filas cambiarían, sin mostrar ningún nombre ni escribir nada.
-- Uso en el servidor: docker exec -i <contenedor de la base> psql -U <usuario> -d <base> < scripts/vista-previa-mayusculas.sql
-- Todo va dentro de una transacción que termina en ROLLBACK: aunque algo fallara, no queda nada escrito.
BEGIN;
CREATE FUNCTION pg_temp.espacios(t text) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT regexp_replace(btrim(t), '\s+', ' ', 'g')
$$;
-- "ROBERTO DE LA FUENTE" → "Roberto de la Fuente": initcap y las partículas en minúscula, salvo como primera palabra
CREATE FUNCTION pg_temp.nombre_propio(t text) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    initcap(pg_temp.espacios(t)),
    '(?<= )De(?= |$)', 'de', 'g'), '(?<= )Del(?= |$)', 'del', 'g'), '(?<= )La(?= |$)', 'la', 'g'),
    '(?<= )Las(?= |$)', 'las', 'g'), '(?<= )Los(?= |$)', 'los', 'g'), '(?<= )Y(?= |$)', 'y', 'g')
$$;
-- "hilux" → "Hilux"; con alguna mayúscula se respeta ("CR-V", "RAV4")
CREATE FUNCTION pg_temp.modelo(t text) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE WHEN pg_temp.espacios(t) = lower(pg_temp.espacios(t)) THEN initcap(pg_temp.espacios(t)) ELSE pg_temp.espacios(t) END
$$;
-- "GRIS PLATA" → "Gris plata"
CREATE FUNCTION pg_temp.color(t text) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT upper(left(lower(pg_temp.espacios(t)), 1)) || substr(lower(pg_temp.espacios(t)), 2)
$$;
SELECT 'La base maneja tildes: ' || (upper('áéíóúñ') = 'ÁÉÍÓÚÑ' AND initcap('ángel muñoz') = 'Ángel Muñoz') AS revision
UNION ALL SELECT 'Clientes (nombre) que cambian: ' || count(*) FILTER (WHERE nombre IS DISTINCT FROM pg_temp.nombre_propio(nombre)) || ' de ' || count(*) FROM cliente
UNION ALL SELECT 'Clientes (correo) que cambian: ' || count(*) FILTER (WHERE correo IS DISTINCT FROM lower(btrim(correo))) || ' de ' || count(*) FROM cliente
UNION ALL SELECT 'Vehículos (modelo) que cambian: ' || count(*) FILTER (WHERE modelo IS DISTINCT FROM pg_temp.modelo(modelo)) || ' de ' || count(*) FROM vehiculo
UNION ALL SELECT 'Vehículos (color) que cambian: ' || count(*) FILTER (WHERE color IS DISTINCT FROM pg_temp.color(color)) || ' de ' || count(*) FROM vehiculo
UNION ALL SELECT 'Interesados que cambian: ' || count(*) FILTER (WHERE interesado_nombre IS DISTINCT FROM pg_temp.nombre_propio(interesado_nombre)) || ' de ' || count(interesado_nombre) FROM consulta
UNION ALL SELECT 'Reclamos que cambian: ' || count(*) FILTER (WHERE nombre IS DISTINCT FROM pg_temp.nombre_propio(nombre)) || ' de ' || count(*) FROM reclamo
UNION ALL SELECT 'Usuarios que cambian: ' || count(*) FILTER (WHERE nombre IS DISTINCT FROM pg_temp.nombre_propio(nombre)) || ' de ' || count(*) FROM usuario
UNION ALL SELECT 'Datos con letras perdidas o agregadas (debe ser 0): ' || (
  (SELECT count(*) FROM cliente WHERE lower(pg_temp.nombre_propio(nombre)) <> lower(pg_temp.espacios(nombre)))
  + (SELECT count(*) FROM vehiculo WHERE lower(pg_temp.modelo(modelo)) <> lower(pg_temp.espacios(modelo)) OR lower(pg_temp.color(color)) <> lower(pg_temp.espacios(color)))
  + (SELECT count(*) FROM consulta WHERE lower(pg_temp.nombre_propio(interesado_nombre)) <> lower(pg_temp.espacios(interesado_nombre)))
  + (SELECT count(*) FROM reclamo WHERE lower(pg_temp.nombre_propio(nombre)) <> lower(pg_temp.espacios(nombre)))
  + (SELECT count(*) FROM usuario WHERE lower(pg_temp.nombre_propio(nombre)) <> lower(pg_temp.espacios(nombre))));
ROLLBACK;
