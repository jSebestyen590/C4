-- Finanzen: e-invoice model (JSON text) of the Beleg, as read when booking; null = none.
ALTER TABLE fin_belege ADD COLUMN IF NOT EXISTS e_rechnung text