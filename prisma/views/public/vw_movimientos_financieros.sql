SELECT
  motocicletas.id AS motocicleta_id,
  motocicletas.fecha_compra AS fecha,
  'compra_motocicleta' :: text AS concepto,
  'egreso' :: text AS tipo,
  motocicletas.costo_compra AS monto
FROM
  motocicletas
UNION
ALL
SELECT
  reparaciones.motocicleta_id,
  reparaciones.fecha_pago_mano_obra AS fecha,
  'mano_obra' :: text AS concepto,
  'egreso' :: text AS tipo,
  reparaciones.costo_mano_obra AS monto
FROM
  reparaciones
WHERE
  (
    (reparaciones.costo_mano_obra > (0) :: numeric)
    AND (reparaciones.fecha_pago_mano_obra IS NOT NULL)
  )
UNION
ALL
SELECT
  r.motocicleta_id,
  d.fecha_compra AS fecha,
  'repuesto_accesorio' :: text AS concepto,
  'egreso' :: text AS tipo,
  d.subtotal AS monto
FROM
  (
    detalle_reparacion d
    JOIN reparaciones r ON ((r.id = d.reparacion_id))
  )
UNION
ALL
SELECT
  ventas.motocicleta_id,
  ventas.fecha_venta AS fecha,
  'venta_motocicleta' :: text AS concepto,
  'ingreso' :: text AS tipo,
  ventas.precio_venta AS monto
FROM
  ventas
WHERE
  ((ventas.estado) :: text = 'completada' :: text);