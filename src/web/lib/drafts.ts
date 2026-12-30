import { useCallback, useSyncExternalStore } from 'react';

/**
 * What a person has typed or chosen and not sent yet. Tabs, panes and dialogs take their content off
 * the page when they close, so it is kept here: a look at another tab costs nobody their words.
 * It lives in memory only. A reload or a workspace reset starts clean.
 */
const drafts = new Map<string, unknown>();
const listeners = new Set<() => void>();

const announce = () => { for (const listener of listeners) listener(); };

export const readDraft = <T>(key: string, empty: T): T => (drafts.has(key) ? (drafts.get(key) as T) : empty);

/** Writing the empty value lets go of the draft. */
export function writeDraft<T>(key: string, value: T, empty: T): void {
  if (Object.is(value, empty)) drafts.delete(key);
  else drafts.set(key, value);
  announce();
}

export function clearDrafts(): void {
  drafts.clear();
  announce();
}

export function watchDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * Like useState, for something that has to outlive the component. The key names the person, the file
 * and the form, so nobody finds the words of someone else. `empty` must be a constant.
 */
export function useDraft<T>(key: string, empty: T): [T, (next: T | ((current: T) => T)) => void] {
  const value = useSyncExternalStore(watchDrafts, () => readDraft(key, empty));
  const change = useCallback((next: T | ((current: T) => T)) => {
    writeDraft(key, typeof next === 'function' ? (next as (current: T) => T)(readDraft(key, empty)) : next, empty);
  }, [key, empty]);
  return [value, change];
}
