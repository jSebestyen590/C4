import type {
  ERechnungPruefung,
  PosteingangAnsicht,
  PosteingangDoppelteNummerDto,
  PosteingangEintragDto,
  PosteingangEntscheidung,
  PosteingangStatus,
} from '@c4/shared';

/** Quick reasons for discarding a mail entry; a tap fills the free text field. */
export const VERWERF_SCHNELLWAHL = [
  'Privateinkauf',
  'Doppelt',
  'Keine Rechnung',
  'Geschäftsbrief (kein Beleg)',
] as const;

export const GRUND_MAX = 500;

/** The reason is required and at most 500 characters (like the API). */
export const grundGueltig = (grund: string): boolean => {
  const g = grund.trim();
  return g.length > 0 && g.length <= GRUND_MAX;
};

export const ENTSCHEIDUNG_LABELS: Record<PosteingangEntscheidung, string> = {
  uebernommen: 'Übernommen',
  verworfen: 'Verworfen',
  wieder_geoeffnet: 'Wieder geöffnet',
  gebucht: 'Gebucht',
};

/** Badge text and color of the status of an entry. */
export const STATUS_BADGE: Record<PosteingangStatus, { label: string; color: string }> = {
  eingegangen: { label: 'Offen', color: 'orange' },
  entwurf: { label: 'Übernommen', color: 'blue' },
  eingereicht: { label: 'Eingereicht', color: 'blue' },
  gebucht: { label: 'Gebucht', color: 'green' },
  verworfen: { label: 'Verworfen', color: 'gray' },
};

export const ANSICHT_LABELS: Record<PosteingangAnsicht, string> = {
  offen: 'Offen',
  uebernommen: 'Übernommen',
  gebucht: 'Gebucht',
  verworfen: 'Verworfen',
};

export const ANSICHT_LEERTEXT: Record<PosteingangAnsicht, string> = {
  offen: 'Keine offenen Eingänge. Neue Rechnungs-Mails erscheinen hier, sobald sie abgerufen sind.',
  uebernommen: 'Keine übernommenen Eingänge, die noch nicht gebucht sind.',
  gebucht: 'Noch keine gebuchten Eingänge.',
  verworfen: 'Keine verworfenen Eingänge.',
};

/** Booked entries have no Posteingang detail page any more: link to the Beleg instead. */
export const eintragZiel = (
  e: Pick<PosteingangEintragDto, 'id' | 'status' | 'beleg'>,
  belegPfad: (id: string) => string,
): string => (e.status === 'gebucht' && e.beleg ? belegPfad(e.beleg.id) : posteingangPfad(e.id));

/** Text of the warning about an invoice number that is known already. */
export const doppelteNummerText = (d: PosteingangDoppelteNummerDto): string =>
  d.art === 'beleg'
    ? `Diese Rechnungsnummer gibt es schon als Beleg ${d.nummer}.`
    : 'Diese Rechnungsnummer gibt es schon als anderer Eingang.';

/** "Anhang 2 von 3" for a mail with several entries, else null. */
export const anhangText = (
  e: Pick<PosteingangEintragDto, 'anhangNr' | 'anhaengeGesamt'>,
): string | null =>
  e.anhangNr !== null && e.anhaengeGesamt !== null && e.anhaengeGesamt > 1
    ? `Anhang ${e.anhangNr} von ${e.anhaengeGesamt}`
    : null;

export const POSTEINGANG_LISTE_PFAD = '/finanzen/belege?reiter=posteingang';
export const posteingangPfad = (id: string) => `/finanzen/posteingang/${encodeURIComponent(id)}`;

/** Only an entry with a file that has not been decided yet can be taken over. */
export const kannUebernehmen = (e: Pick<PosteingangEintragDto, 'status' | 'hatDatei'>): boolean =>
  e.hatDatei && e.status === 'eingegangen';

/** Discarded entries can be reopened; taken-over ones and open ones can be discarded. */
export const kannVerwerfen = (e: Pick<PosteingangEintragDto, 'status'>): boolean =>
  e.status === 'eingegangen' || e.status === 'entwurf';

export const kannWiederOeffnen = (e: Pick<PosteingangEintragDto, 'status'>): boolean =>
  e.status === 'verworfen';

/**
 * What the detail page warns about before an entry is taken over. The list shows no detail page first, so it asks
 * for confirmation when this is not empty.
 */
export function uebernehmenHinweise(
  e: Pick<PosteingangEintragDto, 'doppelteNummer' | 'pruefstufe'>,
): string[] {
  const hinweise: string[] = [];
  if (e.doppelteNummer) hinweise.push(doppelteNummerText(e.doppelteNummer));
  if (e.pruefstufe === 'formatfehler') hinweise.push('Die E-Rechnung hat Formatfehler.');
  if (e.pruefstufe === 'warnung') hinweise.push('Die Prüfung der E-Rechnung hat Hinweise.');
  return hinweise;
}

/** Badge text and color for the result of the e-invoice check. */
export function pruefstufeAnzeige(stufe: ERechnungPruefung['stufe']): {
  label: string;
  color: string;
} {
  if (stufe === 'ok') return { label: 'E-Rechnung geprüft', color: 'green' };
  if (stufe === 'warnung') return { label: 'Hinweise', color: 'yellow' };
  return { label: 'Formatfehler', color: 'red' };
}

/** `1,2 MB`, `340 KB`, `12 B`. */
export function groesseText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const zahl = (n: number) => n.toFixed(1).replace('.', ',').replace(',0', '');
  if (bytes < 1024 * 1024) return `${zahl(bytes / 1024)} KB`;
  return `${zahl(bytes / (1024 * 1024))} MB`;
}

/** Result text of a manual fetch. */
export function abrufText(neu: number, doppelt: number): string {
  const teile = [neu === 1 ? '1 neuer Eingang' : `${neu} neue Eingänge`];
  if (doppelt > 0)
    teile.push(doppelt === 1 ? '1 Dublette übersprungen' : `${doppelt} Dubletten übersprungen`);
  return teile.join(', ');
}
