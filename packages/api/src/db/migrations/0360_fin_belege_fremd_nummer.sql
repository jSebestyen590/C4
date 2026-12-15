-- Finanzen: invoice number of the Rechnungssteller (insert-only table, set when booking).
ALTER TABLE fin_belege ADD COLUMN IF NOT EXISTS fremd_nummer text