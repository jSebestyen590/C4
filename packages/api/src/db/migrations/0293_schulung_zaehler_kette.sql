-- Genesis row of the chain: seq 0, prev_hash of the first entry is 64 zeros.
INSERT INTO schulung_zaehler (name, wert, letzter_hash)
VALUES ('kette', 0, '0000000000000000000000000000000000000000000000000000000000000000')
ON CONFLICT (name) DO NOTHING