import { Alert, Button, Group, Stack, TextInput, Textarea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  THEMA_BESCHREIBUNG_MAX,
  THEMA_TITEL_MAX,
  themaEingabeSchema,
  type ThemaDetailDto,
} from '@c4/shared';
import { useGeaendert } from '../startwerte';
import { useVerwerfenWarnung } from '../useVerwerfenWarnung';
import { fehlerText } from '../warenApi';
import { zodFeldFehler } from '../zodFehler';
import { useThemaSpeichern } from './themenDaten';

/** Form to submit a Thema or edit an open one. After saving it replaces itself with the detail page. */
export function ThemaFormular({ thema }: Readonly<{ thema?: ThemaDetailDto }>) {
  const navigate = useNavigate();
  const speichern = useThemaSpeichern(thema?.id);
  const [titel, setTitel] = useState(thema?.titel ?? '');
  const [beschreibung, setBeschreibung] = useState(thema?.beschreibung ?? '');
  const [fehler, setFehler] = useState<Record<string, string>>({});
  const [apiFehler, setApiFehler] = useState<string | null>(null);
  const warnung = useVerwerfenWarnung(useGeaendert({ titel, beschreibung }));

  const absenden = async () => {
    const ergebnis = themaEingabeSchema.safeParse({ titel, beschreibung });
    const felder = zodFeldFehler(ergebnis);
    setFehler(felder);
    setApiFehler(null);
    if (!ergebnis.success) return;
    try {
      const neu = await speichern.mutateAsync(ergebnis.data);
      warnung.abgeschlossen();
      notifications.show({
        color: 'green',
        message: thema ? 'Das Thema wurde gespeichert.' : 'Das Thema wurde eingereicht.',
      });
      navigate(`/themen/${encodeURIComponent(neu.id)}`, { replace: true });
    } catch (e) {
      setApiFehler(fehlerText(e));
    }
  };

  return (
    <Stack maw={{ base: '100%', md: 720 }}>
      {warnung.dialog}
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
      {apiFehler && <Alert color="red">{apiFehler}</Alert>}
      <Group grow preventGrowOverflow={false}>
        <Button size="md" variant="default" onClick={() => navigate(-1)}>
          Abbrechen
        </Button>
        <Button size="md" onClick={absenden} loading={speichern.isPending}>
          {thema ? 'Speichern' : 'Thema einreichen'}
        </Button>
      </Group>
    </Stack>
  );
}
