import { ActionIcon, Button, Group, Modal, Select, Stack, Text } from '@mantine/core';
import { IconPencil } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  centAnzeigen,
  einzelpreisAusGesamt,
  type BelegWareDto,
  type ERechnungPosition,
} from '@c4/shared';
import { anzahlText, gebindeNachWareBearbeitung } from './belegFormular';
import { BelegWareBearbeiten } from './BelegWareBearbeiten';
import { finanzenKeys } from './finanzenDaten';
import {
  blurWaehltMarkierte,
  enterWaehltErsteOption,
  standardGebindeWaehlen,
  wareFilter,
  wareOptionen,
} from './belegAuswahl';
import { einheitText } from './eRechnungEinheit';
import { ModalFussleiste } from './ModalFussleiste';

/**
 * "Ware zuordnen" for a Kategorie item of an e-invoice: shows the invoice position, lets the Finanzer:in pick the
 * Ware and its Gebinde (the count is the invoice quantity)
 * and hands the choice back; the form then turns the item into a Ware item and remembers the mapping. Mount it
 * only while it is open.
 */
export function WareZuordnenDialog({
  position,
  waren,
  wareBearbeitenErlaubt = false,
  onZuordnen,
  onClose,
}: Readonly<{
  position: Pick<
    ERechnungPosition,
    'text' | 'artikelnummer' | 'gtin' | 'mengeMilli' | 'einheit' | 'nettoCent'
  >;
  waren: readonly BelegWareDto[];
  /** Shows the button "Ware bearbeiten (Gebinde)" next to the Gebinde (right `waren:verwalten`). */
  wareBearbeitenErlaubt?: boolean;
  /** Chosen Ware and Gebinde. */
  onZuordnen: (wareId: string, gebindeId: string) => void;
  onClose: () => void;
}>) {
  const [wareId, setWareId] = useState<string | null>(null);
  const [gebindeId, setGebindeId] = useState<string | null>(null);
  const qc = useQueryClient();
  // The Ware being edited, as it was when the form opened (to tell a new Gebinde apart).
  const [bearbeiten, setBearbeiten] = useState<BelegWareDto | null>(null);
  const ware = waren.find((w) => w.id === wareId);
  const gebinde = ware?.gebinde.find((g) => g.id === gebindeId);
  const anzahlMilli = position.mengeMilli;
  const gueltig = !!ware && !!gebinde && anzahlMilli !== 0;
  const einheit = einheitText(position.einheit, position.mengeMilli);
  const kennung = [
    position.artikelnummer && `Art.-Nr. ${position.artikelnummer}`,
    position.gtin && `GTIN ${position.gtin}`,
  ].filter(Boolean);

  return (
    <>
      <Modal opened onClose={onClose} title="Ware zuordnen" size="md" closeOnEscape={!bearbeiten}>
        <Stack>
          <Stack gap={2} data-testid="rechnungsposition">
            <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
              {position.text}
            </Text>
            {kennung.length > 0 && (
              <Text size="sm" c="dimmed">
                {kennung.join(' · ')}
              </Text>
            )}
            <Text size="sm">
              Menge: {anzahlText(position.mengeMilli)}
              {einheit && ` ${einheit}`} · Betrag (netto): {centAnzeigen(position.nettoCent)}
            </Text>
          </Stack>
          <Select
            label="Ware"
            placeholder="Ware suchen"
            data-autofocus
            searchable
            allowDeselect={false}
            nothingFoundMessage="Keine Ware gefunden."
            selectFirstOptionOnChange
            onKeyDownCapture={enterWaehltErsteOption}
            onBlurCapture={blurWaehltMarkierte}
            data={wareOptionen(waren)}
            filter={wareFilter(waren)}
            value={wareId}
            onChange={(v) => {
              setWareId(v);
              setGebindeId(standardGebindeWaehlen(waren.find((w) => w.id === v)).gebindeId);
            }}
          />
          <Group gap="xs" align="flex-end" wrap="nowrap">
            <Select
              label="Gebinde"
              placeholder={ware ? 'Gebinde wählen' : 'Erst eine Ware wählen'}
              allowDeselect={false}
              disabled={!ware}
              data={(ware?.gebinde ?? []).map((g) => ({ value: g.id, label: g.bezeichnung }))}
              value={gebindeId}
              onChange={setGebindeId}
              style={{ flex: 1, minWidth: 0 }}
            />
            {ware && wareBearbeitenErlaubt && (
              <ActionIcon
                variant="default"
                size={42}
                aria-label="Ware bearbeiten (Gebinde)"
                title="Ware bearbeiten (Gebinde)"
                onClick={() => setBearbeiten(ware)}
              >
                <IconPencil size={20} />
              </ActionIcon>
            )}
          </Group>
          <Text size="sm" aria-live="polite">
            {gueltig
              ? `= ${anzahlText(anzahlMilli)} × ${gebinde.bezeichnung} à ${centAnzeigen(
                  einzelpreisAusGesamt(position.nettoCent, anzahlMilli),
                )} (netto)`
              : 'Wähle Ware und Gebinde, dann siehst du hier die Anzahl und den Preis je Gebinde.'}
          </Text>
          <ModalFussleiste>
            <Group justify="flex-end" wrap="nowrap">
              <Button variant="default" onClick={onClose}>
                Abbrechen
              </Button>
              <Button
                disabled={!gueltig}
                onClick={() => gueltig && onZuordnen(ware.id, gebinde.id)}
              >
                Zuordnen
              </Button>
            </Group>
          </ModalFussleiste>
        </Stack>
      </Modal>
      {bearbeiten && (
        <BelegWareBearbeiten
          wareId={bearbeiten.id}
          onGespeichert={() => {
            const nachher = qc
              .getQueryData<BelegWareDto[]>(finanzenKeys.belegWaren)
              ?.find((w) => w.id === bearbeiten.id);
            const patch = gebindeNachWareBearbeitung(bearbeiten, nachher, gebindeId, {
              eRechnungPosition: 0,
            });
            if (patch) setGebindeId(patch.gebindeId);
          }}
          onClose={() => setBearbeiten(null)}
        />
      )}
    </>
  );
}
