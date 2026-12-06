import { describe, expect, it } from 'vitest';
import {
  anteilAusBildFormat,
  berlinTagAnfang,
  berlinTagEnde,
  bildFormatAusAnteil,
  bildFormatAusVerhaeltnis,
  formatiereBildFormat,
  istLink,
  istMonitorBildSchluessel,
  kuerzeVerhaeltnis,
  linkText,
  monitorGueltig,
  monitorRessourceSchema,
  qrLayout,
} from './monitor';

describe('kuerzeVerhaeltnis', () => {
  it('reduces by the greatest common divisor', () => {
    expect(kuerzeVerhaeltnis(16, 10)).toEqual({ breite: 8, hoehe: 5 });
    expect(kuerzeVerhaeltnis(1920, 1080)).toEqual({ breite: 16, hoehe: 9 });
    expect(kuerzeVerhaeltnis(4, 3)).toEqual({ breite: 4, hoehe: 3 });
  });
});

describe('links', () => {
  it('detects links', () => {
    expect(istLink('https://c4-leipzig.de')).toBe(true);
    expect(istLink('http://x.de')).toBe(true);
    expect(istLink('www.c4-leipzig.de')).toBe(true);
    expect(istLink('WIFI:S:c4;;')).toBe(false);
    expect(istLink('c4-leipzig.de')).toBe(false);
  });
  it('strips scheme and trailing slash for the text', () => {
    expect(linkText('https://c4-leipzig.de/')).toBe('c4-leipzig.de');
    expect(linkText('http://x.de/a/b/')).toBe('x.de/a/b');
    expect(linkText('www.x.de')).toBe('www.x.de');
  });
});

describe('bild format', () => {
  it('formats as B:H', () => {
    expect(formatiereBildFormat(8 / 9)).toBe('8:9');
    expect(formatiereBildFormat(4 / 3)).toBe('4:3');
    expect(formatiereBildFormat(1)).toBe('1:1');
    expect(formatiereBildFormat(0.5)).toBe('1:2');
  });
  it('converts the share on a landscape monitor', () => {
    // 16:9, half of the width: 8 x 9 -> 8:9.
    expect(bildFormatAusAnteil(0.5, 16, 9)).toBeCloseTo(8 / 9);
    expect(anteilAusBildFormat(4 / 3, 16, 9)).toBeCloseTo(0.75);
    expect(bildFormatAusAnteil(anteilAusBildFormat(1.2, 21, 9), 21, 9)).toBeCloseTo(1.2);
  });
  it('converts the share on a portrait monitor', () => {
    // 9:16, image on top fills half of the height: 9 x 8 -> 9:8.
    expect(bildFormatAusAnteil(0.5, 9, 16)).toBeCloseTo(9 / 8);
    expect(anteilAusBildFormat(9 / 8, 9, 16)).toBeCloseTo(0.5);
  });
  it('clamps to the allowed range', () => {
    expect(bildFormatAusVerhaeltnis(1, 100)).toBe(0.2);
    expect(bildFormatAusVerhaeltnis(100, 1)).toBe(5);
    expect(bildFormatAusAnteil(0.8, 100, 1)).toBe(5);
  });
});

describe('qrLayout', () => {
  it('centers a square code without a side image', () => {
    const l = qrLayout(16, 9, null, false);
    expect(l.bild).toBeNull();
    const cx = l.code.x + l.code.breite / 2;
    const cy = l.code.y + l.code.hoehe / 2;
    expect(cx).toBeCloseTo(0.5);
    expect(cy).toBeCloseTo(0.5);
    // Square in pixels: width share * 16 equals height share * 9.
    expect(l.code.breite * 16).toBeCloseTo(l.code.hoehe * 9);
    // Surface keeps the 10 % margin of the short side (0.9 of 9 high).
    expect(l.flaeche.hoehe * 9).toBeCloseTo(9 * 0.8);
  });
  it('makes room for the link text', () => {
    const ohne = qrLayout(16, 9, null, false);
    const mit = qrLayout(16, 9, null, true);
    expect(mit.code.hoehe).toBeLessThan(ohne.code.hoehe);
    expect(mit.linkText).not.toBeNull();
    expect(mit.linkText!.y).toBeGreaterThanOrEqual(mit.code.y + mit.code.hoehe - 1e-9);
    expect(mit.linkText!.y + mit.linkText!.hoehe).toBeLessThanOrEqual(
      mit.flaeche.y + mit.flaeche.hoehe + 1e-9,
    );
    expect(mit.linkSchrift).toBeGreaterThan(0);
  });
  it('splits 16:9 into two halves for the format 8:9', () => {
    const l = qrLayout(16, 9, 8 / 9, false);
    expect(l.bild).toEqual({ x: 0, y: 0, breite: 0.5, hoehe: 1 });
    expect(l.qrBereich.x).toBeCloseTo(0.5);
    expect(l.qrBereich.breite).toBeCloseTo(0.5);
    expect(l.bildVerkleinert).toBe(false);
  });
  it('gives the image 12:9 and the QR area 4:9 for the format 4:3', () => {
    const l = qrLayout(16, 9, 4 / 3, false);
    expect(l.bild!.breite).toBeCloseTo(0.75);
    expect(l.qrBereich.breite).toBeCloseTo(0.25);
  });
  it('puts the image on top on a portrait monitor', () => {
    const l = qrLayout(9, 16, 1, false);
    expect(l.bild).toEqual({ x: 0, y: 0, breite: 1, hoehe: 9 / 16 });
    expect(l.qrBereich.y).toBeCloseTo(9 / 16);
    expect(l.qrBereich.hoehe).toBeCloseTo(7 / 16);
  });
  it('shrinks the image to keep 25 % of the short side for the QR area', () => {
    const l = qrLayout(16, 9, 5, false);
    expect(l.bildVerkleinert).toBe(true);
    expect(l.qrBereich.breite * 16).toBeCloseTo(0.25 * 9);
    expect(l.bild!.breite * 16).toBeCloseTo(16 - 0.25 * 9);
    const p = qrLayout(9, 16, 0.2, false);
    expect(p.bildVerkleinert).toBe(true);
    expect(p.qrBereich.hoehe * 16).toBeCloseTo(0.25 * 9);
  });
  it('keeps the code inside the QR area', () => {
    const l = qrLayout(16, 9, 4 / 3, true);
    expect(l.flaeche.x).toBeGreaterThanOrEqual(l.qrBereich.x - 1e-9);
    expect(l.flaeche.x + l.flaeche.breite).toBeLessThanOrEqual(1 + 1e-9);
    expect(l.flaeche.y).toBeGreaterThanOrEqual(0);
    expect(l.flaeche.y + l.flaeche.hoehe).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe('Berlin days', () => {
  it('finds start and end in winter and summer time', () => {
    expect(berlinTagAnfang('2026-01-15').toISOString()).toBe('2026-01-14T23:00:00.000Z');
    expect(berlinTagAnfang('2026-07-15').toISOString()).toBe('2026-07-14T22:00:00.000Z');
    expect(berlinTagEnde('2026-07-15').toISOString()).toBe('2026-07-15T21:59:59.999Z');
    expect(berlinTagEnde('2026-03-28').toISOString()).toBe('2026-03-28T22:59:59.999Z');
  });
  it('derives the status', () => {
    const start = berlinTagAnfang('2026-05-10');
    const ablauf = berlinTagEnde('2026-05-12');
    expect(monitorGueltig(start, ablauf, new Date('2026-05-09T12:00:00Z'))).toBe('geplant');
    expect(monitorGueltig(start, ablauf, new Date('2026-05-11T12:00:00Z'))).toBe('aktiv');
    expect(monitorGueltig(start, ablauf, new Date('2026-05-12T21:59:00Z'))).toBe('aktiv');
    expect(monitorGueltig(start, ablauf, new Date('2026-05-12T22:01:00Z'))).toBe('abgelaufen');
    expect(monitorGueltig(null, null, new Date())).toBe('aktiv');
  });
});

describe('image keys', () => {
  it('accepts only monitorbilder keys', () => {
    const uuid = '00000000-0000-4000-8000-000000000001';
    expect(istMonitorBildSchluessel(`monitorbilder/${uuid}.jpg`)).toBe(true);
    expect(istMonitorBildSchluessel(`feedbackbilder/x/${uuid}.jpg`)).toBe(false);
    expect(istMonitorBildSchluessel(`monitorbilder/../${uuid}.jpg`)).toBe(false);
  });
});

describe('monitorRessourceSchema', () => {
  const uuid = '00000000-0000-4000-8000-000000000001';
  const qr = {
    art: 'qr',
    titel: 'Webseite',
    typId: 't1',
    qrInhalt: 'https://c4-leipzig.de',
    qrLogo: 'keins',
    qrStil: { punkte: 'square', eckenQuadrat: 'square', eckenPunkt: 'square' },
  };
  it('validates by art', () => {
    expect(monitorRessourceSchema.safeParse({ art: 'bild', titel: 'A', typId: 't' }).success).toBe(
      false,
    );
    expect(
      monitorRessourceSchema.safeParse({
        art: 'bild',
        titel: 'A',
        typId: 't',
        bildKey: `monitorbilder/${uuid}.jpg`,
      }).success,
    ).toBe(true);
    expect(monitorRessourceSchema.safeParse(qr).success).toBe(true);
  });
  it('couples side image and format, and own logo and key', () => {
    expect(monitorRessourceSchema.safeParse({ ...qr, bildKey: 'k' }).success).toBe(false);
    expect(monitorRessourceSchema.safeParse({ ...qr, qrBildFormat: 1 }).success).toBe(false);
    expect(monitorRessourceSchema.safeParse({ ...qr, bildKey: 'k', qrBildFormat: 1 }).success).toBe(
      true,
    );
    expect(monitorRessourceSchema.safeParse({ ...qr, qrLogo: 'eigenes' }).success).toBe(false);
    expect(monitorRessourceSchema.safeParse({ ...qr, qrLogoKey: 'k' }).success).toBe(false);
  });
  it('limits the content and checks the period', () => {
    expect(monitorRessourceSchema.safeParse({ ...qr, qrInhalt: 'x'.repeat(2001) }).success).toBe(
      false,
    );
    expect(
      monitorRessourceSchema.safeParse({ ...qr, startAm: '2026-05-10', ablaufAm: '2026-05-09' })
        .success,
    ).toBe(false);
  });
});
