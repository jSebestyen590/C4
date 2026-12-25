import { Anchor, Badge, Stack, Text } from '@mantine/core';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import {
  besetzungsText,
  offeneBewertung,
  schichtBezeichnung,
  schichtDetails,
  type SchichtBewertung,
  type DienstformDto,
  type DienstPerson,
  type EventBewertung,
  type EventDto,
  type EventKategorieDto,
  type SchichtDto,
} from '@c4/shared';
import { useAuth } from './auth';
import { AMPEL_LABELS, labelFuer, MITGLIED_STATUS_LABELS, SCHICHT_ART_LABELS } from './i18n';
import { mitgliedLink, mitgliedName } from './mitglied';
import { StatusName } from './StatusAnzeige';

export const AMPEL_FARBE: Record<EventBewertung, string> = {
  rot: 'red',
  gelb: 'yellow',
  gruen: 'green',
  abgesagt: 'gray',
};

/** Badge style whose label may wrap instead of being cut off. */
const BADGE_UMBRUCH = { height: 'auto', minHeight: 20, maxWidth: '100%' } as const;
const BADGE_LABEL = { label: { whiteSpace: 'normal' } } as const;

export function AmpelBadge({
  bewertung,
  size,
}: Readonly<{ bewertung: EventBewertung; size?: 'sm' | 'md' }>) {
  return (
    <Badge
      color={AMPEL_FARBE[bewertung]}
      variant="light"
      size={size}
      style={BADGE_UMBRUCH}
      styles={BADGE_LABEL}
    >
      {AMPEL_LABELS[bewertung]}
    </Badge>
  );
}

/** "Du nimmst teil" for a participation event the caller takes part in; nothing otherwise. */
export function TeilnahmeBadge({
  event,
}: Readonly<{ event: Pick<EventDto, 'art' | 'ichNehmeTeil'> }>) {
  if (event.art !== 'teilnahme' || !event.ichNehmeTeil) return null;
  return (
    <Badge
      color="green"
      variant="light"
      size="sm"
      tt="none"
      style={BADGE_UMBRUCH}
      styles={BADGE_LABEL}
    >
      Du nimmst teil
    </Badge>
  );
}

/** Number of members taking part in a participation event. */
export const teilnehmerAnzahl = (e: Pick<EventDto, 'teilnahmen'>): number =>
  e.teilnahmen.filter((t) => t.zustand === 'teilnahme').length;

/**
 * Status badge of an event: the Ampel of its open Schichten for events with Dienste (none once it is
 * over), "x nehmen teil" for events with participation (they have no Ampel); cancelled events are gray.
 */
export function EventStatusBadge({
  event,
  size,
}: Readonly<{
  event: Pick<EventDto, 'art' | 'abgesagt' | 'teilnahmen' | 'ende' | 'schichten'>;
  size?: 'sm' | 'md';
}>) {
  if (event.art === 'teilnahme' && !event.abgesagt) {
    const n = teilnehmerAnzahl(event);
    return (
      <Badge
        color="gray"
        variant="light"
        size={size}
        tt="none"
        style={BADGE_UMBRUCH}
        styles={BADGE_LABEL}
      >
        {n === 1 ? '1 nimmt teil' : `${n} nehmen teil`}
      </Badge>
    );
  }
  const bewertung = offeneBewertung(event);
  return bewertung ? <AmpelBadge bewertung={bewertung} size={size} /> : null;
}

/** Neutral bar color of events without an Ampel (participation or over) in the month grid. */
export const TEILNAHME_BALKEN = 'var(--mantine-color-gray-4)';

/** Mantine CSS color of the Ampel bar of one event: the Ampel of its open part, or neutral. */
export const balkenFarbe = (
  e: Pick<EventDto, 'art' | 'abgesagt' | 'ende' | 'schichten'>,
): string => {
  const bewertung = offeneBewertung(e);
  return bewertung ? `var(--mantine-color-${AMPEL_FARBE[bewertung]}-filled)` : TEILNAHME_BALKEN;
};

/** Mantine color name of a Kategorie; events without one are gray. */
export const kategorieFarbe = (k: Pick<EventKategorieDto, 'farbe'> | null): string =>
  k?.farbe ?? 'gray';

/** Name of the Dienst in a Schicht: its Dienstform (Betrieb) or the Art (Aufbau/Putzen). */
export const dienstName = (
  schicht: Pick<SchichtDto, 'art'>,
  dienstformId: string | null,
  dienstformen: Map<string, DienstformDto>,
): string =>
  dienstformId === null
    ? SCHICHT_ART_LABELS[schicht.art]
    : (dienstformen.get(dienstformId)?.name ?? 'Dienst');

/** Display name of a person in a Dienst: username (or name) of a member, name of an Externe. */
export const personAnzeigename = (p: DienstPerson): string =>
  p.art === 'mitglied' ? mitgliedName(p) : p.name;

/**
 * A person in a Dienst. Members are bold in their status color and link to their page; Externe are
 * italic and show where they come from.
 */
export function PersonName({
  person,
  mitQuelle = true,
  verlinken = true,
}: Readonly<{ person: DienstPerson; mitQuelle?: boolean; verlinken?: boolean }>) {
  const { can } = useAuth();
  if (person.art === 'extern') {
    return (
      <Text component="span" fs="italic" style={{ overflowWrap: 'anywhere' }}>
        {person.name}
        {mitQuelle && person.quelle && (
          <Text component="span" c="dimmed">
            {' '}
            ({person.quelle})
          </Text>
        )}
      </Text>
    );
  }
  const name = <StatusName status={person.status}>{personAnzeigename(person)}</StatusName>;
  if (!verlinken || !can('mitglieder:lesen')) return name;
  return (
    <Anchor component={Link} to={mitgliedLink(person)} underline="hover">
      {name}
    </Anchor>
  );
}

/** "Anwärter:in braucht Begleitung" in the form matching the Anwärter:in in the Schicht. */
function begleitungText(schicht: SchichtDto): string {
  const anwaerter = schicht.dienste.flatMap((d) =>
    d.person.art === 'mitglied' && d.person.status === 'anwaerter' ? [d.person] : [],
  );
  const anrede = anwaerter.length === 1 ? anwaerter[0]!.anrede : 'neutral';
  return `${labelFuer(MITGLIED_STATUS_LABELS, 'anwaerter', anrede)} braucht Begleitung (Mitglied oder EM)`;
}

const FARBE_BESETZUNG: Record<SchichtBewertung, string> = {
  rot: 'red',
  gelb: 'var(--mantine-color-yellow-light-color)',
  gruen: 'green',
};

const schichtVorbei = (s: Pick<SchichtDto, 'ende'>): boolean =>
  new Date(s.ende).getTime() <= Date.now();

/** One sentence on the staffing of a Schicht, e.g. "Es fehlen noch 2 Personen (Bar)"; nothing once it is over. */
export function FehltInfo({
  schicht,
  dienstformen,
}: Readonly<{ schicht: SchichtDto; dienstformen: Map<string, DienstformDto> }>) {
  if (schichtVorbei(schicht)) return null;
  const { bewertung, text } = besetzungsText(
    [schichtDetails(schicht)],
    (id) => dienstformen.get(id)?.name ?? 'Dienst',
    begleitungText(schicht),
  );
  return (
    <Text size="sm" c={FARBE_BESETZUNG[bewertung]}>
      {text}
    </Text>
  );
}

/**
 * Compact Dienste overview of an event for the day overview: one line per Schicht with the entered
 * people (not linked, the card itself is the tap target) and a summary of what is still missing in the
 * open Schichten (none once everything is over).
 */
export function DiensteKurz({
  event,
  dienstformen,
}: Readonly<{ event: EventDto; dienstformen: Map<string, DienstformDto> }>) {
  if (event.abgesagt || event.art === 'teilnahme' || event.schichten.length === 0) return null;
  const offen = event.schichten.filter((s) => !schichtVorbei(s));
  const zusammenfassung =
    offen.length > 0
      ? besetzungsText(
          offen.map((s) => schichtDetails(s)),
          undefined, // names only fit a single Schicht (Aufbau/Putzen have none)
          begleitungText(offen.find((s) => schichtDetails(s).begleitungFehlt) ?? offen[0]!),
        )
      : null;
  return (
    <Stack gap={2} w="100%">
      {event.schichten.map((s) => (
        <Text key={s.id} size="sm" style={{ overflowWrap: 'anywhere' }}>
          <Text component="span" c="dimmed">
            {schichtBezeichnung(s, event.beginn)}:{' '}
          </Text>
          {s.dienste.length === 0 && (
            <Text component="span" c="dimmed">
              niemand
            </Text>
          )}
          {s.dienste.map((d, i) => (
            <Fragment key={d.id}>
              {i > 0 && ', '}
              <PersonName person={d.person} mitQuelle verlinken={false} />
              {d.dienstformId !== null && s.art === 'betrieb' && (
                <Text component="span" c="dimmed">
                  {' '}
                  ({dienstformen.get(d.dienstformId)?.name ?? 'Dienst'})
                </Text>
              )}
            </Fragment>
          ))}
        </Text>
      ))}
      {zusammenfassung && (
        <Text size="sm" fw={600} c={FARBE_BESETZUNG[zusammenfassung.bewertung]}>
          {zusammenfassung.text}
        </Text>
      )}
    </Stack>
  );
}
