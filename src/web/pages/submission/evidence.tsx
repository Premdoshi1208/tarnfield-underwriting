/**
 * One evidence selection for the whole submission screen.
 *
 * Facts, citations, issues and guide checks all call `open(ref)`. The document
 * viewer listens and moves to the page, line or cell that `ref` points at.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Analysis, CiteId, SourceRef } from '../../../shared/domain';
import { formatMoney } from '../../../shared/format';
import { EvidenceChip, sourcePosition } from '../../ui/domain';
import { locationName, locationValue } from './locations';
import { sameSpot } from './same-spot';

export interface EvidenceSelection {
  ref: SourceRef;
  /** What the evidence supports, e.g. "Total insured value". */
  label: string | null;
  /** Other places the same value was found. */
  siblings: SourceRef[];
  /** Changes on every request, so asking for the same spot twice scrolls again. */
  nonce: number;
}

interface EvidenceState {
  selection: EvidenceSelection | null;
  docId: string | null;
  open: (ref: SourceRef, label?: string | null, siblings?: SourceRef[]) => void;
  /** For a person who asked for the document. */
  openDocument: (docId: string) => void;
  /** Selects the document in the viewer, wherever the person is looking. */
  showDocument: (docId: string) => void;
  clear: () => void;
  isActive: (ref: SourceRef) => boolean;
}

const EvidenceContext = createContext<EvidenceState | null>(null);

export function EvidenceProvider({ onOpen, children }: { onOpen: (what: 'evidence' | 'document') => void; children: ReactNode }) {
  const [selection, setSelection] = useState<EvidenceSelection | null>(null);
  const [docId, setDocId] = useState<string | null>(null);

  const open = useCallback<EvidenceState['open']>((ref, label = null, siblings = [ref]) => {
    setSelection((prev) => ({ ref, label, siblings: siblings.length > 0 ? siblings : [ref], nonce: (prev?.nonce ?? 0) + 1 }));
    setDocId(ref.docId);
    onOpen('evidence');
  }, [onOpen]);
  const showDocument = useCallback((id: string) => {
    setDocId(id);
    setSelection((prev) => (prev && prev.ref.docId !== id ? null : prev));
  }, []);
  const openDocument = useCallback((id: string) => { showDocument(id); onOpen('document'); }, [showDocument, onOpen]);
  const clear = useCallback(() => setSelection(null), []);

  const value = useMemo<EvidenceState>(() => ({
    selection, docId, open, openDocument, showDocument, clear,
    isActive: (ref) => selection !== null && sameSpot(selection.ref, ref),
  }), [selection, docId, open, openDocument, showDocument, clear]);
  return <EvidenceContext.Provider value={value}>{children}</EvidenceContext.Provider>;
}

export function useEvidence(): EvidenceState {
  const state = useContext(EvidenceContext);
  if (!state) throw new Error('useEvidence must be used inside EvidenceProvider');
  return state;
}

/** Evidence chips for a list of sources, wired to the viewer. */
export function Sources({ refs, label, max = 3, withFile }: { refs: SourceRef[]; label?: string | null; max?: number; withFile?: boolean }) {
  const evidence = useEvidence();
  if (refs.length === 0) return null;
  const shown = refs.slice(0, max);
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1">
      {shown.map((ref, i) => (
        <EvidenceChip
          key={`${ref.docId}-${ref.cell ?? ref.start ?? i}`}
          source={ref}
          active={evidence.isActive(ref)}
          onOpen={(r) => evidence.open(r, label ?? null, refs)}
          label={withFile ? placeOf(ref) : undefined}
        />
      ))}
      {refs.length > max ? <span className="text-2xs text-muted">+{refs.length - max}</span> : null}
    </span>
  );
}

/** "Application", "Loss run" and so on read better than a file name inside a sentence. */
export function shortFile(ref: SourceRef): string {
  const name = ref.filename.replace(/\.[a-z0-9]+$/i, '');
  if (ref.kind === 'email') return 'Email';
  if (/schedule|sov|values/i.test(name)) return 'Schedule';
  if (/loss/i.test(name)) return 'Loss run';
  if (/appl/i.test(name)) return 'Application';
  return name.length > 24 ? `${name.slice(0, 22)}…` : name;
}

/** Document and position, e.g. "Application, p. 1". Emails and plain text have no pages. */
export const placeOf = (ref: SourceRef): string => (ref.kind !== 'email' && (ref.cell || ref.page) ? `${shortFile(ref)}, ${sourcePosition(ref)}` : shortFile(ref));

export interface ResolvedCite { id: CiteId; label: string; detail: string; refs: SourceRef[]; ruleId?: string; issueId?: string }

/** Turns a citation id written by an agent into something a person can open. Unknown ids resolve to null and are never shown. */
export function resolveCite(analysis: Analysis, id: CiteId): ResolvedCite | null {
  const kind = id.slice(0, 2);
  const key = id.slice(2);
  switch (kind) {
    case 'F:': {
      const fact = analysis.facts.find((f) => f.id === key);
      return fact ? { id, label: fact.label, detail: fact.display, refs: fact.sources } : null;
    }
    case 'L:': {
      const row = analysis.locations.find((l) => l.id === key);
      if (!row) return null;
      const refs = [row.sources.name ?? row.sources.address, row.sources.building, row.sources.statedTotal].filter((r): r is SourceRef => r !== undefined);
      return { id, label: locationName(row), detail: formatMoney(locationValue(row)), refs };
    }
    case 'C:': {
      const claim = analysis.losses.claims.find((c) => c.id === key);
      return claim ? { id, label: claim.claimNumber ?? 'Claim', detail: claim.description ?? '', refs: [claim.source] } : null;
    }
    case 'I:': {
      const issue = analysis.issues.find((i) => i.id === key);
      return issue ? { id, label: issue.title, detail: issue.detail, refs: issue.evidence, issueId: issue.id } : null;
    }
    case 'R:': {
      const rule = analysis.rules.find((r) => r.ruleId === key);
      return rule ? { id, label: rule.ruleId, detail: rule.title, refs: rule.evidence, ruleId: rule.ruleId } : null;
    }
    case 'T:': {
      const label = { tiv: 'Total insured value', losses: 'Loss statistics' }[key] ?? 'Computed total';
      const refs = key === 'tiv' ? analysis.totals.tivSource : analysis.losses.periods.map((p) => p.source);
      return { id, label, detail: key === 'tiv' ? formatMoney(analysis.totals.tiv) : '', refs };
    }
    default:
      return null;
  }
}
