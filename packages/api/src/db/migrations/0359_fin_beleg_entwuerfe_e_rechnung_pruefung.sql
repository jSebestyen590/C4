-- Finanzen: check result of the e-invoice of a Beleg draft (JSON text); null = no e-invoice.
ALTER TABLE fin_beleg_entwuerfe ADD COLUMN IF NOT EXISTS e_rechnung_pruefung text