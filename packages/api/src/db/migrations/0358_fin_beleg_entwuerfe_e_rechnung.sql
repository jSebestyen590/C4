-- Finanzen: e-invoice model (JSON text) read server-side from the file of a Beleg draft; null = none.
ALTER TABLE fin_beleg_entwuerfe ADD COLUMN IF NOT EXISTS e_rechnung text