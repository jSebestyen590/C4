-- Finanzen e-invoice outgoing: contact e-mail of the club (BT-43)
ALTER TABLE fin_rechnung_einstellungen ADD COLUMN IF NOT EXISTS kontakt_email text