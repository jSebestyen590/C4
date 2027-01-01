import { Alert, Anchor, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core';
import { IconChevronRight } from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import { heuteBerlin } from '@c4/shared';
import { useAuth } from './auth';
import { festschreibungFaellig } from './FestschreibungHinweise';
import {
  useAuslagen,
  useBelege,
  useFestschreibungen,
  useKassen,
  usePosteingangStatus,
  useRechnungen,
  useSumup,
} from './finanzenDaten';
import { aufgaben } from './finanzenZuErledigen';

const EIGEN = { eigeneFehlermeldung: true };

/** What is waiting in the Finanzen; each row appears as soon as its data is there. */
export function ZuErledigen() {
  const { can } = useAuth();
  const darfFestschreiben = can('finanzen:verwalten');
  const posteingang = usePosteingangStatus(EIGEN);
  const belege = useBelege({ status: 'entwurf' }, EIGEN);
  const auslagen = useAuslagen();
  const sumup = useSumup();
  const kassen = useKassen(false, EIGEN);
  const rechnungen = useRechnungen({ jahr: heuteBerlin().slice(0, 4) }, EIGEN);
  const festschreibung = useFestschreibungen(darfFestschreiben, EIGEN);

  const abfragen: { isPending: boolean; isError: boolean }[] = [
    posteingang,
    belege,
    auslagen,
    sumup,
    kassen,
    rechnungen,
  ];
  // Disabled queries stay pending, so this one only counts when it runs.
  if (darfFestschreiben) abfragen.push(festschreibung);
  const laedt = abfragen.some((q) => q.isPending);
  const fehler = abfragen.some((q) => q.isError);

  const monat = darfFestschreiben ? festschreibung.data?.naechsterMonat : null;
  const offeneBelege = auslagen.data?.mitglieder;
  const liste = aufgaben({
    posteingang: posteingang.data?.offen,
    eingereicht: belege.data?.belege.filter((b) => b.entwurfStatus === 'eingereicht').length,
    auslagen: offeneBelege && {
      anzahl: offeneBelege.reduce((s, m) => s + m.belege.length, 0),
      summeCent: offeneBelege.reduce((s, m) => s + m.summeCent, 0),
    },
    sumupTage: sumup.data && new Set(sumup.data.gruppen.map((g) => g.geschaeftstag)).size,
    zaehlungen: kassen.data?.reduce((s, k) => s + k.offeneZaehlungen, 0),
    ueberfaellig: rechnungen.data?.ueberfaelligAnzahl,
    festschreiben: monat ? { monat, faellig: festschreibungFaellig(monat, heuteBerlin()) } : null,
  });

  return (
    // As wide as two tiles of the grid below (FinanzenPage): 2 columns from sm, 4 from lg.
    <Paper withBorder p="md" maw={{ lg: 'calc(50% - var(--mantine-spacing-md) / 2)' }}>
      <Stack gap="xs">
        <Title order={3}>Zu erledigen</Title>
        {liste.map((a) => (
          <Anchor key={a.to} component={Link} to={a.to} underline="never" c="inherit">
            <Group gap="sm" wrap="nowrap" mih={42}>
              <Text fw={700} miw={32} ta="right" c={a.hervorheben ? 'orange.8' : undefined}>
                {a.anzahl}
              </Text>
              <Text
                flex={1}
                fw={a.hervorheben ? 700 : undefined}
                c={a.hervorheben ? 'orange.8' : undefined}
              >
                {a.text}
              </Text>
              <IconChevronRight size={18} />
            </Group>
          </Anchor>
        ))}
        {fehler && <Alert color="red">Einiges konnte nicht geladen werden.</Alert>}
        {laedt && <Loader size="sm" aria-label="Wird geladen" />}
        {!laedt && !fehler && liste.length === 0 && <Text c="dimmed">Nichts offen.</Text>}
      </Stack>
    </Paper>
  );
}
