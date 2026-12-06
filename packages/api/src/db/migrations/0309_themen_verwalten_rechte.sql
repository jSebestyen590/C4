-- themen:verwalten for the Vorstandsposten and every Posten that may write protocols; idempotent like 0086.
INSERT INTO posten_rechte (posten_id, recht)
SELECT p.id, 'themen:verwalten'
FROM (VALUES ('vorstandsvorsitz'), ('stellvertretender-vorstandsvorsitz'), ('buchhaltung')) AS p (id)
WHERE EXISTS (SELECT 1 FROM posten WHERE posten.id = p.id)
UNION
SELECT posten_id, 'themen:verwalten' FROM posten_rechte WHERE recht = 'protokolle:schreiben'
ON CONFLICT (posten_id, recht) DO NOTHING;
