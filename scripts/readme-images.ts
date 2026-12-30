/**
 * Takes the pictures for the README from a running copy of the app.
 *
 *   npx tsx scripts/readme-images.ts --base http://localhost:5181
 */
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, type Page } from '@playwright/test';

const { values } = parseArgs({ options: { base: { type: 'string', default: 'http://localhost:5181' }, only: { type: 'string' } } });
const FOLDER = fileURLToPath(new URL('../docs/images/', import.meta.url));

const PICTURES: Record<string, (page: Page) => Promise<void>> = {
  workspace: async (page) => {
    await actAs(page, 'underwriter');
    await page.goto('/submissions/SUB-10482');
    await page.getByTestId('suggestion').waitFor();
  },
  evidence: async (page) => {
    await page.goto('/submissions/SUB-10482?tab=details');
    await page.getByTestId('fact').and(page.locator('[data-fact="effective_date"]')).getByRole('button').first().click();
    await page.getByTestId('evidence-highlight').first().waitFor();
  },
  changes: async (page) => {
    await page.goto('/submissions/SUB-10479?tab=broker');
    await page.getByTestId('approve-request').click();
    await page.getByTestId('receive-reply').click();
    await page.getByText('Version 2 is ready.').waitFor({ timeout: 90_000 });
    await page.goto('/submissions/SUB-10479?tab=changes');
    await page.getByTestId('change-headline').waitFor();
  },
  decision: async (page) => {
    await page.goto('/submissions/SUB-10453?tab=decision');
    await page.getByTestId('decision-record').first().waitFor();
  },
  audit: async (page) => {
    await actAs(page, 'compliance');
    await page.goto('/audit');
    await page.getByTestId('verify-chain').click();
    await page.getByTestId('integrity').getByText(/Nothing was changed or removed/).waitFor();
  },
};

async function actAs(page: Page, role: string): Promise<void> {
  await page.goto('/');
  await page.getByTestId('persona-switcher').click();
  await page.getByTestId(`persona-${role}`).click();
  await page.waitForTimeout(500);
}

await mkdir(FOLDER, { recursive: true });
const browser = await chromium.launch();
try {
  await Promise.all(Object.entries(PICTURES).filter(([name]) => !values.only || values.only.split(',').includes(name)).map(async ([name, prepare]) => {
    const context = await browser.newContext({ baseURL: values.base, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await prepare(page);
    // Fonts, the drawn PDF page and messages at the edge of the window settle.
    await page.waitForTimeout(6_000);
    await page.screenshot({ path: join(FOLDER, `${name}.png`) });
    await context.close();
    console.log(`docs/images/${name}.png`);
  }));
} finally {
  await browser.close();
}
