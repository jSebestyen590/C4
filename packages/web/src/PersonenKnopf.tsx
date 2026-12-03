import { ActionIcon, Button, Indicator, Modal, Stack } from '@mantine/core';
import type { ComboboxItem } from '@mantine/core';
import { IconUsers } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { useListeUmschalten } from './ListenSelect';
import { MitgliederMultiSelect } from './MitgliedSelect';
import { useMitgliederListe } from './organisator';

/** Persons that can be entered for a Dienst: Mitglieder, Anwärter:innen and EMs (not external ones). */
const EINTRAG_STATI = new Set(['anwaerter', 'mitglied', 'em']);

/**
 * Icon button (with a count badge) that opens a modal to enter the persons of a Dienst. No names
 * outside the modal.
 */
export function PersonenKnopf({
  titel,
  personen,
  onChange,
}: Readonly<{ titel: string; personen: readonly string[]; onChange: (p: string[]) => void }>) {
  const [offen, setOffen] = useState(false);
  const listeUmschalten = useListeUmschalten({ clearable: false });
  const feld = useRef<HTMLDivElement>(null);
  const mitglieder = useMitgliederListe();
  const liste = (mitglieder.data ?? []).filter(
    (m) => EINTRAG_STATI.has(m.status) && !m.deaktiviert,
  );
  // Already entered people that are not (or no longer) in the list stay visible and removable.
  const unbekannt = (optionen: ComboboxItem[]) => {
    for (const sub of personen) {
      if (!optionen.some((o) => o.value === sub)) optionen.push({ value: sub, label: 'Unbekannt' });
    }
    return optionen;
  };
  return (
    <>
      <Indicator label={personen.length} size={18} disabled={personen.length === 0} offset={4}>
        <ActionIcon
          variant="light"
          size={42}
          aria-label="Personen eintragen"
          onClick={() => {
            listeUmschalten.schliessen();
            setOffen(true);
          }}
        >
          <IconUsers size={20} />
        </ActionIcon>
      </Indicator>
      <Modal opened={offen} onClose={() => setOffen(false)} title={`Personen: ${titel}`} centered>
        <Stack gap="sm">
          {/* The list opens by typing or the chevron, not by focusing or clicking into the field. */}
          <div
            ref={feld}
            onClickCapture={(e) => {
              const ziel = e.target as HTMLElement;
              if (listeUmschalten.offen || ziel.closest('button') || !feld.current?.contains(ziel))
                return;
              e.stopPropagation();
            }}
          >
            <MitgliederMultiSelect
              label="Personen"
              placeholder={personen.length === 0 ? 'Person suchen' : undefined}
              data-autofocus
              {...listeUmschalten.props}
              mitglieder={liste}
              optionenAendern={unbekannt}
              value={[...personen]}
              onChange={(werte) => {
                // Close the list after a choice so the "Fertig" button stays reachable on a phone.
                listeUmschalten.schliessen();
                onChange(werte);
              }}
              nothingFoundMessage="Niemand gefunden"
              maxValues={50}
            />
          </div>
          <Button onClick={() => setOffen(false)}>Fertig</Button>
        </Stack>
      </Modal>
    </>
  );
}
