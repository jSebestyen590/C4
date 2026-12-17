-- Finanzen: Steuernummer of a Rechnungssteller (fallback when an e-invoice has no USt-IdNr.).
ALTER TABLE fin_rechnungssteller ADD COLUMN IF NOT EXISTS steuernummer text