-- Finanzen e-invoice outgoing: city of the recipient
ALTER TABLE fin_rechnungsempfaenger ADD COLUMN IF NOT EXISTS ort text