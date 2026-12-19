-- Finanzen e-invoice outgoing: contact person of the club (BT-41)
ALTER TABLE fin_rechnung_einstellungen ADD COLUMN IF NOT EXISTS kontakt_name text