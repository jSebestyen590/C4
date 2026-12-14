import { Document, Image, Page, pdf, StyleSheet, Text } from '@react-pdf/renderer';
import normal from '@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url';
import kursiv from '@fontsource/noto-sans/files/noto-sans-latin-400-italic.woff?url';
import fett from '@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff?url';
import fettKursiv from '@fontsource/noto-sans/files/noto-sans-latin-700-italic.woff?url';
import { PDF_SCHRIFT, schriftenRegistrieren } from '../protokoll/pdf/schriften';

export interface ScanAbschnitt {
  blob: Blob;
  breite: number;
  hoehe: number;
  zeit: Date;
}

const SEITE_BREITE = 226.77; // 80 mm
const FUSS_HOEHE = 14;

const stile = StyleSheet.create({
  seite: { fontFamily: PDF_SCHRIFT, backgroundColor: '#ffffff' },
  fuss: {
    height: FUSS_HOEHE,
    fontSize: 6.5,
    color: '#555555',
    paddingHorizontal: 4,
    paddingTop: 3,
  },
});

const zwei = (n: number) => String(n).padStart(2, '0');
const datumText = (d: Date) => `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}.${d.getFullYear()}`;

function alsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const leser = new FileReader();
    leser.onload = () => resolve(String(leser.result));
    leser.onerror = () => reject(new Error('Das Bild konnte nicht gelesen werden.'));
    leser.readAsDataURL(blob);
  });
}

/** One page per section (image unchanged, footer with number and time); nothing is merged. */
export async function scanPdfErzeugen(abschnitte: ScanAbschnitt[]): Promise<File> {
  schriftenRegistrieren({ normal, fett, kursiv, fettKursiv });
  const bilder = await Promise.all(abschnitte.map((a) => alsDataUrl(a.blob)));
  const dokument = (
    <Document title="Bon-Scan">
      {abschnitte.map((a, i) => (
        <Page
          key={i}
          size={[SEITE_BREITE, (SEITE_BREITE * a.hoehe) / a.breite + FUSS_HOEHE]}
          style={stile.seite}
        >
          <Image src={bilder[i]!} style={{ width: SEITE_BREITE }} />
          <Text style={stile.fuss}>
            {`Abschnitt ${i + 1} von ${abschnitte.length} · aufgenommen ${datumText(a.zeit)} ${zwei(a.zeit.getHours())}:${zwei(a.zeit.getMinutes())}`}
          </Text>
        </Page>
      ))}
    </Document>
  );
  const blob = await pdf(dokument).toBlob();
  const jetzt = new Date();
  const name = `Bon-Scan_${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}.pdf`;
  return new File([blob], name, { type: 'application/pdf' });
}
