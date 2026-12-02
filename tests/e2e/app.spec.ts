import { test, expect } from '@playwright/test';
import { unzipSync, strFromU8 } from 'fflate';
import { readFileSync } from 'node:fs';
import { SAMPLE_WRAPPED, SAMPLE_OUTPUT_MARKER, NOT_WRAPPED } from './sample.ts';

test('paste flow unwraps and shows highlighted output', async ({ page, baseURL }) => {
  await page.goto(baseURL!);
  await page.fill('#paste-input', SAMPLE_WRAPPED);
  await page.getByRole('button', { name: 'Unwrap' }).click();

  // Output renders inside the CodeMirror editor (Playwright pierces open shadow DOM).
  await expect(page.locator('.cm-content')).toContainText(SAMPLE_OUTPUT_MARKER);
  await expect(page.locator('.cm-content')).toContainText('CREATE OR REPLACE PACKAGE BODY demo IS');
  await expect(page.locator('.badge-ok')).toBeVisible();
});

test('multi-file selection lists each file and one bad file does not abort the rest', async ({
  page,
  baseURL,
}) => {
  await page.goto(baseURL!);
  await page.getByRole('tab', { name: 'Files' }).click();

  await page.setInputFiles('#file-input', [
    { name: 'schema/demo.pkb', mimeType: 'text/plain', buffer: Buffer.from(SAMPLE_WRAPPED) },
    { name: 'notes.sql', mimeType: 'text/plain', buffer: Buffer.from(NOT_WRAPPED) },
  ]);

  const rows = page.locator('.result-item');
  await expect(rows).toHaveCount(2);
  await expect(page.locator('.result-item', { hasText: 'schema/demo.pkb' }).locator('.badge-ok')).toBeVisible();
  await expect(page.locator('.result-item', { hasText: 'notes.sql' }).locator('.badge-error')).toBeVisible();
});

test('Download all as ZIP contains unwrapped files at original paths plus a report', async ({
  page,
  baseURL,
}) => {
  await page.goto(baseURL!);
  await page.getByRole('tab', { name: 'Files' }).click();
  await page.setInputFiles('#file-input', [
    { name: 'schema/demo.pkb', mimeType: 'text/plain', buffer: Buffer.from(SAMPLE_WRAPPED) },
    { name: 'notes.sql', mimeType: 'text/plain', buffer: Buffer.from(NOT_WRAPPED) },
  ]);
  await expect(page.locator('.result-item')).toHaveCount(2);

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download all as ZIP' }).click();
  const download = await downloadPromise;
  const path = await download.path();
  const zip = unzipSync(readFileSync(path));
  const names = Object.keys(zip);

  expect(names).toContain('schema/demo.pkb');
  expect(names).toContain('_unwrap-report.txt');
  expect(names).not.toContain('notes.sql');
  expect(strFromU8(zip['schema/demo.pkb']!)).toContain(SAMPLE_OUTPUT_MARKER);
  expect(strFromU8(zip['_unwrap-report.txt']!)).toContain('notes.sql');
});

test('no Content-Security-Policy violations occur during a full session', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __csp: string[] }).__csp ??= [];
      (window as unknown as { __csp: string[] }).__csp.push(
        `${e.violatedDirective} ${e.blockedURI}`,
      );
    });
  });
  await page.goto(baseURL!);
  await page.fill('#paste-input', SAMPLE_WRAPPED);
  await page.getByRole('button', { name: 'Unwrap' }).click();
  await expect(page.locator('.cm-content')).toContainText(SAMPLE_OUTPUT_MARKER);

  const csp = await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);
  expect(csp).toEqual([]);
});
