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
    LEFT JOIN LATERAL (
      SELECT foto.url
      FROM fotografias foto
      WHERE foto.motocicleta_id = m.id
        AND foto.tipo = 'venta'
        AND foto.visible_catalogo = TRUE
      ORDER BY foto.orden, foto.created_at, foto.id
      LIMIT 1
    ) f ON TRUE
  )
WHERE
  (
    (m.visible_catalogo = TRUE)
    AND (
      (m.estado) :: text = ANY (
        (
          ARRAY ['disponible'::character varying, 'en_reparacion'::character varying, 'ingresada'::character varying]
        ) :: text []
      )
    )
  );
