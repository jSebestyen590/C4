import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
// @ts-expect-error pdf.worker.mjs ships no types
import { WorkerMessageHandler } from 'pdfjs-dist/legacy/build/pdf.worker.mjs';

// pdf.js in Node runs its "fake worker" in-process and by default imports `./pdf.worker.mjs` next to the running
// file; in the esbuild bundle (Lambda) that file does not exist. Handing it the bundled handler avoids the import.
(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = { WorkerMessageHandler };

export { getDocument };
