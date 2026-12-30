/** Files on their way to the server: checked when they are chosen, and read here when they are scans. */
import { LIMITS } from '../../shared/api';
import { formatBytes } from '../../shared/format';

/** For the file picker. */
export const ACCEPTED_FILES = LIMITS.acceptedExtensions.map((extension) => `.${extension}`).join(',');

/** Adds the files that can be used to the ones already chosen. Each of the others gets a sentence. */
export function chooseFiles(chosen: File[], incoming: File[]): { files: File[]; problems: string[] } {
  const files = [...chosen];
  const problems: string[] = [];
  for (const file of incoming) {
    const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
    if (!(LIMITS.acceptedExtensions as readonly string[]).includes(extension)) problems.push(`${file.name}: only PDF, Excel, CSV and text files can be read.`);
    else if (file.size === 0) problems.push(`${file.name}: the file is empty.`);
    else if (file.size > LIMITS.maxFileBytes) problems.push(`${file.name}: larger than ${formatBytes(LIMITS.maxFileBytes)}.`);
    else if (files.length >= LIMITS.maxFilesPerSubmission) problems.push(`${file.name}: up to ${LIMITS.maxFilesPerSubmission} files can be sent at a time.`);
    else if (files.some((other) => other.name === file.name && other.size === file.size)) problems.push(`${file.name}: already attached.`);
    else files.push(file);
  }
  return { files, problems };
}

const isPdf = (file: File) => /\.pdf$/i.test(file.name);

/** Adds files to an upload. Scanned pages are read first, because the server only reads text. `onProgress` gets null at the end. */
export async function attachFiles(form: FormData, files: File[], onProgress: (message: string | null) => void): Promise<void> {
  for (const file of files) form.append('files', file);
  if (!files.some(isPdf)) return;
  try {
    const { readScans } = await import('./scans');
    const layers = await readScans(files.filter(isPdf), onProgress);
    if (Object.keys(layers).length > 0) form.append('ocr', JSON.stringify(layers));
  } catch (error) {
    // The files are still uploaded, and pages without text are reported there.
    console.warn('Scanned pages could not be read in this browser.', error);
  } finally {
    onProgress(null);
  }
}
