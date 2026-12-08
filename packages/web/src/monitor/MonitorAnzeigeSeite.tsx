import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import type { MonitorAnzeigeDto } from '@c4/shared';
import { MonitorAbspieler } from './MonitorAbspieler';
import { BildSpeicher } from './bildSpeicher';

const NEU_LADEN_MS = 5 * 60_000;
const WIEDERHOLEN_MS = 60_000;
/** Minimum gap between two loads, so a round of one short entry does not hammer the API. */
const MIN_ABSTAND_MS = 15_000;

type Zustand = 'laden' | 'ok' | 'ungueltig';

/** Current viewport size in pixels (the real monitor), updated on resize. */
const useViewport = () => {
  const [groesse, setGroesse] = useState({ breite: window.innerWidth, hoehe: window.innerHeight });
  useEffect(() => {
    const aktualisieren = () =>
      setGroesse({ breite: window.innerWidth, hoehe: window.innerHeight });
    window.addEventListener('resize', aktualisieren);
    return () => window.removeEventListener('resize', aktualisieren);
  }, []);
  return groesse;
};

const hinweisStil = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: '#555',
  fontFamily: 'sans-serif',
  fontSize: '1.2rem',
} as const;

/**
 * Public kiosk page for the Raspberry Pi (no login): fullscreen black, plays the plan of the
 * monitor addressed by the token. Reloads the playlist every 5 minutes and when the last entry of
 * a round appears, keeps images in memory and plays the last playlist on when the network fails.
 */
export function MonitorAnzeigeSeite() {
  const { token = '' } = useParams();
  const { breite, hoehe } = useViewport();
  const speicher = useMemo(() => new BildSpeicher(), []);
  const [anzeige, setAnzeige] = useState<MonitorAnzeigeDto | null>(null);
  const [zustand, setZustand] = useState<Zustand>('laden');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const laeuft = useRef(false);
  const letzterStart = useRef(0);
  const ladenRef = useRef<() => Promise<void>>(async () => {});

  // Kiosk look: no scrollbars, no cursor, black behind everything.
  useEffect(() => {
    const { documentElement: html, body } = document;
    const alt = [html.style.cssText, body.style.cssText];
    html.style.cssText += ';overflow:hidden;background:#000;cursor:none';
    body.style.cssText += ';overflow:hidden;margin:0;background:#000;cursor:none';
    return () => {
      html.style.cssText = alt[0]!;
      body.style.cssText = alt[1]!;
    };
  }, []);

  const laden = useCallback(async () => {
    if (laeuft.current) return;
    laeuft.current = true;
    letzterStart.current = Date.now();
    clearTimeout(timer.current);
    let naechsteIn = WIEDERHOLEN_MS;
    try {
      const res = await fetch(`/api/monitor/anzeige/${encodeURIComponent(token)}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 404) {
        setAnzeige(null);
        setZustand('ungueltig');
      } else if (res.ok) {
        const neu = (await res.json()) as MonitorAnzeigeDto;
        const urls = neu.eintraege
          .flatMap((e) => [e.bildUrl, e.qr?.logoUrl ?? null])
          .filter((u) => !!u);
        await speicher.laden(urls as string[]);
        speicher.aufraeumen(urls as string[]);
        setAnzeige(neu);
        setZustand('ok');
        if (neu.eintraege.length > 0) naechsteIn = NEU_LADEN_MS;
      }
      // Other statuses (5xx): keep the last playlist and try again soon.
    } catch {
      // Network error: keep playing the last playlist.
    } finally {
      laeuft.current = false;
      timer.current = setTimeout(() => void ladenRef.current(), naechsteIn);
    }
  }, [token, speicher]);
  useEffect(() => {
    ladenRef.current = laden;
  });

  useEffect(() => {
    const start = setTimeout(() => void laden(), 0);
    return () => {
      clearTimeout(start);
      clearTimeout(timer.current);
    };
  }, [laden]);
  useEffect(() => () => speicher.alleFreigeben(), [speicher]);

  const rundeFertig = useCallback(() => {
    if (Date.now() - letzterStart.current >= MIN_ABSTAND_MS) void ladenRef.current();
  }, []);

  const hinweis =
    zustand === 'ungueltig'
      ? 'Link ungültig'
      : zustand === 'ok' && anzeige && anzeige.eintraege.length === 0
        ? 'Kein Inhalt'
        : null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: '#000',
        overflow: 'hidden',
        cursor: 'none',
        zIndex: 1000,
      }}
    >
      {anzeige && breite > 0 && hoehe > 0 && (
        <MonitorAbspieler
          playlist={anzeige}
          breite={breite}
          hoehe={hoehe}
          aufloesen={speicher.aufloesen}
          onLetztesElement={rundeFertig}
        />
      )}
      {hinweis && <div style={hinweisStil}>{hinweis}</div>}
    </div>
  );
}
