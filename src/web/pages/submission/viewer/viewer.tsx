import { ChevronLeft, ChevronRight, Download, FileX2, Minus, Paperclip, Plus, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { Analysis, DocumentRecord, SubmissionDetail } from '../../../../shared/domain';
import { formatBytes } from '../../../../shared/format';
import { useDocument } from '../../../lib/queries';
import { Badge } from '../../../ui/badge';
import { IconButton } from '../../../ui/button';
import { cn } from '../../../ui/cn';
import { DOC_CLASS_LABEL, DocIcon, sourcePosition } from '../../../ui/domain';
import { EmptyState, ErrorState, Spinner } from '../../../ui/feedback';
import { Segmented } from '../../../ui/form';
import { Tooltip } from '../../../ui/overlay';
import { useOpenTabInView } from '../../../ui/tabs';
import { useEvidence } from '../evidence';
import { sameSpot } from '../same-spot';
import { AddDocuments } from './add-documents';
import { marksFor } from './marks';
import { SheetView } from './sheet-view';
import { TextView } from './text-view';

const PdfView = lazy(() => import('./pdf-view'));

const ORDER: Record<string, number> = { broker_correspondence: 0, application: 1, schedule_of_values: 2, loss_run: 3, supporting: 4, unrelated: 5 };

export function sortDocuments(documents: DocumentRecord[]): DocumentRecord[] {
  return [...documents].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt) || (ORDER[a.classification?.docClass ?? ''] ?? 9) - (ORDER[b.classification?.docClass ?? ''] ?? 9));
}

/** `onBack` is given while the documents take the place of the review. */
export function DocumentViewer({ detail, onBack }: { detail: SubmissionDetail; onBack?: (() => void) | undefined }) {
  const { documents, analysis } = detail;
  const evidence = useEvidence();
  const ordered = useMemo(() => sortDocuments(documents), [documents]);
  const fallback = ordered.find((d) => d.classification?.docClass === 'application') ?? ordered.find((d) => d.kind !== 'email') ?? ordered[0];
  const record = ordered.find((d) => d.id === evidence.docId) ?? fallback;
  const tabs = useOpenTabInView(record?.id ?? '');

  return (
    <section aria-label="Documents" className="flex h-full min-h-0 flex-col bg-surface">
      <div className="flex shrink-0 border-b border-line bg-raised">
        {onBack ? <BackToReview onBack={onBack} /> : null}
        <div ref={tabs} role="tablist" aria-label="Submission documents" className="scroll-slim relative flex min-w-0 flex-1 items-stretch overflow-x-auto scroll-smooth">
          {ordered.map((d) => {
            const active = d === record;
            const label = d.classification ? DOC_CLASS_LABEL[d.classification.docClass] : d.filename;
            return (
              <button
                key={d.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={`${d.filename}, ${formatBytes(d.bytes)}`}
                onClick={() => evidence.showDocument(d.id)}
                className={cn('relative flex h-10 shrink-0 items-center gap-1.5 border-r border-line px-3 text-xs font-medium text-muted outline-offset-[-2px] transition-colors hover:bg-surface hover:text-ink', active && 'bg-surface text-ink after:absolute after:inset-x-0 after:top-0 after:h-0.5 after:bg-teal')}
              >
                <DocIcon kind={d.kind} size={13} />
                {label}
                {d.source === 'broker_reply' ? <Badge tone="teal" className="h-4 px-1">New</Badge> : null}
                {d.parseStatus === 'failed' ? <Badge tone="red" className="h-4 px-1">Unreadable</Badge> : null}
              </button>
            );
          })}
        </div>
        <AddDocuments detail={detail} />
      </div>
      {record ? <DocumentPane key={record.id} record={record} analysis={analysis} />
        : <EmptyState icon={Paperclip} title="No documents yet" className="my-auto">Attach the application, schedule of values and loss runs to prepare this submission.</EmptyState>}
    </section>
  );
}

function BackToReview({ onBack }: { onBack: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  // The control that opened the documents is out of sight now, so the keyboard continues here.
  useEffect(() => { button.current?.focus({ preventScroll: true }); }, []);
  return <button ref={button} type="button" aria-label="Back to review" onClick={onBack} className="flex h-10 shrink-0 items-center gap-1 border-r border-line pr-3 pl-2 text-xs font-medium text-teal outline-offset-[-2px] transition-colors hover:bg-surface"><ChevronLeft size={14} strokeWidth={1.9} aria-hidden />Review</button>;
}

function DocumentPane({ record, analysis }: { record: DocumentRecord; analysis: Analysis | null }) {
  const evidence = useEvidence();
  const { data, error, refetch } = useDocument(record.id);
  const [mode, setMode] = useState<'original' | 'text'>('original');
  const [zoom, setZoom] = useState(1);
  const selection = evidence.selection?.ref.docId === record.id ? evidence.selection : null;
  const marks = useMemo(() => marksFor(analysis, record.id), [analysis, record.id]);
  const isPdf = record.kind === 'pdf';
  const isSheet = record.kind === 'xlsx' || record.kind === 'csv';
  const showOriginal = mode === 'original';
  const parsed = data?.parsed;

  return (
    <>
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3">
        <span className="ref min-w-0 truncate text-ink-2" title={record.filename}>{record.filename}</span>
        {record.textQuality === 'ocr' ? <Tooltip content="This file is a scan. Its text was recognized with OCR, so values from it are marked with lower confidence and should be checked against the image."><button type="button" className="cursor-help rounded-sm"><Badge tone="amber">Scanned, read with OCR</Badge></button></Tooltip> : null}
        <span className="ml-auto flex shrink-0 items-center gap-0.5">
          {isPdf && showOriginal ? (
            <>
              <IconButton size="sm" icon={Minus} label="Zoom out" disabled={zoom <= 0.75} onClick={() => setZoom((z) => Math.max(0.75, z - 0.25))} />
              <span className="num w-9 text-center text-2xs text-muted">{Math.round(zoom * 100)}%</span>
              <IconButton size="sm" icon={Plus} label="Zoom in" disabled={zoom >= 2.5} onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))} />
            </>
          ) : null}
          {isPdf || isSheet ? <span className="mx-1.5"><Segmented size="sm" label="Document view" value={mode} onChange={setMode} options={[{ value: 'original', label: 'Original' }, { value: 'text', label: 'Text' }]} /></span> : null}
          {record.kind !== 'email' ? <a href={record.url} download={record.filename} title="Download the original file" aria-label={`Download ${record.filename}`} className="inline-flex size-6.5 items-center justify-center rounded-md text-muted hover:bg-sunken hover:text-ink"><Download size={14} strokeWidth={1.8} aria-hidden /></a> : null}
        </span>
      </div>
      <div className="relative min-h-0 flex-1">
        {error && !data ? <ErrorState title="This document could not be opened" message={error.message} onRetry={() => void refetch()} />
          : record.parseStatus === 'failed' && !isPdf ? <EmptyState icon={FileX2} title="This file could not be read">{record.parseError ?? 'The format is damaged or not supported.'} Download it to check it by hand, or ask the broker for a new copy.</EmptyState>
          : !parsed ? <div className="flex h-full items-center justify-center"><Spinner label="Opening document" /></div>
          : isPdf && showOriginal ? (
            <Suspense fallback={<div className="flex h-full items-center justify-center"><Spinner label="Opening document" /></div>}>
              <PdfView url={record.url} parsed={parsed} selection={selection} marks={marks} zoom={zoom} onMark={(m) => evidence.open(m.ref, m.label.split(':')[0]!, m.siblings)} />
            </Suspense>
          ) : isSheet && showOriginal ? <SheetView parsed={parsed} selection={selection} marks={marks} onMark={(m) => evidence.open(m.ref, m.label.split(':').at(-1)!.trim(), m.siblings)} />
          : <TextView parsed={parsed} selection={selection} email={record.kind === 'email'} />}
      </div>
      {selection ? <EvidenceBar /> : null}
    </>
  );
}

/** Verbatim quote of the selected evidence, with a way through the other places it appears. */
function EvidenceBar() {
  const { selection, open, clear } = useEvidence();
  const index = selection ? selection.siblings.findIndex((s) => sameSpot(s, selection.ref)) : -1;
  const total = selection?.siblings.length ?? 0;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) clear(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clear]);
  if (!selection) return null;
  const step = (delta: number) => {
    const next = selection.siblings[(index + delta + total) % total];
    if (next) open(next, selection.label, selection.siblings);
  };
  return (
    <div role="status" data-testid="evidence-bar" className="flex shrink-0 items-center gap-2 border-t border-line bg-[#fffaf0] px-3 py-1.5">
      <span aria-hidden className="h-7 w-1 shrink-0 rounded-full bg-[#e0a52c]" />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-xs font-medium text-ink">{selection.label ?? 'Evidence'} <span className="font-normal text-muted">{sourcePosition(selection.ref)}</span></p>
        <p className="truncate text-xs text-ink-2" title={selection.ref.quote}>"{selection.ref.quote}"</p>
      </div>
      {total > 1 ? (
        <span className="flex shrink-0 items-center">
          <IconButton size="sm" icon={ChevronLeft} label="Previous source" onClick={() => step(-1)} />
          <span className="num text-2xs text-muted">{index + 1} of {total}</span>
          <IconButton size="sm" icon={ChevronRight} label="Next source" onClick={() => step(1)} />
        </span>
      ) : null}
      <IconButton size="sm" icon={X} label="Clear highlight" onClick={clear} />
    </div>
  );
}
