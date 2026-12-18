-- Finanzen e-invoice outgoing: city of the recipient at the time of Stellen
ALTER TABLE fin_rechnungen ADD COLUMN IF NOT EXISTS empfaenger_ort text