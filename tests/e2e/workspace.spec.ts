import { expect, test } from './app';

test('changes survive a reload, stay private and can be reset', async ({ app, page, browser, baseURL }) => {
  await app.openSubmission('SUB-10482', 'activity');
  await page.getByRole('tab', { name: /Notes/ }).or(page.getByRole('radio', { name: /Notes/ })).first().click();
  await page.getByRole('textbox', { name: /note/i }).fill('Called the broker about the Toledo repairs.');
  await page.getByRole('button', { name: /Add note/ }).click();
  await expect(page.getByText('Called the broker about the Toledo repairs.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Called the broker about the Toledo repairs.')).toBeVisible();

  const other = await browser.newContext({ baseURL: baseURL!, extraHTTPHeaders: baseURL?.includes('localhost') ? { 'cf-connecting-ip': '198.51.100.7' } : {} });
  const stranger = await other.newPage();
  await stranger.goto(page.url());
  await expect(stranger.getByRole('heading', { name: 'Delmar Print Works, LLC' })).toBeVisible();
  await expect(stranger.getByText('Called the broker about the Toledo repairs.')).toHaveCount(0);
  await other.close();

  await page.getByRole('button', { name: 'Reset demo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset workspace' }).click();
  await expect(page.getByText(/reset/i).first()).toBeVisible();
  await page.goto('/submissions/SUB-10482?tab=activity&part=notes');
  await expect(page.getByText('Called the broker about the Toledo repairs.')).toHaveCount(0);
});

test('the overview leads to the submissions behind each number', async ({ app, page }) => {
  await app.open('/');
  const stage = page.getByTestId('stage-ready');
  const shown = Number(await stage.locator('.text-2xl').textContent());
  expect(shown).toBeGreaterThan(0);
  await stage.click();
  await expect(page).toHaveURL(/view=ready/);
  await expect(page.getByTestId('inbox-row')).toHaveCount(shown);
});

test('the impact estimate follows its inputs', async ({ app, page }) => {
  await app.open('/performance');
  const hours = page.getByTestId('impact-hours');
  const before = await hours.textContent();
  await page.getByLabel('Submissions a month').fill('2400');
  await expect(hours).not.toHaveText(before!);
  await expect(page.getByTestId('impact')).toContainText('Assumption');
});

test('the guided walkthrough stays open and leaves the decision free', async ({ app, page }) => {
  await app.open('/');
  await page.getByRole('button', { name: /two-minute walkthrough/ }).click();
  const walkthrough = page.getByRole('complementary', { name: 'Guided walkthrough' });
  await walkthrough.getByRole('button', { name: /Open the incomplete submission/ }).click();
  await expect(page.getByRole('heading', { name: 'Orrin Cold Storage, Inc.' })).toBeVisible();
  await expect(walkthrough).toContainText('Inspect what was detected');

  await app.actAs('underwriter');
  for (const [width, height] of [[1440, 900], [1280, 800], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await app.openSubmission('SUB-10482', 'decision');
    await page.getByTestId('decide-quote').click();
    await page.getByTestId('decision-reason').fill('Everything on file supports a quote for this printer.');
    const confirm = page.getByTestId('review-decision');
    await confirm.scrollIntoViewIfNeeded();
    const [button, panel] = [await confirm.boundingBox(), await walkthrough.boundingBox()];
    const apart = button!.x + button!.width <= panel!.x || panel!.x + panel!.width <= button!.x || button!.y + button!.height <= panel!.y;
    expect(apart, `at ${width} x ${height}`).toBe(true);
    await confirm.click();
    await expect(page.getByTestId('confirm-decision')).toBeVisible();
    await page.keyboard.press('Escape');
  }
});

test('a page opens at its top, and Back returns to where the person was', async ({ app, page }) => {
  await app.open('/inbox');
  const scroller = page.locator('main');
  const position = () => scroller.evaluate((main) => main.scrollTop);
  await page.getByTestId('inbox-row').nth(20).scrollIntoViewIfNeeded();
  const before = await position();
  expect(before).toBeGreaterThan(200);

  await page.getByRole('link', { name: 'Audit & Compliance' }).click();
  await expect(page.getByRole('heading', { name: 'Audit and compliance' })).toBeInViewport();
  expect(await position()).toBe(0);
  await scroller.evaluate((main) => main.scrollTo(0, 300));

  await page.goBack();
  await expect(page.getByTestId('inbox-row').nth(20)).toBeInViewport();
  await expect.poll(position).toBe(before);
  await page.getByRole('link', { name: 'Submission Inbox' }).click();
  await expect.poll(position).toBe(0);
});

test('the review page returns to the file that was opened from it', async ({ app, page }) => {
  await app.open('/review');
  await app.actAs('underwriter');
  await page.getByRole('radio', { name: /All ready/ }).click();
  const queue = page.getByTestId('review-row');
  await expect(page.getByRole('radio', { name: /All ready/ })).toBeChecked();
  await queue.last().click();
  await expect(queue.last()).toHaveAttribute('aria-current', 'true');
  const waiting = await queue.count();
  const file = page.getByTestId('review-preview').getByRole('heading', { level: 2 });
  const insured = await file.textContent();

  await page.getByRole('link', { name: 'Open file' }).click();
  await expect(page.getByRole('heading', { level: 1, name: insured! })).toBeVisible();
  await page.goBack();
  await expect(file).toHaveText(insured!);
  await expect(queue).toHaveCount(waiting);
});

test('a dialog gives the focus back', async ({ app, page }) => {
  await app.openSubmission('SUB-10479', 'issues');
  const accept = page.getByRole('button', { name: 'Accept with a note' }).nth(1);
  const dialog = page.getByRole('dialog');
  await accept.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(accept).toBeFocused();

  // An accepted item leaves the list together with its button.
  await accept.press('Enter');
  await dialog.getByRole('textbox').fill('The broker confirmed this by phone.');
  await dialog.getByRole('button', { name: 'Accept item' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test.describe('without a connection', () => {
  test.use({ expectedFailures: /\/api\// });

  test('the page stays, says that it may be out of date, and sends nothing later', async ({ app, page, context }) => {
    await app.open('/inbox?q=delmar');
    const row = page.getByTestId('inbox-row');
    await row.getByRole('checkbox').check();
    const sent: string[] = [];
    page.on('request', (request) => { if (request.method() === 'POST') sent.push(request.url()); });

    await context.setOffline(true);
    const strip = page.getByText('What you see may be out of date.');
    await expect(strip).toContainText('You are offline.');
    await page.getByRole('button', { name: 'Assign assistant' }).click();
    await page.getByRole('menuitem', { name: 'Hannah Cole' }).click();
    await expect(page.getByText('The workspace could not be reached. Check your connection and try again.')).toBeVisible();
    expect(sent).toHaveLength(1);

    await context.setOffline(false);
    await expect(strip).toBeHidden();
    await expect(row).toHaveCount(1);
    const { body } = await app.call('GET', '/api/submissions/SUB-10482');
    expect(JSON.stringify(body)).toContain('"assistantId":"priya.raman"');
    expect(sent).toHaveLength(1);
  });

  test('a refresh that fails does not replace the page', async ({ app, page }) => {
    await app.open('/inbox');
    const rows = page.getByTestId('inbox-row');
    await expect(rows.first()).toBeVisible();
    const before = await rows.count();
    let down = true;
    await page.route('**/api/submissions', (route) => (down ? route.fulfill({ status: 503 }) : route.continue()));
    await app.call('POST', '/api/submissions/SUB-10482/notes', { text: 'Starts a refresh of the lists.' });
    const strip = page.getByText('The workspace could not be reached.');
    await expect(strip).toBeVisible();
    await expect(rows).toHaveCount(before);
    down = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(strip).toBeHidden();
  });
});

test.describe('unknown addresses', () => {
  test.use({ expectedFailures: /SUB-99999/ });

  test('explain themselves', async ({ app, page }) => {
    await app.open('/nowhere');
    await expect(page.locator('main')).toContainText('There is nothing at this address');
    await page.goto('/submissions/SUB-99999');
    await expect(page.getByText('SUB-99999 is not in this workspace')).toBeVisible();
  });
});
