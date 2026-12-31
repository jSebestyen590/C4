import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Image,
  Loader,
  Paper,
  Progress,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import type { JSONContent } from '@tiptap/react';
import {
  IconArrowDown,
  IconArrowUp,
  IconPhotoPlus,
  IconPlus,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ANLEITUNG_BESCHREIBUNG_MAX,
  ANLEITUNG_BILDER_JE_SCHRITT_MAX,
  ANLEITUNG_SCHRITTE_MAX,
  ANLEITUNG_SCHRITT_TITEL_MAX,
  ANLEITUNG_TITEL_MAX,
  anleitungSpeichernSchema,
  type Anleitung,
  type AnleitungBild,
} from '@c4/shared';
import {
  anleitungLink,
  useAnleitung,
  useAnleitungBildHochladen,
  useAnleitungSpeichern,
} from '../anleitungDaten';
import { leererInhalt } from '../anleitungLogik';
import { BILD_FEHLER, istBilddatei } from '../bildLogik';
import { RichTextEditor } from '../RichTextEditor';
import { useVerwerfenWarnung } from '../useVerwerfenWarnung';
import { ApiFehler, fehlerText } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';
import { zodFeldFehler } from '../zodFehler';

interface Hochladen {
  id: string;
  name: string;
  anteil: number;
}

interface SchrittEntwurf {
  /** Stable key of the card (also keeps the uncontrolled editor when steps are moved). */
  key: string;
  titel: string;
  inhalt: JSONContent;
  bilder: AnleitungBild[];
  hochladen: Hochladen[];
  fehler: string | null;
}

const neuerSchritt = (): SchrittEntwurf => ({
  key: crypto.randomUUID(),
  titel: '',
  inhalt: leererInhalt() as JSONContent,
  bilder: [],
  hochladen: [],
  fehler: null,
});

const ausAnleitung = (a: Anleitung): SchrittEntwurf[] =>
  a.schritte.map((s) => ({
    key: s.id,
    titel: s.titel ?? '',
    inhalt: s.inhalt as JSONContent,
    bilder: s.bilder,
    hochladen: [],
    fehler: null,
  }));

const momentaufnahme = (titel: string, beschreibung: string, schritte: SchrittEntwurf[]) =>
  JSON.stringify({
    titel,
    beschreibung,
    schritte: schritte.map((s) => [s.titel, s.inhalt, s.bilder.map((b) => b.schluessel)]),
  });

function SchrittKarte({
  nummer,
  anzahl,
  schritt,
  onAendern,
  onVerschieben,
  onEntfernen,
  onBilder,
}: Readonly<{
  nummer: number;
  anzahl: number;
  schritt: SchrittEntwurf;
  onAendern: (teil: Partial<SchrittEntwurf>) => void;
  onVerschieben: (richtung: -1 | 1) => void;
  onEntfernen: () => void;
  onBilder: (dateien: File[]) => void;
}>) {
  const dateiFeld = useRef<HTMLInputElement>(null);
  const belegt = schritt.bilder.length + schritt.hochladen.length;
  return (
    <Paper withBorder p="md">
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Text fw={700}>Schritt {nummer}</Text>
          <Group gap={4} wrap="nowrap">
            <ActionIcon
              variant="default"
              size={42}
              aria-label={`Schritt ${nummer} nach oben`}
              disabled={nummer === 1}
              onClick={() => onVerschieben(-1)}
            >
              <IconArrowUp size={20} />
            </ActionIcon>
            <ActionIcon
              variant="default"
              size={42}
              aria-label={`Schritt ${nummer} nach unten`}
              disabled={nummer === anzahl}
              onClick={() => onVerschieben(1)}
            >
              <IconArrowDown size={20} />
            </ActionIcon>
            <ActionIcon
              variant="subtle"
              color="red"
              size={42}
              aria-label={`Schritt ${nummer} entfernen`}
              onClick={onEntfernen}
            >
              <IconTrash size={20} />
            </ActionIcon>
          </Group>
        </Group>
        <TextInput
          label="Titel (optional)"
          maxLength={ANLEITUNG_SCHRITT_TITEL_MAX}
          value={schritt.titel}
          onChange={(e) => onAendern({ titel: e.currentTarget.value })}
        />
        <RichTextEditor
          wert={schritt.inhalt}
          onChange={(inhalt) => onAendern({ inhalt })}
          ariaLabel={`Text von Schritt ${nummer}`}
          placeholder="Was ist in diesem Schritt zu tun?"
        />
        {(schritt.bilder.length > 0 || schritt.hochladen.length > 0) && (
          <Group gap="sm" align="flex-start">
            {schritt.bilder.map((b) => (
              <div key={b.schluessel} style={{ position: 'relative' }}>
                <Image src={b.url} alt="" w={96} h={96} radius="sm" fit="cover" />
                <ActionIcon
                  color="red"
                  variant="filled"
                  size={42}
                  aria-label="Bild entfernen"
                  style={{ position: 'absolute', top: -8, right: -8 }}
                  onClick={() =>
                    onAendern({
                      bilder: schritt.bilder.filter((x) => x.schluessel !== b.schluessel),
                    })
                  }
                >
                  <IconX size={18} />
                </ActionIcon>
              </div>
            ))}
            {schritt.hochladen.map((h) => (
              <Stack key={h.id} gap={4} w={96} h={96} justify="center">
                <Loader size="sm" />
                <Progress value={h.anteil * 100} aria-label={`Upload ${h.name}`} />
              </Stack>
            ))}
          </Group>
        )}
        {schritt.fehler && (
          <Alert color="red" withCloseButton onClose={() => onAendern({ fehler: null })}>
            {schritt.fehler}
          </Alert>
        )}
        <input
          ref={dateiFeld}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            onBilder([...(e.currentTarget.files ?? [])]);
            e.currentTarget.value = '';
          }}
        />
        <Button
          variant="default"
          leftSection={<IconPhotoPlus size={18} />}
          disabled={belegt >= ANLEITUNG_BILDER_JE_SCHRITT_MAX}
          onClick={() => dateiFeld.current?.click()}
          style={{ alignSelf: 'flex-start' }}
        >
          Bilder hinzufügen ({belegt}/{ANLEITUNG_BILDER_JE_SCHRITT_MAX})
        </Button>
      </Stack>
    </Paper>
  );
}

function AnleitungFormular({
  anleitung,
  onNeuLaden,
}: Readonly<{ anleitung: Anleitung; onNeuLaden: () => void }>) {
  const navigate = useNavigate();
  const speichern = useAnleitungSpeichern(anleitung.id);
  const bildHochladen = useAnleitungBildHochladen(anleitung.id);
  const [titel, setTitel] = useState(anleitung.titel);
  const [beschreibung, setBeschreibung] = useState(anleitung.beschreibung ?? '');
  const [schritte, setSchritte] = useState(() => ausAnleitung(anleitung));
  const [start] = useState(() => momentaufnahme(titel, beschreibung, schritte));
  const [fehler, setFehler] = useState<Record<string, string>>({});
  const [meldung, setMeldung] = useState<string | null>(null);
  const [konflikt, setKonflikt] = useState(false);

  const laedtHoch = schritte.some((s) => s.hochladen.length > 0);
  const ungespeichert = momentaufnahme(titel, beschreibung, schritte) !== start;
  const warnung = useVerwerfenWarnung(ungespeichert);

  const aendern = (key: string, teil: Partial<SchrittEntwurf>) =>
    setSchritte((alt) => alt.map((s) => (s.key === key ? { ...s, ...teil } : s)));
  const verschieben = (index: number, richtung: -1 | 1) =>
    setSchritte((alt) => {
      const ziel = index + richtung;
      if (ziel < 0 || ziel >= alt.length) return alt;
      const neu = [...alt];
      const [bewegt] = neu.splice(index, 1);
      neu.splice(ziel, 0, bewegt!);
      return neu;
    });

  const bilderHinzufuegen = (key: string, dateien: File[]) => {
    const schritt = schritte.find((s) => s.key === key);
    if (!schritt) return;
    const frei = ANLEITUNG_BILDER_JE_SCHRITT_MAX - schritt.bilder.length - schritt.hochladen.length;
    const gewaehlt = dateien.slice(0, Math.max(0, frei));
    const probleme: string[] = [];
    if (dateien.length > gewaehlt.length) {
      probleme.push(`Ein Schritt darf höchstens ${ANLEITUNG_BILDER_JE_SCHRITT_MAX} Bilder haben.`);
    }
    const bilder = gewaehlt.filter((d) => {
      if (istBilddatei(d)) return true;
      probleme.push(BILD_FEHLER.keinBild);
      return false;
    });
    const laeufe = bilder.map((d) => ({ id: crypto.randomUUID(), name: d.name, anteil: 0 }));
    setSchritte((alt) =>
      alt.map((s) =>
        s.key === key
          ? { ...s, hochladen: [...s.hochladen, ...laeufe], fehler: probleme[0] ?? null }
          : s,
      ),
    );
    bilder.forEach((datei, i) => {
      const lauf = laeufe[i]!;
      const fertig = (teil: (s: SchrittEntwurf) => Partial<SchrittEntwurf>) =>
        setSchritte((alt) =>
          alt.map((s) =>
            s.key === key
              ? {
                  ...s,
                  ...teil(s),
                  hochladen: s.hochladen.filter((h) => h.id !== lauf.id),
                }
              : s,
          ),
        );
      bildHochladen(datei, (anteil) =>
        setSchritte((alt) =>
          alt.map((s) =>
            s.key === key
              ? {
                  ...s,
                  hochladen: s.hochladen.map((h) => (h.id === lauf.id ? { ...h, anteil } : h)),
                }
              : s,
          ),
        ),
      )
        .then((schluessel) => {
          // The preview needs a readable URL: use the local file until the page is reloaded.
          const url = URL.createObjectURL(datei);
          fertig((s) => ({ bilder: [...s.bilder, { schluessel, url }] }));
        })
        .catch((e: unknown) => fertig(() => ({ fehler: fehlerText(e, BILD_FEHLER.hochladen) })));
    });
  };

  const absenden = async () => {
    setMeldung(null);
    setKonflikt(false);
    const ergebnis = anleitungSpeichernSchema.safeParse({
      titel,
      beschreibung,
      geaendertAm: anleitung.geaendertAm,
      schritte: schritte.map((s) => ({
        titel: s.titel,
        inhalt: s.inhalt,
        bilder: s.bilder.map((b) => b.schluessel),
      })),
    });
    setFehler(zodFeldFehler(ergebnis));
    if (!ergebnis.success) {
      setMeldung(ergebnis.error.issues[0]?.message ?? 'Bitte prüfe deine Eingaben.');
      return;
    }
    try {
      await speichern.mutateAsync(ergebnis.data);
      warnung.ohneWarnung(() => {
        warnung.abgeschlossen();
        void navigate(anleitungLink(anleitung.id));
      });
    } catch (e) {
      if (e instanceof ApiFehler && e.status === 409) setKonflikt(true);
      else setMeldung(fehlerText(e));
    }
  };

  return (
    <Stack maw="50rem">
      <ZurueckLink to={anleitungLink(anleitung.id)}>Anleitung</ZurueckLink>
      <Title order={2}>Anleitung bearbeiten</Title>
      <TextInput
        label="Titel"
        required
        maxLength={ANLEITUNG_TITEL_MAX}
        value={titel}
        onChange={(e) => setTitel(e.currentTarget.value)}
        error={fehler.titel}
      />
      <Textarea
        label="Beschreibung"
        autosize
        minRows={3}
        maxLength={ANLEITUNG_BESCHREIBUNG_MAX}
        value={beschreibung}
        onChange={(e) => setBeschreibung(e.currentTarget.value)}
        error={fehler.beschreibung}
      />
      <Title order={3}>Schritte</Title>
      {schritte.length === 0 && <Text c="dimmed">Noch kein Schritt.</Text>}
      {schritte.map((s, i) => (
        <SchrittKarte
          key={s.key}
          nummer={i + 1}
          anzahl={schritte.length}
          schritt={s}
          onAendern={(teil) => aendern(s.key, teil)}
          onVerschieben={(r) => verschieben(i, r)}
          onEntfernen={() => setSchritte((alt) => alt.filter((x) => x.key !== s.key))}
          onBilder={(d) => bilderHinzufuegen(s.key, d)}
        />
      ))}
      <Button
        variant="default"
        leftSection={<IconPlus size={18} />}
        disabled={schritte.length >= ANLEITUNG_SCHRITTE_MAX}
        onClick={() => setSchritte((alt) => [...alt, neuerSchritt()])}
      >
        Schritt hinzufügen
      </Button>
      {konflikt && (
        <Alert color="yellow" title="Inzwischen geändert">
          <Stack gap="xs" align="flex-start">
            <Text>
              Jemand hat die Anleitung in der Zwischenzeit gespeichert. Lade sie neu, um den
              aktuellen Stand zu sehen. Deine Änderungen hier gehen dabei verloren.
            </Text>
            <Button color="yellow" onClick={onNeuLaden}>
              Neu laden
            </Button>
          </Stack>
        </Alert>
      )}
      {meldung && <Alert color="red">{meldung}</Alert>}
      <Button loading={speichern.isPending} disabled={laedtHoch} onClick={() => void absenden()}>
        {laedtHoch ? 'Bilder werden hochgeladen …' : 'Speichern'}
      </Button>
      {warnung.dialog}
    </Stack>
  );
}

/** Edit form of one Anleitung (title, description, steps with rich text and images). */
export function AnleitungBearbeitenPage() {
  const { id } = useParams<{ id: string }>();
  const abfrage = useAnleitung(id);
  const [version, setVersion] = useState(0);
  const a = abfrage.data;
  return (
    <>
      {abfrage.isPending && <Loader m="md" aria-label="Anleitung wird geladen" />}
      {abfrage.isError && (
        <Stack maw="40rem">
          <ZurueckLink to="/anleitungen">Anleitungen</ZurueckLink>
          <Alert color="red">Die Anleitung konnte nicht geladen werden.</Alert>
        </Stack>
      )}
      {a && (
        <AnleitungFormular
          key={`${a.geaendertAm}-${version}`}
          anleitung={a}
          onNeuLaden={() => void abfrage.refetch().then(() => setVersion((v) => v + 1))}
        />
      )}
    </>
  );
}
