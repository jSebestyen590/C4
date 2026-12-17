-- Finanzen: mail header of a draft that arrived in the Rechnungs-Mail inbox (JSON text); null = not from a mail.
ALTER TABLE fin_beleg_entwuerfe ADD COLUMN IF NOT EXISTS mail text