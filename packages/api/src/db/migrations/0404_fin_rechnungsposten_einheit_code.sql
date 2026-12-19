-- Finanzen e-invoice outgoing: UN/ECE unit code of the item
ALTER TABLE fin_rechnungsposten ADD COLUMN IF NOT EXISTS einheit_code text