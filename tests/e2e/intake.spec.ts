import type { Locator } from '@playwright/test';
import { expect, test } from './app';

const PDF = 'application/pdf';

async function fillEmail(dialog: Locator, insured: string): Promise<void> {
  await dialog.getByLabel('Sender').fill('Jordan Ellis');
  await dialog.getByLabel('Address').fill('jordan@example.com');
  await dialog.getByLabel('Broker company').fill('Ellis Risk Advisors');
  await dialog.getByLabel('Subject').fill(`New submission: ${insured}`);
  await dialog.getByLabel('Email body').fill(`Please quote property and general liability for ${insured} from March 1, 2027.`);
  await dialog.getByLabel('Prepare it straight away').uncheck();
}

test('a sample package is received, prepared and explained', async ({ app, page }) => {
  await app.open('/inbox');
  await page.getByTestId('new-submission').first().click();
  await page.getByRole('tab', { name: 'Sample packages' }).click();
  await page.getByTestId('sample').first().getByRole('button', { name: /Receive/ }).click();
  await expect(page).toHaveURL(/\/submissions\/SUB-10489/);
  await expect(page.getByTestId('run-timeline')).toBeVisible();
  await app.prepared(1);
  await expect(page.getByTestId('suggested-action')).toBeVisible();
  await page.goto('/inbox?view=open');
  await expect(page.getByTestId('inbox-row').filter({ hasText: 'SUB-10489' })).toHaveCount(1);
});

test('files that cannot be used are refused with a reason, and the rest is kept', async ({ app, page }) => {
  await app.open('/inbox');
  await page.getByTestId('new-submission').first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'Paste or upload' }).click();
  await page.getByTestId('file-input').setInputFiles([
    { name: 'broken.pdf', mimeType: PDF, buffer: Buffer.from('%PDF-1.7\nthis is not a real document') },
    { name: 'empty.pdf', mimeType: PDF, buffer: Buffer.alloc(0) },
    { name: 'macro.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') },
    { name: 'disguised.pdf', mimeType: PDF, buffer: Buffer.from('MZ\u0000\u0001 a program, not a document') },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Named insured: Harbor Lane Bakery, Inc.\nRequested effective date: March 1, 2027\n') },
  ]);
  await expect(dialog.getByText('macro.exe: only PDF, Excel, CSV and text files can be read.')).toBeVisible();
  await expect(dialog.getByText('empty.pdf: the file is empty.')).toBeVisible();

  await dialog.getByRole('button', { name: 'Receive submission' }).click();
  await expect(dialog.getByLabel('Sender')).toHaveAttribute('aria-invalid', 'true');
  await fillEmail(dialog, 'Harbor Lane Bakery');
  await dialog.getByRole('button', { name: 'Receive submission' }).click();

  await expect(dialog).toContainText('disguised.pdf');
  await dialog.getByRole('button', { name: 'Open the submission' }).click();
  await expect(page).toHaveURL(/\/submissions\/SUB-10489/);
  await expect(page.getByRole('tab', { name: /notes\.txt/ })).toBeVisible();
});

test('an email that was not sent yet survives closing the dialog', async ({ app, page }) => {
  await app.open('/inbox');
  const start = page.getByTestId('new-submission').first();
  const dialog = page.getByRole('dialog');
  await start.click();
  await dialog.getByRole('tab', { name: 'Paste or upload' }).click();
  await fillEmail(dialog, 'Harbor Lane Bakery');
  await page.getByTestId('file-input').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Named insured: Harbor Lane Bakery, Inc.\n') });
  await dialog.getByRole('tab', { name: 'Sample packages' }).click();
  await dialog.getByRole('tab', { name: 'Paste or upload' }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await start.click();
  await expect(dialog.getByLabel('Subject')).toHaveValue('New submission: Harbor Lane Bakery');
  await expect(dialog.getByText('notes.txt')).toBeVisible();
  await expect(dialog.getByLabel('Prepare it straight away')).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Receive submission' }).click();
  await expect(page).toHaveURL(/\/submissions\/SUB-10489/);

  await start.click();
  await dialog.getByRole('tab', { name: 'Paste or upload' }).click();
  await expect(dialog.getByLabel('Subject')).toHaveValue('');
  await expect(dialog.getByText('notes.txt')).toHaveCount(0);
});

test('a scan is read in the browser before it is sent, and another document can follow', async ({ app, page }) => {
  await app.open('/inbox');
  await page.getByTestId('new-submission').first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'Paste or upload' }).click();
  await page.getByTestId('file-input').setInputFiles('public/samples/scanned-losses/copperbendplastics-loss-run-callowaymutual.pdf');
  await fillEmail(dialog, 'Copper Bend Plastics');
  await dialog.getByRole('button', { name: 'Receive submission' }).click();
  await expect(dialog.getByRole('status')).toContainText('is a scan. Reading page 1');
  await expect(page).toHaveURL(/\/submissions\/SUB-10489/, { timeout: 40_000 });
  await page.getByRole('tab', { name: /loss-run/ }).click();
  await expect(page.getByText('Scanned, read with OCR')).toBeVisible();
  await page.getByText('Text', { exact: true }).click();
  await expect(page.getByTestId('text-view')).toContainText(/Calloway Mutual/i);

  await page.getByTestId('add-documents').setInputFiles('public/samples/scanned-losses/copperbendplastics-sov.xlsx');
  await expect(page.getByText('Documents added. The submission is being prepared again.')).toBeVisible();
  await expect(page.getByRole('tab', { name: /copperbendplastics-sov\.xlsx|Schedule/ })).toBeVisible();
});

test('the inbox filters, sorts, searches and assigns', async ({ app, page }) => {
  await app.open('/inbox');
  const rows = page.getByTestId('inbox-row');
  await expect(rows.first()).toBeVisible();
  const all = await rows.count();
  expect(all).toBeGreaterThan(15);
  await page.getByTestId('view-conflicting').click();
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeLessThan(all);
  await page.getByTestId('view-open').click();
  await page.getByLabel('Search submissions').fill('orrin');
  await expect(rows).toHaveCount(1);
  await rows.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Assign underwriter' }).click();
  await page.getByRole('menuitem', { name: 'Daniel Okafor' }).click();
  await expect(page.getByText('1 submission updated.')).toBeVisible();
  await page.reload();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Daniel Okafor');
});

test('a bulk action never reaches a row that is not listed', async ({ app, page }) => {
  await app.open('/inbox?q=hotel');
  await page.getByRole('button', { name: 'Save view' }).click();
  await page.getByLabel('Name this view').fill('Hotels');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByLabel('Search submissions').fill('delmar');
  const rows = page.getByTestId('inbox-row');
  await expect(rows).toContainText(['Delmar Print Works']);
  await rows.getByRole('checkbox').check();
  const bar = page.getByRole('region', { name: 'Bulk actions' });
  await expect(bar).toContainText('1 selected');

  await page.getByRole('button', { name: 'Hotels', exact: true }).click();
  await expect(rows.first()).toContainText('Hotels');
  await expect(rows.filter({ hasText: 'Delmar' })).toHaveCount(0);
  await expect(bar).toHaveCount(0);
});

test('the inbox follows a preparation when the live connection is blocked', async ({ app, page }) => {
  await page.routeWebSocket('**/api/live', (socket) => socket.close());
  await app.open('/inbox?q=SUB-10487');
  const row = page.getByTestId('inbox-row');
  await row.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Prepare' }).click();
  await expect(row).toContainText('Processing');
  await expect(row).not.toContainText('Processing', { timeout: 45_000 });
});

test('pressing slash finds a submission from anywhere', async ({ app, page }) => {
  await app.open('/performance');
  await page.keyboard.press('/');
  await page.keyboard.type('kessler');
  await expect(page.getByRole('option', { name: /Kessler/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Kessler Machine Shop, Inc.' })).toBeVisible();
});
