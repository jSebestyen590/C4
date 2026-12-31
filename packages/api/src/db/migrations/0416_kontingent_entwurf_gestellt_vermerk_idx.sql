-- Unique: a Vermerk is issued once.
CREATE UNIQUE INDEX ASYNC IF NOT EXISTS kontingent_entwurf_gestellt_vermerk_idx ON kontingent_entwurf_gestellt (vermerk_id)
