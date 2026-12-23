import { Button, Group, Modal, Select, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import {
  centAnzeigen,
  einzelpreisAusGesamt,
  type BelegWareDto,
  type ERechnungPosition,
} from '@c4/shared';
import { anzahlMitFaktor, anzahlText } from './belegFormular';
import {
  blurWaehltMarkierte,
  enterWaehltErsteOption,
  standardGebindeWaehlen,
  wareFilter,
  wareOptionen,
} from './belegAuswahl';
import { einheitText } from './eRechnungEinheit';
import { ModalFussleiste } from './ModalFussleiste';
import { ZahlFeld } from './ZahlFeld';

/**
 * "Ware zuordnen" for a Kategorie item of an e-invoice: shows the invoice position, lets the Finanzer:in pick the
 * Ware, its Gebinde and how many Gebinde one invoice unit is (Faktor, e.g. 24 bottles per crate on the invoice),
 * and hands the choice back; the form then turns the item into a Ware item and remembers the mapping. Mount it
 * only while it is open.
 */
export function WareZuordnenDialog({
  position,
  waren,
  onZuordnen,
  onClose,
}: Readonly<{
  position: Pick<
    ERechnungPosition,
    'text' | 'artikelnummer' | 'gtin' | 'mengeMilli' | 'einheit' | 'nettoCent'
  >;
  waren: readonly BelegWareDto[];
  /** Chosen Ware, Gebinde and Faktor (Gebinde per invoice unit, in thousandths). */
  onZuordnen: (wareId: string, gebindeId: string, faktorMilli: number) => void;
  onClose: () => void;
}>) {
  const [wareId, setWareId] = useState<string | null>(null);
  const [gebindeId, setGebindeId] = useState<string | null>(null);
  const [faktor, setFaktor] = useState<number | string>(1);
  const ware = waren.find((w) => w.id === wareId);
  const gebinde = ware?.gebinde.find((g) => g.id === gebindeId);
  const faktorMilli = typeof faktor === 'number' ? Math.round(faktor * 1000) : 0;
  const anzahlMilli = anzahlMitFaktor(position.mengeMilli, faktorMilli);
  const gueltig = !!ware && !!gebinde && faktorMilli > 0 && anzahlMilli !== 0;
  const einheit = einheitText(position.einheit, position.mengeMilli);
  const kennung = [
    position.artikelnummer && `Art.-Nr. ${position.artikelnummer}`,
    position.gtin && `GTIN ${position.gtin}`,
  ].filter(Boolean);

  return (
    <Modal opened onClose={onClose} title="Ware zuordnen" size="md">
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
        <Select
          label="Gebinde"
          placeholder={ware ? 'Gebinde wählen' : 'Erst eine Ware wählen'}
          allowDeselect={false}
          disabled={!ware}
          data={(ware?.gebinde ?? []).map((g) => ({ value: g.id, label: g.bezeichnung }))}
          value={gebindeId}
          onChange={setGebindeId}
        />
        <ZahlFeld
          label="Gebinde je Rechnungseinheit"
          description="Zum Beispiel 24, wenn die Rechnung Kästen zählt und das Lager Flaschen."
          min={0.001}
          decimalScale={3}
          step={1}
          value={faktor}
          onChange={setFaktor}
        />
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
              onClick={() => gueltig && onZuordnen(ware.id, gebinde.id, faktorMilli)}
            >
              Zuordnen
            </Button>
          </Group>
        </ModalFussleiste>
      </Stack>
    </Modal>
  );
}
