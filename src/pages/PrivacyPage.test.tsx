import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { createTestDataLayer } from '@/test/fakes';
import { renderApp } from '@/test/render';

async function signedOutLayer() {
  const dataLayer = createTestDataLayer();
  await dataLayer.auth.signOut();
  return dataLayer;
}

it('shows the draft notice without signing in (R34)', async () => {
  renderApp('/privacy', { dataLayer: await signedOutLayer() });
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Privacy notice' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent(
    "Draft. This notice hasn't been approved yet.",
  );
  expect(screen.getByRole('heading', { level: 2, name: 'Aydınlatma metni' })).toBeInTheDocument();
});

it('is linked from the sign-in page', async () => {
  renderApp('/sign-in', { dataLayer: await signedOutLayer() });
  expect(await screen.findByRole('link', { name: 'Privacy notice' })).toHaveAttribute(
    'href',
    '/privacy',
  );
});

it('shows the English notice before the Turkish one, with the placeholders and the way back', async () => {
  renderApp('/privacy', { dataLayer: await signedOutLayer() });
  const headings = (await screen.findAllByRole('heading', { level: 2 })).map((h) => h.textContent);
  expect(headings.indexOf('Information notice')).toBeGreaterThanOrEqual(0);
  expect(headings.indexOf('Information notice')).toBeLessThan(headings.indexOf('Aydınlatma metni'));
  const text = screen.getByRole('main').textContent ?? '';
  // Runbook step 10: the owner fills these in, in both languages, before the notice is approved.
  expect(text.split('{controller name and contact}')).toHaveLength(3);
  expect(text.split('{contact email}')).toHaveLength(3);
  expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/sign-in');
});
