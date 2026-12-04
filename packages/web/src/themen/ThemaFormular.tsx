import {
  Alert,
  Button,
  Group,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  THEMA_ABSCHNITTE,
  THEMA_ABSCHNITT_LABELS,
  THEMA_BESCHREIBUNG_MAX,
  THEMA_TITEL_MAX,
  themaEingabeSchema,
  type ThemaAbschnitt,
  type ThemaDetailDto,
} from '@c4/shared';
import { fehlerText } from '../warenApi';
import { zodFeldFehler } from '../zodFehler';
import { useThemaSpeichern } from './themenDaten';

/** Form to submit a Thema or edit an open one. After saving it replaces itself with the detail page. */
export function ThemaFormular({ thema }: Readonly<{ thema?: ThemaDetailDto }>) {
  const navigate = useNavigate();
  const speichern = useThemaSpeichern(thema?.id);
  const [titel, setTitel] = useState(thema?.titel ?? '');
  const [beschreibung, setBeschreibung] = useState(thema?.beschreibung ?? '');
  const [abschnitt, setAbschnitt] = useState<ThemaAbschnitt>(thema?.abschnitt ?? 'gegenwaertiges');
  const [fehler, setFehler] = useState<Record<string, string>>({});
  const [apiFehler, setApiFehler] = useState<string | null>(null);

  const absenden = async () => {
    const ergebnis = themaEingabeSchema.safeParse({ titel, beschreibung, abschnitt });
    const felder = zodFeldFehler(ergebnis);
    setFehler(felder);
    setApiFehler(null);
    if (!ergebnis.success) return;
    try {
      const neu = await speichern.mutateAsync(ergebnis.data);
      navigate(`/themen/${encodeURIComponent(neu.id)}`, { replace: true });
    } catch (e) {
      setApiFehler(fehlerText(e));
    }
  };

  return (
    <Stack maw={{ base: '100%', md: 720 }}>
      <TextInput
        label="Titel"
        value={titel}
        onChange={(e) => setTitel(e.currentTarget.value)}
        maxLength={THEMA_TITEL_MAX}
        error={fehler.titel}
        data-autofocus
        required
      />
      <Textarea
        label="Beschreibung"
        description="Optional: Worum geht es, was soll besprochen oder entschieden werden?"
        value={beschreibung}
        onChange={(e) => setBeschreibung(e.currentTarget.value)}
        maxLength={THEMA_BESCHREIBUNG_MAX}
        autosize
        minRows={4}
        maxRows={16}
        error={fehler.beschreibung}
      />
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Abschnitt im Protokoll
        </Text>
        <SegmentedControl
          fullWidth
          size="md"
          value={abschnitt}
          onChange={(v) => setAbschnitt(v as ThemaAbschnitt)}
          data={THEMA_ABSCHNITTE.map((a) => ({ value: a, label: THEMA_ABSCHNITT_LABELS[a] }))}
        />
      </Stack>
      {apiFehler && <Alert color="red">{apiFehler}</Alert>}
      <Group>
        <Button size="md" onClick={absenden} loading={speichern.isPending}>
          {thema ? 'Speichern' : 'Thema einreichen'}
        </Button>
        <Button size="md" variant="default" onClick={() => navigate(-1)}>
          Abbrechen
        </Button>
      </Group>
    </Stack>
  );
}
