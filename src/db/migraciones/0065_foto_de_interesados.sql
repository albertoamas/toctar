-- 22/12: los vehículos que quedaron sin la foto de su cotización. Si alguien sin registrar mandaba una foto y su vehículo
-- se registraba a mano antes de reservar, la foto se quedaba en la cotización y no salía en la reserva ni en la orden.
-- Se les pone la de su cotización más reciente con foto (la primera). Solo a los que no tienen ninguna: no se cambia ni se
-- borra nada, y se puede aplicar en cualquier entorno.
UPDATE "vehiculo" v
SET "foto_archivo_id" = f."archivo_id"
FROM (
  SELECT DISTINCT ON (c."vehiculo_id") c."vehiculo_id", a."archivo_id"
  FROM "consulta" c
  JOIN "consulta_archivo" a ON a."consulta_id" = c."id"
  WHERE c."vehiculo_id" IS NOT NULL
  ORDER BY c."vehiculo_id", c."created_at" DESC, c."id" DESC, a."orden"
) f
WHERE f."vehiculo_id" = v."id" AND v."foto_archivo_id" IS NULL;
