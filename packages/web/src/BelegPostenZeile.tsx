import {
  ActionIcon,
  Autocomplete,
  Group,
  Paper,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import {
  BELEG_POSTEN_ARTEN,
  BELEG_POSTEN_ART_LABELS,
  centAnzeigen,
  type BelegPostenArt,
  type ArtikelKategorieVorschlaege,
  type BelegWareDto,
  type KontoDto,
} from '@c4/shared';
import {
  einzelpreisHinweis,
  pfandFuerGebinde,
  preisPatch,
  type PostenZeile,
} from './belegFormular';
import {
  artikelNamen,
  artikelPatch,
  artWechselPatch,
  enterWaehltErsteOption,
  blurWaehltMarkierte,
  fokusAnzahl,
  kategorieOptionenMitVorschlaegen,
  kategoriePatch,
  wareWahl,
  postenFeldFehler,
  wareFilter,
  wareOptionen,
  warePatch,
} from './belegAuswahl';
import { BetragFeld } from './BetragFeld';
import { BETRAG_STIL } from './finanzenDaten';
import { HILFE } from './finanzenHilfe';
import { FeldLabel } from './InfoHinweis';
import { FeldZeile } from './FeldZeile';
import { StandardKategorieSpeichern } from './StandardKategorieSpeichern';
import { ZuordnungsAktionen } from './ZuordnungsAktionen';
import { satzOptionen, useSteuersaetze } from './steuersaetze';

/**
 * One item row of the Beleg form: kind (Kategorie, Ware, Leergut), the kind's fields and the
 * amounts. Desktop first; each input carries `data-nav` for the Enter flow of the form.
 */
export function BelegPostenZeile({
  p,
  index,
  letzte,
  eigenbeleg = false,
  modus,
  aufwand,
  waren,
  artikelVorschlaege = [],
  betragCent,
  pfandBetragCent,
  versucht,
  kannEntfernen,
  onNeueWare,
  onZuordnungMerken,
  onWareZuordnen,
  onWareBearbeiten,
  onAendern,
  onEntfernen,
}: Readonly<{
  p: PostenZeile;
  index: number;
  letzte: boolean;
  /** Eigenbeleg: no Steuersatz field (the value of the item stays). */
  eigenbeleg?: boolean;
  modus: 'brutto' | 'netto';
  aufwand: readonly KontoDto[];
  waren: readonly BelegWareDto[];
  /** Artikel names with the Kategorien booked for them (suggestions for Kategorie items). */
  artikelVorschlaege?: ArtikelKategorieVorschlaege;
  betragCent: number;
  pfandBetragCent: number;
  versucht: boolean;
  kannEntfernen: boolean;
  /** Opens "Neue Ware anlegen" with the typed search text; unset = not allowed. */
  onNeueWare?: (key: string, suche: string) => void;
  /** Switches "Zuordnung merken" of an e-invoice item; unset = no switch. */
  onZuordnungMerken?: () => void;
  /** Opens "Ware zuordnen" for a Kategorie item of an e-invoice; unset = no action. */
  onWareZuordnen?: () => void;
  /** Opens "Ware bearbeiten" for the item's Ware; unset = not allowed. */
  onWareBearbeiten?: () => void;
  onAendern: (patch: Partial<PostenZeile>) => void;
  onEntfernen: () => void;
}>) {
  const saetze = useSteuersaetze();
  const ware = waren.find((w) => w.id === p.wareId);
  const gebinde = ware?.gebinde.find((g) => g.id === p.gebindeId);
  const fehler = postenFeldFehler(p, versucht);
  const proEinheit = einzelpreisHinweis(p);
  const [wareSuche, setWareSuche] = useState('');
  const wareEingabe = useRef<HTMLInputElement>(null);
  // Set when "Neue Ware anlegen" was picked: the dialog takes the focus and the field's blur must not
  // pick another option (blur pick) or move on; reset when the field gets the focus back.
  const neueWareGewaehlt = useRef(false);
  // Set when a Ware was picked; the blur on leaving must not pick another one (see `wareWahl`).
  const wareGewaehlt = useRef(false);

  return (
    <Paper withBorder p="sm" data-zeile={p.key}>
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Text size="sm" fw={600}>
            Posten {index + 1}
          </Text>
          <SegmentedControl
            size="xs"
            aria-label={`Art von Posten ${index + 1}`}
            value={p.art}
            onChange={(v) => onAendern(artWechselPatch(v as BelegPostenArt))}
            data={BELEG_POSTEN_ARTEN.map((a) => ({ value: a, label: BELEG_POSTEN_ART_LABELS[a] }))}
          />
          <Group gap={0} wrap="nowrap">
            <ZuordnungsAktionen
              p={p}
              groesse={42}
              onMerken={onZuordnungMerken}
              onWareZuordnen={onWareZuordnen}
            />
            <ActionIcon
              variant="subtle"
              color="red"
              size={42}
              aria-label={`Posten ${index + 1} entfernen`}
              disabled={!kannEntfernen}
              onClick={onEntfernen}
            >
              <IconTrash size={20} />
            </ActionIcon>
          </Group>
        </Group>

        {p.art === 'ware' && (
          <FeldZeile cols={{ base: 1, sm: 2 }} spacing="xs" verticalSpacing={0}>
            <Select
              ref={wareEingabe}
              label="Ware"
              onKeyDownCapture={enterWaehltErsteOption}
              placeholder="Ware suchen"
              allowDeselect={false}
              searchable
              onBlurCapture={blurWaehltMarkierte}
              onFocus={() => {
                neueWareGewaehlt.current = false;
                wareGewaehlt.current = false;
              }}
              selectFirstOptionOnChange
              data={wareOptionen(waren, !!onNeueWare)}
              filter={wareFilter(waren)}
              value={p.wareId}
              searchValue={wareSuche}
              onSearchChange={setWareSuche}
              onChange={(v) => {
                const wahl = wareWahl(
                  v,
                  neueWareGewaehlt.current,
                  document.activeElement === wareEingabe.current,
                  wareGewaehlt.current,
                );
                if (wahl === 'ignorieren') return;
                if (wahl !== 'waehlen') {
                  neueWareGewaehlt.current = true;
                  if (wahl === 'neue-oeffnen') onNeueWare?.(p.key, wareSuche);
                  setTimeout(() => setWareSuche(ware?.name ?? ''), 0);
                  return;
                }
                wareGewaehlt.current = true;
                onAendern(warePatch(waren, aufwand, v, saetze));
                if (v) fokusAnzahl(p.key);
              }}
              nothingFoundMessage="Keine Ware gefunden"
              error={fehler.ware}
              data-nav=""
              data-kategorie=""
              inputContainer={
                ware && onWareBearbeiten
                  ? (kinder) => (
                      <Group gap="xs" wrap="nowrap" align="center">
                        <div style={{ flex: 1, minWidth: 0 }}>{kinder}</div>
                        <ActionIcon
                          variant="default"
                          size={42}
                          aria-label="Ware bearbeiten"
                          title="Ware bearbeiten"
                          onClick={onWareBearbeiten}
                        >
                          <IconPencil size={20} />
                        </ActionIcon>
                      </Group>
                    )
                  : undefined
              }
            />
            <Select
              label="Gebinde"
              placeholder={ware ? 'Gebinde wählen' : 'Erst die Ware wählen'}
              disabled={!ware}
              allowDeselect={false}
              data={(ware?.gebinde ?? []).map((g) => ({ value: g.id, label: g.bezeichnung }))}
              value={p.gebindeId}
              onChange={(v) =>
                onAendern({
                  gebindeId: v,
                  pfandCent: pfandFuerGebinde(p, ware, v),
                })
              }
              error={fehler.gebinde}
              data-nav=""
            />
          </FeldZeile>
        )}

        <FeldZeile cols={{ base: 1, sm: 2 }} spacing="xs" verticalSpacing={0}>
          {p.art === 'kategorie' && (
            <Autocomplete
              label={<FeldLabel text="Artikel" hilfe={HILFE.belege.artikelKategorie} />}
              placeholder="z. B. Deko"
              maxLength={100}
              data={artikelNamen(artikelVorschlaege)}
              value={p.text}
              onChange={(v) => onAendern(artikelPatch(p, aufwand, artikelVorschlaege, v, saetze))}
              error={fehler.text}
              data-nav=""
              data-kategorie=""
            />
          )}
          {p.art !== 'leergut' && (
            <Group gap="xs" align="flex-end" wrap="nowrap">
              <Select
                label={<FeldLabel text="Kategorie" hilfe={HILFE.belege.kategorie} />}
                onKeyDownCapture={enterWaehltErsteOption}
                placeholder="Kategorie suchen"
                searchable
                onFocus={(e) => e.currentTarget.select()}
                onBlurCapture={blurWaehltMarkierte}
                selectFirstOptionOnChange
                allowDeselect={false}
                data={
                  p.art === 'kategorie'
                    ? kategorieOptionenMitVorschlaegen(aufwand, artikelVorschlaege, p.text)
                    : aufwand.map((k) => ({ value: k.id, label: k.name }))
                }
                value={p.kategorieId}
                onChange={(v) => onAendern(kategoriePatch(aufwand, v, saetze))}
                nothingFoundMessage="Keine Kategorie gefunden"
                description={
                  p.art === 'ware' && p.wareId && !p.kategorieId
                    ? 'Der Warengruppe ist keine Kategorie zugeordnet.'
                    : undefined
                }
                error={fehler.kategorie}
                data-nav=""
                style={{ flex: 1, minWidth: 0 }}
              />
              <StandardKategorieSpeichern p={p} ware={ware} aufwand={aufwand} />
            </Group>
          )}
          {p.art === 'leergut' && (
            <TextInput
              label="Beschreibung"
              placeholder="z. B. Pfandrückgabe Kästen"
              maxLength={200}
              value={p.text}
              onChange={(e) => onAendern({ text: e.currentTarget.value })}
              error={fehler.text}
              data-nav=""
              data-kategorie=""
            />
          )}
        </FeldZeile>

        <FeldZeile
          cols={{ base: 2, sm: p.art === 'ware' ? 6 : p.art === 'kategorie' ? 5 : 4 }}
          spacing="xs"
          verticalSpacing={0}
        >
          <TextInput
            label={
              <FeldLabel
                text={
                  p.art === 'ware'
                    ? 'Anzahl Gebinde'
                    : p.art === 'leergut'
                      ? 'Anzahl zurück (− = Pfand bezahlt)'
                      : 'Anzahl'
                }
                hilfe={p.art === 'leergut' ? HILFE.belege.leergutAnzahl : HILFE.belege.anzahl}
              />
            }
            inputMode={p.art === 'leergut' ? 'text' : 'decimal'}
            autoComplete="off"
            value={p.anzahl}
            onChange={(e) => onAendern({ anzahl: e.currentTarget.value })}
            error={fehler.anzahl}
            styles={{ input: { textAlign: 'right' } }}
            data-nav=""
            data-anzahl=""
          />
          <BetragFeld
            label={
              <FeldLabel
                text={`${p.art === 'ware' ? 'Preis je Gebinde' : p.art === 'leergut' ? 'Pfand je Stück' : 'Preis'} (${modus === 'netto' ? 'netto' : 'brutto'})`}
                hilfe={HILFE.belege.preisRechnen}
              />
            }
            negativ={p.art === 'kategorie'}
            rechnen
            value={p.einzelpreisCent}
            formel={p.preisFormel}
            onWert={(c, exakt, formel) => onAendern(preisPatch(c, exakt, formel))}
            error={fehler.preis}
            data-nav=""
            {...(letzte && eigenbeleg && p.art !== 'ware' && { 'data-posten-ende': 'ware' })}
          />
          {p.art === 'ware' && (
            <BetragFeld
              label={<FeldLabel text="Pfand je Gebinde" hilfe={HILFE.belege.pfand} />}
              placeholder={gebinde ? 'kein Pfand' : undefined}
              value={p.pfandCent}
              onWert={(c) => onAendern({ pfandCent: c })}
              data-nav=""
              {...(letzte && eigenbeleg && { 'data-posten-ende': 'ware' })}
            />
          )}
          {!eigenbeleg && (
            <Select
              label={<FeldLabel text="Steuersatz" hilfe={HILFE.belege.steuersatz} />}
              allowDeselect={false}
              data={satzOptionen(saetze.saetze)}
              value={String(p.steuersatz)}
              onChange={(v) => v && onAendern({ steuersatz: Number(v) })}
              data-nav=""
              {...(letzte && { 'data-posten-ende': 'ware' })}
            />
          )}
          <Stack gap={2} justify="flex-end">
            <Text size="sm" fw={500}>
              Betrag
            </Text>
            <Text style={{ ...BETRAG_STIL, minHeight: 42, lineHeight: '42px' }} fw={600}>
              {centAnzeigen(betragCent + pfandBetragCent)}
              {pfandBetragCent !== 0 && (
                <Text span size="xs" c="dimmed" display="block" lh={1.2}>
                  davon Pfand {centAnzeigen(pfandBetragCent)}
                </Text>
              )}
              {proEinheit !== null && (
                <Text span size="xs" c="dimmed" display="block" lh={1.2}>
                  ≈ {centAnzeigen(proEinheit)} je {p.art === 'ware' ? 'Gebinde' : 'Stück'}
                </Text>
              )}
            </Text>
          </Stack>
        </FeldZeile>
      </Stack>
    </Paper>
  );
}
