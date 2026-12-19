-- Finanzen e-invoice outgoing: street of the recipient at the time of Stellen
ALTER TABLE fin_rechnungen ADD COLUMN IF NOT EXISTS empfaenger_strasse text