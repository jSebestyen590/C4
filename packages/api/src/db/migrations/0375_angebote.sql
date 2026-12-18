-- Angebote: one offer of one fetch (prices gross, in cents; gebinde_preise is a JSON list as text).
CREATE TABLE IF NOT EXISTS angebote (
  id text PRIMARY KEY,
  abruf_id text NOT NULL REFERENCES angebot_abrufe (id),
  markt text NOT NULL,
  markt_artikel_id text NOT NULL,
  titel text NOT NULL,
  titel_norm text NOT NULL,
  marke text,
  menge_text text,
  preis_cent bigint NOT NULL,
  statt_preis_cent bigint,
  grundpreis_cent bigint,
  grundpreis_einheit text,
  gebinde_preise text NOT NULL DEFAULT '[]',
  gueltig_von date,
  gueltig_bis date,
  bild_url text,
  ean text
)
