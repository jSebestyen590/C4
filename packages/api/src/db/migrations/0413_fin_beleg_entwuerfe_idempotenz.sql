-- Finanzen: idempotency key of a member Beleg submission (retry after a bad connection must not submit twice)
ALTER TABLE fin_beleg_entwuerfe ADD COLUMN IF NOT EXISTS idempotenz_schluessel text