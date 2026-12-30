import { onlineManager } from '@tanstack/react-query';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => { const m = window.matchMedia(query); m.addEventListener('change', notify); return () => m.removeEventListener('change', notify); },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** False while the browser reports that it has no network. */
export const useOnline = (): boolean => useSyncExternalStore((notify) => onlineManager.subscribe(notify), () => onlineManager.isOnline());

/** Small per-browser preference. Falls back to memory when storage is unavailable. */
export function useStoredState<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(`tarnfield:${key}`);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  const update = useCallback((next: T) => {
    setValue(next);
    try { localStorage.setItem(`tarnfield:${key}`, JSON.stringify(next)); } catch { /* private mode */ }
  }, [key]);
  return [value, update];
}

/** Re-renders on an interval so relative times stay honest. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), intervalMs); return () => clearInterval(t); }, [intervalMs]);
  return now;
}

const APP_NAME = 'Tarnfield Underwriting Intelligence';

/** Names the browser tab after what it shows, so that several open files can be told apart. */
export function usePageTitle(title: string | null): void {
  useEffect(() => {
    document.title = title ? `${title} | Tarnfield` : APP_NAME;
    return () => { document.title = APP_NAME; };
  }, [title]);
}
