/** Page state that lives in the address, so that a link, a reload and the Back button bring it back. */
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router';

/** The address as it is now. The page follows a moment later, so the parameters of the last render can already be outdated. */
const current = () => new URLSearchParams(window.location.search);

/** The parameters, and a way to change some of them. An empty value removes a parameter. Two quick changes do not undo each other. */
export function useAddressParams(): [URLSearchParams, (changes: Record<string, string | null>) => void] {
  const [params, setParams] = useSearchParams();
  const change = (changes: Record<string, string | null>) => {
    const next = current();
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    setParams(next, { replace: true });
  };
  return [params, change];
}

/** Long enough to type the next letter, short enough to feel immediate. */
const PAUSE_MS = 250;

/** While a year is typed, a date field reports "0002-12-28", and nothing at all while a part is missing. */
const isUnfinished = ({ type, value, validity }: HTMLInputElement) => type === 'date' && (value === '' ? validity.badInput : value < '1900');

/**
 * A field whose value is also in the address. What a person types stays in the field. It is written once
 * a date is complete or typing pauses. A link, a saved view and the Back button still change the field.
 */
export function useAddressField(name: string, write: (value: string) => void) {
  const location = useLocation();
  const [text, setText] = useState(() => current().get(name) ?? '');
  const written = useRef(text);
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);

  const wait = (timer?: ReturnType<typeof setTimeout>) => { clearTimeout(pending.current); pending.current = timer; };
  const save = (value: string) => { wait(); written.current = value; write(value); };

  useEffect(() => {
    const value = current().get(name) ?? '';
    if (value === written.current) return;
    wait();
    written.current = value;
    setText(value);
  }, [name, location]);
  useEffect(() => wait, []);

  return {
    value: text,
    onChange: ({ target }: ChangeEvent<HTMLInputElement>) => {
      const { type, value } = target;
      setText(value);
      if (isUnfinished(target)) wait();
      else if (type === 'date') save(value);
      else wait(setTimeout(() => save(value), PAUSE_MS));
    },
    // The next click may change the address too, and has to find this value in it.
    onBlur: () => { if (pending.current !== undefined) save(text); },
  };
}
