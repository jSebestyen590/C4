import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import MiniSearch, { type Options, type Query, type SearchResult } from 'minisearch';
import {
  anfrageZerlegen,
  markierBegriffe,
  PROTOKOLL_ABSCHNITT_ORT,
  datumBerlin,
  fundstelle,
  trefferBereiche,
  kategorieNamenBauen,
  protokollKlartext,
  protokollKopfKlartext,
  protokollKopfSchema,
  suchNormalisieren,
  phrasenMuster,
  phrasenWoerter,
  SUCHE_FUZZY_AB_LAENGE,
  SUCHE_FUZZY_FAKTOR,
  type ProtokollDokument,
  type ProtokollFundstelleDto,
  type ProtokollKnoten,
  type ProtokollNamen,
  type ProtokollSucheAnfrage,
  type EventKategorieDto,
  type KategorieNamen,
  type ProtokollTextTeil,
  type VorlageDto,
  type ProtokollSucheErgebnisDto,
  type ProtokollSucheTrefferDto,
} from '@c4/shared';
import type { EventKurz } from './kalender';
import { gliederungsPfad, type Ueberschrift } from './pdfGliederung';
import type {
  ProtokollArchivEintrag,
  ProtokollArchivSeite,
  ProtokollArchivStore,
} from './protokollArchiv';
import type { ProtokollDaten, ProtokollStore } from './protokolle';

// Full-text search over the closed minutes and the archived PDFs with a MiniSearch index that is stored
// as a file in S3 (see docs/plans/protokoll-suche.md). The index holds tokens and filter fields only;
// the texts of the shown hits are read from the database.

/** Key of the index file in the bucket. */
export const SUCHINDEX_KEY = 'suchindex/protokolle.json';

/** Raise when the normalization or the fields change: stored indexes with another version are rebuilt. */
export const SUCHINDEX_OPTIONEN_VERSION = 2;

/** Protocols shown at most. */
export const SUCHE_SEITE = 20;
/** A `*part` word expands to at most this many index terms (the shortest first). */
export const SUCHE_MAX_TEILWORT_TERME = 500;
/** A phrase search checks the texts of at most this many protocols. */
const PHRASE_MAX_PROTOKOLLE = 300;

const vokabulare = new WeakMap<object, string[]>();

/** All (normalized) terms of an index, sorted; computed once per index object. */
export function indexVokabular(index: MiniSearch<SuchDokument>): string[] {
  let v = vokabulare.get(index);
  if (!v) {
    v = (index.toJSON() as unknown as { index: [string, unknown][] }).index
      .map(([term]) => term)
      .sort();
    vokabulare.set(index, v);
  }
  return v;
}

/** The index terms that contain `teil`, shortest first, at most `SUCHE_MAX_TEILWORT_TERME`. */
export function teilwortTerme(vokabular: readonly string[], teil: string): string[] {
  const treffer = vokabular.filter((t) => t.includes(teil));
  return treffer.length > SUCHE_MAX_TEILWORT_TERME
    ? treffer
        .sort((a, b) => a.length - b.length || a.localeCompare(b))
        .slice(0, SUCHE_MAX_TEILWORT_TERME)
    : treffer;
}

/**
 * The MiniSearch query of the search words and phrases: all terms ANDed; a `*part` word (also inside a
 * phrase) is one term that matches any of the index terms containing the part (exact terms, OR).
 */
export function suchAnfrageBauen(
  woerter: readonly string[],
  phrasen: readonly string[],
  vokabular: () => readonly string[],
): Query {
  const queries: Query[] = [];
  const tokens = [...woerter.flatMap((w) => phrasenWoerter(w)), ...phrasen.flatMap(phrasenWoerter)];
  for (const { wort, teil } of tokens) {
    if (!teil) queries.push(wort);
    else
      queries.push({
        queries: teilwortTerme(vokabular(), wort),
        combineWith: 'OR',
        prefix: false,
        fuzzy: false,
      });
  }
  return { queries, combineWith: 'AND' };
}

export const SUCH_OPTIONEN: Options<SuchDokument> = {
  fields: ['text'],
  idField: 'id',
  storeFields: ['quelle', 'protokollId', 'datum', 'ort', 'seite'],
  processTerm: (term: string) => suchNormalisieren(term) || null,
  searchOptions: {
    prefix: true,
    fuzzy: (term: string) => (term.length >= SUCHE_FUZZY_AB_LAENGE ? SUCHE_FUZZY_FAKTOR : false),
    combineWith: 'AND',
  },
};

// ---------------------------------------------------------------------------------------------
// Index file
// ---------------------------------------------------------------------------------------------

/** What the index file contains (as JSON). */
export interface SuchindexInhalt {
  optionen: number;
  /** Start of the build (ISO instant): a build only overwrites an older one. */
  stand: string;
  /** `MiniSearch.toJSON()` */
  index: unknown;
}

/** Head of the stored file: cheap to read (HeadObject), changes with every write. */
export interface SuchindexKopf {
  etag: string;
  stand: string;
}

export interface SuchindexDatei {
  /** `undefined` when the file does not exist. */
  kopf(): Promise<SuchindexKopf | undefined>;
  lesen(): Promise<{ etag: string; inhalt: SuchindexInhalt; bytes: number } | undefined>;
  /** Returns the ETag of the written file. */
  schreiben(inhalt: SuchindexInhalt): Promise<string>;
}

// The only place that knows how the index is packed. Uncompressed until the sizes are measured
// (`pnpm --filter @c4/api suchindex-messen`); gzip/Brotli would change `packen`/`entpacken` only.
export const packen = (inhalt: SuchindexInhalt): Buffer =>
  Buffer.from(JSON.stringify(inhalt), 'utf8');
export const entpacken = (daten: Uint8Array): SuchindexInhalt =>
  JSON.parse(Buffer.from(daten).toString('utf8')) as SuchindexInhalt;

const istNichtGefunden = (err: unknown): boolean => {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  // Without s3:ListBucket a missing key answers 403 instead of 404.
  return (
    e.name === 'NotFound' ||
    e.name === 'NoSuchKey' ||
    e.$metadata?.httpStatusCode === 404 ||
    e.$metadata?.httpStatusCode === 403
  );
};

/** The index file in the S3 bucket (`PROFILBILD_BUCKET`), the stand as object metadata. */
export function createSuchindexDatei(bucket: string, region: string): SuchindexDatei {
  const s3 = new S3Client({ region });
  return {
    async kopf() {
      try {
        const r = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: SUCHINDEX_KEY }));
        if (!r.ETag || !r.Metadata?.stand) return undefined;
        return { etag: r.ETag, stand: r.Metadata.stand };
      } catch (err) {
        if (istNichtGefunden(err)) return undefined;
        throw err;
      }
    },
    async lesen() {
      try {
        const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: SUCHINDEX_KEY }));
        const bytes = await r.Body!.transformToByteArray();
        return { etag: r.ETag ?? '', inhalt: entpacken(bytes), bytes: bytes.length };
      } catch (err) {
        if (istNichtGefunden(err)) return undefined;
        throw err;
      }
    },
    async schreiben(inhalt) {
      const r = await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: SUCHINDEX_KEY,
          Body: packen(inhalt),
          ContentType: 'application/json',
          Metadata: { stand: inhalt.stand },
        }),
      );
      return r.ETag ?? '';
    },
  };
}

/** In-memory index file for tests; `schreibungen` counts the writes. */
export function createFakeSuchindexDatei(): SuchindexDatei & {
  schreibungen: number;
  lesungen: number;
  /** Replaces the stored file as if another instance had written it. */
  setzen(inhalt: SuchindexInhalt | undefined): void;
} {
  let datei: { etag: string; stand: string; daten: Buffer } | undefined;
  let zaehler = 0;
  const fake = {
    schreibungen: 0,
    lesungen: 0,
    setzen(inhalt: SuchindexInhalt | undefined) {
      datei = inhalt && { etag: `"${++zaehler}"`, stand: inhalt.stand, daten: packen(inhalt) };
    },
    async kopf() {
      return datei && { etag: datei.etag, stand: datei.stand };
    },
    async lesen() {
      if (!datei) return undefined;
      fake.lesungen++;
      return { etag: datei.etag, inhalt: entpacken(datei.daten), bytes: datei.daten.length };
    },
    async schreiben(inhalt: SuchindexInhalt) {
      fake.schreibungen++;
      fake.setzen(inhalt);
      return datei!.etag;
    },
  };
  return fake;
}

// ---------------------------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------------------------

interface SuchDokument {
  id: string;
  text: string;
  quelle: 'app' | 'archiv';
  protokollId: string;
  datum: string;
  /** German section name or "Seite N". */
  ort: string;
  seite?: number;
}

const SEITE_ORT = (seite: number) => `Seite ${seite}`;

/** Parses the stored document; undefined when it is no document. */
function dokumentLesen(text: string): ProtokollDokument | undefined {
  try {
    const doc = JSON.parse(text) as ProtokollDokument;
    return Array.isArray(doc?.content) ? doc : undefined;
  } catch {
    return undefined;
  }
}

function kopfLesen(text: string) {
  try {
    const kopf = protokollKopfSchema.safeParse(JSON.parse(text));
    return kopf.success ? kopf.data : undefined;
  } catch {
    return undefined;
  }
}

/** Ids of the calendar events the Vergangenes-Event Bausteine of a document point to. */
function vergangeneEventIds(doc: ProtokollDokument | undefined): string[] {
  const ids = new Set<string>();
  const gehe = (k: ProtokollKnoten) => {
    if (k.type === 'bausteinVergangenesEvent') {
      const id = (k.attrs?.daten as { eventId?: unknown } | undefined)?.eventId;
      if (typeof id === 'string' && id !== '') ids.add(id);
    }
    k.content?.forEach(gehe);
  };
  doc?.content.forEach(gehe);
  return [...ids];
}

/** The plain texts of one closed protocol per section (the header as `kopf`). */
export function appTexte(
  p: Pick<ProtokollDaten, 'inhalt' | 'kopf'>,
  namen: ProtokollNamen,
  kategorien?: KategorieNamen,
): { ort: string; text: string; teile?: ProtokollTextTeil[] }[] {
  const doc = dokumentLesen(p.inhalt);
  const kopf = kopfLesen(p.kopf);
  const teile: { ort: string; text: string; teile?: ProtokollTextTeil[] }[] = (
    doc ? protokollKlartext(doc, namen, kategorien) : []
  ).map((t) => ({
    ort: PROTOKOLL_ABSCHNITT_ORT[t.abschnitt],
    text: t.text,
    teile: t.teile,
  }));
  const kopfText = kopf ? protokollKopfKlartext(kopf, namen) : '';
  if (kopfText !== '') teile.push({ ort: PROTOKOLL_ABSCHNITT_ORT.kopf, text: kopfText });
  return teile;
}

export interface IndexBauenEingabe {
  /** Closed protocols with their texts (drafts are skipped here as well). */
  protokolle: Pick<
    ProtokollDaten,
    'id' | 'eventId' | 'status' | 'inhalt' | 'kopf' | 'erstelltAm'
  >[];
  archiv: Pick<ProtokollArchivEintrag, 'id' | 'datum'>[];
  /** Pages of all archive entries; pages without a known entry (left over by a delete) are skipped. */
  seiten: Pick<ProtokollArchivSeite, 'archivId' | 'seite' | 'text'>[];
  namen: ProtokollNamen;
  events: Pick<EventKurz, 'id' | 'beginn' | 'protokollArt'>[];
}

/** Builds the search index (pure; also used by the measuring script). */
export function indexBauen(eingabe: IndexBauenEingabe): MiniSearch<SuchDokument> {
  const index = new MiniSearch<SuchDokument>(SUCH_OPTIONEN);
  const dokumente: SuchDokument[] = [];
  const events = new Map(eingabe.events.map((e) => [e.id, e]));
  for (const p of eingabe.protokolle) {
    if (p.status !== 'abgeschlossen') continue;
    const event = events.get(p.eventId);
    const datum = datumBerlin(event?.beginn ?? p.erstelltAm.toISOString());
    for (const t of appTexte(p, eingabe.namen)) {
      dokumente.push({
        id: `app:${p.id}:${t.ort}`,
        text: t.text,
        quelle: 'app',
        protokollId: p.id,
        datum,
        ort: t.ort,
      });
    }
  }
  const eintraege = new Map(eingabe.archiv.map((a) => [a.id, a]));
  for (const s of eingabe.seiten) {
    const a = eintraege.get(s.archivId);
    if (!a || s.text.trim() === '') continue;
    dokumente.push({
      id: `archiv:${a.id}:${s.seite}`,
      text: s.text,
      quelle: 'archiv',
      protokollId: a.id,
      datum: a.datum,
      ort: SEITE_ORT(s.seite),
      seite: s.seite,
    });
  }
  index.addAll(dokumente);
  return index;
}

// ---------------------------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------------------------

export { anfrageZerlegen };

export interface ProtokollSuche {
  suchen(anfrage: ProtokollSucheAnfrage): Promise<ProtokollSucheErgebnisDto>;
  /**
   * Builds the index from the database and writes it, unless the stored one is newer than `start`
   * (the start of this build). Returns whether the file was written.
   */
  neuAufbauen(start: Date): Promise<boolean>;
  /** Triggers a rebuild without waiting for it (self-invoke in Lambda, in-process otherwise). */
  neuAufbauenAnstossen(): Promise<void>;
  /** Builds the index from the database without storing it (measuring script). */
  indexAusDatenbank(): Promise<MiniSearch<SuchDokument>>;
}

export interface ProtokollSucheOptionen {
  protokolle: Pick<ProtokollStore, 'alle' | 'holen'>;
  archiv: Pick<ProtokollArchivStore, 'alle' | 'seitenAlle' | 'seitenHolen' | 'ueberschriftenHolen'>;
  kalender: {
    eventsKurz(ids: string[]): Promise<EventKurz[]>;
    /** For the names in the hit paths (Event headings); without them the paths use the type names. */
    kategorien?(mitArchiv: boolean): Promise<EventKategorieDto[]>;
    vorlagen?(mitArchiv: boolean): Promise<VorlageDto[]>;
  };
  /** Usernames by sub. */
  namen: () => Promise<ProtokollNamen>;
  indexDatei: SuchindexDatei;
  /** Starts the rebuild elsewhere (Lambda self-invoke); default: runs in this process, not awaited. */
  anstossen?: () => Promise<void>;
  jetzt?: () => Date;
}

const LADEN_PARALLEL = 10;

export function createProtokollSuche(opt: ProtokollSucheOptionen): ProtokollSuche {
  const jetzt = opt.jetzt ?? (() => new Date());

  async function indexAusDatenbank(): Promise<MiniSearch<SuchDokument>> {
    const [liste, archiv, seiten, namen] = await Promise.all([
      opt.protokolle.alle(),
      opt.archiv.alle(),
      opt.archiv.seitenAlle(),
      opt.namen(),
    ]);
    const geschlossen = liste.filter((p) => p.status === 'abgeschlossen');
    const protokolle: ProtokollDaten[] = [];
    for (let i = 0; i < geschlossen.length; i += LADEN_PARALLEL) {
      const rows = await Promise.all(
        geschlossen.slice(i, i + LADEN_PARALLEL).map((p) => opt.protokolle.holen(p.id)),
      );
      for (const row of rows) if (row) protokolle.push(row);
    }
    const events = await opt.kalender.eventsKurz([...new Set(protokolle.map((p) => p.eventId))]);
    return indexBauen({ protokolle, archiv, seiten, namen, events });
  }

  async function neuAufbauen(start: Date): Promise<boolean> {
    const t0 = Date.now();
    const index = await indexAusDatenbank();
    // A build that started earlier than the stored one is outdated: it must not replace it.
    const vorhanden = await opt.indexDatei.kopf();
    if (vorhanden && Date.parse(vorhanden.stand) >= start.getTime()) {
      console.log(`suchindex verworfen: überholt, stand ${vorhanden.stand}`);
      return false;
    }
    await opt.indexDatei.schreiben({
      optionen: SUCHINDEX_OPTIONEN_VERSION,
      stand: start.toISOString(),
      index: index.toJSON(),
    });
    console.log(
      `suchindex neu aufgebaut: ${Date.now() - t0} ms, ${index.documentCount} Dokumente, stand ${start.toISOString()}`,
    );
    return true;
  }

  // Loaded index of this process (a promise, so parallel searches share one load) with the ETag of
  // the file it was loaded from. Failed loads are dropped at once.
  let geladen: { etag: string; index: Promise<MiniSearch<SuchDokument>> } | undefined;
  let aufbau: Promise<MiniSearch<SuchDokument>> | undefined;

  /** The file is missing or outdated: builds the index here and writes it. */
  const selbstAufbauen = (): Promise<MiniSearch<SuchDokument>> => {
    if (!aufbau) {
      const start = jetzt();
      const p = (async () => {
        const index = await indexAusDatenbank();
        const kopf = await opt.indexDatei.kopf();
        if (!kopf || Date.parse(kopf.stand) < start.getTime()) {
          const etag = await opt.indexDatei.schreiben({
            optionen: SUCHINDEX_OPTIONEN_VERSION,
            stand: start.toISOString(),
            index: index.toJSON(),
          });
          // The next search finds this ETag and reuses the index instead of reading the file.
          geladen = { etag, index: Promise.resolve(index) };
        }
        return index;
      })();
      aufbau = p;
      const frei = () => {
        if (aufbau === p) aufbau = undefined;
      };
      p.then(frei, frei);
    }
    return aufbau;
  };

  const laden = async (): Promise<MiniSearch<SuchDokument>> => {
    const t0 = Date.now();
    const gelesen = await opt.indexDatei.lesen();
    if (!gelesen || gelesen.inhalt.optionen !== SUCHINDEX_OPTIONEN_VERSION) {
      return selbstAufbauen();
    }
    const index = MiniSearch.loadJS<SuchDokument>(gelesen.inhalt.index as never, SUCH_OPTIONEN);
    console.log(
      `suchindex geladen: ${Date.now() - t0} ms, ${gelesen.bytes} Bytes, stand ${gelesen.inhalt.stand}`,
    );
    return index;
  };

  async function aktuellerIndex(): Promise<MiniSearch<SuchDokument>> {
    const kopf = await opt.indexDatei.kopf();
    if (!kopf) return selbstAufbauen();
    if (geladen && geladen.etag === kopf.etag) return geladen.index;
    const eintrag = { etag: kopf.etag, index: laden() };
    geladen = eintrag;
    eintrag.index.catch(() => {
      if (geladen === eintrag) geladen = undefined;
    });
    return eintrag.index;
  }

  async function suchen(anfrage: ProtokollSucheAnfrage): Promise<ProtokollSucheErgebnisDto> {
    const { woerter, phrasen } = anfrageZerlegen(anfrage.q);
    const anfrageText = [...woerter, ...phrasen].join(' ');
    if (suchNormalisieren(anfrageText).replace(/\*/g, '').trim() === '')
      return { treffer: [], gesamt: 0, gesamtGenau: true };
    const index = await aktuellerIndex();
    const von = anfrage.von;
    const bis = anfrage.bis;
    const ergebnisse = index.search(
      suchAnfrageBauen(woerter, phrasen, () => indexVokabular(index)),
      {
        filter: (r: SearchResult) => {
          if (anfrage.quelle !== 'alle' && r.quelle !== anfrage.quelle) return false;
          const jahr = Number((r.datum as string).slice(0, 4));
          if (von !== undefined && jahr < von) return false;
          if (bis !== undefined && jahr > bis) return false;
          return true;
        },
      },
    );

    // Group per protocol: the order of the first (best) hit decides, ties by date (newest first).
    interface Gruppe {
      quelle: 'app' | 'archiv';
      id: string;
      datum: string;
      score: number;
      treffer: { ort: string; seite?: number }[];
    }
    const gruppen = new Map<string, Gruppe>();
    for (const r of ergebnisse) {
      const schluessel = `${r.quelle as string}:${r.protokollId as string}`;
      let g = gruppen.get(schluessel);
      if (!g) {
        g = {
          quelle: r.quelle as 'app' | 'archiv',
          id: r.protokollId as string,
          datum: r.datum as string,
          score: r.score,
          treffer: [],
        };
        gruppen.set(schluessel, g);
      }
      g.treffer.push({
        ort: r.ort as string,
        ...(r.seite != null && { seite: r.seite as number }),
      });
    }
    // Sorted by date BEFORE the caps below, so the newest (or oldest) hits survive them.
    const richtung = anfrage.sortierung === 'alt' ? -1 : 1;
    const sortiert = [...gruppen.values()].sort(
      (a, b) => richtung * b.datum.localeCompare(a.datum) || b.score - a.score,
    );

    const begriffe = markierBegriffe(anfrage.q);
    // A phrase with `*part` words is checked by pattern, any other one by `includes`.
    const phrasenPruefer = phrasen.map((p) => {
      const norm = suchNormalisieren(p).replace(/\s+/g, ' ').trim();
      const muster = phrasenMuster(p);
      return (n: string) => (muster ? new RegExp(muster).test(n) : n.includes(norm));
    });
    const trifftPhrasen = (text: string): boolean => {
      if (phrasenPruefer.length === 0) return true;
      const n = suchNormalisieren(text).replace(/\s+/g, ' ');
      return phrasenPruefer.every((f) => f(n));
    };

    let namenCache: Promise<ProtokollNamen> | undefined;
    const namenLaden = () => (namenCache ??= opt.namen());
    const appCache = new Map<
      string,
      {
        p: ProtokollDaten;
        texte: Map<string, { text: string; teile?: ProtokollTextTeil[] }>;
      } | null
    >();
    // Kategorien and Vorlagen once per search, the calendar events as far as the hit protocols need them.
    let katCache: Promise<[EventKategorieDto[], VorlageDto[]]> | undefined;
    const katLaden = () =>
      (katCache ??= Promise.all([
        opt.kalender.kategorien?.(true) ?? [],
        opt.kalender.vorlagen?.(true) ?? [],
      ]));
    const eventsBekannt = new Map<string, EventKurz>();
    const kategorieNamen = async (doc: ProtokollDokument | undefined): Promise<KategorieNamen> => {
      const fehlend = vergangeneEventIds(doc).filter((id) => !eventsBekannt.has(id));
      if (fehlend.length > 0)
        for (const e of await opt.kalender.eventsKurz(fehlend)) eventsBekannt.set(e.id, e);
      const [kategorien, vorlagen] = await katLaden();
      return kategorieNamenBauen(kategorien, vorlagen, [...eventsBekannt.values()]);
    };
    const appLaden = async (id: string) => {
      if (!appCache.has(id)) {
        const p = await opt.protokolle.holen(id);
        // Reopened or deleted since the build: no longer searchable.
        appCache.set(
          id,
          p && p.status === 'abgeschlossen'
            ? {
                p,
                texte: new Map(
                  appTexte(
                    p,
                    await namenLaden(),
                    await kategorieNamen(dokumentLesen(p.inhalt)),
                  ).map((t) => [t.ort, t]),
                ),
              }
            : null,
        );
      }
      return appCache.get(id)!;
    };
    let archivListe: Map<string, ProtokollArchivEintrag> | undefined;
    const archivLaden = async (id: string) => {
      archivListe ??= new Map((await opt.archiv.alle()).map((a) => [a.id, a]));
      return archivListe.get(id);
    };

    const ergebnis: {
      gruppe: Gruppe;
      fundstellen: ProtokollFundstelleDto[];
    }[] = [];
    const kandidaten = sortiert.slice(0, phrasen.length > 0 ? PHRASE_MAX_PROTOKOLLE : undefined);
    // Paging (`ab` = position in the candidate list, page of SUCHE_SEITE): the loop starts at `ab`.
    // Without a phrase the groups are the matches: it stops when the page is full (a vanished
    // protocol is skipped), `gesamt` is the number of groups. The phrase check reads the texts, so
    // with a phrase (at most PHRASE_MAX_PROTOKOLLE candidates) it stops as soon as one hit more than
    // a page is found; that one's position becomes `weiterAb`. Without it the candidates are done
    // and `gesamt` is exact.
    const mitPhrase = phrasen.length > 0;
    const start = anfrage.ab;
    const ziel = mitPhrase ? SUCHE_SEITE + 1 : SUCHE_SEITE;
    const hitsMax = mitPhrase ? 20 : undefined;
    const positionen: number[] = [];
    const CHUNK = 25;
    for (let i = start; i < kandidaten.length && ergebnis.length < ziel; i += CHUNK) {
      const chunk = kandidaten.slice(i, i + CHUNK);
      // Archive pages of the chunk in one query.
      const seitenPaare = chunk.flatMap((g) =>
        g.quelle === 'archiv'
          ? g.treffer.slice(0, hitsMax).map((t) => ({ archivId: g.id, seite: t.seite! }))
          : [],
      );
      const seitenTexte = new Map(
        (seitenPaare.length > 0 ? await opt.archiv.seitenHolen(seitenPaare) : []).map((s) => [
          `${s.archivId}#${s.seite}`,
          s.text,
        ]),
      );
      // Headings of the archive hits (all pages up to the hit page of each document), one query.
      const bisSeite = new Map<string, number>();
      for (const p of seitenPaare)
        bisSeite.set(p.archivId, Math.max(bisSeite.get(p.archivId) ?? 0, p.seite));
      const ueberschriften = new Map<string, (Ueberschrift[] | undefined)[]>();
      for (const r of bisSeite.size > 0
        ? await opt.archiv.ueberschriftenHolen(
            [...bisSeite].map(([archivId, seite]) => ({ archivId, bisSeite: seite })),
          )
        : []) {
        const liste = ueberschriften.get(r.archivId) ?? [];
        liste[r.seite - 1] = r.ueberschriften;
        ueberschriften.set(r.archivId, liste);
      }
      for (const [j, g] of chunk.entries()) {
        const fundstellen: ProtokollFundstelleDto[] = [];
        if (g.quelle === 'app') {
          const geladenesP = await appLaden(g.id);
          if (!geladenesP) continue;
          for (const t of g.treffer.slice(0, hitsMax)) {
            const abschnitt = geladenesP.texte.get(t.ort);
            if (abschnitt === undefined || !trifftPhrasen(abschnitt.text)) continue;
            // Per Baustein (own text), so the hit knows its place; a phrase across the parts
            // finds nothing there: then one hit for the whole section.
            const imTeil = (abschnitt.teile ?? []).flatMap((teil) => {
              const f = fundstelle(teil.text, begriffe);
              if (f.markierungen.length === 0) return [];
              return [
                {
                  ort: t.ort,
                  ...f,
                  ...(teil.knotenId ? { knotenId: teil.knotenId, pfad: teil.pfad } : {}),
                },
              ];
            });
            if (imTeil.length > 0) fundstellen.push(...imTeil);
            else fundstellen.push({ ort: t.ort, ...fundstelle(abschnitt.text, begriffe) });
          }
        } else {
          if (!(await archivLaden(g.id))) continue;
          for (const t of g.treffer.slice(0, hitsMax)) {
            const text = seitenTexte.get(`${g.id}#${t.seite}`);
            if (text === undefined || !trifftPhrasen(text)) continue;
            const pfad = gliederungsPfad(
              ueberschriften.get(g.id) ?? [],
              t.seite!,
              trefferBereiche(text, begriffe)[0]?.[0] ?? 0,
            );
            fundstellen.push({
              ort: t.ort,
              seite: t.seite!,
              ...fundstelle(text, begriffe),
              ...(pfad.length > 0 ? { pfad } : {}),
            });
          }
        }
        if (fundstellen.length === 0) continue;
        ergebnis.push({ gruppe: g, fundstellen });
        positionen.push(i + j);
        if (ergebnis.length >= ziel) break;
      }
    }

    const seite = ergebnis.slice(0, SUCHE_SEITE);
    // Next start: the first hit not output (phrase), or after the last one (no phrase).
    const weiterAb = mitPhrase
      ? ergebnis.length > SUCHE_SEITE
        ? positionen[SUCHE_SEITE]
        : undefined
      : positionen.length > 0 && positionen.at(-1)! + 1 < kandidaten.length
        ? positionen.at(-1)! + 1
        : undefined;
    const gesamt = mitPhrase ? ergebnis.length : kandidaten.length;
    const gekappt = mitPhrase && sortiert.length > PHRASE_MAX_PROTOKOLLE;

    // Title and date of the app protocols like in the list (`GET /api/protokolle`).
    const appIds = seite.filter((e) => e.gruppe.quelle === 'app').map((e) => e.gruppe.id);
    const events = await opt.kalender.eventsKurz([
      ...new Set(appIds.map((id) => appCache.get(id)!.p.eventId)),
    ]);
    const treffer = seite.map(({ gruppe, fundstellen }): ProtokollSucheTrefferDto => {
      if (gruppe.quelle === 'archiv') {
        const a = archivListe!.get(gruppe.id)!;
        return {
          quelle: 'archiv',
          id: a.id,
          titel: a.titel,
          datum: a.datum,
          art: a.art,
          fundstellen,
        };
      }
      const p = appCache.get(gruppe.id)!.p;
      const event = events.find((e) => e.id === p.eventId);
      return {
        quelle: 'app',
        id: p.id,
        titel: event?.titel ?? 'Sitzung',
        datum: datumBerlin(event?.beginn ?? p.erstelltAm.toISOString()),
        art: event?.protokollArt ?? 'sitzung',
        offiziell: p.offiziellVon !== null,
        fundstellen,
      };
    });
    return {
      treffer,
      gesamt,
      gesamtGenau: weiterAb === undefined || !mitPhrase,
      ...(weiterAb !== undefined && { weiterAb }),
      ...(gekappt && { gekappt }),
    };
  }

  async function neuAufbauenAnstossen(): Promise<void> {
    if (opt.anstossen) return opt.anstossen();
    void neuAufbauen(jetzt()).catch((err) => console.error('suchindex: rebuild failed', err));
  }

  return { suchen, neuAufbauen, neuAufbauenAnstossen, indexAusDatenbank };
}
