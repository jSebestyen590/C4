-- Finanzen: decision `gebucht` links the booked Beleg of a Posteingang draft.
ALTER TABLE fin_beleg_eingang_entscheidungen ADD COLUMN IF NOT EXISTS beleg_id text