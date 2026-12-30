import { Unzlib } from 'fflate';
import { indexOfAscii } from '../detect-type';

export interface StreamSizes {
  /** Bytes of page content, fonts and other data once unpacked. Pictures are not counted, because they are never decoded. */
  total: number;
  largest: number;
}

/** A compressed byte can stand for a thousand, so the data is unpacked in portions that stay small. */
const PORTION = 4096;
/** Room for the dictionary in front of a stream. */
const DICTIONARY_WINDOW = 2048;

/**
 * Unpacks the compressed streams of a PDF without keeping the result, to learn
 * how large they are before PDF.js holds them in memory. Stops once `limit` is
 * exceeded.
 */
export function measureStreams(bytes: Uint8Array, limit: number): StreamSizes {
  const sizes: StreamSizes = { total: 0, largest: 0 };
  let position = 0;
  while (sizes.total <= limit) {
    const keyword = indexOfAscii(bytes.subarray(position), 'stream');
    if (keyword < 0) break;
    const start = position + keyword;
    position = start + 'stream'.length;
    if (!isUnpackedByReader(dictionaryBefore(bytes, start))) continue;
    const dataStart = position + (bytes[position] === 0x0d ? 2 : 1);
    const size = unpackedSize(bytes, dataStart, limit - sizes.total);
    sizes.total += size;
    sizes.largest = Math.max(sizes.largest, size);
  }
  return sizes;
}

function dictionaryBefore(bytes: Uint8Array, end: number): string {
  const before = String.fromCharCode(...bytes.subarray(Math.max(0, end - DICTIONARY_WINDOW), end));
  return before.slice(before.lastIndexOf('obj'));
}

function isUnpackedByReader(dictionary: string): boolean {
  return /\/Fl(?:ateDecode)?\b/.test(dictionary) && !/\/Subtype\s*\/Image\b/.test(dictionary);
}

function unpackedSize(bytes: Uint8Array, start: number, limit: number): number {
  let size = 0;
  let isDone = false;
  const unpack = new Unzlib((portion, isLast) => {
    size += portion.length;
    isDone = isLast;
  });
  try {
    for (let from = start; from < bytes.length && !isDone && size <= limit; from += PORTION) unpack.push(bytes.subarray(from, from + PORTION));
  } catch {
    // Damaged or encrypted data. PDF.js decides what to make of it.
  }
  return size;
}
