-- Unique: the same idempotency key counts only once.
CREATE UNIQUE INDEX ASYNC IF NOT EXISTS kontingent_eintraege_idempotenz_idx ON kontingent_eintraege (idempotenz_schluessel)
