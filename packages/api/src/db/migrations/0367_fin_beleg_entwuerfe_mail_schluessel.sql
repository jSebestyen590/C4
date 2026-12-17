-- Finanzen: archive key of the raw mail (belege/eingang/<sha256>.eml) a draft came from; null = not from a mail.
ALTER TABLE fin_beleg_entwuerfe ADD COLUMN IF NOT EXISTS mail_schluessel text