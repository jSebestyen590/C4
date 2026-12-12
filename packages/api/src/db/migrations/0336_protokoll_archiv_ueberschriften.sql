-- Protokoll-Archiv: headings per page as JSON text (outline derived from the PDF at import; null = none).
ALTER TABLE protokoll_archiv_seiten ADD COLUMN IF NOT EXISTS ueberschriften text