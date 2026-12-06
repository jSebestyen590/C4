import { z } from 'zod';
import { heuteBerlin, stundeBerlin } from './datum';

// Monitor (see docs/monitor.md): advertising on the club monitor. Resources (image, QR code) are
// grouped by type, plans arrange them, and every monitor shows one plan under a secret link.

// ---------------------------------------------------------------------------------------------
// Limits, image keys

export const MONITOR_BILD_MAX_BYTES = 10 * 1024 * 1024;
export const MONITOR_BILD_TYPEN = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MONITOR_QR_MAX_ZEICHEN = 2000;
export const MONITOR_TITEL_MAX = 120;
export const MONITOR_NAME_MAX = 80;
export const MONITOR_DAUER_MIN_S = 1;
export const MONITOR_DAUER_MAX_S = 3600;
export const MONITOR_STANDARD_DAUER_S = 10;
/** Allowed side-image format (width / height) of a QR resource. */
export const MONITOR_QR_FORMAT_MIN = 0.2;
export const MONITOR_QR_FORMAT_MAX = 5;
/** A QR code with more characters than this gets harder to read with a logo in the middle. */
export const MONITOR_QR_LOGO_WARNUNG_ZEICHEN = 300;

export const MONITOR_BILD_PREFIX = 'monitorbilder/';

const BILD_SCHLUESSEL_FORM = /^monitorbilder\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
/** Whether `schluessel` has the shape `monitorbilder/<uuid>.<jpg|png|webp>`. */
export const istMonitorBildSchluessel = (schluessel: unknown): schluessel is string =>
  typeof schluessel === 'string' && BILD_SCHLUESSEL_FORM.test(schluessel);

export const monitorBildUploadSchema = z.object({
  contentType: z.enum(MONITOR_BILD_TYPEN),
  groesse: z.number().int().min(1).max(MONITOR_BILD_MAX_BYTES),
});
export type MonitorBildUpload = z.infer<typeof monitorBildUploadSchema>;

export interface MonitorBildUploadDto {
  uploadUrl: string;
  key: string;
}

// ---------------------------------------------------------------------------------------------
// Aspect ratio

export const ggt = (a: number, b: number): number => (b === 0 ? a : ggt(b, a % b));

export interface Seitenverhaeltnis {
  breite: number;
  hoehe: number;
}

/** Reduces a ratio of whole numbers by the greatest common divisor (16:10 -> 8:5). */
export const kuerzeVerhaeltnis = (breite: number, hoehe: number): Seitenverhaeltnis => {
  const g = ggt(Math.abs(breite), Math.abs(hoehe)) || 1;
  return { breite: breite / g, hoehe: hoehe / g };
};

/** Presets offered when creating a monitor (as entered, not reduced). */
export const MONITOR_VERHAELTNIS_VORGABEN: readonly Seitenverhaeltnis[] = [
  { breite: 16, hoehe: 9 },
  { breite: 16, hoehe: 10 },
  { breite: 4, hoehe: 3 },
  { breite: 21, hoehe: 9 },
  { breite: 9, hoehe: 16 },
  { breite: 3, hoehe: 4 },
];

export const MONITOR_VERHAELTNIS_MAX = 100;

const verhaeltnisZahl = z.number().int().min(1).max(MONITOR_VERHAELTNIS_MAX);

/** `breite:hoehe` as text ("16:9"). */
export const verhaeltnisText = (v: Seitenverhaeltnis): string => `${v.breite}:${v.hoehe}`;

const clampFormat = (f: number): number =>
  Math.min(MONITOR_QR_FORMAT_MAX, Math.max(MONITOR_QR_FORMAT_MIN, f));

/** Side-image format (width / height) from the whole-number ratio `breite:hoehe`. */
export const bildFormatAusVerhaeltnis = (breite: number, hoehe: number): number =>
  clampFormat(breite / hoehe);

/**
 * Formats a side-image format as "B:H": the smallest fraction with a denominator up to 20 that is
 * within 1 % (8:9 for 0.889), otherwise the closest one.
 */
export const formatiereBildFormat = (format: number): string => {
  let beste = { zaehler: Math.max(1, Math.round(format)), nenner: 1, fehler: Infinity };
  for (let nenner = 1; nenner <= 20; nenner += 1) {
    const zaehler = Math.max(1, Math.round(format * nenner));
    const fehler = Math.abs(zaehler / nenner - format) / format;
    if (fehler < beste.fehler - 1e-12) beste = { zaehler, nenner, fehler };
    if (fehler < 0.01) {
      beste = { zaehler, nenner, fehler };
      break;
    }
  }
  const v = kuerzeVerhaeltnis(beste.zaehler, beste.nenner);
  return verhaeltnisText(v);
};

/**
 * Side-image format for a share of the long monitor side the image takes (0..1) on a monitor of
 * the ratio `breite:hoehe`. The image fills the short side fully, so on a landscape monitor
 * `format = anteil * breite / hoehe`, on a portrait one `format = breite / (anteil * hoehe)`.
 */
export const bildFormatAusAnteil = (anteil: number, breite: number, hoehe: number): number =>
  clampFormat(breite >= hoehe ? (anteil * breite) / hoehe : breite / (anteil * hoehe));

/** Inverse of `bildFormatAusAnteil`: the share of the long side the image takes. */
export const anteilAusBildFormat = (format: number, breite: number, hoehe: number): number =>
  breite >= hoehe ? (format * hoehe) / breite : breite / (format * hoehe);

// ---------------------------------------------------------------------------------------------
// Link detection

const LINK_FORM = /^(https?:\/\/|www\.)/i;

/** Whether the QR content is a link (`https://…`, `http://…`, `www.…`). */
export const istLink = (inhalt: string): boolean => LINK_FORM.test(inhalt.trim());

/** Text shown under the code: the link without `https://` / `http://` and a trailing `/`. */
export const linkText = (inhalt: string): string => {
  let text = inhalt.trim().replace(/^https?:\/\//i, '');
  // Loop instead of /\/+$/: that regex backtracks polynomially on many inner slashes (CodeQL).
  while (text.endsWith('/')) text = text.slice(0, -1);
  return text;
};

/** Looks like a URL but lacks the scheme (`www.`), so phones may not open it: the form warns. */
export const istLinkOhneSchema = (inhalt: string): boolean => /^www\./i.test(inhalt.trim());

// ---------------------------------------------------------------------------------------------
// QR layout

export interface Rechteck {
  x: number;
  y: number;
  breite: number;
  hoehe: number;
}

export interface QrLayout {
  /** Side image box (the picture is shown `contain` in it); null without a side image. */
  bild: Rechteck | null;
  /** True when the image was made smaller to keep the minimum size of the QR area. */
  bildVerkleinert: boolean;
  /** The area that belongs to the code. */
  qrBereich: Rechteck;
  /** The white surface (code, quiet zone and link text). */
  flaeche: Rechteck;
  /** The square code, without quiet zone. */
  code: Rechteck;
  /** Link text box under the code; null without link text. */
  linkText: Rechteck | null;
  /** Font size of the link text as a share of the monitor height. */
  linkSchrift: number;
}

/** Margin around the white surface, share of the short side of the area. */
export const QR_RAND_ANTEIL = 0.1;
/** Smallest size of the QR area, share of the short monitor side. */
export const QR_BEREICH_MIN_ANTEIL = 0.25;
/** Quiet zone around the code, share of the code size. */
export const QR_RUHEZONE_ANTEIL = 0.08;
/** Height of the link text box, share of the code size (two lines). */
export const QR_LINKTEXT_HOEHE_ANTEIL = 0.16;
/** Font size of the link text, share of the code size. */
export const QR_LINKTEXT_SCHRIFT_ANTEIL = 0.06;

/** Places the white surface (code + optional link text) into `bereich`; units are absolute. */
const flaecheIn = (bereich: Rechteck, mitLinkText: boolean) => {
  const rand = QR_RAND_ANTEIL * Math.min(bereich.breite, bereich.hoehe);
  const innenB = Math.max(bereich.breite - 2 * rand, 0);
  const innenH = Math.max(bereich.hoehe - 2 * rand, 0);
  const r = QR_RUHEZONE_ANTEIL;
  const textH = mitLinkText ? QR_LINKTEXT_HOEHE_ANTEIL : 0;
  // Surface width = code * (1 + 2r), surface height = code * (1 + 2r + textH).
  const code = Math.min(innenB / (1 + 2 * r), innenH / (1 + 2 * r + textH));
  const flB = code * (1 + 2 * r);
  const flH = code * (1 + 2 * r + textH);
  const fx = bereich.x + (bereich.breite - flB) / 2;
  const fy = bereich.y + (bereich.hoehe - flH) / 2;
  return {
    flaeche: { x: fx, y: fy, breite: flB, hoehe: flH },
    code: { x: fx + r * code, y: fy + r * code, breite: code, hoehe: code },
    linkText: mitLinkText
      ? { x: fx + r * code, y: fy + (1 + r) * code, breite: code, hoehe: textH * code }
      : null,
    schrift: QR_LINKTEXT_SCHRIFT_ANTEIL * code,
  };
};

/**
 * Layout of a QR resource on a monitor of the ratio `monitorBreite:monitorHoehe`; all rectangles
 * are shares (0..1) of the monitor width and height.
 *
 * Without a side image the code is centered and as large as possible. With one (`bildFormat` =
 * width / height) the image fills the short side: left on a landscape monitor, on top on a portrait
 * one; the QR area gets the rest, at least 25 % of the short side (the image shrinks otherwise).
 */
export const qrLayout = (
  monitorBreite: number,
  monitorHoehe: number,
  bildFormat: number | null,
  mitLinkText: boolean,
): QrLayout => {
  const b = monitorBreite;
  const h = monitorHoehe;
  const kurz = Math.min(b, h);
  let bild: Rechteck | null = null;
  let bildVerkleinert = false;
  let bereich: Rechteck = { x: 0, y: 0, breite: b, hoehe: h };
  if (bildFormat !== null) {
    const min = QR_BEREICH_MIN_ANTEIL * kurz;
    if (b >= h) {
      let bildB = h * bildFormat;
      if (b - bildB < min) {
        bildB = b - min;
        bildVerkleinert = true;
      }
      bild = { x: 0, y: 0, breite: bildB, hoehe: h };
      bereich = { x: bildB, y: 0, breite: b - bildB, hoehe: h };
    } else {
      let bildH = b / bildFormat;
      if (h - bildH < min) {
        bildH = h - min;
        bildVerkleinert = true;
      }
      bild = { x: 0, y: 0, breite: b, hoehe: bildH };
      bereich = { x: 0, y: bildH, breite: b, hoehe: h - bildH };
    }
  }
  const f = flaecheIn(bereich, mitLinkText);
  const anteil = (r: Rechteck): Rechteck => ({
    x: r.x / b,
    y: r.y / h,
    breite: r.breite / b,
    hoehe: r.hoehe / h,
  });
  return {
    bild: bild && anteil(bild),
    bildVerkleinert,
    qrBereich: anteil(bereich),
    flaeche: anteil(f.flaeche),
    code: anteil(f.code),
    linkText: f.linkText && anteil(f.linkText),
    linkSchrift: f.schrift / h,
  };
};

// ---------------------------------------------------------------------------------------------
// QR style

/**
 * Values of the `qr-code-styling` library (version 1.9.x). Shared has no dependency on it; the
 * web app passes them on as they are.
 */
export const MONITOR_QR_PUNKTE = [
  'square',
  'dots',
  'rounded',
  'extra-rounded',
  'classy',
  'classy-rounded',
] as const;
export const MONITOR_QR_ECKEN_QUADRAT = ['square', 'dot', 'extra-rounded'] as const;
export const MONITOR_QR_ECKEN_PUNKT = ['square', 'dot'] as const;

export const MONITOR_QR_PUNKTE_LABELS: Record<(typeof MONITOR_QR_PUNKTE)[number], string> = {
  square: 'Quadrate',
  dots: 'Punkte',
  rounded: 'Abgerundet',
  'extra-rounded': 'Stark abgerundet',
  classy: 'Edel',
  'classy-rounded': 'Edel abgerundet',
};
export const MONITOR_QR_ECKEN_QUADRAT_LABELS: Record<
  (typeof MONITOR_QR_ECKEN_QUADRAT)[number],
  string
> = {
  square: 'Quadrat',
  dot: 'Kreis',
  'extra-rounded': 'Abgerundet',
};
export const MONITOR_QR_ECKEN_PUNKT_LABELS: Record<
  (typeof MONITOR_QR_ECKEN_PUNKT)[number],
  string
> = {
  square: 'Quadrat',
  dot: 'Punkt',
};

export const monitorQrStilSchema = z.object({
  punkte: z.enum(MONITOR_QR_PUNKTE),
  eckenQuadrat: z.enum(MONITOR_QR_ECKEN_QUADRAT),
  eckenPunkt: z.enum(MONITOR_QR_ECKEN_PUNKT),
});
export type MonitorQrStil = z.infer<typeof monitorQrStilSchema>;

export const MONITOR_QR_STIL_STANDARD: MonitorQrStil = {
  punkte: 'square',
  eckenQuadrat: 'square',
  eckenPunkt: 'square',
};

/** Logo in the middle of the code: none, the C4 logo built into the web app, or an own upload. */
export const MONITOR_QR_LOGOS = ['keins', 'c4', 'eigenes'] as const;
export type MonitorQrLogo = (typeof MONITOR_QR_LOGOS)[number];
export const MONITOR_QR_LOGO_LABELS: Record<MonitorQrLogo, string> = {
  keins: 'Keins',
  c4: 'C4-Logo',
  eigenes: 'Eigenes Logo',
};

// ---------------------------------------------------------------------------------------------
// Dates (whole days in Europe/Berlin)

/** First instant of the Berlin day `datum` (`YYYY-MM-DD`). */
export const berlinTagAnfang = (datum: string): Date => {
  const utc = Date.parse(`${datum}T00:00:00Z`);
  // Berlin is UTC+1 or UTC+2: the right candidate shows 00:00 on that day in Berlin.
  for (const stunden of [2, 1]) {
    const kandidat = new Date(utc - stunden * 3600_000);
    if (heuteBerlin(kandidat) === datum && stundeBerlin(kandidat) === 0) return kandidat;
  }
  return new Date(utc - 3600_000);
};

/** Last millisecond of the Berlin day `datum`. */
export const berlinTagEnde = (datum: string): Date => {
  const naechster = new Date(Date.parse(`${datum}T00:00:00Z`) + 24 * 3600_000)
    .toISOString()
    .slice(0, 10);
  return new Date(berlinTagAnfang(naechster).getTime() - 1);
};

export const MONITOR_RESSOURCEN_STATI = ['geplant', 'aktiv', 'abgelaufen'] as const;
export type MonitorRessourceStatus = (typeof MONITOR_RESSOURCEN_STATI)[number];
export const MONITOR_RESSOURCEN_STATUS_LABELS: Record<MonitorRessourceStatus, string> = {
  geplant: 'Geplant',
  aktiv: 'Aktiv',
  abgelaufen: 'Abgelaufen',
};

/** Whether a resource with this validity is shown at `jetzt`. */
export const monitorGueltig = (
  start: Date | null,
  ablauf: Date | null,
  jetzt: Date,
): MonitorRessourceStatus =>
  start && jetzt < start ? 'geplant' : ablauf && jetzt > ablauf ? 'abgelaufen' : 'aktiv';

// ---------------------------------------------------------------------------------------------
// Types

export const monitorTypSchema = z.object({
  name: z.string().trim().min(1, 'Bitte gib einen Namen an.').max(MONITOR_NAME_MAX),
});
export type MonitorTypEingabe = z.infer<typeof monitorTypSchema>;

export const monitorTypAendernSchema = z
  .object({
    name: z.string().trim().min(1, 'Bitte gib einen Namen an.').max(MONITOR_NAME_MAX).optional(),
    archiviert: z.boolean().optional(),
  })
  .refine((v) => v.name !== undefined || v.archiviert !== undefined, 'Nichts zu ändern.');
export type MonitorTypAendern = z.infer<typeof monitorTypAendernSchema>;

export interface MonitorTypDto {
  id: string;
  name: string;
  archiviert: boolean;
}

// ---------------------------------------------------------------------------------------------
// Resources

const titel = z.string().trim().min(1, 'Bitte gib einen Titel an.').max(MONITOR_TITEL_MAX);
const typId = z.string().min(1, 'Bitte wähle einen Typ.').max(64);
const tag = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ungültiges Datum.')
  .nullable()
  .optional();
const bildKey = z.string().max(200);

const gemeinsam = { titel, typId, startAm: tag, ablaufAm: tag };

const fristPruefung = (v: { startAm?: string | null; ablaufAm?: string | null }) =>
  !v.startAm || !v.ablaufAm || v.ablaufAm >= v.startAm;
const FRIST_MELDUNG = { message: 'Das Ablaufdatum liegt vor dem Start.', path: ['ablaufAm'] };

export const monitorBildRessourceSchema = z.object({
  art: z.literal('bild'),
  ...gemeinsam,
  bildKey,
});

export const monitorQrRessourceSchema = z
  .object({
    art: z.literal('qr'),
    ...gemeinsam,
    qrInhalt: z
      .string()
      .trim()
      .min(1, 'Bitte gib den Inhalt des QR-Codes an.')
      .max(MONITOR_QR_MAX_ZEICHEN, `Höchstens ${MONITOR_QR_MAX_ZEICHEN} Zeichen.`),
    /** Optional side image; with it `qrBildFormat` is required. */
    bildKey: bildKey.nullable().optional(),
    qrBildFormat: z
      .number()
      .min(MONITOR_QR_FORMAT_MIN)
      .max(MONITOR_QR_FORMAT_MAX)
      .nullable()
      .optional(),
    qrLogo: z.enum(MONITOR_QR_LOGOS),
    /** Own logo; required exactly with `qrLogo = 'eigenes'`. */
    qrLogoKey: bildKey.nullable().optional(),
    qrStil: monitorQrStilSchema,
  })
  .refine((v) => !!v.bildKey === (v.qrBildFormat != null), {
    message: 'Bildformat und Seitenbild gehören zusammen.',
    path: ['qrBildFormat'],
  })
  .refine((v) => (v.qrLogo === 'eigenes') === !!v.qrLogoKey, {
    message: 'Bitte lade ein eigenes Logo hoch.',
    path: ['qrLogoKey'],
  });

/** Input of create and update (the `art` of an existing resource cannot change). */
export const monitorRessourceSchema = z
  .discriminatedUnion('art', [monitorBildRessourceSchema, monitorQrRessourceSchema])
  .refine(fristPruefung, FRIST_MELDUNG);

export type MonitorRessourceEingabe = z.infer<typeof monitorRessourceSchema>;

interface MonitorRessourceGemeinsamDto {
  id: string;
  titel: string;
  typId: string;
  typName: string;
  /** Berlin days (`YYYY-MM-DD`). */
  startAm: string | null;
  ablaufAm: string | null;
  status: MonitorRessourceStatus;
  erstelltAm: string;
  geaendertAm: string;
}

export interface MonitorBildRessourceDto extends MonitorRessourceGemeinsamDto {
  art: 'bild';
  bildKey: string;
  /** Presigned GET URL (1 h). */
  bildUrl: string;
}

export interface MonitorQrRessourceDto extends MonitorRessourceGemeinsamDto {
  art: 'qr';
  qrInhalt: string;
  bildKey: string | null;
  bildUrl: string | null;
  qrBildFormat: number | null;
  qrLogo: MonitorQrLogo;
  qrLogoKey: string | null;
  logoUrl: string | null;
  qrStil: MonitorQrStil;
}

export type MonitorRessourceDto = MonitorBildRessourceDto | MonitorQrRessourceDto;

// ---------------------------------------------------------------------------------------------
// Plans

export const MONITOR_MODI = ['reihenfolge', 'zufall'] as const;
export type MonitorModus = (typeof MONITOR_MODI)[number];
export const MONITOR_MODUS_LABELS: Record<MonitorModus, string> = {
  reihenfolge: 'Reihenfolge',
  zufall: 'Zufall',
};

const dauer = z.number().int().min(MONITOR_DAUER_MIN_S).max(MONITOR_DAUER_MAX_S);

/** A plan entry is either a whole resource type or one single resource. */
export const monitorPlanEintragSchema = z
  .object({
    typId: z.string().min(1).max(64).nullable().optional(),
    ressourceId: z.string().min(1).max(64).nullable().optional(),
    dauerS: dauer.nullable().optional(),
  })
  .refine((e) => !!e.typId !== !!e.ressourceId, {
    message: 'Ein Eintrag ist entweder ein Typ oder eine Ressource.',
  });
export type MonitorPlanEintragEingabe = z.infer<typeof monitorPlanEintragSchema>;

export const monitorPlanSchema = z.object({
  name: z.string().trim().min(1, 'Bitte gib einen Namen an.').max(MONITOR_NAME_MAX),
  modus: z.enum(MONITOR_MODI),
  standardDauerS: dauer,
  eintraege: z.array(monitorPlanEintragSchema).max(200),
});
export type MonitorPlanEingabe = z.infer<typeof monitorPlanSchema>;

export interface MonitorPlanEintragDto {
  typId: string | null;
  typName: string | null;
  ressourceId: string | null;
  ressourceTitel: string | null;
  ressourceArt: 'bild' | 'qr' | null;
  dauerS: number | null;
}

export interface MonitorPlanListenDto {
  id: string;
  name: string;
  modus: MonitorModus;
  standardDauerS: number;
  anzahlEintraege: number;
}

export interface MonitorPlanDto extends MonitorPlanListenDto {
  eintraege: MonitorPlanEintragDto[];
  /** Names of the monitors that show this plan. */
  monitore: string[];
}

// ---------------------------------------------------------------------------------------------
// Monitors

export const monitorSchema = z.object({
  name: z.string().trim().min(1, 'Bitte gib einen Namen an.').max(MONITOR_NAME_MAX),
  seitenverhaeltnisBreite: verhaeltnisZahl,
  seitenverhaeltnisHoehe: verhaeltnisZahl,
  planId: z.string().min(1).max(64).nullable().optional(),
});
export type MonitorEingabe = z.infer<typeof monitorSchema>;

export interface MonitorDto {
  id: string;
  name: string;
  /** Reduced (16:10 is stored as 8:5). */
  seitenverhaeltnisBreite: number;
  seitenverhaeltnisHoehe: number;
  planId: string | null;
  planName: string | null;
  zuletztGesehenAm: string | null;
  erstelltAm: string;
}

/** Answer of creating a monitor or renewing its link: the plain token is shown only here. */
export interface MonitorMitTokenDto {
  monitor: MonitorDto;
  token: string;
}

/** A monitor counts as online when it fetched its playlist within this time. */
export const MONITOR_ONLINE_S = 15 * 60;

// ---------------------------------------------------------------------------------------------
// Playlist (what the kiosk page and the previews play)

export interface MonitorAnzeigeQrDto {
  inhalt: string;
  /** Side-image format (width / height); the image itself is `bildUrl` of the entry. */
  bildFormat: number | null;
  logo: MonitorQrLogo;
  logoUrl: string | null;
  stil: MonitorQrStil;
}

export interface MonitorAnzeigeEintragDto {
  /** The resource id (unique in a playlist). */
  id: string;
  art: 'bild' | 'qr';
  /** Presigned GET URL (1 h): the image, or the side image of a QR resource. */
  bildUrl: string | null;
  qr: MonitorAnzeigeQrDto | null;
  dauerS: number;
}

export interface MonitorPlaylistDto {
  plan: { modus: MonitorModus } | null;
  eintraege: MonitorAnzeigeEintragDto[];
  /** Server time of the request (ISO). */
  abgerufenAm: string;
}

export interface MonitorAnzeigeDto extends MonitorPlaylistDto {
  name: string;
  seitenverhaeltnis: Seitenverhaeltnis;
}
