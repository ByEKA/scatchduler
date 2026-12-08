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

test('starts the next update from the files page and opens it in Edit mode (R19–R22)', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-11-25T12:00:00'));
  await openProject(page, 'Harbor Logistics Hub');
  await page.getByRole('button', { name: 'Actions for Update 2' }).click();
  await page.getByRole('menuitem', { name: 'New update' }).click();
  const dialog = page.getByRole('dialog', { name: 'New update' });
  await expect(dialog.getByLabel('Name')).toHaveValue('Update 3');
  await dialog.getByLabel('Status date').fill('2026-11-25');
  await dialog.getByRole('button', { name: 'Create update' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Update 3' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
  await expect(
    page.getByText('The status date moved to 25.11.2026. Update progress, or calculate.'),
  ).toBeVisible();
});

test('runs one full update cycle and exports the report (S5)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-25T12:00:00'));
  await openProject(page, 'Harbor Logistics Hub');
  await page.getByRole('link', { name: 'Open current schedule' }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Calculate' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Done editing' }).click();
  await page.getByRole('button', { name: 'New update' }).click();
  const dialog = page.getByRole('dialog', { name: 'New update' });
  await dialog.getByLabel('Status date', { exact: true }).fill('2026-11-25');
  await dialog
    .getByRole('checkbox', { name: 'Progress activities as planned up to the new status date' })
    .check();
  await dialog.getByRole('button', { name: 'Create update' }).click();
  await expect(page.getByText('Update 3 created. Review the progress and save.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Grid view' }).click();
  await page.getByRole('option', { name: 'Progress' }).click();
  const grid = page.getByRole('treegrid', { name: 'Schedule activities' });
  await grid.getByRole('row', { name: /A1040/ }).getByRole('gridcell').nth(4).dblclick();
  await page.getByLabel('Edit actual start for A1040').fill('2026-11-20');
  await page.getByLabel('Edit actual start for A1040').press('Enter');
  await page.getByRole('combobox', { name: 'Compare with' }).click();
  await page.getByRole('option', { name: /Baseline \(BL-01\)/ }).click();
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Behind baseline' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Schedule status' })).toContainText(' of ');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Export PDF' }).click();
  const download = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Export PDF' })
    .getByRole('button', { name: /^(Export|Calculate and export)$/ })
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('003_UP-03_2026-11-25.pdf');
  const bytes = readFileSync((await file.path())!);
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(
    (bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length,
  ).toBeGreaterThanOrEqual(2);
});
