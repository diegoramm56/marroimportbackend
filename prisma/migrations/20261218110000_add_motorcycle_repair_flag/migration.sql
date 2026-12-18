ALTER TABLE motocicletas
ADD COLUMN necesita_reparacion BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX idx_motos_necesita_reparacion
ON motocicletas (necesita_reparacion);
