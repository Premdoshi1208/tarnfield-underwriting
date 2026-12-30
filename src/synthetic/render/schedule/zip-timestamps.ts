/**
 * A spreadsheet is a ZIP archive, and exceljs stamps every entry with the
 * current time. Replacing that time makes one scenario always produce the same
 * bytes, and therefore the same SHA-256.
 */
const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_ENTRY = 0x02014b50;

export function setZipTimestamps(archive: Uint8Array, date: Date): Uint8Array {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const dosTime = (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1);
  const dosDate = ((date.getUTCFullYear() - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();
  const stamp = (offset: number) => {
    view.setUint16(offset, dosTime, true);
    view.setUint16(offset + 2, dosDate, true);
  };

  let end = archive.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END_OF_CENTRAL_DIRECTORY) end -= 1;
  if (end < 0) throw new Error('The spreadsheet writer did not return a ZIP archive.');

  const entries = view.getUint16(end + 10, true);
  let entry = view.getUint32(end + 16, true);
  for (let index = 0; index < entries && view.getUint32(entry, true) === CENTRAL_DIRECTORY_ENTRY; index += 1) {
    stamp(entry + 12);
    const localHeader = view.getUint32(entry + 42, true);
    stamp(localHeader + 10);
    entry += 46 + view.getUint16(entry + 28, true) + view.getUint16(entry + 30, true) + view.getUint16(entry + 32, true);
  }
  return archive;
}
