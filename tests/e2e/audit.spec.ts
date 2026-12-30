import { expect, test } from './app';

test('the log can be filtered, checked and exported', async ({ app, page }) => {
  await app.open('/audit');
  const events = page.getByTestId('audit-event');
  await expect(events.first()).toBeVisible();
  await page.getByLabel('Category').selectOption({ label: 'Decisions' });
  await expect(events.first()).toContainText(/quoted|declined|referred|returned/i);
  await page.getByLabel('Submission reference').fill('SUB-10451');
  await expect(events).toHaveCount(1);
  await events.first().getByRole('button').click();
  await expect(events.first()).toContainText('Previous hash');

  await page.getByTestId('verify-chain').click();
  await expect(page.getByTestId('integrity')).toContainText(/The log is intact.*[\d,]+ events.*checked/);

  await page.getByRole('button', { name: 'Export' }).click();
  const exported = await app.downloaded(() => page.getByRole('menuitem', { name: 'Audit events (CSV)' }).click());
  const lines = exported.bytes.toString('utf8').trim().split('\r\n');
  expect(lines.length).toBeGreaterThan(300);
  expect(lines[0]).toMatch(/hash/i);
});

test('a date can be typed, and a link brings the filters back', async ({ app, page }) => {
  await app.open('/audit');
  const from = page.getByLabel('From', { exact: true });
  await from.focus();
  await page.keyboard.type('12282026', { delay: 60 });
  await expect(from).toHaveValue('2026-12-28');
  await page.getByLabel('to', { exact: true }).fill('2026-12-30');
  await page.getByLabel('Search events').fill('guide');
  await expect(page).toHaveURL(/from=2026-12-28&to=2026-12-30&q=guide/);
  await page.reload();
  await expect(from).toHaveValue('2026-12-28');
  await expect(page.getByLabel('Search events')).toHaveValue('guide');
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(from).toHaveValue('');
  await expect(page).toHaveURL(/\/audit$/);
});

test('every decision has a report', async ({ app, page }) => {
  await app.open('/audit?tab=decisions');
  const rows = page.getByTestId('decision-row');
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(10);
  const report = await app.downloaded(() => rows.first().getByRole('button', { name: 'Report' }).click());
  expect(report.bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(report.bytes.length).toBeGreaterThan(5_000);
});

test('a decision keeps the guide version it was made under', async ({ app, page }) => {
  await app.open('/guide');
  await app.actAs('senior_underwriter');
  await page.getByTestId('edit-guide').click();
  await page.getByLabel('Limit for PR-06').fill('six');
  await expect(page.getByRole('button', { name: 'Publish' })).toBeDisabled();
  await page.getByLabel('Limit for PR-06').fill('6M');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByRole('dialog')).toContainText('Limit: from $7,500,000 to $6,000,000');
  await page.getByLabel('What changed and why').fill('Lowered the threshold after two severe fires.');
  await page.getByTestId('publish-guide').click();
  await expect(page.getByLabel('Guide version', { exact: true })).toHaveValue('2026.3');
  await page.goto('/submissions/SUB-10451?tab=decision');
  await expect(page.getByTestId('decision-record').first()).toContainText('guide 2026.2');
});
