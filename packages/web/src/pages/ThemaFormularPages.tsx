import { Alert, Loader, Stack, Title } from '@mantine/core';
import { useParams } from 'react-router-dom';
import { ThemaFormular } from '../themen/ThemaFormular';
import { useThema } from '../themen/themenDaten';
import { ZurueckLink } from '../ZurueckLink';

/** `/themen/neu`: submit a Thema. */
export function ThemaNeuPage() {
  return (
    <Stack>
      <ZurueckLink to="/themen">Alle Themen</ZurueckLink>
      <Title order={2}>Thema einreichen</Title>
      <ThemaFormular />
    </Stack>
  );
}

/** `/themen/:id/bearbeiten`: edit an open Thema (submitter or `themen:verwalten`). */
export function ThemaBearbeitenPage() {
  const { id } = useParams<{ id: string }>();
  const thema = useThema(id);
  const zurueck = (
    <ZurueckLink to={`/themen/${encodeURIComponent(id ?? '')}`}>Zum Thema</ZurueckLink>
  );
  if (thema.isPending) return <Loader m="md" aria-label="Thema wird geladen" />;
  if (thema.isError || !thema.data) {
    return (
      <Stack>
        {zurueck}
        <Alert color="red">Das Thema konnte nicht geladen werden.</Alert>
      </Stack>
    );
  }
  if (!thema.data.kannBearbeiten) {
    return (
      <Stack>
        {zurueck}
        <Alert color="yellow">
          Dieses Thema kann nicht bearbeitet werden (abgeschlossen oder nicht von dir).
        </Alert>
      </Stack>
    );
  }
  return (
    <Stack>
      {zurueck}
      <Title order={2}>Thema bearbeiten</Title>
      <ThemaFormular thema={thema.data} />
    </Stack>
  );
}
