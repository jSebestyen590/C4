import { Alert, Anchor, Badge, Group, Stack, Text } from '@mantine/core';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  formatEuro,
  marktVon,
  wirksamerPreis,
  type AbrufStandDto,
  type AngebotDto,
  type AngebotGebindePreis,
  type StandardGebinde,
} from '@c4/shared';
import { formatDatumZeit } from './datum';
import {
  AKTIVE_MAERKTE,
  gebindeRechnungText,
  gebindePreisText,
  grundpreisText,
  beginntSpaeterText,
  gueltigText,
  standText,
  standVeraltet,
} from './angeboteDaten';

/** Hint that the price is the one "with app" (the Verein has the markets' apps). */
export function AppBadge({ kurz = false }: Readonly<{ kurz?: boolean }>) {
  return (
    <Badge variant="light" color="green">
      {kurz ? 'App' : 'mit App'}
    </Badge>
  );
}

/**
 * Price block of an offer: price (big with `gross`), crossed-out old price, Grundpreis and validity. With a
 * `gebindePreis` the price per standard Gebinde is the big one ("11,28 € je Kasten"), below it where it comes
 * from and the offer's own price.
 */
export function AngebotPreis({
  angebot,
  gross = false,
  gebindePreis = null,
  standardGebinde = null,
}: Readonly<{
  angebot: AngebotDto;
  gross?: boolean;
  gebindePreis?: AngebotGebindePreis | null;
  standardGebinde?: StandardGebinde | null;
}>) {
  const mitGebinde = gebindePreis !== null && standardGebinde !== null;
  const grund = mitGebinde && gebindePreis.quelle === 'grundpreis' ? null : grundpreisText(angebot);
  const zeitraum = gueltigText(angebot);
  const spaeter = beginntSpaeterText(angebot);
  const rechnung = mitGebinde ? gebindeRechnungText(angebot, gebindePreis, standardGebinde) : null;
  const ohneApp =
    angebot.appPreisCent !== null ? `ohne App ${formatEuro(angebot.preisCent)}` : null;
  const statt =
    angebot.stattPreisCent !== null ? ` statt ${formatEuro(angebot.stattPreisCent)}` : '';
  // Scaled from the single price: the calculation shows it, only the old price is added.
  const eigener = !mitGebinde
    ? null
    : gebindePreis.quelle === 'hochgerechnet'
      ? statt && `einzeln${statt}`
      : gebindePreis.quelle === 'grundpreis'
        ? `Angebot: ${formatEuro(wirksamerPreis(angebot))}${statt}`
        : null;
  return (
    <Stack gap={0}>
      <Group gap="xs" align="baseline" wrap="wrap">
        <Text fw={700} fz={gross ? 'xl' : 'md'} lh={1.3}>
          {mitGebinde
            ? gebindePreisText(gebindePreis, standardGebinde)
            : formatEuro(wirksamerPreis(angebot))}
        </Text>
        {angebot.appPreisCent !== null && <AppBadge />}
        {angebot.stattPreisCent !== null && !eigener && (
          <Text size="sm" c="dimmed" td="line-through">
            {formatEuro(angebot.stattPreisCent)}
          </Text>
        )}
        {spaeter && (
          <Badge variant="light" color="gray">
            {spaeter}
          </Badge>
        )}
      </Group>
      {(rechnung || eigener || ohneApp || grund || zeitraum) && (
        <Text size="sm" c="dimmed">
          {[rechnung, eigener, ohneApp, grund, zeitraum].filter(Boolean).join(' · ')}
        </Text>
      )}
    </Stack>
  );
}

/** Title with brand and quantity below. */
export function AngebotTitel({ angebot }: Readonly<{ angebot: AngebotDto }>) {
  const zusatz = [angebot.marke, angebot.mengeText].filter(Boolean).join(' · ');
  return (
    <div style={{ minWidth: 0 }}>
      <Text fw={500} style={{ overflowWrap: 'anywhere' }}>
        {angebot.titel}
      </Text>
      {zusatz && (
        <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {zusatz}
        </Text>
      )}
    </div>
  );
}

/** "Selgros · Stand 16.12., 06:02" per market; a yellow hint when a market's data is outdated. */
export function AbrufStand({ stand }: Readonly<{ stand: AbrufStandDto[] }>) {
  const aktive = AKTIVE_MAERKTE.map((m) => stand.find((s) => s.markt === m.id)).filter(
    (s): s is AbrufStandDto => s !== undefined,
  );
  const veraltet = aktive.filter((s) => standVeraltet(s));
  return (
    <Stack gap="xs">
      <Stack gap={0}>
        {aktive.map((s) => (
          <Text key={s.markt} size="sm" c="dimmed">
            {standText(s)}
          </Text>
        ))}
      </Stack>
      {veraltet.length > 0 && (
        <Alert color="yellow" title="Angebote nicht ganz aktuell">
          {veraltet.map((s) => (
            <Text key={s.markt} size="sm">
              {marktVon(s.markt).label}:{' '}
              {s.letzter?.status === 'fehler' ? 'Der letzte Abruf ist fehlgeschlagen. ' : ''}
              {s.letzterErfolgAm
                ? `Letzter erfolgreicher Abruf am ${formatDatumZeit(s.letzterErfolgAm)}.`
                : 'Es gab noch keinen erfolgreichen Abruf.'}
            </Text>
          ))}
        </Alert>
      )}
    </Stack>
  );
}

/**
 * Link of a Ware's Angebote detail page (Fest zuordnen, Ausschließen) for whoever may manage them, else undefined.
 * Cards and rows of the comparison open it on click (`useKlickZu`), the name is the keyboard-reachable link.
 */
export const wareDetailLink = (wareId: string, darfVerwalten: boolean) =>
  darfVerwalten ? `/angebote/merkliste/${wareId}` : undefined;

/** Props that make a card or table row open `to` on click (nothing without `to`). */
export function useKlickZu() {
  const navigate = useNavigate();
  return (to: string | undefined) =>
    to ? { style: { cursor: 'pointer' }, onClick: () => void navigate(to) } : {};
}

/** Ware name, with `to` as a link that does not also trigger the surrounding card's click. */
export function WareName({ name, to }: Readonly<{ name: ReactNode; to: string | undefined }>) {
  if (!to) return <>{name}</>;
  return (
    <Anchor
      component={Link}
      to={to}
      c="inherit"
      fw={600}
      // own line in the card: a block of at least 42px so it is a proper touch target
      style={{ overflowWrap: 'anywhere', display: 'flex', alignItems: 'center', minHeight: 42 }}
      onClick={(e) => e.stopPropagation()}
    >
      {name}
    </Anchor>
  );
}
