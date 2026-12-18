-- Angebote: price with app (cents), e.g. Kaufland Card, HIT app; only set when lower than preis_cent.
ALTER TABLE angebote ADD COLUMN IF NOT EXISTS app_preis_cent integer
