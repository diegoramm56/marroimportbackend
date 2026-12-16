
-- ============================================================
-- PROYECTO: MARROIMPORT
-- MOTOR: PostgreSQL 13 o superior
-- VERSION DEL ESQUEMA: 1.1
-- MONEDA: Quetzales (GTQ)
-- ============================================================

BEGIN;

-- ============================================================
-- 01. USUARIOS
-- ============================================================

CREATE TABLE usuarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombres VARCHAR(100) NOT NULL,
    apellidos VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL,
    password_hash TEXT NOT NULL,
    rol VARCHAR(30) NOT NULL DEFAULT 'consulta',
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    ultimo_acceso TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_usuario_rol CHECK (
        rol IN ('administrador', 'operador', 'consulta')
    )
);

CREATE UNIQUE INDEX uq_usuarios_email
ON usuarios (LOWER(email));

-- ============================================================
-- 02. MARCAS
-- ============================================================

CREATE TABLE marcas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre VARCHAR(100) NOT NULL,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_marcas_nombre
ON marcas (LOWER(nombre));

-- ============================================================
-- 03. MODELOS
-- ============================================================

CREATE TABLE modelos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    marca_id UUID NOT NULL,
    nombre VARCHAR(100) NOT NULL,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_modelo_marca
        FOREIGN KEY (marca_id)
        REFERENCES marcas(id)
        ON DELETE RESTRICT
);

CREATE UNIQUE INDEX uq_modelos_marca_nombre
ON modelos (marca_id, LOWER(nombre));

-- ============================================================
-- 04. LINEAS
-- ============================================================

CREATE TABLE lineas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    modelo_id UUID NOT NULL,
    nombre VARCHAR(100) NOT NULL,
    cilindrada INTEGER,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_linea_modelo
        FOREIGN KEY (modelo_id)
        REFERENCES modelos(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_linea_cilindrada
        CHECK (cilindrada > 0)
);

CREATE UNIQUE INDEX uq_lineas_modelo_nombre
ON lineas (modelo_id, LOWER(nombre));

-- ============================================================
-- 05. MOTOCICLETAS
-- ============================================================

CREATE TABLE motocicletas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vin VARCHAR(17) NOT NULL UNIQUE,
    linea_id UUID NOT NULL,
    anio SMALLINT,
    color VARCHAR(50),
    kilometraje INTEGER,
    numero_motor VARCHAR(100),

    fecha_compra DATE NOT NULL,
    fecha_estimada_ingreso DATE,
    fecha_ingreso_pais DATE,

    costo_compra NUMERIC(14,2) NOT NULL,
    precio_publicado NUMERIC(14,2),

    estado VARCHAR(30) NOT NULL DEFAULT 'por_ingresar',
    descripcion_comercial TEXT,
    observaciones TEXT,
    visible_catalogo BOOLEAN NOT NULL DEFAULT FALSE,

    creado_por UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_moto_linea
        FOREIGN KEY (linea_id)
        REFERENCES lineas(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_moto_usuario
        FOREIGN KEY (creado_por)
        REFERENCES usuarios(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_moto_vin
        CHECK (vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),

    CONSTRAINT chk_moto_anio
        CHECK (anio >= 1900),

    CONSTRAINT chk_moto_kilometraje
        CHECK (kilometraje >= 0),

    CONSTRAINT chk_moto_costo_compra
        CHECK (costo_compra >= 0),

    CONSTRAINT chk_moto_precio_publicado
        CHECK (precio_publicado >= 0),

    CONSTRAINT chk_moto_fecha_ingreso
        CHECK (fecha_ingreso_pais >= fecha_compra),

    CONSTRAINT chk_moto_estado CHECK (
        estado IN (
            'por_ingresar',
            'ingresada',
            'en_reparacion',
            'disponible',
            'reservada',
            'vendida'
        )
    ),

    CONSTRAINT chk_moto_ingreso_estado CHECK (
        estado = 'por_ingresar'
        OR fecha_ingreso_pais IS NOT NULL
    )
);

-- ============================================================
-- 06. FOTOGRAFIAS - CLOUDFLARE R2
-- ============================================================

CREATE TABLE fotografias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    motocicleta_id UUID NOT NULL,

    url TEXT NOT NULL,
    object_key TEXT NOT NULL UNIQUE,

    tipo VARCHAR(30) NOT NULL,
    descripcion TEXT,
    es_principal BOOLEAN NOT NULL DEFAULT FALSE,
    visible_catalogo BOOLEAN NOT NULL DEFAULT FALSE,
    orden INTEGER NOT NULL DEFAULT 0,

    usuario_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_foto_moto
        FOREIGN KEY (motocicleta_id)
        REFERENCES motocicletas(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_foto_usuario
        FOREIGN KEY (usuario_id)
        REFERENCES usuarios(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_foto_tipo CHECK (
        tipo IN (
            'compra',
            'ingreso',
            'reparacion',
            'resultado_final',
            'adicional'
        )
    ),

    CONSTRAINT chk_foto_orden
        CHECK (orden >= 0)
);

CREATE UNIQUE INDEX uq_foto_principal_moto
ON fotografias (motocicleta_id)
WHERE es_principal = TRUE;

-- ============================================================
-- 07. REPARACIONES
-- ============================================================

CREATE TABLE reparaciones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    motocicleta_id UUID NOT NULL,

    titulo VARCHAR(150) NOT NULL,
    descripcion TEXT,

    fecha_inicio DATE NOT NULL,
    fecha_finalizacion DATE,
    fecha_pago_mano_obra DATE,

    costo_mano_obra NUMERIC(14,2) NOT NULL DEFAULT 0,

    estado VARCHAR(30) NOT NULL DEFAULT 'pendiente',
    taller VARCHAR(150),
    observaciones TEXT,

    usuario_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_reparacion_moto
        FOREIGN KEY (motocicleta_id)
        REFERENCES motocicletas(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_reparacion_usuario
        FOREIGN KEY (usuario_id)
        REFERENCES usuarios(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_reparacion_costo
        CHECK (costo_mano_obra >= 0),

    CONSTRAINT chk_reparacion_fechas
        CHECK (fecha_finalizacion >= fecha_inicio),

    CONSTRAINT chk_reparacion_finalizada CHECK (
        estado <> 'finalizada'
        OR fecha_finalizacion IS NOT NULL
    ),

    CONSTRAINT chk_reparacion_estado CHECK (
        estado IN (
            'pendiente',
            'en_proceso',
            'finalizada',
            'cancelada'
        )
    )
);

-- ============================================================
-- 08. REPUESTOS Y ACCESORIOS
-- ============================================================

CREATE TABLE repuestos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    nombre VARCHAR(150) NOT NULL,
    descripcion TEXT,
    tipo VARCHAR(30) NOT NULL DEFAULT 'repuesto',
    activo BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_repuesto_tipo CHECK (
        tipo IN (
            'repuesto',
            'accesorio',
            'consumible',
            'otro'
        )
    )
);

CREATE UNIQUE INDEX uq_repuestos_nombre_tipo
ON repuestos (LOWER(nombre), tipo);

-- ============================================================
-- 09. DETALLE DE REPARACIONES
-- ============================================================

CREATE TABLE detalle_reparacion (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reparacion_id UUID NOT NULL,
    repuesto_id UUID NOT NULL,

    cantidad INTEGER NOT NULL DEFAULT 1,
    precio_unitario NUMERIC(14,2) NOT NULL,

    subtotal NUMERIC(18,2)
        GENERATED ALWAYS AS (
            cantidad * precio_unitario
        ) STORED,

    proveedor VARCHAR(150),
    fecha_compra DATE NOT NULL,
    observaciones TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_detalle_reparacion
        FOREIGN KEY (reparacion_id)
        REFERENCES reparaciones(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_detalle_repuesto
        FOREIGN KEY (repuesto_id)
        REFERENCES repuestos(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_detalle_cantidad
        CHECK (cantidad > 0),

    CONSTRAINT chk_detalle_precio
        CHECK (precio_unitario >= 0)
);

-- ============================================================
-- 10. VENTAS
-- ============================================================

CREATE TABLE ventas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    motocicleta_id UUID NOT NULL,

    precio_venta NUMERIC(14,2) NOT NULL,
    fecha_venta DATE NOT NULL,

    costo_compra NUMERIC(14,2) NOT NULL,
    costo_reparaciones NUMERIC(18,2) NOT NULL DEFAULT 0,

    inversion_total NUMERIC(18,2)
        GENERATED ALWAYS AS (
            costo_compra + costo_reparaciones
        ) STORED,

    ganancia NUMERIC(18,2)
        GENERATED ALWAYS AS (
            precio_venta - costo_compra - costo_reparaciones
        ) STORED,

    estado VARCHAR(30) NOT NULL DEFAULT 'completada',
    observaciones TEXT,

    usuario_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_venta_moto
        FOREIGN KEY (motocicleta_id)
        REFERENCES motocicletas(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_venta_usuario
        FOREIGN KEY (usuario_id)
        REFERENCES usuarios(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_venta_precio
        CHECK (precio_venta >= 0),

    CONSTRAINT chk_venta_costo_compra
        CHECK (costo_compra >= 0),

    CONSTRAINT chk_venta_costo_reparaciones
        CHECK (costo_reparaciones >= 0),

    CONSTRAINT chk_venta_estado CHECK (
        estado IN ('completada', 'anulada')
    )
);

-- Solamente una venta vigente por motocicleta.

CREATE UNIQUE INDEX uq_venta_vigente_moto
ON ventas (motocicleta_id)
WHERE estado = 'completada';

-- ============================================================
-- 11. HISTORIAL DE ESTADOS
-- ============================================================

CREATE TABLE historial_estados_motocicleta (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    motocicleta_id UUID NOT NULL,

    estado_anterior VARCHAR(30),
    estado_nuevo VARCHAR(30) NOT NULL,

    observaciones TEXT,
    usuario_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_historial_moto
        FOREIGN KEY (motocicleta_id)
        REFERENCES motocicletas(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_historial_usuario
        FOREIGN KEY (usuario_id)
        REFERENCES usuarios(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_historial_estado_nuevo CHECK (
        estado_nuevo IN (
            'por_ingresar',
            'ingresada',
            'en_reparacion',
            'disponible',
            'reservada',
            'vendida'
        )
    ),

    CONSTRAINT chk_historial_estado_anterior CHECK (
        estado_anterior IN (
            'por_ingresar',
            'ingresada',
            'en_reparacion',
            'disponible',
            'reservada',
            'vendida'
        )
    )
);

-- ============================================================
-- INDICES DE RENDIMIENTO
-- ============================================================

CREATE INDEX idx_motos_linea
ON motocicletas(linea_id);

CREATE INDEX idx_motos_estado
ON motocicletas(estado);

CREATE INDEX idx_motos_fecha_compra
ON motocicletas(fecha_compra);

CREATE INDEX idx_motos_fecha_ingreso
ON motocicletas(fecha_ingreso_pais);

CREATE INDEX idx_motos_catalogo
ON motocicletas(estado)
WHERE visible_catalogo = TRUE;

CREATE INDEX idx_motos_usuario
ON motocicletas(creado_por);

CREATE INDEX idx_fotos_moto
ON fotografias(motocicleta_id);

CREATE INDEX idx_fotos_usuario
ON fotografias(usuario_id);

CREATE INDEX idx_reparaciones_moto
ON reparaciones(motocicleta_id);

CREATE INDEX idx_reparaciones_estado
ON reparaciones(estado);

CREATE INDEX idx_reparaciones_fecha_inicio
ON reparaciones(fecha_inicio);

CREATE INDEX idx_reparaciones_fecha_pago
ON reparaciones(fecha_pago_mano_obra);

CREATE INDEX idx_reparaciones_usuario
ON reparaciones(usuario_id);

CREATE INDEX idx_detalle_reparacion
ON detalle_reparacion(reparacion_id);

CREATE INDEX idx_detalle_repuesto
ON detalle_reparacion(repuesto_id);

CREATE INDEX idx_detalle_fecha_compra
ON detalle_reparacion(fecha_compra);

CREATE INDEX idx_ventas_moto
ON ventas(motocicleta_id);

CREATE INDEX idx_ventas_fecha
ON ventas(fecha_venta);

CREATE INDEX idx_ventas_usuario
ON ventas(usuario_id);

CREATE INDEX idx_historial_moto_fecha
ON historial_estados_motocicleta(
    motocicleta_id,
    created_at
);

CREATE INDEX idx_historial_usuario
ON historial_estados_motocicleta(usuario_id);

-- ============================================================
-- FUNCION: ACTUALIZACION AUTOMATICA DE UPDATED_AT
-- ============================================================

CREATE OR REPLACE FUNCTION fn_actualizar_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

-- Crear triggers para tablas modificables.

DO $$
DECLARE
    tabla TEXT;
BEGIN
    FOREACH tabla IN ARRAY ARRAY[
        'usuarios',
        'marcas',
        'modelos',
        'lineas',
        'motocicletas',
        'reparaciones',
        'repuestos',
        'detalle_reparacion',
        'ventas'
    ]
    LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_actualizar_timestamp
             BEFORE UPDATE ON %I
             FOR EACH ROW
             EXECUTE FUNCTION fn_actualizar_timestamp()',
            tabla
        );
    END LOOP;
END;
$$;

-- ============================================================
-- VISTA: COSTOS POR MOTOCICLETA
-- ============================================================

CREATE VIEW vw_costos_motocicletas AS

WITH mano_obra AS (
    SELECT
        motocicleta_id,
        SUM(costo_mano_obra) AS total
    FROM reparaciones
    GROUP BY motocicleta_id
),

materiales AS (
    SELECT
        r.motocicleta_id,

        SUM(
            CASE WHEN p.tipo = 'accesorio'
                 THEN d.subtotal ELSE 0 END
        ) AS accesorios,

        SUM(
            CASE WHEN p.tipo <> 'accesorio'
                 THEN d.subtotal ELSE 0 END
        ) AS repuestos

    FROM detalle_reparacion d
    JOIN reparaciones r ON r.id = d.reparacion_id
    JOIN repuestos p ON p.id = d.repuesto_id
    GROUP BY r.motocicleta_id
)

SELECT
    m.id AS motocicleta_id,
    m.vin,
    m.estado,
    m.costo_compra,

    COALESCE(mo.total, 0) AS costo_mano_obra,
    COALESCE(mt.repuestos, 0) AS costo_repuestos,
    COALESCE(mt.accesorios, 0) AS costo_accesorios,

    COALESCE(mo.total, 0)
        + COALESCE(mt.repuestos, 0)
        + COALESCE(mt.accesorios, 0)
        AS costo_reparaciones,

    m.costo_compra
        + COALESCE(mo.total, 0)
        + COALESCE(mt.repuestos, 0)
        + COALESCE(mt.accesorios, 0)
        AS inversion_total

FROM motocicletas m

LEFT JOIN mano_obra mo
    ON mo.motocicleta_id = m.id

LEFT JOIN materiales mt
    ON mt.motocicleta_id = m.id;

-- ============================================================
-- FUNCION: CALCULAR COSTOS AL REGISTRAR UNA VENTA
-- ============================================================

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

    SELECT estado, fecha_ingreso_pais
    INTO datos_moto
    FROM motocicletas
    WHERE id = NEW.motocicleta_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Motocicleta inexistente';
    END IF;

    IF datos_moto.estado NOT IN ('disponible', 'reservada') THEN
        RAISE EXCEPTION
            'La motocicleta no esta disponible para venta';
    END IF;

    IF NEW.fecha_venta < datos_moto.fecha_ingreso_pais THEN
        RAISE EXCEPTION
            'La fecha de venta es anterior al ingreso';
    END IF;

    IF EXISTS (
        SELECT 1 FROM reparaciones
        WHERE motocicleta_id = NEW.motocicleta_id
        AND estado IN ('pendiente', 'en_proceso')
    ) THEN
        RAISE EXCEPTION
            'La motocicleta tiene reparaciones pendientes';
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

CREATE TRIGGER trg_calcular_venta
BEFORE INSERT ON ventas
FOR EACH ROW
EXECUTE FUNCTION fn_calcular_venta();

-- ============================================================
-- FUNCION: CAMBIAR ESTADO AL COMPLETAR UNA VENTA
-- ============================================================

CREATE OR REPLACE FUNCTION fn_completar_venta()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    estado_previo VARCHAR(30);
BEGIN
    IF NEW.estado = 'completada' THEN

        SELECT estado
        INTO estado_previo
        FROM motocicletas
        WHERE id = NEW.motocicleta_id;

        UPDATE motocicletas
        SET estado = 'vendida',
            visible_catalogo = FALSE
        WHERE id = NEW.motocicleta_id;

        INSERT INTO historial_estados_motocicleta (
            motocicleta_id,
            estado_anterior,
            estado_nuevo,
            observaciones,
            usuario_id
        )
        VALUES (
            NEW.motocicleta_id,
            estado_previo,
            'vendida',
            'Venta registrada',
            NEW.usuario_id
        );

    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_completar_venta
AFTER INSERT ON ventas
FOR EACH ROW
EXECUTE FUNCTION fn_completar_venta();

-- ============================================================
-- FUNCION: CAMBIAR ESTADO CON HISTORIAL
-- ============================================================

CREATE OR REPLACE FUNCTION fn_cambiar_estado_moto(
    p_motocicleta_id UUID,
    p_estado_nuevo VARCHAR,
    p_usuario_id UUID,
    p_observaciones TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_estado_anterior VARCHAR(30);
BEGIN
    SELECT estado
    INTO v_estado_anterior
    FROM motocicletas
    WHERE id = p_motocicleta_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Motocicleta inexistente';
    END IF;

    IF v_estado_anterior = p_estado_nuevo THEN
        RETURN;
    END IF;

    IF v_estado_anterior = 'vendida'
       OR p_estado_nuevo = 'vendida' THEN
        RAISE EXCEPTION
            'Este cambio debe gestionarse desde ventas';
    END IF;

    UPDATE motocicletas
    SET estado = p_estado_nuevo
    WHERE id = p_motocicleta_id;

    INSERT INTO historial_estados_motocicleta (
        motocicleta_id,
        estado_anterior,
        estado_nuevo,
        observaciones,
        usuario_id
    )
    VALUES (
        p_motocicleta_id,
        v_estado_anterior,
        p_estado_nuevo,
        p_observaciones,
        p_usuario_id
    );
END;
$$;

-- ============================================================
-- VISTA: INVENTARIO INTERNO
-- ============================================================

CREATE VIEW vw_inventario_actual AS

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

FROM motocicletas m

JOIN lineas l ON l.id = m.linea_id
JOIN modelos mo ON mo.id = l.modelo_id
JOIN marcas ma ON ma.id = mo.marca_id

JOIN vw_costos_motocicletas c
    ON c.motocicleta_id = m.id

LEFT JOIN fotografias f
    ON f.motocicleta_id = m.id
    AND f.es_principal = TRUE

WHERE m.estado <> 'vendida';

-- ============================================================
-- VISTA: CATALOGO GENERAL
-- No incluye VIN, costos ni ganancias.
-- ============================================================

CREATE VIEW vw_catalogo_motocicletas AS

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

LEFT JOIN fotografias f
    ON f.motocicleta_id = m.id
    AND f.es_principal = TRUE
    AND f.visible_catalogo = TRUE

WHERE m.visible_catalogo = TRUE
AND m.estado IN (
    'disponible',
    'en_reparacion',
    'por_ingresar'
);

-- ============================================================
-- VISTA: MOTOCICLETAS DISPONIBLES
-- ============================================================

CREATE VIEW vw_catalogo_disponibles AS
SELECT *
FROM vw_catalogo_motocicletas
WHERE estado = 'disponible';

-- ============================================================
-- VISTA: MOTOCICLETAS EN REPARACION
-- ============================================================

CREATE VIEW vw_catalogo_en_reparacion AS
SELECT *
FROM vw_catalogo_motocicletas
WHERE estado = 'en_reparacion';

-- ============================================================
-- VISTA: MOTOCICLETAS POR INGRESAR
-- ============================================================

CREATE VIEW vw_catalogo_por_ingresar AS
SELECT *
FROM vw_catalogo_motocicletas
WHERE estado = 'por_ingresar';

-- ============================================================
-- VISTA: RENTABILIDAD DE MOTOCICLETAS VENDIDAS
-- ============================================================

CREATE VIEW vw_rentabilidad_motocicletas AS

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

    ROUND(
        v.ganancia * 100
        / NULLIF(v.inversion_total, 0),
        2
    ) AS roi_porcentaje,

    ROUND(
        v.ganancia * 100
        / NULLIF(v.precio_venta, 0),
        2
    ) AS margen_porcentaje

FROM ventas v
JOIN motocicletas m ON m.id = v.motocicleta_id
JOIN lineas l ON l.id = m.linea_id
JOIN modelos mo ON mo.id = l.modelo_id
JOIN marcas ma ON ma.id = mo.marca_id

WHERE v.estado = 'completada';

-- ============================================================
-- VISTA: MOVIMIENTOS FINANCIEROS
-- ============================================================

CREATE VIEW vw_movimientos_financieros AS

SELECT
    id AS motocicleta_id,
    fecha_compra AS fecha,
    'compra_motocicleta'::TEXT AS concepto,
    'egreso'::TEXT AS tipo,
    costo_compra AS monto
FROM motocicletas

UNION ALL

SELECT
    motocicleta_id,
    fecha_pago_mano_obra,
    'mano_obra',
    'egreso',
    costo_mano_obra
FROM reparaciones
WHERE costo_mano_obra > 0
AND fecha_pago_mano_obra IS NOT NULL

UNION ALL

SELECT
    r.motocicleta_id,
    d.fecha_compra,
    'repuesto_accesorio',
    'egreso',
    d.subtotal
FROM detalle_reparacion d
JOIN reparaciones r ON r.id = d.reparacion_id

UNION ALL

SELECT
    motocicleta_id,
    fecha_venta,
    'venta_motocicleta',
    'ingreso',
    precio_venta
FROM ventas
WHERE estado = 'completada';

-- ============================================================
-- VISTA: RESUMEN MENSUAL
-- ============================================================

CREATE VIEW vw_resumen_mensual AS

WITH movimientos AS (
    SELECT
        DATE_TRUNC('month', fecha)::DATE AS periodo,

        SUM(
            CASE WHEN tipo = 'egreso'
                 THEN monto ELSE 0 END
        ) AS inversion,

        SUM(
            CASE WHEN tipo = 'ingreso'
                 THEN monto ELSE 0 END
        ) AS ingresos

    FROM vw_movimientos_financieros
    GROUP BY 1
),

rentabilidad AS (
    SELECT
        DATE_TRUNC('month', fecha_venta)::DATE AS periodo,
        COUNT(*) AS motos_vendidas,
        SUM(inversion_total) AS costo_motos_vendidas,
        SUM(ganancia) AS ganancia_realizada

    FROM ventas
    WHERE estado = 'completada'
    GROUP BY 1
)

SELECT
    COALESCE(m.periodo, r.periodo) AS periodo,

    EXTRACT(
        YEAR FROM COALESCE(m.periodo, r.periodo)
    )::INTEGER AS anio,

    EXTRACT(
        MONTH FROM COALESCE(m.periodo, r.periodo)
    )::INTEGER AS mes,

    COALESCE(m.inversion, 0) AS inversion,
    COALESCE(m.ingresos, 0) AS ingresos,

    COALESCE(m.ingresos, 0)
        - COALESCE(m.inversion, 0)
        AS flujo_estimado,

    COALESCE(r.motos_vendidas, 0) AS motos_vendidas,

    COALESCE(r.costo_motos_vendidas, 0)
        AS costo_motos_vendidas,

    COALESCE(r.ganancia_realizada, 0)
        AS ganancia_realizada

FROM movimientos m

FULL OUTER JOIN rentabilidad r
    ON r.periodo = m.periodo;

-- ============================================================
-- VISTA: RESUMEN ANUAL
-- ============================================================

CREATE VIEW vw_resumen_anual AS

SELECT
    anio,
    SUM(inversion) AS inversion,
    SUM(ingresos) AS ingresos,
    SUM(flujo_estimado) AS flujo_estimado,
    SUM(motos_vendidas) AS motos_vendidas,
    SUM(costo_motos_vendidas) AS costo_motos_vendidas,
    SUM(ganancia_realizada) AS ganancia_realizada

FROM vw_resumen_mensual
GROUP BY anio;

-- ============================================================
-- VISTA: DASHBOARD GENERAL
-- ============================================================

CREATE VIEW vw_dashboard_general AS

SELECT
    COUNT(*) AS total_motocicletas,

    COUNT(*) FILTER (
        WHERE m.estado = 'por_ingresar'
    ) AS por_ingresar,

    COUNT(*) FILTER (
        WHERE m.estado = 'ingresada'
    ) AS ingresadas,

    COUNT(*) FILTER (
        WHERE m.estado = 'en_reparacion'
    ) AS en_reparacion,

    COUNT(*) FILTER (
        WHERE m.estado = 'disponible'
    ) AS disponibles,

    COUNT(*) FILTER (
        WHERE m.estado = 'reservada'
    ) AS reservadas,

    COUNT(*) FILTER (
        WHERE m.estado = 'vendida'
    ) AS vendidas,

    COALESCE(
        SUM(c.inversion_total) FILTER (
            WHERE m.estado <> 'vendida'
        ), 0
    ) AS inversion_inventario,

    (
        SELECT COALESCE(SUM(precio_venta), 0)
        FROM ventas
        WHERE estado = 'completada'
    ) AS total_ventas,

    (
        SELECT COALESCE(SUM(ganancia), 0)
        FROM ventas
        WHERE estado = 'completada'
    ) AS ganancia_acumulada

FROM motocicletas m
JOIN vw_costos_motocicletas c
    ON c.motocicleta_id = m.id;

-- ============================================================
-- COMENTARIOS DE DOCUMENTACION
-- ============================================================

COMMENT ON TABLE motocicletas IS
'Inventario central de motocicletas MarroImport';

COMMENT ON TABLE fotografias IS
'Referencias de fotografias almacenadas en Cloudflare R2';

COMMENT ON TABLE ventas IS
'Historial de ventas y costos registrados al vender';

COMMENT ON TABLE reparaciones IS
'Historial de trabajos y costos de mano de obra';

COMMENT ON COLUMN usuarios.password_hash IS
'Hash seguro de la contrasena. Nunca texto plano';

COMMENT ON COLUMN fotografias.object_key IS
'Identificador permanente del objeto dentro de Cloudflare R2';

COMMENT ON COLUMN motocicletas.costo_compra IS
'Costo de adquisicion expresado en quetzales';

COMMIT;

-- ============================================================
-- FIN DEL SCRIPT
-- No se insertan registros iniciales.
-- ============================================================
