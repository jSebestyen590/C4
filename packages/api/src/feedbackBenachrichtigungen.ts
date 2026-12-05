import type { FeedbackStatus } from '@c4/shared';
import { bestEffort, type Benachrichtigungen } from './benachrichtigungen';

// Push messages of Feedback (see docs/feedback.md and docs/benachrichtigungen.md). Sent right
// in the request, best effort: a failing push never fails the action.

const KOMMENTAR_KURZ = 120;

const kurz = (text: string): string =>
  text.length > KOMMENTAR_KURZ ? `${text.slice(0, KOMMENTAR_KURZ).trimEnd()}…` : text;

/** Distinct subs without the acting person. */
const ohne = (subs: readonly string[], akteur: string): string[] => [
  ...new Set(subs.filter((s) => s !== akteur)),
];

type Sender = Pick<Benachrichtigungen, 'senden'>;

/** New Feedback: to all who may manage Feedback, except the author. */
export async function meldeNeuesFeedback(
  sender: Sender,
  f: { id: string; titel: string },
  akteur: { sub: string; name: string },
  verwalter: readonly string[],
): Promise<void> {
  await bestEffort(() =>
    sender.senden({
      subs: ohne(verwalter, akteur.sub),
      art: 'feedback.neu',
      titel: `Neues Feedback: ${f.titel}`,
      text: `${akteur.name} hat Feedback abgegeben.`,
      url: `/app/feedback/${f.id}`,
    }),
  );
}

/** New comment: to all who may manage Feedback and to the author, except the commenting person. */
export async function meldeKommentar(
  sender: Sender,
  f: { id: string; titel: string; erstelltVon: string },
  akteur: { sub: string; name: string },
  verwalter: readonly string[],
  text: string,
): Promise<void> {
  await bestEffort(() =>
    sender.senden({
      subs: ohne([...verwalter, f.erstelltVon], akteur.sub),
      art: 'feedback.kommentar',
      titel: `Kommentar zu „${f.titel}“`,
      text: `${akteur.name}: ${kurz(text)}`,
      url: `/app/feedback/${f.id}`,
    }),
  );
}

/** Closed or reopened by somebody else: to the author. */
export async function meldeStatus(
  sender: Sender,
  f: { id: string; titel: string; erstelltVon: string },
  akteur: { sub: string; name: string },
  status: FeedbackStatus,
  kommentar: string | null,
): Promise<void> {
  const aktion = status === 'abgeschlossen' ? 'abgeschlossen' : 'wieder geöffnet';
  await bestEffort(() =>
    sender.senden({
      subs: ohne([f.erstelltVon], akteur.sub),
      art: 'feedback.status',
      titel: status === 'abgeschlossen' ? 'Feedback abgeschlossen' : 'Feedback wieder geöffnet',
      text: `${akteur.name} hat „${f.titel}“ ${aktion}${kommentar ? `: ${kurz(kommentar)}` : '.'}`,
      url: `/app/feedback/${f.id}`,
    }),
  );
}
