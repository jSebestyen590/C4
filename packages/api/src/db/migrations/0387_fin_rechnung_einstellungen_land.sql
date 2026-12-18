-- Finanzen e-invoice outgoing: ISO 3166 alpha-2 country code of the club (the app writes DE by default)
ALTER TABLE fin_rechnung_einstellungen ADD COLUMN IF NOT EXISTS land text