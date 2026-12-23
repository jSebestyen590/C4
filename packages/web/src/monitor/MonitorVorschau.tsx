import { Box, Modal } from '@mantine/core';
import { useVollbildModal } from '../modalProps';
import { useElementSize } from '@mantine/hooks';
import type { Seitenverhaeltnis, MonitorAnzeigeEintragDto, MonitorPlaylistDto } from '@c4/shared';
import { MonitorAbspieler } from './MonitorAbspieler';
import { MonitorFolie, type UrlAufloesen } from './MonitorFolie';

type Inhalt =
  | { playlist: Pick<MonitorPlaylistDto, 'plan' | 'eintraege'>; eintrag?: never }
  | { eintrag: MonitorAnzeigeEintragDto; playlist?: never };

/**
 * Preview frame with the monitor's aspect ratio. Fills the available width (mobile first), measures
 * its pixel size and plays either a plan (`playlist`) or shows one resource (`eintrag`).
 * `maxHoehe` (CSS length, e.g. `70dvh`) caps the height, e.g. for portrait monitors.
 */
export function MonitorVorschau({
  seitenverhaeltnis,
  maxHoehe,
  aufloesen,
  ...inhalt
}: Readonly<
  {
    seitenverhaeltnis: Seitenverhaeltnis;
    maxHoehe?: string;
    aufloesen?: UrlAufloesen;
  } & Inhalt
>) {
  const { breite, hoehe } = seitenverhaeltnis;
  const { ref, width, height } = useElementSize();
  const verhaeltnis = breite / hoehe;
  return (
    <Box
      ref={ref}
      style={{
        aspectRatio: `${breite} / ${hoehe}`,
        width: '100%',
        maxWidth: maxHoehe ? `calc((${maxHoehe}) * ${verhaeltnis})` : undefined,
        marginInline: 'auto',
        background: '#000',
        borderRadius: 'var(--mantine-radius-sm)',
        overflow: 'hidden',
      }}
    >
      {width > 0 && height > 0 && inhalt.playlist && (
        <MonitorAbspieler
          playlist={inhalt.playlist}
          breite={Math.round(width)}
          hoehe={Math.round(height)}
          aufloesen={aufloesen}
        />
      )}
      {width > 0 && height > 0 && inhalt.eintrag && (
        <MonitorFolie
          eintrag={inhalt.eintrag}
          breite={Math.round(width)}
          hoehe={Math.round(height)}
          aufloesen={aufloesen}
        />
      )}
    </Box>
  );
}

/** Full-screen modal that plays a plan in the frame of a monitor. */
export function MonitorVorschauModal({
  opened,
  onClose,
  seitenverhaeltnis,
  playlist,
  aufloesen,
}: Readonly<{
  opened: boolean;
  onClose: () => void;
  seitenverhaeltnis: Seitenverhaeltnis;
  playlist: Pick<MonitorPlaylistDto, 'plan' | 'eintraege'>;
  aufloesen?: UrlAufloesen;
}>) {
  const vollbildModal = useVollbildModal(true, opened);
  return (
    <Modal opened={opened} onClose={onClose} title="Vorschau" {...vollbildModal}>
      <MonitorVorschau
        seitenverhaeltnis={seitenverhaeltnis}
        playlist={playlist}
        aufloesen={aufloesen}
        maxHoehe="calc(100dvh - 120px)"
      />
    </Modal>
  );
}
