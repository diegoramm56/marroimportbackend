BEGIN;

-- La clasificación en inventario o taller no establece una fecha de ingreso.
ALTER TABLE motocicletas DROP CONSTRAINT chk_moto_ingreso_estado;
ALTER TABLE motocicletas ALTER COLUMN estado SET DEFAULT 'disponible';

UPDATE motocicletas
SET estado = CASE WHEN necesita_reparacion THEN 'en_reparacion' ELSE 'disponible' END
WHERE estado = 'por_ingresar';

ALTER TABLE motocicletas DROP CONSTRAINT chk_moto_estado;
ALTER TABLE motocicletas ADD CONSTRAINT chk_moto_estado
    CHECK (estado IN ('ingresada', 'en_reparacion', 'disponible', 'reservada', 'vendida'));

DROP VIEW vw_catalogo_por_ingresar;

CREATE OR REPLACE VIEW vw_catalogo_motocicletas AS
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
FROM motocicletas m
JOIN lineas l ON l.id = m.linea_id
JOIN modelos mo ON mo.id = l.modelo_id
JOIN marcas ma ON ma.id = mo.marca_id
LEFT JOIN LATERAL (
    SELECT foto.url
    FROM fotografias foto
    WHERE foto.motocicleta_id = m.id
      AND foto.tipo = 'venta'
      AND foto.visible_catalogo = TRUE
    ORDER BY foto.orden, foto.created_at, foto.id
    LIMIT 1
) f ON TRUE
WHERE m.visible_catalogo = TRUE
  AND m.estado IN ('disponible', 'en_reparacion', 'ingresada');

DROP VIEW vw_dashboard_general;
CREATE VIEW vw_dashboard_general AS
SELECT
    COUNT(*) AS total_motocicletas,
    COUNT(*) FILTER (WHERE m.estado = 'ingresada') AS ingresadas,
    COUNT(*) FILTER (WHERE m.estado = 'en_reparacion') AS en_reparacion,
    COUNT(*) FILTER (WHERE m.estado = 'disponible') AS disponibles,
    COUNT(*) FILTER (WHERE m.estado = 'reservada') AS reservadas,
    COUNT(*) FILTER (WHERE m.estado = 'vendida') AS vendidas,
    COALESCE(SUM(c.inversion_total) FILTER (WHERE m.estado <> 'vendida'), 0) AS inversion_inventario,
    (SELECT COALESCE(SUM(precio_venta), 0) FROM ventas WHERE estado = 'completada') AS total_ventas,
    (SELECT COALESCE(SUM(ganancia), 0) FROM ventas WHERE estado = 'completada') AS ganancia_acumulada
FROM motocicletas m
JOIN vw_costos_motocicletas c ON c.motocicleta_id = m.id;

CREATE OR REPLACE FUNCTION fn_calcular_venta()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    datos_moto RECORD;
    costos RECORD;
BEGIN
    IF NEW.estado <> 'completada' THEN
        RETURN NEW;
    END IF;

    SELECT estado, fecha_compra, necesita_reparacion
    INTO datos_moto
    FROM motocicletas
    WHERE id = NEW.motocicleta_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Motocicleta inexistente';
    END IF;

    IF datos_moto.necesita_reparacion
        OR datos_moto.estado NOT IN ('ingresada', 'disponible', 'reservada') THEN
        RAISE EXCEPTION 'La motocicleta no esta disponible para venta';
    END IF;

    IF NEW.fecha_venta < datos_moto.fecha_compra THEN
        RAISE EXCEPTION 'La fecha de venta es anterior a la compra';
    END IF;

    IF EXISTS (
        SELECT 1 FROM reparaciones
        WHERE motocicleta_id = NEW.motocicleta_id
          AND estado IN ('pendiente', 'en_proceso')
    ) THEN
        RAISE EXCEPTION 'La motocicleta tiene reparaciones pendientes';
    END IF;

    SELECT *
    INTO costos
    FROM vw_costos_motocicletas
    WHERE motocicleta_id = NEW.motocicleta_id;

    NEW.costo_compra := costos.costo_compra;
    NEW.costo_reparaciones := costos.costo_reparaciones;
    RETURN NEW;
END;
$$;

COMMIT;
