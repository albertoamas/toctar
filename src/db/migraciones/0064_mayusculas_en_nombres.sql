-- Pedido 65: mayúsculas parejas en lo ya guardado, con la misma regla que se aplica al guardar (src/lib/mayusculas.ts).
-- Solo cambian mayúsculas y minúsculas y los espacios de más: ninguna fila se borra, ninguna letra ni tilde se agrega o
-- se quita, y se escriben solo las filas que cambian (sin tocar updated_at). Lo que ya se envió o se firmó no se toca:
-- las cotizaciones guardan su propia copia (datos_documento, RN-02) y las firmas quedan como se escribieron.
-- Si la base no sabe pasar a mayúscula una letra con tilde (un locale sin UTF-8), no cambia nada: se avisa y sigue.

CREATE FUNCTION pg_temp.espacios(t text) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT regexp_replace(btrim(t), '\s+', ' ', 'g')
$$;
--> statement-breakpoint
-- "ROBERTO DE LA FUENTE" → "Roberto de la Fuente": initcap y las partículas en minúscula, salvo como primera palabra
CREATE FUNCTION pg_temp.nombre_propio(t text) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    initcap(pg_temp.espacios(t)),
    '(?<= )De(?= |$)', 'de', 'g'), '(?<= )Del(?= |$)', 'del', 'g'), '(?<= )La(?= |$)', 'la', 'g'),
    '(?<= )Las(?= |$)', 'las', 'g'), '(?<= )Los(?= |$)', 'los', 'g'), '(?<= )Y(?= |$)', 'y', 'g')
$$;
--> statement-breakpoint
-- "hilux" → "Hilux"; con alguna mayúscula se respeta ("CR-V", "RAV4")
CREATE FUNCTION pg_temp.modelo(t text) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE WHEN pg_temp.espacios(t) = lower(pg_temp.espacios(t)) THEN initcap(pg_temp.espacios(t)) ELSE pg_temp.espacios(t) END
$$;
--> statement-breakpoint
-- "GRIS PLATA" → "Gris plata"
CREATE FUNCTION pg_temp.color(t text) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT upper(left(lower(pg_temp.espacios(t)), 1)) || substr(lower(pg_temp.espacios(t)), 2)
$$;
--> statement-breakpoint
DO $$
BEGIN
  IF upper('áéíóúñ') <> 'ÁÉÍÓÚÑ' OR initcap('ángel muñoz') <> 'Ángel Muñoz' THEN
    RAISE NOTICE 'Pedido 65: la base no maneja mayúsculas con tilde; los nombres guardados quedan como estaban.';
    RETURN;
  END IF;
  UPDATE cliente SET nombre = pg_temp.nombre_propio(nombre) WHERE nombre IS DISTINCT FROM pg_temp.nombre_propio(nombre);
  UPDATE cliente SET correo = lower(btrim(correo)) WHERE correo IS DISTINCT FROM lower(btrim(correo));
  UPDATE vehiculo SET modelo = pg_temp.modelo(modelo) WHERE modelo IS DISTINCT FROM pg_temp.modelo(modelo);
  UPDATE vehiculo SET color = pg_temp.color(color) WHERE color IS DISTINCT FROM pg_temp.color(color);
  UPDATE consulta SET interesado_nombre = pg_temp.nombre_propio(interesado_nombre)
    WHERE interesado_nombre IS DISTINCT FROM pg_temp.nombre_propio(interesado_nombre);
  UPDATE reclamo SET nombre = pg_temp.nombre_propio(nombre) WHERE nombre IS DISTINCT FROM pg_temp.nombre_propio(nombre);
  UPDATE usuario SET nombre = pg_temp.nombre_propio(nombre) WHERE nombre IS DISTINCT FROM pg_temp.nombre_propio(nombre);
END $$;
--> statement-breakpoint
DROP FUNCTION pg_temp.color(text);
--> statement-breakpoint
DROP FUNCTION pg_temp.modelo(text);
--> statement-breakpoint
DROP FUNCTION pg_temp.nombre_propio(text);
--> statement-breakpoint
DROP FUNCTION pg_temp.espacios(text);
