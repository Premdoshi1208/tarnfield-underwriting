/** Joins the film, the narration and the captions into one file. */
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { FILMED, FRAME_RATE, type Cue } from './stage';

const run = promisify(execFile);
const ffmpeg = (...args: string[]) => run('ffmpeg', ['-y', '-loglevel', 'error', ...args], { maxBuffer: 64 * 1024 * 1024 });

const STRIP = { width: 1920, height: 1080 - FILMED.height };
const SAMPLE_RATE = 24_000;
const MAX_CAPTION = 96;

export interface Caption {
  from: number;
  to: number;
  text: string;
}

/** Splits what is said into readable pieces, and gives each the share of the clip that it takes to say. */
export function captionsFor(cues: Cue[]): Caption[] {
  return cues.flatMap(({ clip, at }) => {
    const pieces = splitForReading(clip.text);
    const total = pieces.reduce((sum, piece) => sum + piece.length, 0);
    let spoken = 0;
    return pieces.map((text) => {
      const from = at + (clip.seconds * spoken) / total;
      spoken += text.length;
      return { from, to: at + (clip.seconds * spoken) / total, text };
    });
  });
}

function splitForReading(text: string): string[] {
  const pieces: string[] = [];
  for (const sentence of text.match(/[^.!?]+(?:[.!?](?=\d)[^.!?]*)*[.!?]*\s*/g) ?? [text]) {
    let rest = sentence.trim();
    while (rest.length > MAX_CAPTION) {
      const window = rest.slice(0, MAX_CAPTION);
      const balanced = Math.floor(rest.length / Math.ceil(rest.length / MAX_CAPTION));
      const comma = window.lastIndexOf(', ');
      const cut = comma > MAX_CAPTION * 0.4 ? comma + 1 : (rest.indexOf(' ', balanced) + 1 || window.lastIndexOf(' '));
      const at = cut > 0 && cut <= MAX_CAPTION ? cut : window.lastIndexOf(' ');
      pieces.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) pieces.push(rest);
  }
  return pieces;
}

const timestamp = (seconds: number) => {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const part = (value: number, digits = 2) => String(value).padStart(digits, '0');
  return `${part(Math.floor(ms / 3_600_000))}:${part(Math.floor(ms / 60_000) % 60)}:${part(Math.floor(ms / 1000) % 60)},${part(ms % 1000, 3)}`;
};

export const toSrt = (captions: Caption[]) => captions.map(({ from, to, text }, i) => `${i + 1}\n${timestamp(from)} --> ${timestamp(Math.max(to - 0.04, from + 0.5))}\n${text}\n`).join('\n');

/** Places every clip on one silent track. */
async function mixNarration(cues: Cue[], seconds: number, output: string): Promise<void> {
  const track = new Int16Array(Math.ceil(seconds * SAMPLE_RATE));
  for (const { clip, at } of cues) {
    const wav = await readFile(clip.file);
    const samples = wav.subarray(wav.indexOf('data') + 8);
    const start = Math.round(at * SAMPLE_RATE);
    for (let i = 0; i + 1 < samples.length && start + i / 2 < track.length; i += 2) track[start + i / 2] = samples.readInt16LE(i);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + track.byteLength, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22); header.writeUInt32LE(SAMPLE_RATE, 24); header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(track.byteLength, 40);
  await writeFile(output, Buffer.concat([header, Buffer.from(track.buffer)]));
}

/** One picture of the strip per caption, joined into a silent film of its own. */
async function filmCaptions(captions: Caption[], seconds: number, folder: string): Promise<string> {
  await mkdir(folder, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: STRIP });
  const font = (await readFile(new URL('../../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', import.meta.url))).toString('base64');
  await page.setContent(`<style>
    @font-face { font-family: Geist; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 100 900; }
    body { margin: 0; height: ${STRIP.height}px; background: #14233b; color: #fff; font: 500 30px/1.25 Geist; display: grid; grid-template-columns: 250px 1fr 250px; align-items: center; }
    #brand { padding-left: 32px; font-size: 18px; font-weight: 600; letter-spacing: .14em; color: #9fd3c9; }
    #text { text-align: center; text-wrap: balance; }
    #note { padding-right: 32px; text-align: right; font-size: 17px; color: #a9b4c6; }
  </style><div id="brand">TARNFIELD</div><div id="text"></div><div id="note">AI-generated narration</div>`);
  await page.evaluate(() => document.fonts.ready);
  const list: string[] = [];
  let shown = 0;
  let at = 0;
  const show = async (text: string, until: number) => {
    const frames = Math.round(until * FRAME_RATE) - Math.round(at * FRAME_RATE);
    at = until;
    if (frames <= 0) return;
    const file = join(folder, `strip-${String(shown++).padStart(4, '0')}.png`);
    await page.locator('#text').evaluate((element, value) => { element.textContent = value; }, text);
    await page.screenshot({ path: file });
    list.push(`file '${file}'`, `duration ${(frames / FRAME_RATE).toFixed(5)}`);
  };
  for (const { from, to, text } of captions) {
    await show('', from);
    await show(text, to);
  }
  await show('', seconds);
  await browser.close();
  const index = join(folder, 'strips.txt');
  await writeFile(index, [...list, list.at(-2)!].join('\n'));
  return index;
}

export async function compose(film: string, cues: Cue[], seconds: number, work: string, output: string, srt: string): Promise<Caption[]> {
  const captions = captionsFor(cues);
  const narration = join(work, 'narration.wav');
  const [, strips] = await Promise.all([mixNarration(cues, seconds, narration), filmCaptions(captions, seconds, join(work, 'strips')), writeFile(srt, toSrt(captions))]);
  await ffmpeg(
    '-i', film, '-f', 'concat', '-safe', '0', '-i', strips, '-i', narration,
    '-filter_complex', `[0:v]pad=1920:1080:0:0:color=0x14233b[base];[1:v]fps=${FRAME_RATE},format=yuv420p[strip];[base][strip]overlay=0:${FILMED.height}:shortest=0:eof_action=repeat[v];[2:a]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[a]`,
    '-map', '[v]', '-map', '[a]', '-t', seconds.toFixed(3), '-r', String(FRAME_RATE),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-movflags', '+faststart',
    '-metadata', 'title=Tarnfield Underwriting Intelligence', '-metadata', 'comment=Narration generated locally with Chatterbox TTS voice cloning (AI-generated narration).', output,
  );
  return captions;
}
