-- One step of an Anleitung. inhalt is the TipTap document and bilder the list of S3 keys (display order), both JSON text.
-- anleitung_id deliberately has no foreign key (the steps are replaced as a whole).
CREATE TABLE IF NOT EXISTS anleitung_schritte (
  id text PRIMARY KEY,
  anleitung_id text NOT NULL,
  position integer NOT NULL,
  titel text,
  inhalt text NOT NULL,
  bilder text NOT NULL DEFAULT '[]'
)
