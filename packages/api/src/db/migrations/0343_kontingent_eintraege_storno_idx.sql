-- Unique: an entry is reversed at most once.
CREATE UNIQUE INDEX ASYNC IF NOT EXISTS kontingent_eintraege_storno_idx ON kontingent_eintraege (storno_von)
