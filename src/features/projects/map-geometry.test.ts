import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIEWPORT,
  MAP_BOX_HEIGHT_PX,
  PIN_LAYER_MIN_WIDTH_PX,
  PIN_LAYER_STYLE,
  computeFitViewport,
  drawnPointPx,
  isDrawnInBox,
  panViewport,
  pinCentrePx,
  pinPercent,
  projectPoint,
} from '@/features/projects/map-geometry';

// Expected px: SVG `xMidYMid slice` in a W × 460 box scales the 800 × 500 viewBox by
// s = max(W / 800, 460 / 500) and centres it. 360: s 0.92, offset (-188, 0). 736: s 0.92,
// offset (0, 0). 1000: s 1.25, offset (0, -82.5). The old overlay (left x / 800, top y / 500 of
// the box) put the 1000 px "near top" pin at y 64.4 (59.4 px low) and the 360 px "near left" pin
// at x 99 (84.6 px right).
const CASES = [
  { boxWidth: 360, point: { x: 400, y: 250 }, px: { x: 180, y: 230 } },
  { boxWidth: 360, point: { x: 400, y: 70 }, px: { x: 180, y: 64.4 } },
  { boxWidth: 360, point: { x: 220, y: 250 }, px: { x: 14.4, y: 230 } },
  { boxWidth: 736, point: { x: 400, y: 250 }, px: { x: 368, y: 230 } },
  { boxWidth: 736, point: { x: 400, y: 70 }, px: { x: 368, y: 64.4 } },
  { boxWidth: 736, point: { x: 220, y: 250 }, px: { x: 202.4, y: 230 } },
  { boxWidth: 1000, point: { x: 400, y: 250 }, px: { x: 500, y: 230 } },
  { boxWidth: 1000, point: { x: 400, y: 70 }, px: { x: 500, y: 5 } },
  { boxWidth: 1000, point: { x: 220, y: 250 }, px: { x: 275, y: 230 } },
];

describe('map geometry', () => {
  it('sizes the pin layer like the viewBox scaled by slice', () => {
    expect(MAP_BOX_HEIGHT_PX).toBe(460);
    expect(PIN_LAYER_MIN_WIDTH_PX).toBe(736);
    expect(PIN_LAYER_STYLE).toEqual({ width: 'max(100%, 736px)', aspectRatio: '800 / 500' });
    expect(pinPercent({ x: 600, y: 125 })).toEqual({ left: 75, top: 25 });
  });

  it.each(CASES)(
    'puts the pin for viewBox ($point.x, $point.y) on its drawn point in a $boxWidth px box',
    ({ boxWidth, point, px }) => {
      const drawn = drawnPointPx(point, boxWidth);
      expect(drawn.x).toBeCloseTo(px.x, 6);
      expect(drawn.y).toBeCloseTo(px.y, 6);
      const pin = pinCentrePx(point, boxWidth);
      expect(Math.abs(pin.x - drawn.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(pin.y - drawn.y)).toBeLessThanOrEqual(1);
    },
  );

  it('keeps the projection unchanged', () => {
    expect(projectPoint(39.2, 34.5, { centerLat: 39.2, centerLng: 34.5, zoom: 4 })).toEqual({
      x: 400,
      y: 250,
    });
    // Harbor Logistics Hub (003) at the seed fit viewport, which the map e2e also sees.
    const harbor = projectPoint(38.4192, 27.1287, {
      centerLat: 39.71715,
      centerLng: 29.9942,
      zoom: 7,
    });
    expect(harbor.x).toBeCloseTo(149.26875, 6);
    expect(harbor.y).toBeCloseTo(397.646121, 6);
  });

  it('shows a pin only where the map draws its point inside the box', () => {
    expect(isDrawnInBox({ x: 220, y: 250 }, 360)).toBe(true); // 14.4 px from the left edge
    expect(isDrawnInBox({ x: 200, y: 250 }, 360)).toBe(false); // x -4 px: slice crops the sides
    expect(isDrawnInBox({ x: 400, y: 70 }, 1000)).toBe(true); // 5 px below the top edge
    expect(isDrawnInBox({ x: 400, y: 60 }, 1000)).toBe(false); // y -7.5 px: slice crops the top
    expect(isDrawnInBox({ x: 0, y: 0 }, 736)).toBe(true); // at 736 px the whole viewBox shows
    expect(isDrawnInBox({ x: 800, y: 500 }, 736)).toBe(true);
    expect(isDrawnInBox({ x: 801, y: 250 }, 736)).toBe(false);
  });

  it('pans so the point under the pointer follows it', () => {
    const start = { centerLat: 39.2, centerLng: 34.5, zoom: 4 };
    for (const boxWidth of [360, 736, 1000]) {
      const before = drawnPointPx(projectPoint(39.2, 34.5, start), boxWidth);
      const after = drawnPointPx(
        projectPoint(39.2, 34.5, panViewport(start, 100, 40, boxWidth)),
        boxWidth,
      );
      expect(after.x - before.x).toBeCloseTo(100, 6);
      // 40.39 px at 360 and 736, 40.29 px at 1000: the latitude scale follows the new centre.
      expect(Math.abs(after.y - before.y - 40)).toBeLessThan(0.5);
    }
    const panned = panViewport(start, 100, 40, 1000);
    expect(panned.centerLng).toBeCloseTo(32.9, 9);
    expect(panned.centerLat).toBeCloseTo(39.695964, 6);
    expect(panned.zoom).toBe(4);
    expect(panViewport(start, 100, 40, 360).centerLng).toBeCloseTo(32.326087, 6);
    expect(panViewport({ centerLat: 79.5, centerLng: 179, zoom: 1 }, -2000, 2000, 1000)).toEqual({
      centerLat: 80,
      centerLng: 180,
      zoom: 1,
    });
  });
});

// The four seed projects with coordinates (src/data/mock/seed.ts): Riverside (001), Metro (002),
// Harbor (003) and Northgate (005).
const SEED_POINTS = [
  { lat: 41.0151, lng: 28.9795 },
  { lat: 39.9334, lng: 32.8597 },
  { lat: 38.4192, lng: 27.1287 },
  { lat: 40.1828, lng: 29.0663 },
];
// Room from a fitted point to every edge of the box: more than half a selected pin (53 × 24 px in
// Chromium, scaled to 110 %) plus its 4 px ring or focus outline with offset.
const PIN_ROOM_PX = 48;

describe('computeFitViewport', () => {
  it('matches the old fit at 736 px, where the whole viewBox shows', () => {
    const fit = computeFitViewport(SEED_POINTS, 736);
    expect(fit.centerLat).toBeCloseTo(39.71715, 9);
    expect(fit.centerLng).toBeCloseTo(29.9942, 9);
    expect(fit.zoom).toBe(7);
  });

  // Map box widths measured in the e2e's Chromium: 1296 px at a 1920 px viewport (content capped at
  // 1600 px), 913 px at 1440 px and 351 px at 390 px. 390 is a phone-sized box. The old fit used
  // zoom 7 at every width: it drew Riverside at y -9.2 px and Harbor at y 469.2 px in the 1296 px
  // box, and Harbor at x -35.7 px in the 390 px box.
  it.each([
    { boxWidth: 1296, zoom: 4.2 },
    { boxWidth: 913, zoom: 6 },
    { boxWidth: 736, zoom: 7 },
    { boxWidth: 390, zoom: 3.7 },
    { boxWidth: 351, zoom: 3.3 },
  ])(
    'draws every seed project at least 48 px inside a $boxWidth px box (zoom $zoom)',
    ({ boxWidth, zoom }) => {
      const fit = computeFitViewport(SEED_POINTS, boxWidth);
      expect(fit.zoom).toBe(zoom);
      for (const { lat, lng } of SEED_POINTS) {
        const { x, y } = drawnPointPx(projectPoint(lat, lng, fit), boxWidth);
        expect(x).toBeGreaterThanOrEqual(PIN_ROOM_PX);
        expect(x).toBeLessThanOrEqual(boxWidth - PIN_ROOM_PX);
        expect(y).toBeGreaterThanOrEqual(PIN_ROOM_PX);
        expect(y).toBeLessThanOrEqual(MAP_BOX_HEIGHT_PX - PIN_ROOM_PX);
      }
    },
  );

  it('keeps the default view without points and the zoom cap for one point', () => {
    expect(computeFitViewport([], 1296)).toEqual(DEFAULT_VIEWPORT);
    expect(computeFitViewport([{ lat: 41, lng: 29 }], 390)).toEqual({
      centerLat: 41,
      centerLng: 29,
      zoom: 8,
    });
  });
});
