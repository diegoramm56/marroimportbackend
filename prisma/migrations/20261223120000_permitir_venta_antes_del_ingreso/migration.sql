BEGIN;

ALTER TABLE motocicletas DROP CONSTRAINT chk_moto_ingreso_estado;
ALTER TABLE motocicletas ADD CONSTRAINT chk_moto_ingreso_estado
    CHECK (estado IN ('por_ingresar', 'vendida') OR fecha_ingreso_pais IS NOT NULL);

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
        OR datos_moto.estado NOT IN ('por_ingresar', 'ingresada', 'disponible', 'reservada') THEN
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
