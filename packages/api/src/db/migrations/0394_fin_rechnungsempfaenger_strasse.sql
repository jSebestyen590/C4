-- Finanzen e-invoice outgoing: street of the external recipient (the address text is derived from the parts)
ALTER TABLE fin_rechnungsempfaenger ADD COLUMN IF NOT EXISTS strasse text