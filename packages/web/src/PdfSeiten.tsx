import { Box, Loader, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * Renders all pages of a PDF below each other as canvases (pdf.js), because phones show only the
 * first page of a PDF in an iframe. The width follows the container; pages are drawn sharp for
 * the device pixel ratio.
 */
export function PdfSeiten({
  url,
  seite,
  onFehler,
}: Readonly<{
  url: string;
  /** Page (1-based) to scroll to once the pages are rendered. */ seite?: number;
  onFehler?: () => void;
}>) {
  const host = useRef<HTMLDivElement>(null);
  const [dokument, setDokument] = useState<PDFDocumentProxy | null>(null);
  const [fehler, setFehler] = useState(false);
  const [breite, setBreite] = useState(0);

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
        const canvases: HTMLCanvasElement[] = [];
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
          canvases.push(canvas);
        }
        el.replaceChildren(...canvases);
        const ziel = seite;
        if (ziel && ziel > 1)
          canvases[Math.min(ziel, canvases.length) - 1]?.scrollIntoView({ block: 'start' });
      } catch {
        if (!abgebrochen) {
          setFehler(true);
          onFehler?.();
        }
      }
    })();
    return () => {
      abgebrochen = true;
    };
  }, [dokument, breite, seite, onFehler]);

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
