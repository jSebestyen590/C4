-- Finanzen e-invoice outgoing: buyer reference (BT-10) at the time of Stellen
ALTER TABLE fin_rechnungen ADD COLUMN IF NOT EXISTS empfaenger_kaeuferreferenz text