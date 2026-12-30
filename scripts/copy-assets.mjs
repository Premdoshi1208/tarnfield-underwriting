// Copies what PDF.js and Tesseract load at runtime out of the installed packages, so that the site serves everything itself.
import { cpSync, mkdirSync } from 'node:fs';

const FROM = new URL('../node_modules/', import.meta.url);
const TO = new URL('../public/', import.meta.url);

const FILES = {
  'pdfjs-dist/standard_fonts/': 'pdfjs/standard_fonts/',
  'pdfjs-dist/wasm/': 'pdfjs/wasm/',
  'tesseract.js/dist/worker.min.js': 'ocr/worker.min.js',
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz': 'ocr/language/eng.traineddata.gz',
  // The browser loads one of these, depending on what its processor can do.
  'tesseract.js-core/tesseract-core-lstm.wasm.js': 'ocr/core/tesseract-core-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-simd-lstm.wasm.js': 'ocr/core/tesseract-core-simd-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js': 'ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js',
};

for (const [from, to] of Object.entries(FILES)) {
  mkdirSync(new URL('.', new URL(to, TO)), { recursive: true });
  cpSync(new URL(from, FROM), new URL(to, TO), { recursive: true });
}
