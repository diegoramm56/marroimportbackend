WITH mano_obra AS (
  SELECT
    reparaciones.motocicleta_id,
    sum(reparaciones.costo_mano_obra) AS total
  FROM
    reparaciones
  GROUP BY
    reparaciones.motocicleta_id
),
materiales AS (
  SELECT
    r.motocicleta_id,
    sum(
      CASE
        WHEN ((p.tipo) :: text = 'accesorio' :: text) THEN d.subtotal
        ELSE (0) :: numeric
      END
    ) AS accesorios,
    sum(
      CASE
        WHEN ((p.tipo) :: text <> 'accesorio' :: text) THEN d.subtotal
        ELSE (0) :: numeric
      END
    ) AS repuestos
  FROM
    (
      (
        detalle_reparacion d
        JOIN reparaciones r ON ((r.id = d.reparacion_id))
      )
      JOIN repuestos p ON ((p.id = d.repuesto_id))
    )
  GROUP BY
    r.motocicleta_id
)
SELECT
  m.id AS motocicleta_id,
  m.vin,
  m.estado,
  m.costo_compra,
  COALESCE(mo.total, (0) :: numeric) AS costo_mano_obra,
  COALESCE(mt.repuestos, (0) :: numeric) AS costo_repuestos,
  COALESCE(mt.accesorios, (0) :: numeric) AS costo_accesorios,
  (
    (
      COALESCE(mo.total, (0) :: numeric) + COALESCE(mt.repuestos, (0) :: numeric)
    ) + COALESCE(mt.accesorios, (0) :: numeric)
  ) AS costo_reparaciones,
  (
    (
      (
        m.costo_compra + COALESCE(mo.total, (0) :: numeric)
      ) + COALESCE(mt.repuestos, (0) :: numeric)
    ) + COALESCE(mt.accesorios, (0) :: numeric)
  ) AS inversion_total
FROM
  (
    (
      motocicletas m
      LEFT JOIN mano_obra mo ON ((mo.motocicleta_id = m.id))
    )
    LEFT JOIN materiales mt ON ((mt.motocicleta_id = m.id))
  );