WITH movimientos AS (
  SELECT
    (
      date_trunc(
        'month' :: text,
        (vw_movimientos_financieros.fecha) :: timestamp WITH time zone
      )
    ) :: date AS periodo,
    sum(
      CASE
        WHEN (vw_movimientos_financieros.tipo = 'egreso' :: text) THEN vw_movimientos_financieros.monto
        ELSE (0) :: numeric
      END
    ) AS inversion,
    sum(
      CASE
        WHEN (
          vw_movimientos_financieros.tipo = 'ingreso' :: text
        ) THEN vw_movimientos_financieros.monto
        ELSE (0) :: numeric
      END
    ) AS ingresos
  FROM
    vw_movimientos_financieros
  GROUP BY
    (
      (
        date_trunc(
          'month' :: text,
          (vw_movimientos_financieros.fecha) :: timestamp WITH time zone
        )
      ) :: date
    )
),
rentabilidad AS (
  SELECT
    (
      date_trunc(
        'month' :: text,
        (ventas.fecha_venta) :: timestamp WITH time zone
      )
    ) :: date AS periodo,
    count(*) AS motos_vendidas,
    sum(ventas.inversion_total) AS costo_motos_vendidas,
    sum(ventas.ganancia) AS ganancia_realizada
  FROM
    ventas
  WHERE
    ((ventas.estado) :: text = 'completada' :: text)
  GROUP BY
    (
      (
        date_trunc(
          'month' :: text,
          (ventas.fecha_venta) :: timestamp WITH time zone
        )
      ) :: date
    )
)
SELECT
  COALESCE(m.periodo, r.periodo) AS periodo,
  (
    EXTRACT(
      year
      FROM
        COALESCE(m.periodo, r.periodo)
    )
  ) :: integer AS anio,
  (
    EXTRACT(
      MONTH
      FROM
        COALESCE(m.periodo, r.periodo)
    )
  ) :: integer AS mes,
  COALESCE(m.inversion, (0) :: numeric) AS inversion,
  COALESCE(m.ingresos, (0) :: numeric) AS ingresos,
  (
    COALESCE(m.ingresos, (0) :: numeric) - COALESCE(m.inversion, (0) :: numeric)
  ) AS flujo_estimado,
  COALESCE(r.motos_vendidas, (0) :: bigint) AS motos_vendidas,
  COALESCE(r.costo_motos_vendidas, (0) :: numeric) AS costo_motos_vendidas,
  COALESCE(r.ganancia_realizada, (0) :: numeric) AS ganancia_realizada
FROM
  (
    movimientos m FULL
    JOIN rentabilidad r ON ((r.periodo = m.periodo))
  );