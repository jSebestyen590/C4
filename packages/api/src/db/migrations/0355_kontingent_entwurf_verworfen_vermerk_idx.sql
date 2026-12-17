-- Unique: a Vermerk is discarded once.
CREATE UNIQUE INDEX ASYNC IF NOT EXISTS kontingent_entwurf_verworfen_vermerk_idx ON kontingent_entwurf_verworfen (vermerk_id)
