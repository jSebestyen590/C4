-- Monitor: the three starting types; idempotent.
INSERT INTO monitor_typen (id, name)
VALUES ('eventwerbung', 'Eventwerbung'), ('externe-werbung', 'Externe Werbung'), ('vereinsinfo', 'Vereinsinfo')
ON CONFLICT (id) DO NOTHING