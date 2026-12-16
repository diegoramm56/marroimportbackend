SELECT
  anio,
  sum(inversion) AS inversion,
  sum(ingresos) AS ingresos,
  sum(flujo_estimado) AS flujo_estimado,
  sum(motos_vendidas) AS motos_vendidas,
  sum(costo_motos_vendidas) AS costo_motos_vendidas,
  sum(ganancia_realizada) AS ganancia_realizada
FROM
  vw_resumen_mensual
GROUP BY
  anio;