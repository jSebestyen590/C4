-- Unique: an Abschluss is reversed at most once.
CREATE UNIQUE INDEX ASYNC IF NOT EXISTS kontingent_abschluesse_storno_idx ON kontingent_abschluesse (storno_von)
