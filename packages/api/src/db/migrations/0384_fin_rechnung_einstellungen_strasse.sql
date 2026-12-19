-- Finanzen e-invoice outgoing: street of the club (the address text is derived from the parts; null on rows from before)
ALTER TABLE fin_rechnung_einstellungen ADD COLUMN IF NOT EXISTS strasse text