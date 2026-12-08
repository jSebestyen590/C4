-- Buch: kind of an entry ('eintrag' | 'uebertrag'; null = 'eintrag'). No check constraint and no default (DSQL); validated in code.
ALTER TABLE buch_eintraege ADD COLUMN IF NOT EXISTS art text