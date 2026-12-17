-- Angebote: fixed or excluded market articles per Ware of the Merkliste.
CREATE TABLE IF NOT EXISTS angebot_zuordnungen (
  id text PRIMARY KEY,
  ware_id text NOT NULL REFERENCES waren (id),
  markt text NOT NULL,
  markt_artikel_id text NOT NULL,
  art text NOT NULL,
  titel text NOT NULL,
  angelegt_am timestamptz NOT NULL,
  angelegt_von text NOT NULL
)
