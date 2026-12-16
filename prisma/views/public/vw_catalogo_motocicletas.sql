SELECT
  m.id,
  ma.nombre AS marca,
  mo.nombre AS modelo,
  l.nombre AS linea,
  l.cilindrada,
  m.anio,
  m.color,
  m.kilometraje,
  m.estado,
  m.precio_publicado,
  m.descripcion_comercial,
  m.fecha_estimada_ingreso,
  f.url AS fotografia_principal
FROM
  (
    (
      (
        (
          motocicletas m
          JOIN lineas l ON ((l.id = m.linea_id))
        )
        JOIN modelos mo ON ((mo.id = l.modelo_id))
      )
      JOIN marcas ma ON ((ma.id = mo.marca_id))
    )
    LEFT JOIN fotografias f ON (
      (
        (f.motocicleta_id = m.id)
        AND (f.es_principal = TRUE)
        AND (f.visible_catalogo = TRUE)
      )
    )
  )
WHERE
  (
    (m.visible_catalogo = TRUE)
    AND (
      (m.estado) :: text = ANY (
        (
          ARRAY ['disponible'::character varying, 'en_reparacion'::character varying, 'por_ingresar'::character varying]
        ) :: text []
      )
    )
  );