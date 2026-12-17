-- Finanzen: USt-IdNr. of a Rechnungssteller (matches incoming e-invoices; free text, normalised when compared).
ALTER TABLE fin_rechnungssteller ADD COLUMN IF NOT EXISTS ust_id text