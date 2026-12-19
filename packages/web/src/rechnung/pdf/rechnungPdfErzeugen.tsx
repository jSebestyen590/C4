import { pdf } from '@react-pdf/renderer';
import normal from '@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url';
import kursiv from '@fontsource/noto-sans/files/noto-sans-latin-400-italic.woff?url';
import fett from '@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff?url';
import fettKursiv from '@fontsource/noto-sans/files/noto-sans-latin-700-italic.woff?url';
import logo from '../../assets/logo-rechnung.png?url';
import type { RechnungDetailDto } from '@c4/shared';
import { schriftenRegistrieren } from '../../protokoll/pdf/schriften';
import { eRechnungSchreiben, zugferdEinbetten } from '@c4/shared';
import { rechnungTitel } from '../rechnungDatei';
import { RechnungPdf } from './RechnungPdf';

/**
 * Renders the invoice as PDF in the browser and embeds the CII XML (ZUGFeRD, PDF/A-3b). Loaded
 * lazily (react-pdf and pdf-lib are big).
 */
export async function rechnungPdfBlob(rechnung: RechnungDetailDto): Promise<Blob> {
  schriftenRegistrieren({ normal, fett, kursiv, fettKursiv });
  const roh = await pdf(<RechnungPdf rechnung={rechnung} logo={logo} />).toBlob();
  const bytes = await zugferdEinbetten(
    new Uint8Array(await roh.arrayBuffer()),
    eRechnungSchreiben(rechnung),
    { titel: `${rechnungTitel(rechnung)} ${rechnung.nummer}` },
  );
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}
