import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ParsedDocument } from '../../../../shared/domain';
import { openPdf, pdfjs } from '../../../lib/pdfjs';
import { ErrorState } from '../../../ui/feedback';
import { cn } from '../../../ui/cn';
import type { EvidenceSelection } from '../evidence';
import { boxesFor, type Mark } from './marks';

const LETTER = { width: 612, height: 792 };

export default function PdfView({ url, parsed, selection, marks, zoom, onMark }: {
  url: string; parsed: ParsedDocument; selection: EvidenceSelection | null; marks: Mark[]; zoom: number; onMark: (mark: Mark) => void;
}) {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [available, setAvailable] = useState(0);
  const [drawn, setDrawn] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    let stale = false;
    const task = openPdf({ url, withCredentials: true });
    task.promise.then((d) => { if (!stale) setDoc(d); }).catch(() => { if (!stale) setFailed(true); });
    return () => { stale = true; setDoc(null); setDrawn(new Set()); void task.destroy(); };
  }, [url, attempt]);
  const retry = useCallback(() => { setFailed(false); setAttempt((n) => n + 1); }, []);
  const onDrawn = useCallback((page: number) => setDrawn((pages) => (pages.has(page) ? pages : new Set(pages).add(page))), []);

  useEffect(() => {
    if (!scroller) return;
    const observer = new ResizeObserver(([entry]) => setAvailable(Math.floor(entry!.contentRect.width)));
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [scroller]);

  const pages = parsed.pages?.length ? parsed.pages : [{ page: 1, ...LETTER }];
  const width = Math.max(240, Math.min(available - 32, 940)) * zoom;
  const selected = useMemo(() => (selection ? boxesFor(selection.ref, parsed) : []), [selection, parsed]);
  const markBoxes = useMemo(() => marks.map((m) => ({ mark: m, boxes: boxesFor(m.ref, parsed) })), [marks, parsed]);

  // Bring the evidence into the upper third of the pane, once per request.
  const shown = useRef(0);
  useEffect(() => {
    if (!scroller || !selection || available === 0 || shown.current === selection.nonce) return;
    shown.current = selection.nonce;
    const target = selected[0] ?? { page: selection.ref.page ?? 1, box: [0, 0, 0, 0] as const };
    const page = scroller.querySelector<HTMLElement>(`[data-page="${target.page}"]`);
    if (!page) return;
    const top = page.offsetTop + target.box[1] * page.offsetHeight - scroller.clientHeight * 0.3;
    const left = Math.max(0, page.offsetLeft + target.box[0] * page.offsetWidth - 48);
    scroller.scrollTo({ top: Math.max(0, top), left: width > available ? left : 0, behavior: 'smooth' });
  }, [scroller, selection, selected, available, width]);

  if (failed) return <ErrorState title="The PDF could not be displayed" message="The extracted text is still available. Switch to Text above, or download the original." onRetry={retry} />;

  return (
    <div ref={setScroller} data-testid="pdf-view" className="scroll-slim relative h-full overflow-auto bg-[#e9e6de]">
      <div className="mx-auto flex w-max min-w-full flex-col items-center gap-4 px-4 py-4">
        {pages.map((p) => (
          <div key={p.page} data-page={p.page} style={{ width, aspectRatio: `${p.width} / ${p.height}` }} className="relative shrink-0 bg-white shadow-pop">
            {doc ? <PageCanvas doc={doc} page={p.page} width={width} root={scroller} onDrawn={onDrawn} /> : null}
            {/* Marks without the text under them mean nothing, so they wait for the page. */}
            {drawn.has(p.page) ? markBoxes.map(({ mark, boxes }) => boxes.filter((b) => b.page === p.page).map(({ box }, i) => (
              <button
                key={`${mark.key}-${i}`}
                type="button"
                tabIndex={-1}
                title={mark.label}
                aria-label={mark.label}
                onClick={() => onMark(mark)}
                style={place(box, 0.0015)}
                className="absolute border-b-2 border-teal-bright/70 transition-colors hover:bg-teal-bright/20"
              />
            ))) : null}
            {drawn.has(p.page) ? selected.filter((b) => b.page === p.page).map(({ box }, i) => (
              <div key={`${selection?.nonce}-${i}`} data-testid="evidence-highlight" style={place(box, 0.004)} className="pointer-events-none absolute animate-mark rounded-xs bg-[#ffd75e]/45 mix-blend-multiply ring-2 ring-[#d79a1e]" />
            )) : null}
            {drawn.has(p.page) && selection?.label && selected[0]?.page === p.page ? <Flag box={selected[0].box} label={selection.label} /> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function place([x0, y0, x1, y1]: readonly [number, number, number, number], pad: number) {
  const py = pad * 0.75;
  return { left: `${(x0 - pad) * 100}%`, top: `${(y0 - py) * 100}%`, width: `${(x1 - x0 + pad * 2) * 100}%`, height: `${(y1 - y0 + py * 2) * 100}%` };
}

/** Names the fact at the spot, so the page and the fact list read as one thing. */
function Flag({ box, label }: { box: [number, number, number, number]; label: string }) {
  const below = box[1] < 0.05;
  const right = box[0] > 0.6;
  return (
    <span
      style={{ top: `${(below ? box[3] : box[1]) * 100}%`, ...(right ? { right: `${(1 - box[2]) * 100}%` } : { left: `${box[0] * 100}%` }) }}
      className={cn('pointer-events-none absolute z-10 max-w-60 animate-rise truncate rounded-sm bg-navy px-1.5 py-0.5 text-2xs font-medium text-white shadow-pop', below ? 'mt-1.5' : '-mt-1.5 -translate-y-full')}
    >
      {label}
    </span>
  );
}

/** Draws a page once it is close to the visible area. */
function PageCanvas({ doc, page, width, root, onDrawn }: { doc: pdfjs.PDFDocumentProxy; page: number; width: number; root: HTMLElement | null; onDrawn: (page: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(page === 1);

  useEffect(() => {
    const el = canvas.current;
    if (!el || near) return;
    const observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setNear(true); }, { root, rootMargin: '800px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [near, root]);

  useEffect(() => {
    if (!near || width < 1) return;
    let stale = false;
    let task: pdfjs.RenderTask | null = null;
    const timer = setTimeout(async () => {
      try {
        const p = await doc.getPage(page);
        const el = canvas.current;
        if (stale || !el) return;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = p.getViewport({ scale: (width / p.getViewport({ scale: 1 }).width) * ratio });
        el.width = Math.floor(viewport.width);
        el.height = Math.floor(viewport.height);
        task = p.render({ canvas: el, viewport });
        await task.promise;
        if (!stale) onDrawn(page);
      } catch (error) {
        if (stale || error instanceof pdfjs.RenderingCancelledException) return;
        console.warn('Page could not be drawn', page);
        onDrawn(page);
      }
    }, 30);
    return () => { stale = true; clearTimeout(timer); task?.cancel(); };
  }, [doc, page, width, near, onDrawn]);

  return <canvas ref={canvas} aria-label={`Page ${page}`} role="img" className="absolute inset-0 size-full" />;
}
