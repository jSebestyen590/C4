import type { ReactNode } from 'react';
import { Stack, Textarea, TextInput } from '@mantine/core';
import { DatumFeld } from './DatumFeld';
import { zeitpunktIso } from './BuchungsFuss';
import { MitgliedSelect } from './MitgliedSelect';
import { useMitgliederListe } from './organisator';

export interface AusleiheKopf {
  an: string;
  /** `sub` of the organising Mitglied; empty until chosen. */
  organisiertVon: string;
  /** `datetime-local` value. */
  zeitpunkt: string;
  /** `YYYY-MM-DD`; required, empty until chosen. */
  rueckgabe: string;
  kommentar: string;
}

/** Header fields of an Ausleihe: to whom, organiser, when, planned return day (required) and Kommentar. */
export function AusleiheKopfFelder({
  kopf,
  onChange,
  autofocus,
  rueckgabeFehler,
  zeitraumHinweis,
}: Readonly<{
  kopf: AusleiheKopf;
  onChange: (teil: Partial<AusleiheKopf>) => void;
  autofocus?: boolean;
  /** Validation message under the return date. */
  rueckgabeFehler?: string | null;
  /** Shown right below the return date, e.g. what is not available in the period. */
  zeitraumHinweis?: ReactNode;
}>) {
  const mitglieder = useMitgliederListe({ eigeneFehlermeldung: true });
  return (
    <Stack gap="sm">
      <TextInput
        label="An wen?"
        placeholder="z. B. Feuerwehr Musterdorf"
        maxLength={200}
        data-autofocus={autofocus ? true : undefined}
        value={kopf.an}
        onChange={(e) => onChange({ an: e.currentTarget.value })}
      />
      <MitgliedSelect
        label="Organisiert von"
        placeholder="Mitglied suchen"
        allowDeselect={false}
        mitglieder={mitglieder.data ?? []}
        value={kopf.organisiertVon || null}
        error={mitglieder.isError ? 'Die Mitglieder konnten nicht geladen werden.' : undefined}
        onChange={(v) => onChange({ organisiertVon: v ?? '' })}
      />
      <TextInput
        label="Zeitpunkt"
        type="datetime-local"
        value={kopf.zeitpunkt}
        error={zeitpunktIso(kopf.zeitpunkt) === null ? 'Ungültiger Zeitpunkt.' : undefined}
        styles={{ input: { minWidth: 0 } }}
        onChange={(e) => onChange({ zeitpunkt: e.currentTarget.value })}
      />
      <DatumFeld
        label="Geplante Rückgabe"
        data-rueckgabe
        withAsterisk
        error={rueckgabeFehler ?? undefined}
        value={kopf.rueckgabe}
        styles={{ input: { minWidth: 0 } }}
        onWert={(rueckgabe) => onChange({ rueckgabe })}
      />
      {zeitraumHinweis}
      <Textarea
        label="Kommentar (optional)"
        autosize
        minRows={2}
        maxLength={500}
        value={kopf.kommentar}
        onChange={(e) => onChange({ kommentar: e.currentTarget.value })}
      />
    </Stack>
  );
}
