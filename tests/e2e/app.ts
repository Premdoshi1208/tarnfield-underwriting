/** Opens the app the way a visitor does, and fails a test when the browser reports a problem. */
import { randomInt } from 'node:crypto';
import { test as base, expect, type Page } from '@playwright/test';

export const PEOPLE = {
  assistant: 'Priya Raman',
  underwriter: 'Daniel Okafor',
  senior_underwriter: 'Margaret Liang',
  compliance: 'Elena Vasquez',
} as const;
type Role = keyof typeof PEOPLE;

export type Tab = 'briefing' | 'changes' | 'issues' | 'details' | 'guide' | 'broker' | 'decision' | 'activity';

export class App {
  constructor(readonly page: Page) {}

  async open(path = '/'): Promise<void> {
    await this.page.goto(path);
    await expect(this.page.locator('main')).toBeVisible();
    await expect(this.page.getByTestId('persona-switcher')).toBeVisible();
  }

  openSubmission(id: string, tab: Tab = 'briefing'): Promise<void> {
    return this.open(`/submissions/${id}?tab=${tab}`);
  }

  async tab(name: string): Promise<void> {
    await this.page.getByRole('tablist', { name: 'Workspace' }).getByRole('tab', { name: new RegExp(`^${name}`) }).click();
  }

  async actAs(role: Role): Promise<void> {
    await this.page.getByTestId('persona-switcher').click();
    await this.page.getByTestId(`persona-${role}`).click();
    await expect(this.page.getByTestId('persona-switcher')).toContainText(PEOPLE[role]);
  }

  /** Waits for the agents to finish the given version. */
  async prepared(version: number): Promise<void> {
    await expect(this.page.getByText(version === 1 ? 'The briefing is ready.' : `Version ${version} is ready.`)).toBeVisible({ timeout: 45_000 });
  }

  async decide(type: string, { reason, override }: { reason: string; override?: string }): Promise<void> {
    const { page } = this;
    await page.getByTestId(`decide-${type}`).click();
    if (override) await page.getByTestId('override-reason').fill(override);
    await page.getByTestId('decision-reason').fill(reason);
    for (const item of await page.getByRole('group', { name: 'Open items' }).getByRole('checkbox').all()) await item.check();
    await page.getByTestId('review-decision').click();
    await page.getByTestId('confirm-decision').click();
    await expect(page.getByTestId('decision-record').first()).toBeVisible();
  }

  async downloaded(action: () => Promise<unknown>): Promise<{ name: string; bytes: Buffer }> {
    const [download] = await Promise.all([this.page.waitForEvent('download'), action()]);
    const chunks: Buffer[] = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer);
    return { name: download.suggestedFilename(), bytes: Buffer.concat(chunks) };
  }

  /** Calls the API with this visitor's session, as code outside the interface would. */
  async call(method: 'GET' | 'POST', path: string, body?: unknown, headers: Record<string, string> = {}) {
    return this.page.evaluate(async ([verb, url, data, extra]) => {
      const response = await fetch(url, { method: verb, headers: { 'x-tarnfield-client': 'web', 'content-type': 'application/json', ...extra }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
      return { status: response.status, body: await response.json().catch(() => null) as { error?: { code: string; message: string } } & Record<string, unknown> };
    }, [method, path, body, headers] as const);
  }
}

/** Requests that a test expects to fail are named by the test itself. */
export const test = base.extend<{ app: App; expectedFailures: RegExp | null }>({
  expectedFailures: [null, { option: true }],
  // Every local test looks like a different network, because a network may only open a few workspaces a minute.
  extraHTTPHeaders: async ({ baseURL }, use) => { await use(baseURL?.includes('localhost') ? { 'cf-connecting-ip': `203.0.${randomInt(256)}.${randomInt(256)}` } : {}); },
  app: async ({ page, expectedFailures }, use) => {
    const problems: string[] = [];
    const isExpected = (text: string) => expectedFailures?.test(text) ?? false;
    page.on('pageerror', (error) => problems.push(`exception: ${error.message}`));
    page.on('response', (response) => { if (response.status() >= 400 && !isExpected(response.url())) problems.push(`${response.status()} ${response.url()}`); });
    page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text()) && !isExpected(message.text())) problems.push(`console: ${message.text()}`); });
    await use(new App(page));
    expect(problems).toEqual([]);
  },
});

export { expect };
