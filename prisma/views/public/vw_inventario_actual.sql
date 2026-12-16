SELECT
  m.id,
  m.vin,
  ma.nombre AS marca,
  mo.nombre AS modelo,
  l.nombre AS linea,
  l.cilindrada,
  m.anio,
  m.color,
  m.kilometraje,
  m.estado,
  m.fecha_compra,
  m.fecha_estimada_ingreso,
  m.fecha_ingreso_pais,
  m.precio_publicado,
  c.costo_compra,
  c.costo_mano_obra,
  c.costo_repuestos,
  c.costo_accesorios,
  c.inversion_total,
  f.url AS fotografia_principal
FROM
  (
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
      JOIN vw_costos_motocicletas c ON ((c.motocicleta_id = m.id))
    )
    LEFT JOIN fotografias f ON (
      (
        (f.motocicleta_id = m.id)
        AND (f.es_principal = TRUE)
      )
    )
  )
WHERE
  ((m.estado) :: text <> 'vendida' :: text);