import { Alert, Group, Image, Stack, Text } from '@mantine/core';
import { formatEuro, marktVon, type AbrufStandDto, type AngebotDto } from '@c4/shared';
import { formatDatumZeit } from './datum';
import {
  AKTIVE_MAERKTE,
  grundpreisText,
  gueltigBisText,
  standText,
  standVeraltet,
} from './angeboteDaten';

/** Price block of an offer: price (big with `gross`), crossed-out old price, Grundpreis and validity. */
export function AngebotPreis({
  angebot,
  gross = false,
}: Readonly<{ angebot: AngebotDto; gross?: boolean }>) {
  const grund = grundpreisText(angebot);
  const bis = gueltigBisText(angebot);
  return (
    <Stack gap={0}>
      <Group gap="xs" align="baseline" wrap="wrap">
        <Text fw={700} fz={gross ? 'xl' : 'md'} lh={1.3}>
          {formatEuro(angebot.preisCent)}
        </Text>
        {angebot.stattPreisCent !== null && (
          <Text size="sm" c="dimmed" td="line-through">
            {formatEuro(angebot.stattPreisCent)}
          </Text>
        )}
      </Group>
      {(grund || bis) && (
        <Text size="sm" c="dimmed">
          {[grund, bis].filter(Boolean).join(' · ')}
        </Text>
      )}
    </Stack>
  );
}

/** Small product picture (or an empty box of the same size, so rows stay aligned). */
export function AngebotBild({ url }: Readonly<{ url: string | null }>) {
  return url ? (
    <Image
      src={url}
      w={48}
      h={48}
      fit="contain"
      radius="sm"
      loading="lazy"
      alt=""
      style={{ flex: '0 0 auto' }}
    />
  ) : (
    <div style={{ width: 48, height: 48, flex: '0 0 auto' }} />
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
