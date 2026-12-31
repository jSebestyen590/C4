import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconDownload, IconExternalLink, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PROTOKOLL_ARTEN, type ProtokollArchivDto } from '@c4/shared';
import { type Aktion, DetailAktionen, TitelZeile } from '../AktionsMenue';
import { useAuth } from '../auth';
import { BestaetigenDialog } from '../BestaetigenDialog';
import { DatumFeld } from '../DatumFeld';
import { PROTOKOLL_ART_LABELS } from '../i18n';
import { tagAnzeigen } from '../kalenderZeit';
import { ListenSelect } from '../ListenSelect';
import {
  useProtokollArchiv,
  useProtokollArchivAendern,
  useProtokollArchivLoeschen,
} from '../protokollDaten';
import { fehlerText } from '../warenApi';
import { PdfSeiten } from '../PdfSeiten';
import { ZurueckLink } from '../ZurueckLink';

function BearbeitenDialog({
  archiv,
  onClose,
}: Readonly<{ archiv: ProtokollArchivDto; onClose: () => void }>) {
  const aendern = useProtokollArchivAendern();
  const [datum, setDatum] = useState(archiv.datum);
  const [art, setArt] = useState<string>(archiv.art);
  const [titel, setTitel] = useState(archiv.titel);
  const [fehler, setFehler] = useState<string | null>(null);

  const speichern = async () => {
    if (!titel.trim()) return setFehler('Bitte gib einen Titel ein.');
    if (!datum) return setFehler('Bitte wähle ein Datum.');
    setFehler(null);
    try {
      await aendern.mutateAsync({
        id: archiv.id,
        daten: { datum, art: art as ProtokollArchivDto['art'], titel: titel.trim() },
      });
      onClose();
    } catch (e) {
      setFehler(fehlerText(e));
    }
  };

  return (
    <Modal opened onClose={onClose} title="Archiv-Protokoll bearbeiten">
      <Stack>
        <TextInput
          label="Titel"
          size="md"
          value={titel}
          onChange={(e) => setTitel(e.currentTarget.value)}
          data-autofocus
        />
        <DatumFeld label="Datum" value={datum} onWert={setDatum} loeschbar={false} />
        <ListenSelect
          label="Art"
          size="md"
          allowDeselect={false}
          data={PROTOKOLL_ARTEN.map((a) => ({ value: a, label: PROTOKOLL_ART_LABELS[a] }))}
          value={art}
          onChange={(v) => v && setArt(v)}
        />
        {fehler && <Alert color="red">{fehler}</Alert>}
        <Group grow preventGrowOverflow={false}>
          <Button variant="default" onClick={onClose}>
            Abbrechen
          </Button>
          <Button loading={aendern.isPending} onClick={() => void speichern()}>
            Speichern
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** An archived protocol PDF: metadata, download and the pages; with write access also edit and delete. */
export function ProtokollArchivPage() {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const seiteParam = Number(params.get('seite'));
  const seite = Number.isInteger(seiteParam) && seiteParam > 0 ? seiteParam : undefined;
  const { can } = useAuth();
  const navigate = useNavigate();
  const archiv = useProtokollArchiv(id);
  const loeschen = useProtokollArchivLoeschen();
  const [dialog, setDialog] = useState<'bearbeiten' | 'loeschen' | null>(null);

  const a = archiv.data;
  const aktionen: Aktion[] = [
    {
      text: 'Löschen',
      icon: <IconTrash size={16} />,
      color: 'red',
      onClick: () => setDialog('loeschen'),
    },
  ];

  return (
    <Stack maw="60rem">
      <ZurueckLink to="/protokolle">Protokolle</ZurueckLink>
      {archiv.isPending && <Loader m="md" aria-label="Protokoll wird geladen" />}
      {archiv.isError && <Alert color="red">Das Protokoll konnte nicht geladen werden.</Alert>}
      {a && (
        <>
          <TitelZeile
            aktionen={
              can('protokolle:schreiben') && (
                <DetailAktionen
                  bearbeiten={{ onClick: () => setDialog('bearbeiten') }}
                  aktionen={aktionen}
                  label="Weitere Aktionen"
                />
              )
            }
          >
            <Stack gap={4}>
              <Title order={2} style={{ overflowWrap: 'anywhere' }}>
                {a.titel}
              </Title>
              <Group gap="xs">
                <Badge color="gray" variant="light">
                  Archiv
                </Badge>
                <Text size="sm" c="dimmed">
                  {tagAnzeigen(`${a.datum}T12:00:00Z`)} · {PROTOKOLL_ART_LABELS[a.art]}
                </Text>
              </Group>
              <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                Datei: {a.dateiname}
              </Text>
            </Stack>
          </TitelZeile>
          <Group gap="xs">
            <Button
              component="a"
              href={a.url}
              target="_blank"
              rel="noreferrer"
              variant="default"
              leftSection={<IconExternalLink size={18} />}
            >
              PDF öffnen
            </Button>
            <Button
              component="a"
              href={a.url}
              download={a.dateiname}
              variant="default"
              leftSection={<IconDownload size={18} />}
            >
              Herunterladen
            </Button>
          </Group>
          <PdfSeiten url={a.url} seite={seite} />
          {dialog === 'bearbeiten' && (
            <BearbeitenDialog archiv={a} onClose={() => setDialog(null)} />
          )}
          {dialog === 'loeschen' && (
            <BestaetigenDialog
              titel="Archiv-Protokoll löschen"
              bestaetigenText="Löschen"
              onClose={() => setDialog(null)}
              onBestaetigt={async () => {
                await loeschen.mutateAsync(a.id);
                void navigate('/protokolle', { replace: true });
              }}
            >
              <Text>Das PDF wird endgültig gelöscht.</Text>
            </BestaetigenDialog>
          )}
        </>
      )}
    </Stack>
  );
}
