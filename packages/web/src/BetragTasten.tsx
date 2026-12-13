import {
  Button,
  Group,
  Modal,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { centAnzeigen, formelAusAuswahl } from '@c4/shared';
import {
  abstreichMeldung,
  SeriellWarteschlange,
  tasteGesperrt,
  type Strich,
} from './abstreichLogik';
import klassen from './BetragTasten.module.css';
import { vibrieren } from './haptik';
import { KontingentKonflikt } from './kontingentDaten';
import { fehlerText } from './warenApi';

/** How long the „Rückgängig“ bar stays after the last booking. */
const MELDUNG_MS = 5000;
/** How long a button stays highlighted. */
const LEUCHTEN_MS = 700;

interface Effekt {
  key: string;
  nr: number;
}

export interface AbstreichFehler extends Effekt {
  /** What was tried, e.g. „1,50 € (Kaffee)“, for the error dialog. */
  was: string;
  text: string;
  /** Number of failures since the dialog was last closed (only one dialog, no stack). */
  anzahl: number;
  /** Rest of the Vorauszahlung from a 409, when the API named it. */
  restCent?: number;
}

export interface AbstreichenOptionen {
  /** Books one Strich; `schluessel` is a new idempotency key per tap. */
  buchen: (betragCent: number, formel: string, schluessel: string) => Promise<{ id: string }>;
  /** Reverses a Strich (reason „Rückgängig“). */
  stornieren: (id: string) => Promise<void>;
}

/**
 * State of „Abstreichen“: every tap is booked at once as its own entry, the taps run one after another
 * in a client queue (order and Rest check stay right on fast tapping). Gives the feedback (vibration,
 * green/red highlight keyed by `key`) and keeps the series for the „Rückgängig“ bar.
 */
export function useAbstreichen({ buchen, stornieren }: Readonly<AbstreichenOptionen>) {
  const [queue] = useState(() => new SeriellWarteschlange());
  const [serie, setSerie] = useState<Strich[]>([]);
  const [erfolg, setErfolg] = useState<Effekt | null>(null);
  const [stand, setStand] = useState<Effekt | null>(null);
  const [restHinweis, setRestHinweis] = useState<number | undefined>(undefined);
  const [fehler, setFehler] = useState<AbstreichFehler | null>(null);
  const [offen, setOffen] = useState(0);
  const [rueckgaengigLaeuft, setRueckgaengigLaeuft] = useState(false);
  const nr = useRef(0);
  const meldungTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leuchtTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aktuell = useRef({ buchen, stornieren });
  useEffect(() => {
    aktuell.current = { buchen, stornieren };
  });

  useEffect(
    () => () => {
      if (meldungTimer.current) clearTimeout(meldungTimer.current);
      if (leuchtTimer.current) clearTimeout(leuchtTimer.current);
    },
    [],
  );

  const meldungStarten = () => {
    if (meldungTimer.current) clearTimeout(meldungTimer.current);
    meldungTimer.current = setTimeout(() => setSerie([]), MELDUNG_MS);
  };

  const leuchten = (e: Effekt) => {
    setErfolg(e);
    if (leuchtTimer.current) clearTimeout(leuchtTimer.current);
    leuchtTimer.current = setTimeout(() => setErfolg(null), LEUCHTEN_MS);
  };

  const tippen = (key: string, betragCent: number, formel: string): Promise<boolean> => {
    // Light up at once (optimistic); a failure turns into the error dialog.
    vibrieren(15);
    nr.current += 1;
    leuchten({ key, nr: nr.current });
    setRestHinweis(undefined);
    setOffen((n) => n + 1);
    const schluessel = crypto.randomUUID();
    return queue.einreihen(async () => {
      try {
        const { id } = await aktuell.current.buchen(betragCent, formel, schluessel);
        setSerie((s) => [...s, { id, betragCent }]);
        nr.current += 1;
        setStand({ key, nr: nr.current });
        meldungStarten();
        return true;
      } catch (e) {
        nr.current += 1;
        if (leuchtTimer.current) clearTimeout(leuchtTimer.current);
        setErfolg(null);
        if (e instanceof KontingentKonflikt && e.restCent !== undefined) setRestHinweis(e.restCent);
        setFehler((alt) => ({
          key,
          nr: nr.current,
          was:
            formel === centAnzeigen(betragCent)
              ? centAnzeigen(betragCent)
              : `${centAnzeigen(betragCent)} (${formel})`,
          text: fehlerText(e, 'Nichts abgestrichen. Bitte versuch es noch einmal.'),
          restCent: e instanceof KontingentKonflikt ? e.restCent : undefined,
          anzahl: (alt?.anzahl ?? 0) + 1,
        }));
        vibrieren([200, 80, 200, 80, 200]);
        return false;
      } finally {
        setOffen((n) => n - 1);
      }
    });
  };

  const rueckgaengig = async () => {
    const letzter = serie.at(-1);
    if (!letzter || rueckgaengigLaeuft) return;
    if (meldungTimer.current) clearTimeout(meldungTimer.current);
    setRueckgaengigLaeuft(true);
    try {
      await queue.einreihen(() => aktuell.current.stornieren(letzter.id));
      setSerie((s) => s.filter((x) => x.id !== letzter.id));
      vibrieren(40);
    } catch (e) {
      nr.current += 1;
      setFehler((alt) => ({
        key: 'rueckgaengig',
        nr: nr.current,
        was: 'Rückgängig',
        text: fehlerText(e, 'Rückgängig hat nicht geklappt.'),
        anzahl: (alt?.anzahl ?? 0) + 1,
      }));
      vibrieren([200, 80, 200, 80, 200]);
    } finally {
      setRueckgaengigLaeuft(false);
      meldungStarten();
    }
  };

  return {
    tippen,
    rueckgaengig,
    serie,
    erfolg,
    /** Last successful booking (the Stand flashes only after the server confirmed). */
    stand,
    fehler,
    /** Rest named by a 409; stays after the error dialog is closed, so „Rest abstreichen“ is offered. */
    restHinweis,
    restHinweisSchliessen: () => setRestHinweis(undefined),
    /** Taps that are still on their way to the server. */
    offen,
    rueckgaengigLaeuft,
    fehlerSchliessen: () => setFehler(null),
  };
}

export type Abstreichen = ReturnType<typeof useAbstreichen>;

/** CSS class that lights up the element with this `key` green at once on a tap (failures show in the dialog). */
export function leuchtKlasse(a: Pick<Abstreichen, 'erfolg'>, key: string): string | undefined {
  if (a.erfolg?.key === key) return a.erfolg.nr % 2 ? klassen.erfolgA : klassen.erfolgB;
  return undefined;
}

/** CSS class for the Stand that flashes green after any successful booking. */
export function standKlasse(a: Pick<Abstreichen, 'stand'>): string | undefined {
  return a.stand ? (a.stand.nr % 2 ? klassen.standA : klassen.standB) : undefined;
}

export interface TasteBetrag {
  id: string;
  bezeichnung: string | null;
  betragCent: number;
}

/**
 * Grid of the vorgefertigte Beträge (Betragsliste). A tap books at once through `abstreichen`. With
 * `restCent` (Vorauszahlung) buttons above the Rest are greyed out; tapping one calls `onGesperrt`.
 */
export function BetragTasten({
  betraege,
  restCent,
  abstreichen,
  onGesperrt,
  disabled = false,
}: Readonly<{
  betraege: readonly TasteBetrag[];
  /** Rest of a Vorauszahlung; null = no limit (Nachträglich). */
  restCent: number | null;
  abstreichen: Abstreichen;
  onGesperrt?: (betragCent: number) => void;
  disabled?: boolean;
}>) {
  if (betraege.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        Noch keine Beträge hinterlegt, frei eingeben.
      </Text>
    );
  }
  return (
    <SimpleGrid cols={{ base: 3, sm: 4 }} spacing="xs">
      {betraege.map((b) => {
        const gesperrt = disabled || tasteGesperrt(b.betragCent, restCent);
        return (
          <UnstyledButton
            key={b.id}
            type="button"
            aria-disabled={gesperrt}
            className={[
              klassen.taste,
              gesperrt ? klassen.gesperrt : '',
              leuchtKlasse(abstreichen, b.id),
            ]
              .filter(Boolean)
              .join(' ')}
            onClick={() => {
              if (disabled) return;
              if (gesperrt) {
                vibrieren([60, 40, 60]);
                onGesperrt?.(b.betragCent);
                return;
              }
              void abstreichen.tippen(
                b.id,
                b.betragCent,
                formelAusAuswahl([
                  { bezeichnung: b.bezeichnung, betragCent: b.betragCent, anzahl: 1 },
                ]).formel,
              );
            }}
          >
            <span className={klassen.betrag}>{centAnzeigen(b.betragCent)}</span>
            {b.bezeichnung && <span className={klassen.name}>{b.bezeichnung}</span>}
          </UnstyledButton>
        );
      })}
    </SimpleGrid>
  );
}

/**
 * Inline bar in a slot of fixed height (place it right below the buttons): „1,50 € abgestrichen“ with
 * „Rückgängig“; failures open one big dialog that stays until „OK“ (several failures in a row share it).
 */
export function AbstreichMeldung({ abstreichen: a }: Readonly<{ abstreichen: Abstreichen }>) {
  const hatSerie = a.serie.length > 0;
  return (
    <>
      <Modal
        opened={a.fehler !== null}
        onClose={a.fehlerSchliessen}
        centered
        withCloseButton={false}
        closeOnClickOutside={false}
        closeOnEscape={false}
        zIndex={400}
        title={
          <Text fw={700} fz="xl" c="red">
            Nicht abgestrichen
          </Text>
        }
      >
        {a.fehler && (
          <Stack gap="md" role="alertdialog">
            <Text fw={700} fz="lg" style={{ overflowWrap: 'anywhere' }}>
              {a.fehler.anzahl > 1 ? `${a.fehler.anzahl} Buchungen fehlgeschlagen` : a.fehler.was}
            </Text>
            <Text style={{ overflowWrap: 'anywhere' }}>{a.fehler.text}</Text>
            <Button size="lg" color="red" fullWidth onClick={a.fehlerSchliessen}>
              OK
            </Button>
          </Stack>
        )}
      </Modal>
      <div className={klassen.meldungsSlot}>
        {hatSerie && <RueckgaengigLeiste abstreichen={a} />}
      </div>
    </>
  );
}

function RueckgaengigLeiste({ abstreichen: a }: Readonly<{ abstreichen: Abstreichen }>) {
  return (
    <Paper
      className={klassen.leisteInhalt}
      withBorder
      p="sm"
      role="status"
      aria-live="polite"
      bg="var(--mantine-color-body)"
    >
      <Group justify="space-between" wrap="nowrap" align="center" gap="sm" w="100%">
        <Text fw={600} c="green" lineClamp={2} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          {abstreichMeldung(a.serie)}
        </Text>
        <Button
          variant="default"
          size="md"
          style={{ flexShrink: 0 }}
          onClick={() => void a.rueckgaengig()}
          loading={a.rueckgaengigLaeuft}
        >
          Rückgängig
        </Button>
      </Group>
    </Paper>
  );
}
