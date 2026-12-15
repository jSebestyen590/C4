-- Finanzen: Teilübernahme of a mixed e-invoice (JSON text {positionen, mitgliedId, privatCent}); null = none.
ALTER TABLE fin_belege ADD COLUMN IF NOT EXISTS privat text