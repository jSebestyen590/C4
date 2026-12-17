-- Unique: the same idempotency key counts only once.
CREATE UNIQUE INDEX ASYNC IF NOT EXISTS kontingent_abschluesse_idempotenz_idx ON kontingent_abschluesse (idempotenz_schluessel)
