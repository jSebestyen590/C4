-- Unique: one Rechnungsentwurf per Abschluss.
CREATE UNIQUE INDEX ASYNC IF NOT EXISTS kontingent_rechnungsentwuerfe_abschluss_idx ON kontingent_rechnungsentwuerfe (abschluss_id)
