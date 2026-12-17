-- Angebote: Waren on the Merkliste with their search terms (JSON list as text; empty = name and aliases of the Ware).
CREATE TABLE IF NOT EXISTS angebot_merkliste (
  ware_id text PRIMARY KEY REFERENCES waren (id),
  suchbegriffe text NOT NULL DEFAULT '[]',
  angelegt_am timestamptz NOT NULL,
  angelegt_von text NOT NULL
)
