-- Finanzen e-invoice outgoing: SHA-256 of the XML embedded in the Rechnung PDF (null = PDF without e-invoice)
ALTER TABLE fin_rechnung_dateien ADD COLUMN IF NOT EXISTS xml_sha256 text