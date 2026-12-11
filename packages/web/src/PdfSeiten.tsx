import { Box, Loader, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions, TextLayer, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

import { startStelle } from './protokoll/sucheLogik';
import { textHervorheben, zuRangeScrollen } from './textHervorheben';

GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * Renders all pages of a PDF below each other as canvases (pdf.js), because phones show only the
 * first page of a PDF in an iframe. The width follows the container; pages are drawn sharp for
 * the device pixel ratio.
 */
export function PdfSeiten({
  url,
  seite,
  begriffe,
  onStellen,
  onFehler,
}: Readonly<{
  url: string;
  /** Page (1-based) to scroll to once the pages are rendered. */ seite?: number;
  /**
   * Search terms: each page then gets a transparent text layer, the hits are marked (see
   * `textHervorheben`) and the view scrolls to the first hit on page `seite`.
   */
  begriffe?: readonly string[];
  /**
   * Reports all hit ranges of all pages (document order) and the index of the first hit on page
   * `seite` (0 if none); with hits the caller scrolls to the current one itself. Called with an empty
   * list when the marking is removed. Must be stable (e.g. from `useCallback`).
   */
  onStellen?: (
    ranges: Range[],
    start: number,
    ortFuer?: (range: Range) => string | undefined,
  ) => void;
  onFehler?: () => void;
}>) {
  const host = useRef<HTMLDivElement>(null);
  const [dokument, setDokument] = useState<PDFDocumentProxy | null>(null);
  const [fehler, setFehler] = useState(false);
  const [breite, setBreite] = useState(0);
  const begriffeSchluessel = begriffe?.join('\u0000');
  const mitText = !!begriffe && begriffe.length > 0;
  const [seitenElemente, setSeitenElemente] = useState<HTMLElement[] | null>(null);

  useEffect(() => {
    let abgebrochen = false;
    const task = getDocument({ url });
    task.promise.then(
      (doc) => {
        if (abgebrochen) return;
        setDokument(doc);
      },
      () => {
        if (abgebrochen) return;
        setFehler(true);
        onFehler?.();
      },
    );
    return () => {
      abgebrochen = true;
      setDokument(null);
      void task.destroy();
    };
  }, [url, onFehler]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const beobachter = new ResizeObserver(() => setBreite(Math.floor(el.clientWidth)));
    beobachter.observe(el);
    return () => beobachter.disconnect();
  }, []);

  useEffect(() => {
    const el = host.current;
    if (!dokument || !el || breite <= 0) return;
    let abgebrochen = false;
    const dpr = window.devicePixelRatio || 1;
    void (async () => {
      try {
        const canvases: HTMLElement[] = [];
        for (let nr = 1; nr <= dokument.numPages; nr++) {
          const seite = await dokument.getPage(nr);
          if (abgebrochen) return;
          const basis = seite.getViewport({ scale: 1 });
          const css = breite / basis.width;
          const viewport = seite.getViewport({ scale: css * dpr });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.style.cssText = `width:${breite}px;display:block;margin-bottom:4px;background:#fff`;
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', `Seite ${nr} von ${dokument.numPages}`);
          await seite.render({ canvas, viewport }).promise;
          if (abgebrochen) return;
          if (!mitText) {
            canvases.push(canvas);
            continue;
          }
          const rahmen = document.createElement('div');
          rahmen.style.cssText = 'position:relative';
          rahmen.append(canvas);
          const textEbene = document.createElement('div');
          textEbene.className = 'pdfTextLayer';
          textEbene.style.setProperty('--total-scale-factor', String(css));
          rahmen.append(textEbene);
          await new TextLayer({
            textContentSource: seite.streamTextContent(),
            container: textEbene,
            viewport: seite.getViewport({ scale: css }),
          }).render();
          if (abgebrochen) return;
          canvases.push(rahmen);
        }
        el.replaceChildren(...canvases);
        setSeitenElemente(canvases);
      } catch {
        if (!abgebrochen) {
          setFehler(true);
          onFehler?.();
        }
      }
    })();
    return () => {
      abgebrochen = true;
      setSeitenElemente(null);
    };
  }, [dokument, breite, mitText, onFehler]);

  // Marking and scrolling: own effect, so a changed hit in the same PDF does not render it again.
  useEffect(() => {
    if (!seitenElemente) return;
    const suchbegriffe = begriffeSchluessel ? begriffeSchluessel.split('\u0000') : [];
    const aufraeumer: (() => void)[] = [];
    const alle: Range[] = [];
    for (const rahmen of seitenElemente) {
      const markiert = textHervorheben(rahmen, suchbegriffe, { trenner: 'knoten' });
      aufraeumer.push(markiert.aufraeumen);
      alle.push(...markiert.ranges);
    }
    const zielIndex = Math.min(seite ?? 1, seitenElemente.length) - 1;
    const zielSeite = seitenElemente[zielIndex];
    const start = startStelle(alle, (r) => !!zielSeite?.contains(r.startContainer));
    const seitenNr = (r: Range) => {
      const i = seitenElemente.findIndex((el) => el.contains(r.startContainer));
      return i >= 0 ? `Seite ${i + 1}` : undefined;
    };
    if (onStellen) onStellen(alle, start, seitenNr);
    else if (alle[start]) zuRangeScrollen(alle[start]);
    if (alle.length === 0 && seite && seite > 1) zielSeite?.scrollIntoView({ block: 'start' });
    return () => {
      for (const f of aufraeumer) f();
      onStellen?.([], 0);
    };
  }, [seitenElemente, seite, begriffeSchluessel, onStellen]);

  return (
    <Box>
      {fehler && (
        <Text size="sm" c="red" p="xs">
          Das PDF kann hier nicht angezeigt werden. Öffne es in einem neuen Tab.
        </Text>
      )}
      {!dokument && !fehler && (
        <Box p="xs" role="status">
          <Loader size="xs" />{' '}
          <Text span size="sm">
            PDF wird geladen …
          </Text>
        </Box>
      )}
      <div ref={host} />
    </Box>
  );
}
