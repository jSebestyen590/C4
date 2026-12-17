-- Angebote: per Ware opt-out of the comparison; null means the Ware is compared.
ALTER TABLE angebot_merkliste ADD COLUMN IF NOT EXISTS vergleichen boolean
