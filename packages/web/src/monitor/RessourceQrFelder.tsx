import { Alert, SegmentedControl, Stack, Switch, Text, Textarea } from '@mantine/core';
import {
  istLinkOhneSchema,
  MONITOR_QR_LOGO_LABELS,
  MONITOR_QR_LOGO_WARNUNG_ZEICHEN,
  MONITOR_QR_LOGOS,
  MONITOR_QR_MAX_ZEICHEN,
  verhaeltnisText,
  type MonitorQrLogo,
  type MonitorQrRessourceDto,
  type MonitorQrStil,
  MONITOR_QR_STIL_STANDARD,
  type Seitenverhaeltnis,
} from '@c4/shared';
import { MonitorBildFeld, type BildWert } from './MonitorBildFeld';
import { MONITOR_BILD_MAX_KANTE, MONITOR_LOGO_MAX_KANTE } from './bildVerarbeitung';
import { QrSeitenbildFormat } from './QrSeitenbildFormat';
import { QrStilAuswahl } from './QrStilAuswahl';
import { formatGleich } from './ressourcenLogik';

/** Everything the form edits of a QR resource. */
export interface QrZustand {
  inhalt: string;
  stil: MonitorQrStil;
  logo: MonitorQrLogo;
  logoBild: BildWert | null;
  seitenbild: boolean;
  bild: BildWert | null;
  format: number;
}

/** Side-image format of a new resource: the image takes the left half on 16:9 (8:9). */
const STANDARD_FORMAT = 8 / 9;

export function qrStart(r?: MonitorQrRessourceDto): QrZustand {
  return {
    inhalt: r?.qrInhalt ?? '',
    stil: r?.qrStil ?? MONITOR_QR_STIL_STANDARD,
    logo: r?.qrLogo ?? 'keins',
    logoBild:
      r?.qrLogoKey && r.logoUrl
        ? { key: r.qrLogoKey, url: r.logoUrl, blob: null, format: 1 }
        : null,
    seitenbild: !!r?.bildKey,
    bild:
      r?.bildKey && r.bildUrl
        ? { key: r.bildKey, url: r.bildUrl, blob: null, format: r.qrBildFormat }
        : null,
    format: r?.qrBildFormat ?? STANDARD_FORMAT,
  };
}

/** Whether the side image was cut to another format than the one now set. */
export const seitenbildNeuZuschneiden = (z: QrZustand): boolean =>
  z.seitenbild && !!z.bild && (z.bild.format === null || !formatGleich(z.bild.format, z.format));

/** The fields of a QR resource: content, style, code logo and the optional side image. */
export function RessourceQrFelder({
  zustand,
  onChange,
  verhaeltnis,
  fehler,
}: Readonly<{
  zustand: QrZustand;
  onChange: (zustand: QrZustand) => void;
  /** The monitor ratio the side-image format refers to (chosen at the preview). */
  verhaeltnis: Seitenverhaeltnis;
  fehler?: string;
}>) {
  const z = zustand;
  const set = (teil: Partial<QrZustand>) => onChange({ ...z, ...teil });
  const neu = seitenbildNeuZuschneiden(z);
  return (
    <Stack gap="lg">
      <Stack gap="xs">
        <Textarea
          label="Inhalt des QR-Codes"
          description="Meist ein Link, z. B. https://c4-leipzig.de"
          value={z.inhalt}
          onChange={(e) => set({ inhalt: e.currentTarget.value })}
          autosize
          minRows={2}
          maxRows={8}
          error={
            fehler ??
            (z.inhalt.length > MONITOR_QR_MAX_ZEICHEN
              ? `Höchstens ${MONITOR_QR_MAX_ZEICHEN} Zeichen.`
              : undefined)
          }
        />
        {istLinkOhneSchema(z.inhalt) && (
          <Alert color="orange">
            Das sieht wie ein Link aus, beginnt aber nicht mit https://. Manche Handys öffnen ihn
            dann nicht. Schreibe https:// davor.
          </Alert>
        )}
      </Stack>

      <Stack gap="xs">
        <Text fw={600}>Stil</Text>
        <QrStilAuswahl stil={z.stil} onChange={(stil) => set({ stil })} />
      </Stack>

      <Stack gap="xs">
        <Text fw={600}>Logo im Code</Text>
        <SegmentedControl
          fullWidth
          size="md"
          value={z.logo}
          onChange={(v) => set({ logo: v as MonitorQrLogo })}
          data={MONITOR_QR_LOGOS.map((l) => ({ value: l, label: MONITOR_QR_LOGO_LABELS[l] }))}
        />
        {z.logo === 'eigenes' && (
          <MonitorBildFeld
            label="Eigenes Logo"
            wert={z.logoBild}
            onChange={(logoBild) => set({ logoBild })}
            aspect={1}
            maxKante={MONITOR_LOGO_MAX_KANTE}
          />
        )}
        {z.logo !== 'keins' && z.inhalt.length > MONITOR_QR_LOGO_WARNUNG_ZEICHEN && (
          <Alert color="orange">
            Der Inhalt ist lang. Mit Logo lässt sich der Code dann schlechter scannen. Prüfe ihn mit
            einem Handy oder lass das Logo weg.
          </Alert>
        )}
      </Stack>

      <Stack gap="xs">
        <Switch
          size="md"
          label="Seitenbild"
          description="Ein Bild neben dem QR-Code"
          checked={z.seitenbild}
          onChange={(e) =>
            set(e.currentTarget.checked ? { seitenbild: true } : { seitenbild: false, bild: null })
          }
        />
        {z.seitenbild && (
          <Stack gap="md">
            <Text size="sm" c="dimmed">
              Das Format bezieht sich auf einen Monitor mit {verhaeltnisText(verhaeltnis)} (Auswahl
              bei der Vorschau). Auf anderen Monitoren ändert sich nur die Größe des Code-Bereichs.
            </Text>
            <QrSeitenbildFormat
              format={z.format}
              onFormat={(format) => set({ format })}
              verhaeltnis={verhaeltnis}
            />
            <MonitorBildFeld
              label="Seitenbild"
              wert={z.bild}
              onChange={(bild) => set({ bild })}
              aspect={z.format}
              maxKante={MONITOR_BILD_MAX_KANTE}
              neuZuschneiden={neu}
            />
          </Stack>
        )}
      </Stack>
    </Stack>
  );
}
