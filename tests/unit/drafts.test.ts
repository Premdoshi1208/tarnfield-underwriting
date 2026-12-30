import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDrafts, readDraft, watchDrafts, writeDraft } from '../../src/web/lib/drafts';

interface Form { reason: string; conditions: readonly string[] }
const EMPTY: Form = { reason: '', conditions: [] };

describe('text that has not been sent yet', () => {
  beforeEach(clearDrafts);

  it('is found again under the same person, file and form, and nowhere else', () => {
    const typed: Form = { reason: 'Sprinklers confirmed by the broker.', conditions: ['Annual inspection report'] };
    writeDraft('daniel.okafor/SUB-10476/decision', typed, EMPTY);
    expect(readDraft('daniel.okafor/SUB-10476/decision', EMPTY)).toBe(typed);
    expect(readDraft('margaret.liang/SUB-10476/decision', EMPTY)).toBe(EMPTY);
    expect(readDraft('daniel.okafor/SUB-10482/decision', EMPTY)).toBe(EMPTY);
  });

  it('is gone once it was sent or the workspace was reset', () => {
    writeDraft('a', 'first', '');
    writeDraft('b', 'second', '');
    writeDraft('a', '', '');
    expect(readDraft('a', '')).toBe('');
    expect(readDraft('b', '')).toBe('second');
    clearDrafts();
    expect(readDraft('b', '')).toBe('');
  });

  it('tells every form that shows it, until that form is closed', () => {
    const listener = vi.fn();
    const stop = watchDrafts(listener);
    writeDraft('a', 'first', '');
    clearDrafts();
    stop();
    writeDraft('a', 'second', '');
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
