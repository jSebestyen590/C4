-- Finanzen e-invoice outgoing: sender e-mail of the Rechnung mails (BT-34)
ALTER TABLE fin_rechnung_einstellungen ADD COLUMN IF NOT EXISTS rechnung_email text