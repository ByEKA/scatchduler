import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/home');
  await page
    .getByRole('navigation', { name: 'Primary' })
    .getByRole('link', { name: 'Projects' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  await expect(page.getByRole('article').first()).toBeVisible();
});

test('the list layout survives a reload', async ({ page }) => {
  await page.getByRole('radio', { name: 'List' }).click();
  await expect(page.getByRole('table', { name: 'Projects' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('table', { name: 'Projects' })).toBeVisible();
});

test('search and filters stay in the URL across a reload', async ({ page }) => {
  await page.getByRole('searchbox', { name: 'Search projects' }).fill('harbor');
  await page.getByRole('button', { name: 'Filters' }).click();
  await page.getByLabel('Status', { exact: true }).click();
  await page.getByRole('option', { name: 'Active' }).click();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/q=harbor/);
  await page.reload();
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByText('Status: Active')).toBeVisible();
});

test("a project's attributes can be edited", async ({ page }) => {
  await page.getByRole('button', { name: 'Actions for Metro Line Extension' }).click();
  await page.getByRole('menuitem', { name: 'Edit project' }).click();
  await page.getByRole('button', { name: /Attributes/ }).click();
  await page.getByLabel('Status', { exact: true }).click();
  await page.getByRole('option', { name: 'On hold' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Project updated')).toBeVisible();
  await expect(
    page.getByRole('article').filter({ hasText: 'Metro Line Extension' }).getByText('On hold'),
  ).toBeVisible();
});

test('a project can be deleted after typing its ID', async ({ page }) => {
  await page.getByRole('button', { name: 'Actions for Old Mill Housing' }).click();
  await page.getByRole('menuitem', { name: 'Delete project' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Delete Old Mill Housing?' });
  await dialog.getByLabel('Project ID').fill('006');
  await dialog.getByRole('button', { name: 'Delete project' }).click();
  await expect(page.getByText('Project deleted')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(5);
});

test('creates a program and groups projects by program across reload', async ({ page }) => {
  await page.getByRole('button', { name: 'New program' }).click();
  const dialog = page.getByRole('dialog', { name: 'New program' });
  await dialog.getByLabel('Program name').fill('Transit Expansion');
  await dialog.getByRole('button', { name: 'Create program' }).click();
  await expect(page.getByText('Program created')).toBeVisible();

  await page.getByRole('button', { name: 'Group by program' }).click();
  await expect(page).toHaveURL(/group=program/);

  const portSection = page.getByRole('region', { name: 'Port & Industrial Program' });
  await expect(portSection).toContainText('Harbor Logistics Hub');
  await expect(page.getByRole('region', { name: 'Transit Expansion' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'No program' })).toContainText(
    'Riverside Office Tower',
  );

  await page.reload();
  await expect(page.getByRole('region', { name: 'Port & Industrial Program' })).toBeVisible();
});

test('switches to Map layout with interactive pins, Not on the map panel, and zero external requests', async ({
  page,
}) => {
  const externalUrls: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (
      !url.startsWith('http://localhost') &&
      !url.startsWith('http://127.0.0.1') &&
      !url.startsWith('data:')
    ) {
      externalUrls.push(url);
    }
  });

  await page.getByRole('radio', { name: 'Map' }).click();
  await expect(page.getByRole('img', { name: 'Projects coordinate map' })).toBeVisible();

  // Click Harbor pin -> detail card shows client, city, coordinates and Open project link
  await page.getByRole('button', { name: 'Harbor Logistics Hub (003)' }).click();
  const card = page.getByRole('region', { name: 'Harbor Logistics Hub' });
  await expect(card).toContainText('Aegean Ports · Izmir');
  await expect(card).toContainText('38.4192, 27.1287');
  await expect(card.getByRole('link', { name: 'Open project' })).toBeVisible();

  // Zoom controls & Not on the map side panel
  const zoomBefore = await page.getByTestId('map-zoom-level').textContent();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByTestId('map-zoom-level')).not.toHaveText(zoomBefore ?? '');

  const notOnMap = page.getByRole('complementary', { name: 'Not on the map' });
  await expect(notOnMap.getByRole('heading', { name: 'Not on the map (2)' })).toBeVisible();
  await expect(notOnMap).toContainText('Campus Library Retrofit');
  await expect(notOnMap).toContainText('Old Mill Housing');

  // Map layout persists across reload with zero external network requests (V5)
  await page.reload();
  await expect(page.getByRole('img', { name: 'Projects coordinate map' })).toBeVisible();
  expect(externalUrls).toEqual([]);
});

// The seed projects with coordinates (src/data/mock/seed.ts) and their pin names.
const RIVERSIDE = { name: 'Riverside Office Tower (001)', lat: 41.0151, lng: 28.9795 };
const HARBOR = { name: 'Harbor Logistics Hub (003)', lat: 38.4192, lng: 27.1287 };
const PINNED = [
  RIVERSIDE,
  { name: 'Metro Line Extension (002)', lat: 39.9334, lng: 32.8597 },
  HARBOR,
  { name: 'Northgate Bridge Repair (005)', lat: 40.1828, lng: 29.0663 },
];

// Measures the Projects map as the browser draws it.
function mapProbe(page: Page) {
  const map = page.getByRole('img', { name: 'Projects coordinate map' });

  // Where the SVG draws a coordinate, read from the drawn map: interpolate between the first and
  // last labelled graticule lines (the projection is linear in latitude and in longitude), then
  // map viewBox units to page pixels with the SVG's screen matrix, which includes the
  // `xMidYMid slice` scale and centring.
  const drawnAt = (lat: number, lng: number) =>
    map.evaluate(
      (svg, [lat, lng]) => {
        const lines: Record<'lat' | 'lng', { deg: number; at: number }[]> = { lat: [], lng: [] };
        for (const label of svg.querySelectorAll('text')) {
          const match = /^(\d+)°([NSEW])$/.exec(label.textContent ?? '');
          const line = label.previousElementSibling;
          if (match === null || line?.tagName !== 'line') continue;
          const deg = Number(match[1]) * (match[2] === 'S' || match[2] === 'W' ? -1 : 1);
          if (match[2] === 'N' || match[2] === 'S') {
            lines.lat.push({ deg, at: Number(line.getAttribute('y1')) });
          } else {
            lines.lng.push({ deg, at: Number(line.getAttribute('x1')) });
          }
        }
        const along = (list: { deg: number; at: number }[], value: number) => {
          const first = list[0];
          const last = list[list.length - 1];
          if (first === undefined || last === undefined || first === last) {
            throw new Error('The map needs two graticule lines in each direction');
          }
          return first.at + ((value - first.deg) / (last.deg - first.deg)) * (last.at - first.at);
        };
        const x = along(lines.lng, lng);
        const y = along(lines.lat, lat);
        const m = svg.getScreenCTM();
        return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
      },
      [lat, lng] as const,
    );

  // The centre of a pin in page pixels, or null when it has no box.
  const pinCentre = async (name: string) => {
    const box = await page.getByRole('button', { name }).boundingBox();
    return box === null ? null : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  // The largest horizontal or vertical distance in px between a pin's centre and its drawn point.
  const pinOffset = async (pin: { name: string; lat: number; lng: number }) => {
    const centre = await pinCentre(pin.name);
    if (centre === null) return Number.POSITIVE_INFINITY;
    const drawn = await drawnAt(pin.lat, pin.lng);
    return Math.max(Math.abs(centre.x - drawn.x), Math.abs(centre.y - drawn.y));
  };

  // Drags the map by (dx, dy) px with the mouse, from 40 px below the centre of the drawn map,
  // where no seed pin sits in the views these tests drag.
  const dragMap = async (dx: number, dy: number) => {
    const box = await map.boundingBox();
    if (box === null) throw new Error('The map has no box');
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2 + 40;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
  };

  return { map, pinCentre, pinOffset, dragMap };
}

test('map pins sit on their drawn coordinates at a wide and a narrow width', async ({ page }) => {
  await page.getByRole('radio', { name: 'Map' }).click();
  const { map, pinOffset, dragMap } = mapProbe(page);
  await expect(map).toBeVisible();

  // 1440 px wide: the map box is wider than 736 px, so the drawing is cropped top and bottom.
  await expect.poll(() => pinOffset(RIVERSIDE)).toBeLessThanOrEqual(2);
  await expect.poll(() => pinOffset(HARBOR)).toBeLessThanOrEqual(2);

  // 390 px wide: the sidebar becomes a drawer and the map box is narrower than 736 px, so the
  // drawing is cropped left and right. The untouched map refits to the visible part of the
  // narrower box, which shows every pinned project.
  const zoomLevel = page.getByTestId('map-zoom-level');
  const wideZoom = (await zoomLevel.textContent()) ?? '';
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(zoomLevel).not.toHaveText(wideZoom);
  for (const { name } of PINNED) await expect(page.getByRole('button', { name })).toBeVisible();
  // The fitted view's 5° graticule draws a single latitude line; one zoom step gives the 2° grid
  // that the measurement needs.
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => pinOffset(RIVERSIDE)).toBeLessThanOrEqual(2);
  // Dragged 80 px left, Harbor is drawn left of the visible map, so it has no pin to tab to.
  await dragMap(-80, 0);
  await expect(page.getByRole('button', { name: HARBOR.name })).toHaveCount(0);
  await expect.poll(() => pinOffset(RIVERSIDE)).toBeLessThanOrEqual(2);
});

test('the fitted map pins every project at 1920 px and pans with the pointer', async ({ page }) => {
  // At 1920 px the content is capped at 1600 px, so the map box is 1296 px wide and slice crops
  // the drawing top and bottom. Fit frames the projects in that visible band at zoom 4.2; it used
  // zoom 7.0 at every width, which drew Riverside and Harbor outside the box.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.getByRole('radio', { name: 'Map' }).click();
  const { map, pinCentre, pinOffset, dragMap } = mapProbe(page);
  await expect(map).toBeVisible();
  const zoomLevel = page.getByTestId('map-zoom-level');
  await expect(zoomLevel).toHaveText('4.2×');
  for (const pin of PINNED) await expect.poll(() => pinOffset(pin)).toBeLessThanOrEqual(2);

  // A drag moves Riverside's pin by the pointer's movement.
  const before = await pinCentre(RIVERSIDE.name);
  if (before === null) throw new Error('Riverside has no pin');
  await dragMap(-120, 40);
  await expect
    .poll(async () => {
      const after = await pinCentre(RIVERSIDE.name);
      if (after === null) return Number.POSITIVE_INFINITY;
      return Math.max(Math.abs(after.x - before.x + 120), Math.abs(after.y - before.y - 40));
    })
    .toBeLessThanOrEqual(2);

  // Zoomed in twice, Harbor is drawn below the box; Fit to projects brings every pin back.
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByRole('button', { name: HARBOR.name })).toHaveCount(0);
  await page.getByRole('button', { name: 'Fit to projects' }).click();
  await expect(zoomLevel).toHaveText('4.2×');
  for (const pin of PINNED) await expect.poll(() => pinOffset(pin)).toBeLessThanOrEqual(2);
});
