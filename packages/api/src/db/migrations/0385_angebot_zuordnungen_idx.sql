-- Unique: one assignment per Ware and market article.
CREATE UNIQUE INDEX ASYNC IF NOT EXISTS angebot_zuordnungen_artikel_idx ON angebot_zuordnungen (ware_id, markt, markt_artikel_id)
