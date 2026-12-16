SELECT
  count(*) AS total_motocicletas,
  count(*) FILTER (
    WHERE
      ((m.estado) :: text = 'por_ingresar' :: text)
  ) AS por_ingresar,
  count(*) FILTER (
    WHERE
      ((m.estado) :: text = 'ingresada' :: text)
  ) AS ingresadas,
  count(*) FILTER (
    WHERE
      ((m.estado) :: text = 'en_reparacion' :: text)
  ) AS en_reparacion,
  count(*) FILTER (
    WHERE
      ((m.estado) :: text = 'disponible' :: text)
  ) AS disponibles,
  count(*) FILTER (
    WHERE
      ((m.estado) :: text = 'reservada' :: text)
  ) AS reservadas,
  count(*) FILTER (
    WHERE
      ((m.estado) :: text = 'vendida' :: text)
  ) AS vendidas,
  COALESCE(
    sum(c.inversion_total) FILTER (
      WHERE
        ((m.estado) :: text <> 'vendida' :: text)
    ),
    (0) :: numeric
  ) AS inversion_inventario,
  (
    SELECT
      COALESCE(sum(ventas.precio_venta), (0) :: numeric) AS "coalesce"
    FROM
      ventas
    WHERE
      ((ventas.estado) :: text = 'completada' :: text)
  ) AS total_ventas,
  (
    SELECT
      COALESCE(sum(ventas.ganancia), (0) :: numeric) AS "coalesce"
    FROM
      ventas
    WHERE
      ((ventas.estado) :: text = 'completada' :: text)
  ) AS ganancia_acumulada
FROM
  (
    motocicletas m
    JOIN vw_costos_motocicletas c ON ((c.motocicleta_id = m.id))
  );