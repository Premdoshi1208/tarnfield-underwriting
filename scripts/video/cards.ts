/** Full-screen cards for the parts of the film that are not the application. */
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';

const LOGO = `<svg width="72" height="72" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#0E6B63"/><path d="M5.5 17.5 12.4 8.2a.9.9 0 0 1 1.45 0l3.1 4.2 2-2.7a.9.9 0 0 1 1.45 0l6.1 7.8z" fill="#F7F5F0"/><path d="M5.5 19.9h21M9 23.1h14M12.5 26.3h7" stroke="#BFE3DC" stroke-width="1.9" stroke-linecap="round" fill="none"/></svg>`;

const CARDS = {
  title: `<div class="center rise">${LOGO}<h1>Tarnfield Underwriting Intelligence</h1><p class="lead">From broker submission to decision-ready.</p><p class="fine">AI-generated narration. All companies, people and documents are fictional.</p></div>`,
  problem: `<div class="wide"><h2 class="rise">The first three days of every submission</h2><div class="figures">
    <div class="rise" style="--d:.15s"><b>1,200</b><span>submissions a month, through one shared inbox</span></div>
    <div class="rise" style="--d:1.1s"><b>9</b><span>assistants reading, retyping and chasing documents</span></div>
    <div class="rise" style="--d:2.05s"><b>14</b><span>underwriters waiting for complete files</span></div>
    <div class="rise" style="--d:3s"><b>3 days</b><span>average first response to the broker</span></div></div><p class="fine rise" style="--d:3.4s">Figures from the client brief.</p></div>`,
  pilot: `<div class="wide"><h2 class="rise">A pilot that has to earn its place</h2><div class="steps">
    <div class="rise" style="--d:.15s"><i>2 weeks</i><b>Learn</b><span>Follow real submissions. Measure where they wait. Agree what correct means.</span></div>
    <div class="rise" style="--d:.9s"><i>6 weeks</i><b>Shadow</b><span>The agents prepare real files. Nobody acts on the result. Every difference is reviewed.</span></div>
    <div class="rise" style="--d:1.65s"><i>8 weeks</i><b>Pilot</b><span>Two assistants and three underwriters, one line of business, a few brokers.</span></div></div>
    <p class="fine rise" style="--d:2s">Durations are planning estimates.</p></div>`,
  close: `<div class="center rise">${LOGO}<h1>Brokers hear back sooner.<br>People still decide.</h1><p class="lead">Tarnfield Underwriting Intelligence</p><p class="fine">Demonstration on synthetic data with a simulated policy system. AI-generated narration.</p></div>`,
} as const;

export type CardId = keyof typeof CARDS;

/** Shows a card, or moves from one to the next. */
export async function showCard(page: Page, id: CardId): Promise<void> {
  const font = (await readFile(new URL('../../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', import.meta.url))).toString('base64');
  await page.setContent(`<!doctype html><style>
    @font-face { font-family: Geist; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 100 900; }
    * { box-sizing: border-box; margin: 0; }
    html { background: #14233b; }
    body { height: 100vh; display: grid; place-items: center; background: #14233b; color: #fff; font-family: Geist; transition: opacity .35s ease; }
    .center { text-align: center; } .center svg { margin-bottom: 30px; }
    h1 { font-size: 52px; line-height: 1.16; font-weight: 600; letter-spacing: -.02em; }
    h2 { font-size: 38px; font-weight: 600; letter-spacing: -.015em; margin-bottom: 52px; }
    .lead { margin-top: 18px; font-size: 25px; color: #bfe3dc; } .fine { margin-top: 46px; font-size: 17px; color: #a9b6c8; }
    .wide { width: 1240px; }
    .figures { display: grid; grid-template-columns: repeat(4, 1fr); gap: 44px; }
    .figures b { display: block; font-size: 66px; line-height: 1; font-weight: 600; letter-spacing: -.03em; font-feature-settings: 'tnum'; }
    .figures span { display: block; margin-top: 16px; font-size: 20px; line-height: 1.42; color: #c9d3e0; }
    .steps { display: grid; grid-template-columns: 2fr 6fr 8fr; gap: 14px; }
    .steps > div { border-top: 4px solid #5fc0b3; padding-top: 20px; }
    .steps i { font-style: normal; font-size: 18px; color: #a9b6c8; } .steps b { display: block; margin: 4px 0 12px; font-size: 32px; font-weight: 600; }
    .steps span { display: block; max-width: 420px; font-size: 19px; line-height: 1.45; color: #c9d3e0; }
    .rise { opacity: 0; animation: rise .55s cubic-bezier(.2,.7,.3,1) var(--d, 0s) forwards; }
    @keyframes rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
  </style>${CARDS[id]}`);
  await page.evaluate(() => document.fonts.ready);
}

/** The card gives way to the color of the application, so that opening it does not flash. */
export async function leaveCard(page: Page): Promise<void> {
  await page.evaluate(() => { document.documentElement.style.background = '#f7f5f0'; document.documentElement.style.transition = 'background .35s ease'; document.body.style.opacity = '0'; });
  await page.waitForTimeout(380);
}
