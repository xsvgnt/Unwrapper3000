import { test, expect } from '@playwright/test';
import { SAMPLE_WRAPPED, SAMPLE_OUTPUT_MARKER, NOT_WRAPPED } from './sample.ts';

/**
 * Proves the privacy guarantee: during a complete unwrap session, every network
 * request is to the app's own origin, and no request happens at all after the
 * initial load (all work is local, in a Web Worker).
 */
test('all requests are same-origin, and none occur after the initial load', async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const httpRequests: string[] = [];
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith('http://') || u.startsWith('https://')) httpRequests.push(u);
  });

  await page.goto(baseURL!);
  await page.waitForLoadState('networkidle');

  // Everything fetched to load the app must be same-origin.
  for (const u of httpRequests) {
    expect(u.startsWith(origin), `off-origin request during load: ${u}`).toBeTruthy();
  }
  const afterLoad = httpRequests.length;

  // A full session: paste + unwrap, a file batch, and an encoding re-decode.
  await page.fill('#paste-input', SAMPLE_WRAPPED);
  await page.getByRole('button', { name: 'Unwrap' }).click();
  await expect(page.locator('.cm-content')).toContainText(SAMPLE_OUTPUT_MARKER);

  await page.getByRole('tab', { name: 'Files' }).click();
  await page.setInputFiles('#file-input', [
    { name: 'a.pkb', mimeType: 'text/plain', buffer: Buffer.from(SAMPLE_WRAPPED) },
    { name: 'b.sql', mimeType: 'text/plain', buffer: Buffer.from(NOT_WRAPPED) },
  ]);
  await expect(page.locator('.result-item')).toHaveCount(2);

  await page.selectOption('#encoding', 'windows-1252');
  await expect(page.locator('.result-item')).toHaveCount(2);

  await page.waitForTimeout(600);

  // Not a single network request fired during the session.
  expect(httpRequests.slice(afterLoad)).toEqual([]);
});
