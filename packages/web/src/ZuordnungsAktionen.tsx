import { ActionIcon, Tooltip } from '@mantine/core';
import { IconBookmark, IconBookmarkFilled, IconPackage } from '@tabler/icons-react';
import type { PostenZeile } from './belegFormular';

/** Whether the item can remember a mapping (comes from an e-invoice position, is no Leergut). */
export const hatZuordnung = (p: Pick<PostenZeile, 'art' | 'eRechnungPosition'>): boolean =>
  p.eRechnungPosition !== null && p.art !== 'leergut';

/**
 * The mapping actions of an item of an e-invoice: switch "Zuordnung merken" (saved with the Rechnungssteller
 * when booking) and, on Kategorie items, "Ware zuordnen". Renders nothing for other items.
 */
export function ZuordnungsAktionen({
  p,
  groesse = 36,
  onMerken,
  onWareZuordnen,
}: Readonly<{
  p: Pick<PostenZeile, 'art' | 'eRechnungPosition' | 'zuordnungMerken'>;
  /** Touch target in px (36 in the Finanzer:in tables, 42 on the phone). */
  groesse?: number;
  onMerken?: () => void;
  onWareZuordnen?: () => void;
}>) {
  if (!hatZuordnung(p)) return null;
  return (
    <>
      {onWareZuordnen && p.art === 'kategorie' && (
        <Tooltip label="Ware zuordnen">
          <ActionIcon
            variant="subtle"
            size={groesse}
            aria-label="Ware zuordnen"
            onClick={onWareZuordnen}
          >
            <IconPackage size={18} />
          </ActionIcon>
        </Tooltip>
      )}
      {onMerken && (
        <Tooltip
          label={
            p.zuordnungMerken
              ? 'Zuordnung wird beim Buchen gemerkt (antippen zum Abschalten)'
              : 'Zuordnung merken'
          }
        >
          <ActionIcon
            variant={p.zuordnungMerken ? 'light' : 'subtle'}
            size={groesse}
            aria-label="Zuordnung merken"
            aria-pressed={p.zuordnungMerken}
            onClick={onMerken}
          >
            {p.zuordnungMerken ? <IconBookmarkFilled size={18} /> : <IconBookmark size={18} />}
          </ActionIcon>
        </Tooltip>
      )}
    </>
  );
}
