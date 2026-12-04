-- Revokes only what 0287 granted.
DELETE FROM posten_rechte
WHERE recht = 'rechte:vergeben'
  AND posten_id IN ('vorstandsvorsitz', 'stellvertretender-vorstandsvorsitz', 'buchhaltung')
