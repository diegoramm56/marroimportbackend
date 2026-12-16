SELECT
  v.id AS venta_id,
  m.id AS motocicleta_id,
  m.vin,
  ma.nombre AS marca,
  mo.nombre AS modelo,
  l.nombre AS linea,
  m.anio,
  v.fecha_venta,
  v.costo_compra,
  v.costo_reparaciones,
  v.inversion_total,
  v.precio_venta,
  v.ganancia,
  round(
    (
      (v.ganancia * (100) :: numeric) / NULLIF(v.inversion_total, (0) :: numeric)
    ),
    2
  ) AS roi_porcentaje,
  round(
    (
      (v.ganancia * (100) :: numeric) / NULLIF(v.precio_venta, (0) :: numeric)
    ),
    2
  ) AS margen_porcentaje
FROM
  (
    (
      (
        (
          ventas v
          JOIN motocicletas m ON ((m.id = v.motocicleta_id))
        )
        JOIN lineas l ON ((l.id = m.linea_id))
      )
      JOIN modelos mo ON ((mo.id = l.modelo_id))
    )
    JOIN marcas ma ON ((ma.id = mo.marca_id))
  )
WHERE
  ((v.estado) :: text = 'completada' :: text);