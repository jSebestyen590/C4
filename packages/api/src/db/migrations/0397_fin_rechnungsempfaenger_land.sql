-- Finanzen e-invoice outgoing: ISO 3166 alpha-2 country code of the recipient (the app writes DE by default)
ALTER TABLE fin_rechnungsempfaenger ADD COLUMN IF NOT EXISTS land text