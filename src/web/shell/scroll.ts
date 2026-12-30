/** Pages scroll inside <main>, which neither the browser nor the router keeps track of. */
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router';

/** A page that is shown again may need a moment until it is as long as it was. */
const PATIENCE_MS = 2000;

/** Location state of links in the navigation, which open a page from its beginning even when it is on screen already. */
export const FROM_THE_TOP = { fromTheTop: true };

/** A page that is opened starts at the top. Back and Forward return to where the person was. */
export function useScrollMemory(scroller: RefObject<HTMLElement | null>): void {
  const { key, pathname, hash, state } = useLocation();
  const action = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const shown = useRef({ entry: '', place: '', pathname });

  useLayoutEffect(() => {
    const main = scroller.current!;
    // All links to a section of a page share one key, so the place is needed to tell them apart.
    const place = pathname + hash;
    const entry = key + place;
    const isOpened = pathname !== shown.current.pathname || (state as typeof FROM_THE_TOP | null)?.fromTheTop;
    shown.current = { entry, place, pathname };
    const saved = action === 'POP' ? positions.current.get(entry) : undefined;
    if (saved !== undefined) return returnTo(main, saved);
    if (isOpened) main.scrollTo(0, 0);
    positions.current.set(entry, main.scrollTop);
    return undefined;
  }, [scroller, action, key, pathname, hash, state]);

  useEffect(() => {
    const main = scroller.current!;
    const note = () => {
      // The address changes a moment before the page does, and a link to a section scrolls in between.
      if (window.location.pathname + window.location.hash === shown.current.place) positions.current.set(shown.current.entry, main.scrollTop);
    };
    main.addEventListener('scroll', note, { passive: true });
    return () => main.removeEventListener('scroll', note);
  }, [scroller]);
}

/** Scrolls as soon as the content is long enough, unless the person takes over first. */
function returnTo(main: HTMLElement, top: number): () => void {
  const until = performance.now() + PATIENCE_MS;
  const done = new AbortController();
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(type, () => done.abort(), { passive: true, signal: done.signal });
  const attempt = () => {
    if (done.signal.aborted) return;
    main.scrollTop = top;
    if (main.scrollTop < top - 1 && performance.now() < until) requestAnimationFrame(attempt);
    else done.abort();
  };
  attempt();
  return () => done.abort();
}
