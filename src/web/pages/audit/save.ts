import { toast } from 'sonner';
import { download, errorMessage } from '../../lib/api';

/** Downloads a file and says whether it arrived. */
export const save = (path: string, name: string): void =>
  void download(path, name).then(() => toast.success(`${name} downloaded.`)).catch((e: unknown) => toast.error(errorMessage(e)));
