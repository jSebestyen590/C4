import { Badge } from '@mantine/core';
import { FEEDBACK_ART_LABELS, type FeedbackArt, type FeedbackStatus } from '@c4/shared';

const ART_FARBE: Record<FeedbackArt, string> = {
  problem: 'red',
  idee: 'blue',
  sonstiges: 'gray',
};

export function FeedbackArtBadge({ art }: Readonly<{ art: FeedbackArt }>) {
  return (
    <Badge color={ART_FARBE[art]} variant="light">
      {FEEDBACK_ART_LABELS[art]}
    </Badge>
  );
}

export function FeedbackStatusBadge({ status }: Readonly<{ status: FeedbackStatus }>) {
  return (
    <Badge color={status === 'offen' ? 'yellow' : 'green'} variant="light">
      {status === 'offen' ? 'Offen' : 'Abgeschlossen'}
    </Badge>
  );
}
