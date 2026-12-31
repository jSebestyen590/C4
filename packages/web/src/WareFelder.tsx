import {
  ActionIcon,
  Button,
  Group,
  MultiSelect,
  Select,
  Stack,
  TagsInput,
  TextInput,
} from '@mantine/core';
import { IconPlus, IconTags } from '@tabler/icons-react';
import { useMemo } from 'react';
import {
  gebindeBezeichnung,
  gebindeErgaenzen,
  gebindeSortieren,
  MHD_ARTEN,
  pfad,
  type BaumKnoten,
  type Gebinde,
  type MhdArt,
} from '@c4/shared';
import { useAuth } from './auth';
import { useKonten, useWarengruppenKategorien } from './finanzenDaten';
import { HILFE } from './finanzenHilfe';
import { MHD_ART_LABELS } from './i18n';
import { FeldLabel } from './InfoHinweis';

/** Editable fields of a Ware; `warengruppeId` is null until one is chosen. */
export interface WareWerte {
  name: string;
  warengruppeId: string | null;
  mhdArt: MhdArt;
  gebindeIds: string[];
  aliase: string[];
  /** Gebinde preselected in Belege; required, one of `gebindeIds`. Null only while nothing is chosen. */
  standardGebindeId: string | null;
}

export const leereWareWerte: WareWerte = {
  name: '',
  warengruppeId: null,
  mhdArt: 'keins',
  gebindeIds: [],
  aliase: [],
  standardGebindeId: null,
};

export const wareWerte = (w: {
  name: string;
  warengruppeId: string;
  mhdArt: MhdArt;
  gebindeIds: string[];
  aliase: string[];
  standardGebindeId?: string | null;
}): WareWerte => ({
  name: w.name,
  warengruppeId: w.warengruppeId,
  mhdArt: w.mhdArt,
  gebindeIds: [...w.gebindeIds],
  aliase: [...w.aliase],
  standardGebindeId: w.standardGebindeId ?? null,
});

type WarengruppeOption = BaumKnoten & { archiviert?: boolean };
type GebindeOption = Gebinde & { archiviert?: boolean };

/** Form fields shared by the "create" and the "edit" dialog of a Ware. */
export function WareFelder({
  werte,
  onChange,
  fehler,
  aliasFehler = null,
  standardFehler = null,
  warengruppen,
  gebinde,
  onNeuesGebinde,
  onKategorieBearbeiten,
}: Readonly<{
  werte: WareWerte;
  onChange: (werte: WareWerte) => void;
  /** Validation message shown below the name. */
  fehler: string | null;
  /** Message shown below the Aliase. */
  aliasFehler?: string | null;
  /** Message shown below the Standard-Gebinde. */
  standardFehler?: string | null;
  warengruppen: WarengruppeOption[];
  gebinde: GebindeOption[];
  /** Shows the button "Gebinde anlegen" below the Gebinde select; the caller opens the Gebinde form. */
  onNeuesGebinde?: () => void;
  /** Shows the icon "Kategorie der Warengruppe bearbeiten" next to the Warengruppe; the caller opens the dialog. */
  onKategorieBearbeiten?: () => void;
}>) {
  const { can } = useAuth();
  // The Kategorie of a Warengruppe is shown only to members who see the Finanzen.
  const kategorienSichtbar = can('finanzen:lesen');
  const gruppenKategorien = useWarengruppenKategorien({ enabled: kategorienSichtbar });
  const konten = useKonten(false, { enabled: kategorienSichtbar });
  const gruppenDaten = useMemo(() => {
    const kategorieName = (gruppeId: string) => {
      const kontoId = gruppenKategorien.data?.find((k) => k.id === gruppeId)?.wirksamKategorieId;
      return kontoId ? konten.data?.find((k) => k.id === kontoId)?.name : undefined;
    };
    // Archived entries stay selectable only while the Ware already uses them.
    return warengruppen
      .filter((g) => !g.archiviert || g.id === werte.warengruppeId)
      .map((g) => {
        const kategorie = kategorieName(g.id);
        return {
          value: g.id,
          label: pfad(warengruppen, g.id) + (kategorie ? ` (${kategorie})` : ''),
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, 'de'));
  }, [warengruppen, werte.warengruppeId, gruppenKategorien.data, konten.data]);
  const gebindeDaten = useMemo(() => {
    return gebindeSortieren(
      gebinde.filter((g) => !g.archiviert || werte.gebindeIds.includes(g.id)),
      gebinde,
    ).map((g) => ({ value: g.id, label: gebindeBezeichnung(g, gebinde) }));
  }, [gebinde, werte.gebindeIds]);

  return (
    <Stack>
      <TextInput
        label="Name"
        value={werte.name}
        onChange={(e) => onChange({ ...werte, name: e.currentTarget.value })}
        error={fehler}
        data-autofocus
      />
      <Group gap="xs" align="flex-end" wrap="nowrap">
        <Select
          label="Warengruppe"
          placeholder="Warengruppe wählen"
          searchable
          nothingFoundMessage="Keine Warengruppe gefunden"
          data={gruppenDaten}
          value={werte.warengruppeId}
          onChange={(warengruppeId) => onChange({ ...werte, warengruppeId })}
          style={{ flex: 1, minWidth: 0 }}
        />
        {onKategorieBearbeiten &&
          kategorienSichtbar &&
          can('finanzen:buchen') &&
          werte.warengruppeId && (
            <ActionIcon
              variant="default"
              size={42}
              aria-label="Kategorie der Warengruppe bearbeiten"
              title="Kategorie der Warengruppe bearbeiten"
              onClick={onKategorieBearbeiten}
            >
              <IconTags size={20} />
            </ActionIcon>
          )}
      </Group>
      <Select
        label="Mindesthaltbarkeit (MHD)"
        allowDeselect={false}
        data={MHD_ARTEN.map((a) => ({ value: a, label: MHD_ART_LABELS[a] }))}
        value={werte.mhdArt}
        onChange={(v) => v && onChange({ ...werte, mhdArt: v as MhdArt })}
      />
      <MultiSelect
        label="Gebinde"
        description="Mit einem Obergebinde wird sein Untergebinde automatisch mit ausgewählt."
        placeholder={werte.gebindeIds.length === 0 ? 'Gebinde wählen' : undefined}
        data={gebindeDaten}
        value={werte.gebindeIds}
        onChange={(ids) => {
          const gebindeIds = gebindeErgaenzen(ids, gebinde);
          onChange({
            ...werte,
            gebindeIds,
            // The Standard-Gebinde is required: keep it, else preselect the first selected one.
            standardGebindeId:
              werte.standardGebindeId !== null && gebindeIds.includes(werte.standardGebindeId)
                ? werte.standardGebindeId
                : (gebindeIds[0] ?? null),
          });
        }}
        nothingFoundMessage="Kein Gebinde gefunden"
      />
      {onNeuesGebinde && (
        <Button
          variant="light"
          leftSection={<IconPlus size={18} />}
          onClick={onNeuesGebinde}
          style={{ alignSelf: 'flex-start' }}
        >
          Gebinde anlegen
        </Button>
      )}
      <Select
        label={<FeldLabel text="Standard-Gebinde" hilfe={HILFE.waren.standardGebinde} />}
        description="Wird beim Erfassen eines Belegs vorausgewählt."
        placeholder="Standard-Gebinde wählen"
        required
        allowDeselect={false}
        error={standardFehler}
        disabled={werte.gebindeIds.length === 0}
        data={gebindeDaten.filter((g) => werte.gebindeIds.includes(g.value))}
        value={werte.standardGebindeId}
        onChange={(standardGebindeId) => onChange({ ...werte, standardGebindeId })}
      />
      <TagsInput
        label="Aliase"
        description="Weitere Namen, unter denen die Ware gefunden wird."
        placeholder="Alias eingeben und bestätigen"
        splitChars={[',']}
        value={werte.aliase}
        error={aliasFehler}
        onChange={(aliase) => onChange({ ...werte, aliase })}
      />
    </Stack>
  );
}
