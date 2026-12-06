import type { CSSProperties } from 'react';
import {
  istLink,
  linkText,
  qrLayout,
  type MonitorAnzeigeEintragDto,
  type Rechteck,
} from '@c4/shared';
import { MonitorQrCode } from './MonitorQrCode';

/** Maps a server URL to the one to display (e.g. an in-memory object URL); identity by default. */
export type UrlAufloesen = (url: string) => string;

const alsPosition = (r: Rechteck): CSSProperties => ({
  position: 'absolute',
  left: `${r.x * 100}%`,
  top: `${r.y * 100}%`,
  width: `${r.breite * 100}%`,
  height: `${r.hoehe * 100}%`,
});

const bildStil: CSSProperties = {
  width: '100%',
  height: '100%',
  objectFit: 'contain',
  display: 'block',
};

/**
 * One entry in a frame of `breite` x `hoehe` pixels. `bild`: picture `contain` on black.
 * `qr`: optional side image, white surface with the code and (for links) the link text, rest black.
 */
export function MonitorFolie({
  eintrag,
  breite,
  hoehe,
  aufloesen = (url) => url,
}: Readonly<{
  eintrag: MonitorAnzeigeEintragDto;
  breite: number;
  hoehe: number;
  aufloesen?: UrlAufloesen;
}>) {
  const rahmen: CSSProperties = {
    position: 'relative',
    width: breite,
    height: hoehe,
    background: '#000',
    overflow: 'hidden',
  };
  if (eintrag.art === 'bild' || !eintrag.qr) {
    return (
      <div style={rahmen}>
        {eintrag.bildUrl && <img src={aufloesen(eintrag.bildUrl)} alt="" style={bildStil} />}
      </div>
    );
  }
  const qr = eintrag.qr;
  const mitLink = istLink(qr.inhalt);
  const layout = qrLayout(breite, hoehe, qr.bildFormat, mitLink);
  const text = layout.linkText;
  return (
    <div style={rahmen}>
      {layout.bild && eintrag.bildUrl && (
        <div style={alsPosition(layout.bild)}>
          <img src={aufloesen(eintrag.bildUrl)} alt="" style={bildStil} />
        </div>
      )}
      <div style={{ ...alsPosition(layout.flaeche), background: '#fff' }} />
      <div style={alsPosition(layout.code)}>
        <MonitorQrCode qr={qr} logoAufgeloest={qr.logoUrl ? aufloesen(qr.logoUrl) : null} />
      </div>
      {mitLink && text && (
        <div
          style={{
            ...alsPosition(text),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#000',
            fontFamily: 'sans-serif',
            fontSize: layout.linkSchrift * hoehe,
            lineHeight: 1.2,
            textAlign: 'center',
          }}
        >
          <span
            style={{
              display: '-webkit-box',
              WebkitBoxOrient: 'vertical',
              WebkitLineClamp: 2,
              overflow: 'hidden',
              overflowWrap: 'anywhere',
              maxWidth: '100%',
            }}
          >
            {linkText(qr.inhalt)}
          </span>
        </div>
      )}
    </div>
  );
}
