-- Unique: the same idempotency key creates a Kontingent only once.
CREATE UNIQUE INDEX ASYNC IF NOT EXISTS kontingente_idempotenz_idx ON kontingente (idempotenz_schluessel)
