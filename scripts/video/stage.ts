/**
 * A browser that is being filmed.
 *
 * Frames come from the compositor through the DevTools protocol and are fed to
 * ffmpeg at a constant rate while the page runs at normal speed. The mouse
 * pointer is drawn into the page, because a headless browser has none, and
 * moves the way a hand would. Narration clips are only timed here. Their sound
 * is added afterwards at the moments that were noted.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { chromium, type Browser, type BrowserContext, type CDPSession, type Locator, type Page } from '@playwright/test';

export const FRAME_RATE = 30;
/** The filmed area. The caption strip below it brings the picture to 1920 by 1080. */
export const FILMED = { width: 1920, height: 996 };
const SCALE = 1.25;
const VIEWPORT = { width: FILMED.width / SCALE, height: Math.floor(FILMED.height / SCALE) };

export interface Clip {
  id: string;
  text: string;
  file: string;
  seconds: number;
}

export interface Cue {
  clip: Clip;
  /** Seconds from the start of the film. */
  at: number;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class Stage {
  readonly cues: Cue[] = [];
  private mouse = { x: VIEWPORT.width * 0.62, y: VIEWPORT.height * 0.55 };
  private latest: Buffer | null = null;
  private written = 0;
  private startedAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private speakingUntil = 0;

  private constructor(private readonly browser: Browser, readonly context: BrowserContext, readonly page: Page, private readonly camera: CDPSession, private readonly encoder: ChildProcess, private readonly clips: Map<string, Clip>) {}

  static async open(baseUrl: string, output: string, clips: Clip[]): Promise<Stage> {
    const browser = await chromium.launch({ args: [`--force-device-scale-factor=${SCALE}`, '--hide-scrollbars', '--font-render-hinting=none'] });
    const context = await browser.newContext({ viewport: VIEWPORT, baseURL: baseUrl, acceptDownloads: true });
    await context.addInitScript('globalThis.__name = (fn) => fn');
    await context.addInitScript(drawPointer);
    const page = await context.newPage();
    const camera = await context.newCDPSession(page);
    const encoder = spawn('ffmpeg', [
      '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FRAME_RATE), '-c:v', 'mjpeg', '-i', '-',
      '-vf', `scale=${FILMED.width}:${FILMED.height}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', output,
    ], { stdio: ['pipe', 'inherit', 'inherit'] });
    const stage = new Stage(browser, context, page, camera, encoder, new Map(clips.map((clip) => [clip.id, clip])));
    camera.on('Page.screencastFrame', ({ data, sessionId }) => {
      stage.latest = Buffer.from(data, 'base64');
      void camera.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
    });
    return stage;
  }

  async roll(): Promise<void> {
    await this.camera.send('Page.startScreencast', { format: 'jpeg', quality: 94, maxWidth: 3840, maxHeight: 2160, everyNthFrame: 1 });
    while (!this.latest) await pause(20);
    this.startedAt = performance.now();
    this.timer = setInterval(() => this.expose(), 1000 / FRAME_RATE / 2);
  }

  async cut(): Promise<{ seconds: number; cues: Cue[] }> {
    if (this.timer) clearInterval(this.timer);
    this.expose();
    await this.camera.send('Page.stopScreencast');
    this.encoder.stdin!.end();
    await new Promise<void>((resolve, reject) => this.encoder.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ended with ${code}`)))));
    await this.browser.close();
    return { seconds: this.written / FRAME_RATE, cues: this.cues };
  }

  get now(): number {
    return (performance.now() - this.startedAt) / 1000;
  }

  /** Repeats the latest frame until the film has caught up with the clock. */
  private expose(): void {
    const due = Math.floor(this.now * FRAME_RATE);
    for (; this.written < due; this.written += 1) this.encoder.stdin!.write(this.latest);
  }

  // Sound -------------------------------------------------------------------

  /** Starts a clip once the previous one has ended. Does not wait for its own end, so that things can happen while it plays. */
  async say(id: string, gap = 0.35): Promise<void> {
    const clip = this.clips.get(id);
    if (!clip) throw new Error(`There is no narration called ${id}.`);
    await this.until(this.speakingUntil + gap);
    this.cues.push({ clip, at: this.now });
    this.speakingUntil = this.now + clip.seconds;
  }

  /** Waits until the current clip has ended, plus a moment. */
  silence(extra = 0): Promise<void> {
    return this.until(this.speakingUntil + extra);
  }

  /** Waits until this share of the current clip has played, to act on a particular word. */
  async during(share: number): Promise<void> {
    const cue = this.cues.at(-1);
    if (cue) await this.until(cue.at + cue.clip.seconds * share);
  }

  hold(seconds: number): Promise<void> {
    return pause(seconds * 1000);
  }

  private async until(moment: number): Promise<void> {
    const left = moment - this.now;
    if (left > 0) await pause(left * 1000);
  }

  // Hands -------------------------------------------------------------------

  /** Moves the pointer along a slight curve, faster in the middle than at the ends. */
  async moveTo(target: Locator | { x: number; y: number }): Promise<{ x: number; y: number }> {
    const to = 'x' in target ? target : await this.centerOf(target);
    const from = this.mouse;
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const steps = Math.max(8, Math.round(Math.min(900, 260 + distance * 0.62) / 16));
    const bend = Math.min(40, distance * 0.08);
    const across = distance > 0 ? { x: -(to.y - from.y) / distance, y: (to.x - from.x) / distance } : { x: 0, y: 0 };
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      const arc = Math.sin(Math.PI * eased) * bend;
      await this.page.mouse.move(from.x + (to.x - from.x) * eased + across.x * arc, from.y + (to.y - from.y) * eased + across.y * arc);
      await pause(14);
    }
    this.mouse = to;
    return to;
  }

  async click(target: Locator): Promise<void> {
    const point = await this.moveTo(target);
    await pause(140);
    await this.page.mouse.down();
    await pause(70);
    await this.page.mouse.up();
    // The page may have moved under the pointer. A click that hit nothing would only show much later.
    await this.page.mouse.move(point.x + 0.5, point.y);
    await pause(180);
  }

  async type(target: Locator, text: string, perCharacter = 26): Promise<void> {
    await this.click(target);
    await this.page.keyboard.type(text, { delay: perCharacter });
  }

  /** Scrolls the area under the pointer. */
  async scroll(distance: number, seconds = 0.9): Promise<void> {
    const steps = Math.max(6, Math.round((seconds * 1000) / 16));
    let done = 0;
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      await this.page.mouse.wheel(0, distance * eased - done);
      done = distance * eased;
      await pause(14);
    }
  }

  private async centerOf(target: Locator): Promise<{ x: number; y: number }> {
    await target.waitFor({ state: 'visible' });
    const box = await target.boundingBox();
    if (!box) throw new Error(`${target} is not on the page.`);
    const outside = box.y < 0 || box.y + box.height > VIEWPORT.height;
    if (outside) {
      await target.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      await pause(600);
    }
    const settled = (await target.boundingBox()) ?? box;
    return { x: settled.x + Math.min(settled.width / 2, 220), y: settled.y + settled.height / 2 };
  }
}

/** Runs in every page before anything else. */
function drawPointer(): void {
  const install = () => {
    if (document.getElementById('film-pointer')) return;
    const pointer = document.createElement('div');
    pointer.id = 'film-pointer';
    pointer.setAttribute('aria-hidden', 'true');
    pointer.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;will-change:transform;transform:translate(-100px,-100px)';
    pointer.innerHTML = '<svg width="22" height="26" viewBox="0 0 22 26" style="display:block;filter:drop-shadow(0 1px 2px rgba(15,27,45,.35))"><path d="M2 1.6v19.2l5-4.6 3.1 7.3 3.5-1.5-3.1-7.1h6.7z" fill="#14233b" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const ring = document.createElement('div');
    ring.style.cssText = 'position:fixed;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:2px solid #0b7a6b;z-index:2147483646;pointer-events:none;opacity:0';
    ring.setAttribute('aria-hidden', 'true');
    document.documentElement.append(ring, pointer);
    addEventListener('mousemove', (event) => { pointer.style.transform = `translate(${event.clientX - 2}px,${event.clientY - 1}px)`; }, { capture: true, passive: true });
    addEventListener('mousedown', (event) => {
      const place = `translate(${event.clientX}px,${event.clientY}px)`;
      ring.animate([{ transform: `${place} scale(.4)`, opacity: 0.9 }, { transform: `${place} scale(1.15)`, opacity: 0 }], { duration: 420, easing: 'ease-out' });
    }, { capture: true, passive: true });
  };
  if (document.documentElement) install();
  document.addEventListener('DOMContentLoaded', install);
}
