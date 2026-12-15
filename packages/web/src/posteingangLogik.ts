import type { PosteingangEintragDto, PosteingangEntscheidung, ERechnungPruefung } from '@c4/shared';

/** Quick reasons for discarding a mail entry; a tap fills the free text field. */
export const VERWERF_SCHNELLWAHL = ['Privateinkauf', 'Doppelt', 'Keine Rechnung'] as const;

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
};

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

/** Badge text and color for the result of the e-invoice check. */
export function pruefstufeAnzeige(stufe: ERechnungPruefung['stufe']): {
  label: string;
  color: string;
} {
  if (stufe === 'ok') return { label: 'Geprüft', color: 'green' };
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
