import QRCodeStyling from 'qr-code-styling';
import { useEffect, useRef } from 'react';
import type { MonitorAnzeigeQrDto } from '@c4/shared';
import logoC4 from '../assets/logo-rechnung.png?url';

/** Internal drawing size; the SVG is scaled by CSS to the box it sits in. */
const GROESSE = 512;

/**
 * QR code as SVG (black on white, style from the resource). Fills its parent box.
 * `logoAufgeloest` is the resolved URL of an own logo (object URL or plain URL).
 */
export function MonitorQrCode({
  qr,
  logoAufgeloest,
}: Readonly<{ qr: MonitorAnzeigeQrDto; logoAufgeloest?: string | null }>) {
  const ref = useRef<HTMLDivElement>(null);
  const logo = qr.logo === 'c4' ? logoC4 : qr.logo === 'eigenes' ? (logoAufgeloest ?? null) : null;
  const { punkte, eckenQuadrat, eckenPunkt } = qr.stil;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.replaceChildren();
    try {
      const code = new QRCodeStyling({
        type: 'svg',
        width: GROESSE,
        height: GROESSE,
        margin: 0,
        data: qr.inhalt,
        qrOptions: { errorCorrectionLevel: logo ? 'H' : 'M' },
        dotsOptions: { type: punkte, color: '#000000' },
        cornersSquareOptions: { type: eckenQuadrat, color: '#000000' },
        cornersDotOptions: { type: eckenPunkt, color: '#000000' },
        backgroundOptions: { color: '#ffffff' },
        image: logo ?? undefined,
        imageOptions: {
          hideBackgroundDots: true,
          imageSize: 0.3,
          margin: 4,
          crossOrigin: 'anonymous',
        },
      });
      code.append(el);
      const svg = el.querySelector('svg');
      if (svg) {
        svg.style.width = '100%';
        svg.style.height = '100%';
        svg.style.display = 'block';
      }
    } catch (fehler) {
      // Content too long for a code: show nothing rather than crash the screen.
      console.warn('QR code could not be drawn', fehler);
    }
    return () => el.replaceChildren();
  }, [qr.inhalt, logo, punkte, eckenQuadrat, eckenPunkt]);

  return (
    <div ref={ref} style={{ width: '100%', height: '100%' }} role="img" aria-label="QR-Code" />
  );
}
