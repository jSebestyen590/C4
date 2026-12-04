-- Right to grant rights directly: the Vorstand and Buchhaltung. Idempotent like 0142.
INSERT INTO posten_rechte (posten_id, recht)
SELECT v.posten_id, v.recht
FROM (VALUES
  ('vorstandsvorsitz', 'rechte:vergeben'),
  ('stellvertretender-vorstandsvorsitz', 'rechte:vergeben'),
  ('buchhaltung', 'rechte:vergeben')
) AS v (posten_id, recht)
WHERE EXISTS (SELECT 1 FROM posten WHERE posten.id = v.posten_id)
ON CONFLICT (posten_id, recht) DO NOTHING
