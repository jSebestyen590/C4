-- Angebote: Grundpreis (cents) at the app price.
ALTER TABLE angebote ADD COLUMN IF NOT EXISTS app_grundpreis_cent integer
