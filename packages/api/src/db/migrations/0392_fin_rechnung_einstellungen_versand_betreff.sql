-- Finanzen e-invoice outgoing: subject template of the Rechnung mail; null = default
ALTER TABLE fin_rechnung_einstellungen ADD COLUMN IF NOT EXISTS versand_betreff text