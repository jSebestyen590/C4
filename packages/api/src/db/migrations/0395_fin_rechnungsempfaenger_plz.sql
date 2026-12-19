-- Finanzen e-invoice outgoing: postcode of the recipient
ALTER TABLE fin_rechnungsempfaenger ADD COLUMN IF NOT EXISTS plz text