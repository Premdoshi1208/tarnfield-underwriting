/** PDF.js with its worker, fonts and decoders served from this site. Large, so only load it where it is needed. */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const openPdf = (source: { url: string; withCredentials?: boolean } | { data: ArrayBuffer }) =>
  pdfjs.getDocument({ ...source, standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/' });

export { pdfjs };
