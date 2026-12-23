-- Finanzen e-invoice outgoing: Leitweg-ID or order reference of the buyer (BT-10)
ALTER TABLE fin_rechnungsempfaenger ADD COLUMN IF NOT EXISTS kaeuferreferenz text