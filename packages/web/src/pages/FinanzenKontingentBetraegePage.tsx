import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowDown, IconArrowUp, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { KONTINGENT_BETRAEGE_MAX, kontingentBetraegeSchema } from '@c4/shared';
import { useApi } from '../api';
import { BetragFeld } from '../BetragFeld';
import { HILFE } from '../finanzenHilfe';
import { InfoHinweis } from '../InfoHinweis';
import { kontingentJson, kontingentKeys, useKontingentBetraege } from '../kontingentDaten';
import { fehlerText } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

interface Zeile {
  key: string;
  bezeichnung: string;
  betragCent: number | null;
}

const neueZeile = (bezeichnung = '', betragCent: number | null = null): Zeile => ({
  key: crypto.randomUUID(),
  bezeichnung,
  betragCent,
});

/** The preset amounts of the Kontingent buttons (Bezeichnung, amount, order); Speichern replaces the list. */
export function FinanzenKontingentBetraegePage() {
  const daten = useKontingentBetraege({ eigeneFehlermeldung: true });
  return (
    <Stack>
      <ZurueckLink to="/finanzen/kontingente">Kontingente</ZurueckLink>
      <Group gap={0}>
        <Title order={2}>Beträge</Title>
        <InfoHinweis feld="Beträge" text={HILFE.kontingente.betraege} />
      </Group>
      {daten.isPending && <Loader m="md" aria-label="Beträge werden geladen" />}
      {daten.isError && <Alert color="red">Die Beträge konnten nicht geladen werden.</Alert>}
      {daten.data && (
        <BetraegeFormular
          start={daten.data.map((b) => neueZeile(b.bezeichnung ?? '', b.betragCent))}
        />
      )}
    </Stack>
  );
}

function BetraegeFormular({ start }: Readonly<{ start: Zeile[] }>) {
  const api = useApi();
  const qc = useQueryClient();
  const [zeilen, setZeilen] = useState<Zeile[]>(start);
  const [fehler, setFehler] = useState<string | null>(null);

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (betraege: { bezeichnung?: string; betragCent: number }[]) =>
      kontingentJson<unknown>(await api['kontingent-betraege'].$put({ json: { betraege } })),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: kontingentKeys.betraege });
      notifications.show({ color: 'green', message: 'Die Beträge sind gespeichert.' });
    },
  });

  const liste = zeilen;
  const aendern = (key: string, teil: Partial<Zeile>) =>
    setZeilen(liste.map((z) => (z.key === key ? { ...z, ...teil } : z)));
  const verschieben = (i: number, d: -1 | 1) => {
    const neu = [...liste];
    const a = neu[i];
    const b = neu[i + d];
    if (!a || !b) return;
    neu[i] = b;
    neu[i + d] = a;
    setZeilen(neu);
  };

  const absenden = () => {
    const eingabe = {
      betraege: liste.map((z) => ({
        ...(z.bezeichnung.trim() ? { bezeichnung: z.bezeichnung.trim() } : {}),
        betragCent: z.betragCent ?? 0,
      })),
    };
    const geprueft = kontingentBetraegeSchema.safeParse(eingabe);
    if (!geprueft.success) {
      setFehler(geprueft.error.issues[0]?.message ?? 'Bitte prüfe die Eingaben.');
      return;
    }
    setFehler(null);
    speichern.mutate(
      geprueft.data.betraege.map((b) => ({
        ...(b.bezeichnung ? { bezeichnung: b.bezeichnung } : {}),
        betragCent: b.betragCent,
      })),
    );
  };

  return (
    <Stack>
      <Text size="sm" c="dimmed">
        Hier stehen alle möglichen Preise, z. B. „Bier Mitglied“ 1,10 € und „Bier extern“ 1,50 €.
        Beim Anlegen eines Kontingents werden die passenden gewählt. Änderungen wirken nur auf neue
        Auswahlen, nicht auf bestehende Kontingente.
      </Text>
      {liste.length === 0 && (
        <Text c="dimmed">
          Noch keine Beträge hinterlegt. Beim Abstreichen wird frei eingegeben.
        </Text>
      )}
      {liste.map((z, i) => (
        <Paper key={z.key} withBorder p="sm">
          <Group align="flex-end" wrap="wrap" gap="sm">
            <TextInput
              label="Bezeichnung"
              placeholder="z. B. Bier"
              maxLength={40}
              value={z.bezeichnung}
              onChange={(e) => aendern(z.key, { bezeichnung: e.currentTarget.value })}
              style={{ flex: '1 1 10rem' }}
            />
            <BetragFeld
              label="Betrag"
              value={z.betragCent}
              onWert={(cent) => aendern(z.key, { betragCent: cent })}
              style={{ flex: '1 1 7rem' }}
            />
            <Group gap={4} wrap="nowrap">
              <ActionIcon
                size={42}
                variant="default"
                aria-label="Nach oben"
                disabled={i === 0}
                onClick={() => verschieben(i, -1)}
              >
                <IconArrowUp size={18} />
              </ActionIcon>
              <ActionIcon
                size={42}
                variant="default"
                aria-label="Nach unten"
                disabled={i === liste.length - 1}
                onClick={() => verschieben(i, 1)}
              >
                <IconArrowDown size={18} />
              </ActionIcon>
              <ActionIcon
                size={42}
                variant="default"
                color="red"
                aria-label="Entfernen"
                onClick={() => setZeilen(liste.filter((x) => x.key !== z.key))}
              >
                <IconTrash size={18} />
              </ActionIcon>
            </Group>
          </Group>
        </Paper>
      ))}
      {
        <Group>
          <Button
            variant="light"
            size="md"
            leftSection={<IconPlus size={18} />}
            disabled={liste.length >= KONTINGENT_BETRAEGE_MAX}
            onClick={() => setZeilen([...liste, neueZeile()])}
          >
            Betrag hinzufügen
          </Button>
        </Group>
      }
      {fehler && <Alert color="red">{fehler}</Alert>}
      {speichern.isError && (
        <Alert color="red">
          {fehlerText(speichern.error, 'Die Beträge konnten nicht gespeichert werden.')}
        </Alert>
      )}
      {
        <Button size="md" loading={speichern.isPending} onClick={absenden}>
          Speichern
        </Button>
      }
    </Stack>
  );
}
