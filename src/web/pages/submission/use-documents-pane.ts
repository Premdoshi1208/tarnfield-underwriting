/** A narrow window has room for the review or for the documents, not for both. This opens the documents and leads back. */
import { useCallback, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'react-router';

export function useDocumentsPane(): { isOpen: boolean; open: () => void; close: () => void } {
  const { key } = useLocation();
  // Held for the address it was opened at. A link into the review therefore shows the review, and Back shows the document again.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const isOpen = openAt === key;
  const opener = useRef<Element | null>(null);

  const open = useCallback(() => {
    if (!isOpen) opener.current = document.activeElement;
    setOpenAt(key);
  }, [isOpen, key]);
  const close = useCallback(() => {
    flushSync(() => setOpenAt(null));
    if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true });
  }, []);
  return { isOpen, open, close };
}
