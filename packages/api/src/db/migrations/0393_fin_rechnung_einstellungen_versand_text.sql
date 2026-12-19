-- Finanzen e-invoice outgoing: body template of the Rechnung mail; null = default
ALTER TABLE fin_rechnung_einstellungen ADD COLUMN IF NOT EXISTS versand_text text