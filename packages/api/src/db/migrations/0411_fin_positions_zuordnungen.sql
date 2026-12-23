-- Finanzen: stored mapping of e-invoice positions per Rechnungssteller (Ware or Artikel with Kategorie); settings, deleted for real.
CREATE TABLE IF NOT EXISTS fin_positions_zuordnungen (
  id text PRIMARY KEY,
  rechnungssteller_id text NOT NULL REFERENCES fin_rechnungssteller (id),
  schluessel_art text NOT NULL CHECK (schluessel_art IN ('artikelnummer', 'gtin', 'text')),
  schluessel text NOT NULL,
  text text NOT NULL,
  ziel text NOT NULL CHECK (ziel IN ('ware', 'kategorie')),
  ware_id text REFERENCES waren (id),
  gebinde_id text REFERENCES gebinde (id),
  faktor_milli integer,
  artikel_id text REFERENCES fin_artikel (id),
  kategorie_id text REFERENCES fin_konten (id),
  beleg_id text REFERENCES fin_belege (id),
  gemerkt_von text NOT NULL,
  gemerkt_am timestamptz NOT NULL,
  CHECK (
    (ziel = 'ware' AND ware_id IS NOT NULL AND gebinde_id IS NOT NULL AND faktor_milli IS NOT NULL AND faktor_milli > 0 AND artikel_id IS NULL)
    OR (ziel = 'kategorie' AND artikel_id IS NOT NULL AND kategorie_id IS NOT NULL AND ware_id IS NULL)
  )
)
