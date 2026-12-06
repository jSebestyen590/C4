import { useEffect, useRef, useState } from 'react';
import type { MonitorPlaylistDto, MonitorAnzeigeEintragDto } from '@c4/shared';
import { dauerMs, naechstePosition, rundeBilden } from './abspielLogik';
import { MonitorFolie, type UrlAufloesen } from './MonitorFolie';

const UEBERBLENDUNG_MS = 800;
const KEYFRAMES = '@keyframes c4-monitor-ein{from{opacity:0}to{opacity:1}}';

interface Schicht {
  key: number;
  eintrag: MonitorAnzeigeEintragDto;
}

/** Preloads the images of an entry so the next switch does not show a half-loaded picture. */
const vorladen = (eintrag: MonitorAnzeigeEintragDto, aufloesen: UrlAufloesen) => {
  for (const url of [eintrag.bildUrl, eintrag.qr?.logoUrl]) {
    if (url) new Image().src = aufloesen(url);
  }
};

/**
 * Plays a playlist in a frame of `breite` x `hoehe` pixels: entry after entry (`dauerS`), with a
 * soft cross-fade. Mode `zufall` shuffles anew every round. A new `playlist` takes effect when the
 * next round starts. `onLetztesElement` fires when the last entry of a round appears, so the
 * caller can reload the playlist in time for the next round.
 */
export function MonitorAbspieler({
  playlist,
  breite,
  hoehe,
  aufloesen = (url) => url,
  onLetztesElement,
}: Readonly<{
  playlist: Pick<MonitorPlaylistDto, 'plan' | 'eintraege'>;
  breite: number;
  hoehe: number;
  aufloesen?: UrlAufloesen;
  onLetztesElement?: () => void;
}>) {
  const [schichten, setSchichten] = useState<Schicht[]>([]);
  // Latest props for the timer chain, which must not restart on every render.
  const neu = useRef({ playlist, aufloesen, onLetztesElement });
  useEffect(() => {
    neu.current = { playlist, aufloesen, onLetztesElement };
  });
  const leer = playlist.eintraege.length === 0;

  useEffect(() => {
    if (leer) return;
    let timer: ReturnType<typeof setTimeout>;
    let runde: MonitorAnzeigeEintragDto[] = [];
    let position = -1;
    let letzteId: string | null = null;
    let key = 0;

    const schritt = () => {
      const { playlist: pl, aufloesen: aufl, onLetztesElement: letztes } = neu.current;
      if (pl.eintraege.length === 0) return;
      const weiter = naechstePosition(position, runde.length);
      if (position < 0 || weiter.neueRunde) {
        runde = rundeBilden(pl.eintraege, pl.plan?.modus ?? 'reihenfolge', letzteId);
        position = 0;
      } else {
        position = weiter.position;
      }
      const eintrag = runde[position]!;
      letzteId = eintrag.id;
      setSchichten((alt) => {
        const aktuell = alt[alt.length - 1];
        // A single entry stays as it is instead of fading into itself.
        if (aktuell?.eintrag.id === eintrag.id) return alt;
        return [...alt.slice(-1), { key: ++key, eintrag }];
      });
      const naechster = runde[position + 1];
      if (naechster) vorladen(naechster, aufl);
      if (position === runde.length - 1) letztes?.();
      timer = setTimeout(schritt, dauerMs(eintrag));
    };
    schritt();
    return () => {
      clearTimeout(timer);
      setSchichten([]);
    };
  }, [leer]);

  // Drop the faded-out layer once the new one is fully visible.
  const zwei = schichten.length > 1;
  const neuesteKey = schichten[schichten.length - 1]?.key;
  useEffect(() => {
    if (!zwei) return;
    const t = setTimeout(
      () => setSchichten((alt) => alt.filter((s) => s.key === neuesteKey)),
      UEBERBLENDUNG_MS + 100,
    );
    return () => clearTimeout(t);
  }, [zwei, neuesteKey]);

  return (
    <div
      style={{
        position: 'relative',
        width: breite,
        height: hoehe,
        background: '#000',
        overflow: 'hidden',
      }}
    >
      <style>{KEYFRAMES}</style>
      {schichten.map((s, i) => (
        <div
          key={s.key}
          style={{
            position: 'absolute',
            inset: 0,
            animation: i > 0 ? `c4-monitor-ein ${UEBERBLENDUNG_MS}ms ease-in-out both` : undefined,
          }}
        >
          <MonitorFolie eintrag={s.eintrag} breite={breite} hoehe={hoehe} aufloesen={aufloesen} />
        </div>
      ))}
    </div>
  );
}
