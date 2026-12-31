import { Alert, Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { rechnungsempfaengerEingabeSchema, type RechnungsempfaengerDto } from '@c4/shared';
import { AdressFelder } from './AdressFelder';
import { useApi } from './api';
import { jsonOderFehler } from './finanzenDaten';
import { HILFE } from './finanzenHilfe';
import { FeldLabel } from './InfoHinweis';
import { fehlerText } from './warenApi';

/**
 * Creates an external Rechnungsempfänger (name, address fields, optional Käuferreferenz, email and USt-IdNr.) or,
 * with `empfaenger`, edits one. `onGespeichert` gets the id (the Rechnung form selects it).
 */
export function RechnungsempfaengerDialog({
  empfaenger,
  name = '',
  onGespeichert,
  onClose,
}: Readonly<{
  empfaenger?: RechnungsempfaengerDto;
  /** Preset name of a new recipient (the typed search text). */
  name?: string;
  onGespeichert: (id: string) => void;
  onClose: () => void;
}>) {
  const api = useApi();
  const qc = useQueryClient();
  const [werte, setWerte] = useState({
    name: empfaenger?.name ?? name,
    strasse: empfaenger?.strasse ?? '',
    plz: empfaenger?.plz ?? '',
    ort: empfaenger?.ort ?? '',
    land: empfaenger?.land ?? 'DE',
    kaeuferreferenz: empfaenger?.kaeuferreferenz ?? '',
    email: empfaenger?.email ?? '',
    ustId: empfaenger?.ustId ?? '',
  });
  const [versucht, setVersucht] = useState(false);
  const setze = (feld: keyof typeof werte, wert: string) =>
    setWerte((w) => ({ ...w, [feld]: wert }));

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () => {
      if (!eingabe.success) throw new Error('Bitte fülle die Pflichtfelder aus.');
      const json = eingabe.data;
      if (empfaenger) {
        await jsonOderFehler(
          await api.finanzen.rechnungsempfaenger[':id'].$put({
            param: { id: empfaenger.id },
            json,
          }),
        );
        return empfaenger.id;
      }
      return (
        await jsonOderFehler<{ id: string }>(await api.finanzen.rechnungsempfaenger.$post({ json }))
      ).id;
    },
    onSuccess: async (id) => {
      await qc.invalidateQueries({ queryKey: ['finanzen', 'rechnungsempfaenger'] });
      onGespeichert(id);
      onClose();
    },
  });
  const eingabe = rechnungsempfaengerEingabeSchema.safeParse({
    ...werte,
    name: werte.name.trim(),
    land: werte.land.trim() || 'DE',
  });
  const fehler = (feld: string): string | undefined =>
    versucht && !eingabe.success
      ? eingabe.error.issues.find((i) => i.path[0] === feld)?.message
      : undefined;

  return (
    <Modal
      opened
      onClose={speichern.isPending ? () => undefined : onClose}
      title={empfaenger ? 'Empfänger bearbeiten' : 'Empfänger anlegen'}
      size="lg"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setVersucht(true);
          if (eingabe.success) speichern.mutate();
        }}
      >
        <Stack>
          <TextInput
            label="Name"
            maxLength={120}
            value={werte.name}
            onChange={(e) => setze('name', e.currentTarget.value)}
            error={fehler('name')}
            data-autofocus
          />
          <AdressFelder
            werte={werte}
            onAendern={(patch) => setWerte((w) => ({ ...w, ...patch }))}
            fehler={{
              strasse: fehler('strasse'),
              plz: fehler('plz'),
              ort: fehler('ort'),
              land: fehler('land'),
            }}
          />
          <TextInput
            label={
              <FeldLabel
                text="Käuferreferenz (optional)"
                hilfe={HILFE.rechnungen.kaeuferreferenz}
              />
            }
            description="Leitweg-ID oder Bestellzeichen, falls der Empfänger eine verlangt."
            maxLength={100}
            value={werte.kaeuferreferenz}
            onChange={(e) => setze('kaeuferreferenz', e.currentTarget.value)}
            error={fehler('kaeuferreferenz')}
          />
          <TextInput
            label="E-Mail (optional)"
            type="email"
            maxLength={200}
            value={werte.email}
            onChange={(e) => setze('email', e.currentTarget.value)}
            error={fehler('email')}
          />
          <TextInput
            label="USt-IdNr. (optional)"
            maxLength={40}
            value={werte.ustId}
            onChange={(e) => setze('ustId', e.currentTarget.value)}
          />
          {speichern.isError && (
            <Alert color="red">
              {fehlerText(speichern.error, 'Das Speichern ist fehlgeschlagen.')}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={speichern.isPending}>
              Abbrechen
            </Button>
            <Button type="submit" loading={speichern.isPending}>
              {empfaenger ? 'Speichern' : 'Anlegen'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
