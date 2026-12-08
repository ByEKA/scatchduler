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
