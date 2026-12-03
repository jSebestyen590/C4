-- Rights a member passes on to another member: from a Posten (besetzung_id set, bound to the Besetzung of the
-- giver) or directly (besetzung_id null). Whether it applies today is computed per request.
CREATE TABLE IF NOT EXISTS rechte_ueberlassungen (
  id text PRIMARY KEY,
  empfaenger_sub text NOT NULL REFERENCES mitglieder (sub),
  besetzung_id text REFERENCES posten_besetzungen (id),
  start_datum date NOT NULL,
  end_datum date,
  erstellt_von_sub text NOT NULL REFERENCES mitglieder (sub),
  erstellt_am timestamptz NOT NULL
)
