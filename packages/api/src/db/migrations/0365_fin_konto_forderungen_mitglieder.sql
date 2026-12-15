-- Neutral Durchlauf account (no USt) for the private part of a mixed e-invoice the club paid (idempotent).
INSERT INTO fin_konten (id, name, art, stueckelung) VALUES
  ('forderungen_mitglieder', 'Forderungen an Mitglieder', 'durchlauf', false)
ON CONFLICT (id) DO NOTHING