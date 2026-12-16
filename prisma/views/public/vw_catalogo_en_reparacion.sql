SELECT
  id,
  marca,
  modelo,
  linea,
  cilindrada,
  anio,
  color,
  kilometraje,
  estado,
  precio_publicado,
  descripcion_comercial,
  fecha_estimada_ingreso,
  fotografia_principal
FROM
  vw_catalogo_motocicletas
WHERE
  ((estado) :: text = 'en_reparacion' :: text);