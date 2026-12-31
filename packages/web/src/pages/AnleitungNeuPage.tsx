import { Alert, Button, Stack, Textarea, TextInput, Title } from '@mantine/core';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ANLEITUNG_BESCHREIBUNG_MAX, ANLEITUNG_TITEL_MAX, anleitungNeuSchema } from '@c4/shared';
import { anleitungLink, useAnleitungAnlegen } from '../anleitungDaten';
import { useGeaendert } from '../startwerte';
import { useVerwerfenWarnung } from '../useVerwerfenWarnung';
import { fehlerText } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';
import { zodFeldFehler } from '../zodFehler';

/** Title and description of a new Anleitung; the steps are added in the editor that opens next. */
export function AnleitungNeuPage() {
  const navigate = useNavigate();
  const anlegen = useAnleitungAnlegen();
  const [titel, setTitel] = useState('');
  const [beschreibung, setBeschreibung] = useState('');
  const [fehler, setFehler] = useState<Record<string, string>>({});
  const [meldung, setMeldung] = useState<string | null>(null);
  const warnung = useVerwerfenWarnung(useGeaendert({ titel, beschreibung }));

  const absenden = async () => {
    const ergebnis = anleitungNeuSchema.safeParse({ titel, beschreibung });
    setFehler(zodFeldFehler(ergebnis));
    if (!ergebnis.success) return;
    setMeldung(null);
    try {
      const id = await anlegen.mutateAsync(ergebnis.data);
      warnung.abgeschlossen();
      void navigate(`${anleitungLink(id)}/bearbeiten`, { replace: true });
    } catch (e) {
      setMeldung(fehlerText(e));
    }
  };

  return (
    <Stack maw="40rem">
      {warnung.dialog}
      <ZurueckLink to="/anleitungen">Anleitungen</ZurueckLink>
      <Title order={2}>Anleitung anlegen</Title>
      <TextInput
        label="Titel"
        required
        maxLength={ANLEITUNG_TITEL_MAX}
        value={titel}
        onChange={(e) => setTitel(e.currentTarget.value)}
        error={fehler.titel}
        data-autofocus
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
      {meldung && <Alert color="red">{meldung}</Alert>}
      <Button loading={anlegen.isPending} onClick={() => void absenden()}>
        Anlegen und Schritte erfassen
      </Button>
    </Stack>
  );
}
