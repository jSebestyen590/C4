import {
  AKTION_BEREITS_ERLEDIGT,
  dienstVorhanden,
  protokollAktionen,
  protokollEventIds,
  protokollThemaIds,
  protokollNeueEventDaten,
  serieEventErsetzen,
  datumBerlin,
  type AktionEventKontext,
  type AktionSerienEventKontext,
  type AktionThemaKontext,
  type AktionTodoKontext,
  type DienstPlan,
  type ProtokollAktion,
  type ProtokollAktionAusgang,
  type ProtokollAktionErgebnis,
  type ProtokollAktionenKontext,
  type ProtokollDokument,
  type ProtokollKnoten,
} from '@c4/shared';
import type { UserAdmin } from './admin';
import {
  EntfernungBestaetigen,
  KalenderKonflikt,
  KalenderUngueltig,
  type EventAenderung,
  type KalenderStore,
} from './kalender';
import { istDeaktiviert, type MitgliederStore } from './mitglieder';
import { AblosungUngueltig, BesetzungUeberschneidung, type PostenStore } from './posten';
import type { ThemenStore } from './themen';
import type { TodosStore } from './todos';

// Runs the Aktionen of a protocol (see docs/protokolle.md, `protokollAktionen` in shared). The
// stores are called directly: the routes only need `protokolle:schreiben`, not the rights of the
// areas the Aktionen touch. That is deliberate and limited to the protocol routes.

export interface AktionenDeps {
  kalender: Pick<
    KalenderStore,
    | 'event'
    | 'events'
    | 'serien'
    | 'kategorien'
    | 'vorlagen'
    | 'eventAnlegen'
    | 'eventAktualisieren'
    | 'dienstEintragen'
  >;
  mitglieder: Pick<MitgliederStore, 'alle' | 'holen' | 'speichern' | 'statusSetzen'>;
  userAdmin: Pick<UserAdmin, 'createUser'>;
  posten: Pick<PostenStore, 'holen' | 'besetzungAnlegen'>;
  todos: Pick<TodosStore, 'byIds' | 'anlegen' | 'aendern' | 'zustaendigeSetzen'>;
  themen: Pick<ThemenStore, 'byIds' | 'schliessen'>;
  /** Called after an event was changed (notifications); failures must not matter. */
  eventGeaendert?: (eventId: string, aenderung: EventAenderung, akteur: string) => Promise<void>;
}

/** A value an Aktion wrote back into a Baustein (`eventId` of a created event, `sub` of an invited person, `todoId` of a created Todo). */
export interface Rueckschreibung {
  bausteinId: string;
  feld: 'eventId' | 'sub' | 'todoId';
  wert: string;
}

/** The document with the values written back; the input is not changed. */
export function rueckschreiben(
  dokument: ProtokollDokument,
  patches: readonly Rueckschreibung[],
): ProtokollDokument {
  if (patches.length === 0) return dokument;
  const kopie = JSON.parse(JSON.stringify(dokument)) as ProtokollDokument;
  const gehe = (knoten: ProtokollKnoten) => {
    const attrs = knoten.attrs as { id?: unknown; daten?: Record<string, unknown> } | undefined;
    if (attrs && typeof attrs.id === 'string' && attrs.daten) {
      for (const p of patches) {
        if (p.bausteinId === attrs.id) attrs.daten[p.feld] = p.wert;
      }
    }
    for (const kind of knoten.content ?? []) gehe(kind);
  };
  gehe(kopie);
  return kopie;
}

/** Ids of the Posten the Wahl blocks of the document pick. */
function postenIdsVon(dokument: ProtokollDokument): string[] {
  const ids = new Set<string>();
  const gehe = (knoten: ProtokollKnoten) => {
    if (knoten.type === 'bausteinWahl') {
      const id = (knoten.attrs?.daten as { postenId?: unknown } | undefined)?.postenId;
      if (typeof id === 'string') ids.add(id);
    }
    for (const kind of knoten.content ?? []) gehe(kind);
  };
  gehe(dokument);
  return [...ids];
}

/** Ids of the Themen the "Eingereichtes Thema" blocks of the document point to. */
function themaIdsVon(dokument: ProtokollDokument): string[] {
  return [...new Set(protokollThemaIds(dokument))];
}

/** Ids of the Todos the Todo blocks of the document point to. */
function todoIdsVon(dokument: ProtokollDokument): string[] {
  const ids = new Set<string>();
  const gehe = (knoten: ProtokollKnoten) => {
    if (knoten.type === 'bausteinTodo') {
      const id = (knoten.attrs?.daten as { todoId?: unknown } | undefined)?.todoId;
      if (typeof id === 'string') ids.add(id);
    }
    for (const kind of knoten.content ?? []) gehe(kind);
  };
  gehe(dokument);
  return [...ids];
}

const namensName = (err: unknown): string => (err instanceof Error ? err.name : '');

/** German message for an error of an Aktion; unknown errors are logged and reported generally. */
function fehlerText(err: unknown): string {
  if (err instanceof EntfernungBestaetigen) {
    return 'Dabei würden Dienste oder Teilnahmen entfernt. Bitte ändere das Event direkt im Kalender.';
  }
  if (err instanceof KalenderUngueltig || err instanceof KalenderKonflikt) return err.message;
  if (err instanceof AblosungUngueltig) return 'Ungültige Ablösung';
  if (err instanceof BesetzungUeberschneidung) return 'Besetzung überschneidet sich';
  if (['AliasExistsException', 'UsernameExistsException'].includes(namensName(err))) {
    return 'E-Mail-Adresse bereits vergeben';
  }
  if (err instanceof Error && err.name === 'InvalidParameterException') {
    return 'Die E-Mail-Adresse ist ungültig.';
  }
  console.error('Protokoll-Aktion fehlgeschlagen', err);
  return 'Unerwarteter Fehler';
}

class AktionFehler extends Error {}

export function createProtokollAktionen(deps: AktionenDeps) {
  /**
   * The planned series events (Dienste events, not cancelled) on the given Berlin dates, by date: what a
   * new event of an Event block can replace.
   */
  async function serienEventsLesen(
    daten: readonly string[],
  ): Promise<Record<string, AktionSerienEventKontext[]>> {
    if (daten.length === 0) return {};
    const sortiert = [...daten].sort();
    const [events, serien] = await Promise.all([
      deps.kalender.events(sortiert[0]!, sortiert[sortiert.length - 1]!),
      deps.kalender.serien(),
    ]);
    const ergebnis: Record<string, AktionSerienEventKontext[]> = {};
    for (const e of events) {
      const tag = datumBerlin(e.beginn);
      if (e.serie === null || e.art === 'teilnahme' || e.abgesagt || !daten.includes(tag)) continue;
      const serie = serien.find((x) => x.id === e.serie);
      (ergebnis[tag] ??= []).push({
        id: e.id,
        serieName: serie?.name ?? 'Serie',
        serieVorlageId: serie?.vorlageId ?? null,
      });
    }
    return ergebnis;
  }

  /** The state of the app the Aktionen of the document depend on. */
  async function kontextLesen(
    dokument: ProtokollDokument,
    sitzungDatum: string,
    heute: string,
    protokollId?: string,
  ): Promise<ProtokollAktionenKontext> {
    const postenIds = postenIdsVon(dokument);
    const [events, kategorien, vorlagen, personen, posten, todos, themen, serienEvents] =
      await Promise.all([
        Promise.all(protokollEventIds(dokument).map((id) => deps.kalender.event(id))),
        deps.kalender.kategorien(true),
        deps.kalender.vorlagen(true),
        deps.mitglieder.alle(),
        Promise.all(postenIds.map((id) => deps.posten.holen(id))),
        deps.todos.byIds(todoIdsVon(dokument)),
        deps.themen.byIds(themaIdsVon(dokument)),
        serienEventsLesen(protokollNeueEventDaten(dokument)),
      ]);
    return {
      ...(protokollId !== undefined && { protokollId }),
      sitzungDatum,
      heute,
      serienEvents,
      todos: Object.fromEntries(
        todos.map((t) => [
          t.id,
          {
            titel: t.titel,
            notizen: t.notizen,
            faelligAm: t.faelligAm,
            modus: t.modus,
            subs: t.zustaendige.map((z) => z.sub),
          } satisfies AktionTodoKontext,
        ]),
      ),
      themen: Object.fromEntries(
        themen.map((t) => [t.id, { status: t.status } satisfies AktionThemaKontext]),
      ),
      events: Object.fromEntries(
        events.flatMap((e) =>
          e
            ? [
                [
                  e.id,
                  {
                    id: e.id,
                    titel: e.anzeigeTitel,
                    titelEingegeben: e.titel,
                    beschreibung: e.beschreibung,
                    kategorieId: e.kategorie?.id ?? null,
                    dauer: e.dauer,
                    beginn: e.beginn,
                    ende: e.ende,
                    abgesagt: e.abgesagt,
                    verantwortlichSub: e.verantwortlich?.sub ?? null,
                    teilnahmeStatus: e.teilnahmeStatus,
                    eingeladen: e.teilnahmen.filter((t) => t.eingeladen).map((t) => t.person.sub),
                    schichten: e.schichten,
                  } satisfies AktionEventKontext,
                ] as const,
              ]
            : [],
        ),
      ),
      kategorien: Object.fromEntries(
        kategorien.map((k) => [
          k.id,
          { name: k.name, art: k.art, dauer: k.dauer, teilnahmeStatus: k.teilnahmeStatus },
        ]),
      ),
      vorlageKategorien: Object.fromEntries(vorlagen.map((v) => [v.id, v.kategorieId])),
      personen: Object.fromEntries(
        personen.map((r) => [r.sub, { status: r.status, deaktiviert: istDeaktiviert(r) }]),
      ),
      posten: Object.fromEntries(
        posten.flatMap((p) =>
          p
            ? [
                [
                  p.id,
                  {
                    name: p.name,
                    besetzungen: p.besetzungen.map((b) => ({
                      id: b.id,
                      mitgliedSub: b.mitgliedSub,
                      start: b.startDatum,
                      ende: b.endDatum,
                    })),
                  },
                ] as const,
              ]
            : [],
        ),
      ),
    };
  }

  /**
   * Enters the members of a plan as Dienste in the (reloaded) event. Members who are in the Schicht
   * already are skipped (running again does nothing); a failure of one entry does not stop the others,
   * but the Aktion fails afterwards with a hint (the missing ones are tried again next time).
   * Returns how many were entered.
   */
  async function diensteEintragen(
    eventId: string,
    dienste: readonly DienstPlan[],
    akteur: string,
  ): Promise<number> {
    if (dienste.length === 0) return 0;
    const ev = await deps.kalender.event(eventId);
    if (!ev) throw new AktionFehler('Das Event gibt es nicht mehr.');
    let eingetragen = 0;
    const fehler: string[] = [];
    for (const d of dienste) {
      if (dienstVorhanden(ev.schichten, d)) continue;
      const schicht = ev.schichten.find(
        (s) =>
          s.art === d.art &&
          Date.parse(s.beginn) === Date.parse(d.beginn) &&
          Date.parse(s.ende) === Date.parse(d.ende),
      );
      if (!schicht) {
        fehler.push('Die Schicht gibt es im Event nicht.');
        continue;
      }
      try {
        const r = await deps.kalender.dienstEintragen(
          schicht.id,
          {
            kommentar: null,
            mitgliedSub: d.sub,
            ...(d.dienstformId !== null && { dienstformId: d.dienstformId }),
          },
          akteur,
        );
        if (!r) fehler.push('Die Schicht gibt es im Event nicht.');
        else eingetragen += 1;
      } catch (err) {
        fehler.push(err instanceof AktionFehler ? err.message : fehlerText(err));
      }
    }
    if (fehler.length > 0) {
      const gleiche = [...new Set(fehler)].join(' ');
      throw new AktionFehler(
        `Das Event ist im Kalender, aber ${fehler.length} von ${dienste.length} Diensten konnten nicht eingetragen werden (${gleiche}). Du kannst sie im Kalender nachtragen oder die Aktion erneut ausführen.`,
      );
    }
    return eingetragen;
  }

  /**
   * Replaces the planned series event by the event of the block (like the calendar: the first Betrieb
   * Schicht and Dienstformen with Dienste keep their Dienste, the event leaves its series).
   */
  async function serieErsetzen(
    serieEventId: string,
    a: ProtokollAktion,
    plan: Extract<NonNullable<ProtokollAktion['plan']>, { art: 'event.anlegen' }>,
    akteur: string,
    patches: Rueckschreibung[],
  ): Promise<string> {
    const alt = await deps.kalender.event(serieEventId);
    if (!alt || alt.serie === null || alt.abgesagt) {
      throw new AktionFehler(
        'Das Serien-Event gibt es nicht mehr. Lege das Event stattdessen zusätzlich an.',
      );
    }
    const eingabe = {
      ...serieEventErsetzen(alt, plan.ersetzen!.vorlage, plan.ersetzen!.kategorie),
      verantwortlichSub: plan.eingabe.verantwortlichSub,
      ersetzeSerie: true,
    };
    const aenderung = await deps.kalender.eventAktualisieren(serieEventId, eingabe);
    if (!aenderung) throw new AktionFehler('Das Serien-Event gibt es nicht mehr.');
    // Remember the event at once: a failure below must not lead to a second event.
    patches.push({ bausteinId: a.bausteinId, feld: 'eventId', wert: serieEventId });
    if (deps.eventGeaendert) {
      await deps.eventGeaendert(serieEventId, aenderung, akteur).catch(() => {});
    }
    const n = await diensteEintragen(serieEventId, plan.dienste, akteur);
    return n > 0
      ? `Serien-Event ersetzt, ${n} ${n === 1 ? 'Dienst' : 'Dienste'} eingetragen.`
      : 'Serien-Event ersetzt.';
  }

  /** Runs one Aktion; returns what was done. Writes back into `patches`. */
  async function ausfuehren(
    a: ProtokollAktion,
    akteur: string,
    patches: Rueckschreibung[],
    ersetzen = false,
  ): Promise<string> {
    const plan = a.plan!;
    switch (plan.art) {
      case 'event.anlegen': {
        if (ersetzen && a.serie && plan.ersetzen) {
          return serieErsetzen(a.serie.eventId, a, plan, akteur, patches);
        }
        const id = await deps.kalender.eventAnlegen(plan.eingabe, akteur);
        patches.push({ bausteinId: a.bausteinId, feld: 'eventId', wert: id });
        const n = await diensteEintragen(id, plan.dienste, akteur);
        return n > 0
          ? `Event im Kalender angelegt, ${n} ${n === 1 ? 'Dienst' : 'Dienste'} eingetragen.`
          : 'Event im Kalender angelegt.';
      }
      case 'event.aendern': {
        const aenderung = await deps.kalender.eventAktualisieren(plan.eventId, plan.eingabe);
        if (!aenderung) throw new AktionFehler('Das Event gibt es nicht mehr.');
        if (deps.eventGeaendert) {
          await deps.eventGeaendert(plan.eventId, aenderung, akteur).catch(() => {});
        }
        const n = await diensteEintragen(plan.eventId, plan.dienste, akteur);
        return n > 0
          ? `Event im Kalender geändert, ${n} ${n === 1 ? 'Dienst' : 'Dienste'} eingetragen.`
          : 'Event im Kalender geändert.';
      }
      case 'anwaerter.einladen': {
        const konto = await deps.userAdmin.createUser(plan.email, []);
        if (!konto.sub) throw new AktionFehler('Das Konto konnte nicht angelegt werden.');
        // Remember the account at once: a failure below must not lead to a second invitation.
        patches.push({ bausteinId: a.bausteinId, feld: 'sub', wert: konto.sub });
        await deps.mitglieder.speichern(
          konto.sub,
          {
            vorname: plan.vorname,
            nachname: plan.nachname,
            anrede: null,
            kontaktkanaele: null,
            discordName: null,
            adresse: null,
            telefon: null,
            ueberMich: null,
            profilbildKey: null,
            geburtsdatum: null,
            geburtstagImKalender: null,
            wohnheim: null,
          },
          'anwaerter',
          plan.ab,
        );
        return 'Einladung gesendet, Profil als Anwärter:in angelegt.';
      }
      case 'aufnahme.status':
      case 'em.status': {
        const row = await deps.mitglieder.holen(plan.sub);
        if (!row) throw new AktionFehler('Die Person hat noch kein Profil.');
        if (istDeaktiviert(row)) throw new AktionFehler('Der Account ist deaktiviert.');
        if (!(await deps.mitglieder.statusSetzen(plan.sub, plan.status, plan.ab))) {
          throw new AktionFehler('Die Person hat noch kein Profil.');
        }
        return 'Status geändert.';
      }
      case 'todo.anlegen': {
        const t = plan.todo;
        const id = await deps.todos.anlegen({
          titel: t.titel,
          notizen: t.notizen,
          faelligAm: t.faelligAm,
          modus: t.modus,
          protokollId: t.protokollId,
          bausteinId: t.bausteinId,
          erstelltVon: akteur,
          subs: t.subs,
        });
        patches.push({ bausteinId: a.bausteinId, feld: 'todoId', wert: id });
        return `Todo für ${t.subs.length} ${t.subs.length === 1 ? 'Person' : 'Personen'} angelegt.`;
      }
      case 'todo.aendern': {
        const t = plan.todo;
        const gefunden = await deps.todos.aendern(plan.todoId, {
          titel: t.titel,
          notizen: t.notizen,
          faelligAm: t.faelligAm,
          modus: t.modus,
        });
        if (!gefunden) throw new AktionFehler('Das Todo gibt es nicht mehr.');
        await deps.todos.zustaendigeSetzen(plan.todoId, t.subs);
        return 'Todo geändert.';
      }
      case 'thema.schliessen': {
        const ergebnis = await deps.themen.schliessen(plan.themaId, akteur, plan.protokollId);
        if (ergebnis === 'nicht_gefunden') return 'Das Thema gibt es nicht mehr.';
        if (ergebnis === 'bereits_geschlossen') return AKTION_BEREITS_ERLEDIGT;
        return 'Thema abgeschlossen.';
      }
      case 'wahl.posten': {
        let ablosung = plan.ablosung;
        const fehler: string[] = [];
        let besetzt = 0;
        for (const sub of plan.subs) {
          try {
            const row = await deps.mitglieder.holen(sub);
            if (!row) throw new AktionFehler('Die Person hat noch kein Profil.');
            if (istDeaktiviert(row)) throw new AktionFehler('Der Account ist deaktiviert.');
            const id = await deps.posten.besetzungAnlegen(
              plan.postenId,
              { mitgliedSub: sub, start: plan.start, ende: null },
              ablosung,
            );
            if (id === undefined) throw new AktionFehler('Den Posten gibt es nicht mehr.');
            ablosung = [];
            besetzt++;
          } catch (err) {
            fehler.push(err instanceof AktionFehler ? err.message : fehlerText(err));
          }
        }
        if (fehler.length > 0) {
          throw new AktionFehler(
            `${besetzt} von ${plan.subs.length} Besetzungen angelegt. ${[...new Set(fehler)].join(' ')}`,
          );
        }
        return `${besetzt} ${besetzt === 1 ? 'Besetzung' : 'Besetzungen'} angelegt.`;
      }
    }
  }

  /**
   * Runs the asked Aktionen (`ids`) from the list one after the other; every Aktion is best effort
   * and a failure does not stop the others. Unknown, not executable and finished ones are skipped.
   */
  async function laufen(
    liste: readonly ProtokollAktion[],
    ids: readonly string[],
    akteur: string,
    serieErsetzenIds: readonly string[] = [],
  ): Promise<{
    ausgaenge: ProtokollAktionAusgang[];
    patches: Rueckschreibung[];
    ergebnisse: Record<string, ProtokollAktionErgebnis>;
  }> {
    const gewollt = new Set(ids);
    const ausgaenge: ProtokollAktionAusgang[] = [];
    const patches: Rueckschreibung[] = [];
    const ergebnisse: Record<string, ProtokollAktionErgebnis> = {};
    for (const a of liste) {
      if (!gewollt.has(a.id)) continue;
      gewollt.delete(a.id);
      const kopf = { id: a.id, bausteinId: a.bausteinId, art: a.art };
      if (!a.ausfuehrbar || !a.plan) {
        ausgaenge.push({
          ...kopf,
          status: 'uebersprungen',
          meldung: a.grund ?? 'Nicht ausführbar',
        });
        continue;
      }
      let status: ProtokollAktionErgebnis['status'];
      let meldung: string;
      try {
        meldung = await ausfuehren(a, akteur, patches, serieErsetzenIds.includes(a.id));
        status = 'erledigt';
      } catch (err) {
        meldung = err instanceof AktionFehler ? err.message : fehlerText(err);
        status = 'fehler';
      }
      ausgaenge.push({ ...kopf, ...{ status, meldung } });
      ergebnisse[a.id] = {
        status,
        text: meldung,
        am: new Date().toISOString(),
        von: akteur,
        aktionText: a.text,
        bausteinId: a.bausteinId,
        art: a.art,
        eventId:
          patches.find((p) => p.bausteinId === a.bausteinId && p.feld === 'eventId')?.wert ??
          a.eventId,
        subs: a.subs,
      };
    }
    for (const id of gewollt) {
      const i = id.indexOf(':');
      ausgaenge.push({
        id,
        bausteinId: id.slice(0, i),
        art: id.slice(i + 1) as ProtokollAktionAusgang['art'],
        status: 'uebersprungen',
        meldung: 'Die Aktion gibt es nicht (mehr).',
      });
    }
    return { ausgaenge, patches, ergebnisse };
  }

  return { kontextLesen, laufen, aktionenVon: protokollAktionen };
}

export type ProtokollAktionenLaufer = ReturnType<typeof createProtokollAktionen>;
