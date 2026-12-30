import { expect, test } from './app';

const PAGES = ['/', '/inbox', '/my-work', '/review', '/guide', '/audit', '/performance', '/integrations', '/submissions/SUB-10479', '/submissions/SUB-10479?tab=issues', '/submissions/SUB-10482?tab=details', '/submissions/SUB-10482?tab=decision'];

test('no page scrolls sideways', async ({ app, page }) => {
  for (const path of PAGES) {
    await app.open(path);
    await expect(page.locator('main [aria-busy=true], main .animate-pulse')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(1);
  }
});

test('a submission can be opened, read and traced', async ({ app, page }) => {
  await app.open('/inbox');
  await page.getByRole('link', { name: /Delmar Print Works/ }).click();
  await expect(page.getByTestId('suggested-action')).toHaveText('Proceed to quote review');
  await app.tab('Details');
  await page.locator('[data-fact=effective_date]').getByRole('button').first().click();
  await expect(page.getByTestId('pdf-view').getByTestId('evidence-highlight').first()).toBeVisible();
});
