import type {
  BausteinAnwaerterDaten,
  BausteinAnwesenheitDaten,
  BausteinAufnahmeDaten,
  BausteinBeschlussDaten,
  BausteinEmDaten,
  BausteinEventDaten,
  BausteinMeinungsbildDaten,
  BausteinTyp,
  BausteinVergangenesEventDaten,
  BausteinWahlDaten,
} from './protokolle';
import type { EventDto, EventKategorieDto, VorlageDto } from './kalender';
import { eventUeberschrift, vergangenesUeberschrift } from './protokollAnwesenheit';

// Titles of the Bausteine (outline of the minutes, hit paths of the search): pure, no React.

/**
 * What the headings of Event and Vergangenes Event need to show the Kategorie ("10.10. PP Caro"):
 * plain maps, so they work in the editor, the document view and the PDF alike.
 */
export interface KategorieNamen {
  /** Kategorie name by Kategorie id. */
  kategorien: Readonly<Record<string, string>>;
  /** Kategorie id of a Vorlage by Vorlage id. */
  vorlagen: Readonly<Record<string, string>>;
  /** Kategorie name of a calendar event by event id. */
  events: Readonly<Record<string, string>>;
}

export function kategorieNamenBauen(
  kategorien: readonly Pick<EventKategorieDto, 'id' | 'name'>[],
  vorlagen: readonly Pick<VorlageDto, 'id' | 'kategorieId'>[],
  events: readonly Pick<EventDto, 'id' | 'kategorie'>[],
): KategorieNamen {
  const eventNamen: Record<string, string> = {};
  for (const e of events) if (e.kategorie?.name) eventNamen[e.id] = e.kategorie.name;
  const vorlagenKat: Record<string, string> = {};
  for (const v of vorlagen) if (v.kategorieId) vorlagenKat[v.id] = v.kategorieId;
  return {
    kategorien: Object.fromEntries(kategorien.map((k) => [k.id, k.name])),
    vorlagen: vorlagenKat,
    events: eventNamen,
  };
}

/**
 * Kategorie name for the heading of a Baustein: Event = chosen Kategorie, else the Vorlage's;
 * Vergangenes Event = Kategorie of the linked calendar event (nothing when not linked).
 */
export function bausteinKategorie(
  typ: BausteinTyp | string,
  daten: unknown,
  namen: KategorieNamen | undefined,
): string | undefined {
  if (!namen || !daten) return undefined;
  if (typ === 'bausteinEvent') {
    const d = daten as Partial<BausteinEventDaten>;
    const id = d.kategorieId ?? (d.vorlageId ? namen.vorlagen[d.vorlageId] : undefined);
    return id ? namen.kategorien[id] : undefined;
  }
  if (typ === 'bausteinVergangenesEvent') {
    const d = daten as Partial<BausteinVergangenesEventDaten>;
    return d.eventId ? namen.events[d.eventId] : undefined;
  }
  return undefined;
}

/** German name of a Baustein type. */
export const BAUSTEIN_TITEL: Record<BausteinTyp, string> = {
  bausteinEvent: 'Event',
  bausteinThema: 'Thema',
  bausteinSitzungsthema: 'Eingereichtes Thema',
  bausteinVergangenesEvent: 'Vergangenes Event',
  bausteinAnwaerter: 'Neue:r Anwärter:in',
  bausteinBeschluss: 'Abstimmung',
  bausteinEm: 'Austritt',
  bausteinAnwesenheit: 'Anwesenheit',
  bausteinMeinungsbild: 'Meinungsbild',
  bausteinAufnahme: 'Aufnahme',
  bausteinWahl: 'Wahl',
  bausteinAuswahl: 'Abstimmung (Auswahl)',
  bausteinTodo: 'Todo',
  bausteinMerker: 'Überarbeiten',
};

const TITEL_LAENGE = 80;
const kurz = (text: string): string => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > TITEL_LAENGE ? `${t.slice(0, TITEL_LAENGE - 1)}…` : t;
};
const mit = (praefix: string, text: string): string => {
  const t = kurz(text);
  return t ? `${praefix}: ${t}` : praefix;
};

/** Short title of a Baustein; `personName` resolves a `sub` to the name shown for a person. */
export function gliederungTitel(
  typ: BausteinTyp,
  daten: unknown,
  personName: (sub: string) => string | undefined = () => undefined,
  kategorien?: KategorieNamen,
  /** The free text of the Baustein (the Merker is titled by its beginning). */
  text = '',
): string {
  const d = (daten ?? {}) as Record<string, unknown>;
  const person = (sub: unknown, name: unknown): string =>
    (typeof sub === 'string' ? personName(sub) : undefined) ??
    (typeof name === 'string' ? name : '');
  switch (typ) {
    case 'bausteinEvent':
      return (
        kurz(
          eventUeberschrift({
            ...(d as unknown as BausteinEventDaten),
            kategorie: bausteinKategorie(typ, d, kategorien),
          }),
        ) || BAUSTEIN_TITEL[typ]
      );
    case 'bausteinThema':
    case 'bausteinSitzungsthema':
      return kurz(String(d.titel ?? '')) || BAUSTEIN_TITEL[typ];
    case 'bausteinVergangenesEvent':
      return (
        kurz(
          vergangenesUeberschrift({
            ...(d as unknown as BausteinVergangenesEventDaten),
            kategorie: bausteinKategorie(typ, d, kategorien),
          }),
        ) || BAUSTEIN_TITEL[typ]
      );
    case 'bausteinAnwaerter': {
      const a = d as unknown as BausteinAnwaerterDaten;
      return kurz(`${a.vorname ?? ''} ${a.nachname ?? ''}`) || BAUSTEIN_TITEL[typ];
    }
    case 'bausteinMerker':
      return mit(BAUSTEIN_TITEL[typ], text);
    case 'bausteinTodo':
      return mit(BAUSTEIN_TITEL[typ], String(d.titel ?? ''));
    case 'bausteinBeschluss':
      return mit(BAUSTEIN_TITEL[typ], (d as unknown as BausteinBeschlussDaten).antrag ?? '');
    case 'bausteinMeinungsbild':
      return mit(BAUSTEIN_TITEL[typ], (d as unknown as BausteinMeinungsbildDaten).frage ?? '');
    case 'bausteinAuswahl':
      return mit('Abstimmung', String(d.frage ?? ''));
    case 'bausteinWahl':
      return mit(BAUSTEIN_TITEL[typ], (d as unknown as BausteinWahlDaten).posten ?? '');
    case 'bausteinAufnahme': {
      const a = d as unknown as BausteinAufnahmeDaten;
      return mit(BAUSTEIN_TITEL[typ], person(a.sub, a.name));
    }
    case 'bausteinEm': {
      const e = d as unknown as BausteinEmDaten;
      return mit(BAUSTEIN_TITEL[typ], person(e.sub, e.name));
    }
    case 'bausteinAnwesenheit': {
      const a = d as unknown as BausteinAnwesenheitDaten;
      const wort = a.art === 'geht' ? 'geht' : 'erscheint';
      const name = person(a.sub, a.name);
      return name ? kurz(`${name} ${wort}`) : wort === 'geht' ? 'Geht' : 'Erscheint';
    }
  }
}
