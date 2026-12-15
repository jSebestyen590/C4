-- Finanzen: check result of the e-invoice of the Beleg (JSON text); null = no e-invoice.
ALTER TABLE fin_belege ADD COLUMN IF NOT EXISTS e_rechnung_pruefung text