CREATE TABLE reparacion_fotos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reparacion_id UUID NOT NULL REFERENCES reparaciones(id) ON DELETE CASCADE ON UPDATE CASCADE,
    object_key TEXT NOT NULL UNIQUE,
    creada_en TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX reparacion_fotos_reparacion_id_idx ON reparacion_fotos(reparacion_id);
