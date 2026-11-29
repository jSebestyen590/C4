import {
  Alert,
  Anchor,
  Button,
  Group,
  Modal,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  KOMMENTAR_MAX,
  externeEingabeSchema,
  schichtBezeichnung,
  type DienstformDto,
  type EventDto,
  type SchichtDto,
} from '@c4/shared';
import { useApi } from './api';
import { kalenderInvalidieren, useExterne } from './kalenderDaten';
import { personAnzeigename } from './KalenderAnzeige';
import { ListenMultiSelect } from './ListenSelect';
import { anzeigename } from './mitglied';
import { mitgliedOptionen, useMitgliederListe } from './organisator';
import { fehlerText, pruefen } from './warenApi';

export type EintragModus = 'selbst' | 'extern' | 'mitglied';

const TITEL: Record<EintragModus, string> = {
  selbst: 'Eintragen',
  extern: 'Externe Person eintragen',
  mitglied: 'Mitglied eintragen',
};

/**
 * Choose a Dienstform (Betrieb only, limited to the Bedarfe of the Schicht; a single one is preset
 * and shown as text), a comment and, if needed, who.
 */
export function DienstEintragenModal({
  schicht,
  eventBeginn,
  modus,
  dienstformen,
  nichtVerfuegbar,
  onClose,
}: Readonly<{
  schicht: SchichtDto;
  /** Start of the event, to show the weekday of Schichten on another day. */
  eventBeginn: string;
  modus: EintragModus;
  dienstformen: Map<string, DienstformDto>;
  /** Members who declared themselves unavailable for the event. */
  nichtVerfuegbar: EventDto['nichtVerfuegbar'];
  onClose: () => void;
}>) {
  const api = useApi();
  const qc = useQueryClient();
  // Aufbau/Putzen have no Dienstform; a Betrieb with a single Dienstform needs no choice either.
  const mitDienstform = schicht.art === 'betrieb';
  const optionen = schicht.bedarfe.map((b) => ({
    value: b.dienstformId,
    label: dienstformen.get(b.dienstformId)?.name ?? 'Dienst',
  }));
  const [dienstformId, setDienstformId] = useState<string | null>(
    optionen.length === 1 ? optionen[0]!.value : null,
  );
  const [kommentar, setKommentar] = useState('');
  const [mitgliedSubs, setMitgliedSubs] = useState<string[]>([]);
  const [externIds, setExternIds] = useState<string[]>([]);
  const [neu, setNeu] = useState(false);
  const [neuWerte, setNeuWerte] = useState({ name: '', quelle: '', kontakt: '' });
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);

  const externe = useExterne();
  const mitglieder = useMitgliederListe();
  const bereitsEingetragen = new Set(
    schicht.dienste.flatMap((d) => (d.person.art === 'mitglied' ? [d.person.sub] : [])),
  );
  const bereitsExtern = new Set(
    schicht.dienste.flatMap((d) => (d.person.art === 'extern' ? [d.person.id] : [])),
  );

  const abgesagtSubs = new Set(nichtVerfuegbar.map((p) => p.sub));
  const gewaehlteAbsagen = nichtVerfuegbar.filter((p) => mitgliedSubs.includes(p.sub));

  const anzahlZiele =
    modus === 'mitglied'
      ? mitgliedSubs.length
      : modus === 'extern'
        ? externIds.length + (neu ? 1 : 0)
        : 1;

  /** Name of a chosen person for error messages (members by username). */
  const nameVon = (key: string): string => {
    if (modus === 'mitglied') {
      const m = mitglieder.data?.find((x) => x.sub === key);
      return m ? anzeigename(m) : 'Unbekannt';
    }
    return externe.data?.find((x) => x.id === key)?.name ?? 'Unbekannt';
  };

  const absenden = async () => {
    if (mitDienstform && !dienstformId) return setFehler('Bitte wähle eine Dienstform.');
    if (modus === 'mitglied' && mitgliedSubs.length === 0) {
      return setFehler('Bitte wähle mindestens ein Mitglied.');
    }
    if (modus === 'extern' && !neu && externIds.length === 0) {
      return setFehler('Bitte wähle mindestens eine Person.');
    }
    setFehler(null);
    setLaeuft(true);
    try {
      let ziele: string[] = modus === 'mitglied' ? mitgliedSubs : externIds;
      const namen = new Map<string, string>();
      if (modus === 'extern' && neu) {
        const geprueft = externeEingabeSchema.safeParse(neuWerte);
        if (!geprueft.success) {
          return setFehler(geprueft.error.issues[0]?.message ?? 'Ungültige Eingabe.');
        }
        const res = await api.kalender.externe.$post({ json: neuWerte });
        await pruefen(res);
        const neueId = ((await res.json()) as { id: string }).id;
        namen.set(neueId, neuWerte.name.trim());
        // The new person joins the selection (and stays in it if entering fails).
        ziele = [...externIds, neueId];
        setExternIds(ziele);
        setNeu(false);
        setNeuWerte({ name: '', quelle: '', kontakt: '' });
      }
      const fehlgeschlagen: string[] = [];
      const aufgehoben: string[] = [];
      let aufgehobenSelbst = false;
      for (const ziel of modus === 'selbst' ? [null] : ziele) {
        try {
          const res = await api.kalender.schichten[':id'].dienste.$post({
            param: { id: schicht.id },
            json: {
              ...(mitDienstform ? { dienstformId: dienstformId! } : {}),
              kommentar,
              ...(modus === 'mitglied' && ziel ? { mitgliedSub: ziel } : {}),
              ...(modus === 'extern' && ziel ? { externId: ziel } : {}),
            },
          });
          await pruefen(res);
          const antwort = (await res.json()) as { absageAufgehoben?: boolean };
          if (antwort.absageAufgehoben) {
            if (ziel === null) aufgehobenSelbst = true;
            else {
              const absage = nichtVerfuegbar.find((p) => p.sub === ziel);
              if (absage) aufgehoben.push(personAnzeigename(absage));
            }
          }
          if (modus === 'mitglied') setMitgliedSubs((l) => l.filter((x) => x !== ziel));
          if (modus === 'extern') setExternIds((l) => l.filter((x) => x !== ziel));
        } catch (e) {
          const grund = fehlerText(e, 'Der Eintrag war nicht möglich.');
          fehlgeschlagen.push(
            ziel === null ? grund : `${namen.get(ziel) ?? nameVon(ziel)}: ${grund}`,
          );
        }
      }
      await kalenderInvalidieren(qc);
      if (aufgehobenSelbst) {
        notifications.show({ color: 'green', message: 'Deine Absage wurde aufgehoben.' });
      } else if (aufgehoben.length === 1) {
        notifications.show({
          color: 'green',
          message: `Die Absage von ${aufgehoben[0]} wurde aufgehoben.`,
        });
      } else if (aufgehoben.length > 1) {
        notifications.show({
          color: 'green',
          message: `Die Absagen von ${aufgehoben.join(', ')} wurden aufgehoben.`,
        });
      }
      if (fehlgeschlagen.length > 0) {
        setFehler(
          modus === 'selbst'
            ? fehlgeschlagen[0]!
            : `Nicht eingetragen: ${fehlgeschlagen.join(' · ')}`,
        );
      } else onClose();
    } catch (e) {
      setFehler(fehlerText(e, 'Der Eintrag war nicht möglich.'));
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={`${TITEL[modus]}: ${schichtBezeichnung(schicht, eventBeginn)}`}
    >
      <Stack>
        {modus === 'mitglied' && (
          <ListenMultiSelect
            label="Mitglieder"
            placeholder={mitgliedSubs.length === 0 ? 'Mitglieder wählen' : undefined}
            searchable
            data-autofocus
            // Opens on a click or when typing, not on focus; closes after a choice.
            openOnFocus={false}
            schliessenNachWahl
            data={mitgliedOptionen(
              (mitglieder.data ?? []).filter((m) => !bereitsEingetragen.has(m.sub)),
            ).map((o) =>
              abgesagtSubs.has(o.value) ? { ...o, label: `${o.label} (nicht verfügbar)` } : o,
            )}
            value={mitgliedSubs}
            onChange={setMitgliedSubs}
            nothingFoundMessage="Niemand gefunden"
          />
        )}
        {gewaehlteAbsagen.length > 0 && (
          <Alert color="yellow">
            {gewaehlteAbsagen.map(personAnzeigename).join(', ')}{' '}
            {gewaehlteAbsagen.length === 1 ? 'hat sich' : 'haben sich'} für dieses Event als nicht
            verfügbar gemeldet. Wenn du{' '}
            {gewaehlteAbsagen.length === 1 ? 'die Person einträgst' : 'sie einträgst'}, wird die
            Absage aufgehoben.
          </Alert>
        )}
        {modus === 'extern' &&
          (neu ? (
            <Stack gap="xs">
              <Text fw={600}>Neue externe Person</Text>
              <TextInput
                label="Name"
                value={neuWerte.name}
                onChange={(e) => setNeuWerte({ ...neuWerte, name: e.currentTarget.value })}
              />
              <TextInput
                label="Quelle"
                description="Woher kennst du die Person? z. B. „Freund:in von X“ oder „StuK“"
                value={neuWerte.quelle}
                onChange={(e) => setNeuWerte({ ...neuWerte, quelle: e.currentTarget.value })}
              />
              <TextInput
                label="Kontakt"
                description="Optional, z. B. Telefonnummer"
                value={neuWerte.kontakt}
                onChange={(e) => setNeuWerte({ ...neuWerte, kontakt: e.currentTarget.value })}
              />
              <Anchor
                component="button"
                type="button"
                size="sm"
                ta="left"
                onClick={() => setNeu(false)}
              >
                Doch eine bekannte Person wählen
              </Anchor>
            </Stack>
          ) : (
            <Stack gap="xs">
              <ListenMultiSelect
                label="Externe Personen"
                placeholder={externIds.length === 0 ? 'Personen wählen' : undefined}
                searchable
                data-autofocus
                // Opens on a click or when typing, not on focus; closes after a choice.
                openOnFocus={false}
                schliessenNachWahl
                data={(externe.data ?? [])
                  .filter((e) => !bereitsExtern.has(e.id))
                  .map((e) => ({
                    value: e.id,
                    label: e.quelle ? `${e.name} (${e.quelle})` : e.name,
                  }))}
                value={externIds}
                onChange={setExternIds}
                nothingFoundMessage="Niemand gefunden"
              />
              <Anchor
                component="button"
                type="button"
                size="sm"
                ta="left"
                onClick={() => setNeu(true)}
              >
                Neue externe Person anlegen
              </Anchor>
            </Stack>
          ))}
        {mitDienstform &&
          (optionen.length === 1 ? (
            <Text>Dienst: {optionen[0]!.label}</Text>
          ) : (
            <Select
              label="Dienstform"
              placeholder="Dienstform wählen"
              data={optionen}
              value={dienstformId}
              allowDeselect={false}
              onChange={setDienstformId}
            />
          ))}
        <Textarea
          label="Kommentar"
          description="Optional"
          autosize
          minRows={2}
          maxLength={KOMMENTAR_MAX}
          value={kommentar}
          onChange={(e) => setKommentar(e.currentTarget.value)}
        />
        {fehler && <Alert color="red">{fehler}</Alert>}
        <Group grow preventGrowOverflow={false}>
          <Button variant="default" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            loading={laeuft}
            disabled={
              (modus === 'mitglied' && mitgliedSubs.length === 0) ||
              (modus === 'extern' && !neu && externIds.length === 0)
            }
            onClick={() => void absenden()}
          >
            {anzahlZiele > 1 ? `${anzahlZiele} eintragen` : 'Eintragen'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
