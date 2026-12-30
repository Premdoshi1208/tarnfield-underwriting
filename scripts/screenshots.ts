/**
 * Photographs every page at several window sizes and reports what a person
 * would notice: console errors, failed requests, sideways scrolling and text
 * that is cut off without a way to read it.
 *
 *   npx tsx scripts/screenshots.ts --base http://localhost:5180 --out /tmp/shots [--only inbox,overview] [--sizes wide,phone]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { inParallel } from './lib/in-parallel';

const { values } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:5180' },
    out: { type: 'string', default: 'test-results/screenshots' },
    only: { type: 'string' },
    sizes: { type: 'string' },
    full: { type: 'boolean', default: false },
  },
});

const SIZES = {
  wide: { width: 1440, height: 900 },
  laptop: { width: 1280, height: 800 },
  tablet: { width: 834, height: 1112 },
  phone: { width: 390, height: 844 },
} as const;
type Size = keyof typeof SIZES;

interface Shot {
  name: string;
  path: string;
  persona?: string;
  /** Extra steps before the picture is taken. */
  prepare?: (page: Page) => Promise<void>;
}

const FEATURED = { complete: 'SUB-10482', incomplete: 'SUB-10479', conflict: 'SUB-10476', referral: 'SUB-10471', decline: 'SUB-10468', scanned: 'SUB-10474', injected: 'SUB-10473' };

const SHOTS: Shot[] = [
  { name: 'overview', path: '/' },
  { name: 'inbox', path: '/inbox' },
  { name: 'inbox-conflicting', path: '/inbox?view=conflicting' },
  { name: 'my-work', path: '/my-work' },
  { name: 'review', path: '/review', persona: 'daniel.okafor' },
  { name: 'review-senior', path: '/review', persona: 'margaret.liang' },
  { name: 'briefing', path: `/submissions/${FEATURED.complete}` },
  { name: 'briefing-incomplete', path: `/submissions/${FEATURED.incomplete}` },
  { name: 'issues', path: `/submissions/${FEATURED.incomplete}?tab=issues` },
  { name: 'issues-conflict', path: `/submissions/${FEATURED.conflict}?tab=issues` },
  { name: 'facts', path: `/submissions/${FEATURED.complete}?tab=details` },
  { name: 'locations', path: `/submissions/${FEATURED.referral}?tab=details&part=locations` },
  { name: 'claims', path: `/submissions/${FEATURED.scanned}?tab=details&part=claims` },
  { name: 'guide-checks', path: `/submissions/${FEATURED.referral}?tab=guide` },
  { name: 'broker', path: `/submissions/${FEATURED.incomplete}?tab=broker` },
  { name: 'decision', path: `/submissions/${FEATURED.complete}?tab=decision`, persona: 'daniel.okafor' },
  { name: 'decision-over-limit', path: `/submissions/${FEATURED.referral}?tab=decision`, persona: 'daniel.okafor' },
  { name: 'activity', path: `/submissions/${FEATURED.complete}?tab=activity` },
  { name: 'agents', path: `/submissions/${FEATURED.complete}?tab=activity&part=agents` },
  { name: 'injected', path: `/submissions/${FEATURED.injected}?tab=issues` },
  { name: 'guide', path: '/guide' },
  { name: 'audit', path: '/audit', persona: 'elena.vasquez' },
  { name: 'performance', path: '/performance' },
  { name: 'integrations', path: '/integrations' },
  { name: 'new-submission', path: '/inbox', prepare: async (page) => { await page.getByTestId('new-submission').first().click(); await page.getByRole('dialog').waitFor(); } },
];

/** Runs in the page. */
function layoutProblems(): string[] {
  const problems: string[] = [];
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth + 1) problems.push(`page scrolls sideways by ${root.scrollWidth - root.clientWidth}px`);
  for (const element of document.querySelectorAll<HTMLElement>('main *, header *, nav *, [role=dialog] *')) {
    const style = getComputedStyle(element);
    if (!element.offsetParent || style.visibility === 'hidden' || element.closest('.sr-only')) continue;
    const text = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
    if (!text) continue;
    const clipped = style.overflowX === 'hidden' && element.scrollWidth > element.clientWidth + 1;
    const explained = element.title || element.closest('[title]') || element.closest('[aria-label]') || style.textOverflow === 'ellipsis';
    if (clipped && !explained) problems.push(`cut off: "${element.textContent!.trim().slice(0, 60)}"`);
    const box = element.getBoundingClientRect();
    if (box.right > innerWidth + 1 && box.left < innerWidth && !element.closest('[data-scroll-x], .overflow-x-auto, .overflow-auto')) problems.push(`runs off the right edge: "${element.textContent!.trim().slice(0, 60)}"`);
  }
  return [...new Set(problems)].slice(0, 12);
}

/** The page scrolls inside its main area, so the window has to grow for all of it to be in the picture. */
async function growToContent(page: Page): Promise<void> {
  const size = page.viewportSize()!;
  const hidden = await page.evaluate(() => { const main = document.querySelector('main')!; return main.scrollHeight - main.clientHeight; });
  await page.setViewportSize({ width: size.width, height: size.height + Math.max(0, hidden) });
  await settled(page);
}

/** Waits until nothing is loading. The network never goes quiet by itself, because the page keeps a live connection open. */
async function settled(page: Page): Promise<void> {
  // A page first loads its code and then its data, so it has to look finished several times in a row.
  await page.evaluate(async () => {
    const isLoading = () => document.querySelector('main') === null || document.querySelector('[aria-busy=true], .animate-pulse, .animate-spin') !== null || [...document.images].some((image) => !image.complete);
    const deadline = performance.now() + 10_000;
    for (let quiet = 0; quiet < 5 && performance.now() < deadline; quiet = isLoading() ? 0 : quiet + 1) await new Promise((resolve) => { setTimeout(resolve, 100); });
  });
}

type Session = Awaited<ReturnType<BrowserContext['storageState']>>;

/** Pictures share workspaces, because opening one for each would run into the app's own rate limits. */
async function openSession(browser: Browser, persona: string): Promise<Session> {
  const context = await browser.newContext({ baseURL: values.base });
  const opened = await context.request.get('/api/bootstrap');
  if (!opened.ok()) throw new Error(`The app answered ${opened.status()}: ${await opened.text()}`);
  if (persona !== DEFAULT_PERSONA) await context.request.post('/api/persona', { data: { personaId: persona }, headers: { 'x-tarnfield-client': 'web', 'x-persona': DEFAULT_PERSONA } });
  const state = await context.storageState();
  await context.close();
  return state;
}

async function photograph(browser: Browser, storageState: Session, size: Size, shots: Shot[], folder: string): Promise<string[]> {
  const report: string[] = [];
  const context = await browser.newContext({ storageState, viewport: SIZES[size], deviceScaleFactor: 1, reducedMotion: 'reduce', baseURL: values.base, hasTouch: size === 'phone', isMobile: size === 'phone' });
  // The compiler wraps named functions in a helper that does not exist inside the page.
  await context.addInitScript('globalThis.__name = (fn) => fn;');
  const page = await context.newPage();
  let noise: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error' || message.type() === 'warning') noise.push(`${message.type()}: ${message.text().slice(0, 300)}`); });
  page.on('pageerror', (error) => noise.push(`exception: ${error.message.slice(0, 300)}`));
  page.on('response', (response) => { if (response.status() >= 400) noise.push(`${response.status()} ${response.url().slice(0, 160)}`); });
  for (const shot of shots) {
    noise = [];
    await page.setViewportSize(SIZES[size]);
    await page.goto(shot.path);
    await settled(page);
    await shot.prepare?.(page).catch((error: unknown) => noise.push(`preparing failed: ${String(error).split('\n')[0]}`));
    const problems = await page.evaluate(layoutProblems);
    if (values.full) await growToContent(page);
    await page.screenshot({ path: join(folder, `${shot.name}-${size}.png`) });
    for (const line of [...noise, ...problems]) report.push(`${size} ${shot.name}: ${line}`);
  }
  await context.close();
  return report;
}

const DEFAULT_PERSONA = 'priya.raman';
const personaOf = (shot: Shot): string => shot.persona ?? DEFAULT_PERSONA;
/** Pages photographed one after the other in the same tab. */
const SHOTS_PER_TAB = 6;

const only = values.only?.split(',');
const sizes = (values.sizes?.split(',') ?? Object.keys(SIZES)) as Size[];
const shots = SHOTS.filter((shot) => !only || only.includes(shot.name));
await mkdir(values.out, { recursive: true });
const browser = await chromium.launch();
try {
  const jobs = [];
  for (const persona of new Set(shots.map(personaOf))) {
    const group = shots.filter((shot) => personaOf(shot) === persona);
    const shared = group.length <= SHOTS_PER_TAB ? await openSession(browser, persona) : null;
    for (const size of sizes) {
      const session = shared ?? (await openSession(browser, persona));
      for (let from = 0; from < group.length; from += SHOTS_PER_TAB) jobs.push(() => photograph(browser, session, size, group.slice(from, from + SHOTS_PER_TAB), values.out));
    }
  }
  const report = (await inParallel(jobs, 8, (job) => job())).flat();
  await writeFile(join(values.out, 'report.txt'), report.join('\n'));
  console.log(report.length === 0 ? `${shots.length * sizes.length} pictures, nothing to report.` : report.join('\n'));
} finally {
  await browser.close();
}
