import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

async function openProject(page: Page, projectName: string) {
  await page.goto('/home');
  await page
    .getByRole('navigation', { name: 'Primary' })
    .getByRole('link', { name: 'Projects' })
    .click();
  await page.getByRole('link', { name: projectName }).first().click();
  await expect(
    page.getByRole('heading', { level: 1, name: new RegExp(projectName) }),
  ).toBeVisible();
}

test('analyses Harbor Logistics Hub and exports the analysis PDF (S4)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-25T12:00:00'));
  await openProject(page, 'Harbor Logistics Hub');
  await page
    .getByRole('navigation', { name: 'Primary' })
    .getByRole('link', { name: 'Dashboard' })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Harbor Logistics Hub · Dashboard' }),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'What changed' }).getByText(/^The forecast finish moved/),
  ).toBeVisible();

  const sections = page.getByRole('navigation', { name: 'Dashboard sections' });
  await sections.getByRole('link', { name: 'Delays' }).click();
  await page.getByRole('button', { name: /logic changes?$/ }).click();
  await expect(
    page
      .getByRole('table', { name: 'Activities that moved' })
      .getByRole('cell', { name: /Logic changed/ })
      .first(),
  ).toBeVisible();

  await sections.getByRole('link', { name: 'Critical path' }).click();
  await expect(page.getByRole('radio', { name: /^Joined \(\d+\)$/ })).toBeChecked();
  await expect(page.getByRole('table', { name: 'Joined' }).getByRole('row').nth(1)).toBeVisible();

  await sections.getByRole('link', { name: 'Progress' }).click();
  await expect(page.getByText('Schedule position').first()).toBeVisible();

  await page.getByRole('button', { name: 'Export PDF' }).click();
  const download = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Export PDF' })
    .getByRole('button', { name: 'Export', exact: true })
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('003_analysis_2026-11-18.pdf');
  const bytes = readFileSync((await file.path())!);
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect((bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(4);
});
