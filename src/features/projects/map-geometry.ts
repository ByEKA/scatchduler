/**
 * Geometry of the Projects map (P4 later spec §7.3.2, D2). The SVG draws in a fixed 800 × 500
 * viewBox with `preserveAspectRatio="xMidYMid slice"` inside a box `MAP_BOX_HEIGHT_PX` tall and as
 * wide as the layout allows. Slice scales the viewBox by max(W / 800, 460 / 500) and centres it, so
 * a box narrower than 736 px crops the sides and a wider one crops the top and bottom. The HTML
 * pins sit in a layer with that same rectangle, so each pin lands on its drawn point at every width.
 */

/** The viewBox the map is drawn in (`viewBox="0 0 800 500"`). */
export const MAP_WIDTH = 800;
export const MAP_HEIGHT = 500;
/** CSS height of the map box: the SVG and the pin wrapper. */
export const MAP_BOX_HEIGHT_PX = 460;
/** The box width at which slice scales both ways alike: 460 × 800 / 500 = 736 px. */
export const PIN_LAYER_MIN_WIDTH_PX = (MAP_BOX_HEIGHT_PX * MAP_WIDTH) / MAP_HEIGHT;

/**
 * Inline style of the pin layer, which is also positioned with
 * `absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2`: the viewBox rectangle scaled like
 * slice (width max(W, 736 px), height width × 500 / 800) and centred in the box.
 */
export const PIN_LAYER_STYLE = {
  width: `max(100%, ${PIN_LAYER_MIN_WIDTH_PX}px)`,
  aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}`,
} as const;

export interface MapViewport {
  centerLat: number;
  centerLng: number;
  zoom: number;
}

/** A point in viewBox units, or in px from the map box's top-left corner. */
export interface MapPoint {
  x: number;
  y: number;
}

/** A latitude and longitude in degrees. */
export interface MapCoordinate {
  lat: number;
  lng: number;
}

/** The zoom range of the map controls. */
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 12;
/** Fit never zooms in further, so one project or a tight cluster still shows its surroundings. */
const FIT_MAX_ZOOM = 8;

/** Default framing over Türkiye when no projects have coordinates. */
export const DEFAULT_VIEWPORT: MapViewport = {
  centerLat: 39.2,
  centerLng: 34.5,
  zoom: 4,
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sliceScale(boxWidth: number): number {
  return Math.max(boxWidth / MAP_WIDTH, MAP_BOX_HEIGHT_PX / MAP_HEIGHT);
}

/**
 * The part of the viewBox a box `boxWidth` px wide shows, in viewBox units, centred on the
 * viewBox centre. A box wider than 736 px shows the full width and 460 / s of the height; a
 * narrower one shows the full height and W / s of the width.
 */
function visibleViewBox(boxWidth: number): { width: number; height: number } {
  const scale = sliceScale(boxWidth);
  return { width: boxWidth / scale, height: MAP_BOX_HEIGHT_PX / scale };
}

/**
 * The viewport that frames `points` in the part of the viewBox a box `boxWidth` px wide shows
 * (`xMidYMid slice` crops the rest). The points span at most 1 / 1.6 of that visible part in each
 * direction (a little more after the zoom is rounded to 0.1), so at least 17 % of it stays free on
 * every side for the pins and their focus rings, unless the points are too far apart for
 * `MIN_ZOOM`. At 736 px the whole viewBox shows, which is what the fit assumed before it knew the
 * width.
 */
export function computeFitViewport(
  points: readonly MapCoordinate[],
  boxWidth: number,
): MapViewport {
  if (points.length === 0) return DEFAULT_VIEWPORT;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const { lat, lng } of points) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;
  const visible = visibleViewBox(boxWidth);
  // Each span is the longitude range the full 800-unit viewBox width must cover (64 / zoom).
  const spanLng = Math.max(2.5, (maxLng - minLng) * 1.6 * (MAP_WIDTH / visible.width));
  const cosLat = Math.max(0.35, Math.cos((centerLat * Math.PI) / 180));
  const spanLatAsLng = Math.max(
    2.5,
    (((maxLat - minLat) * 1.6) / (cosLat * (MAP_HEIGHT / MAP_WIDTH))) *
      (MAP_HEIGHT / visible.height),
  );
  const span = Math.max(spanLng, spanLatAsLng);
  const zoom = clamp(Math.round((64 / span) * 10) / 10, MIN_ZOOM, FIT_MAX_ZOOM);
  return { centerLat, centerLng, zoom };
}

function degreesPerScreen(viewport: MapViewport): { lng: number; lat: number } {
  const lng = 64 / viewport.zoom;
  const cosLat = Math.max(0.35, Math.cos((viewport.centerLat * Math.PI) / 180));
  return { lng, lat: lng * (MAP_HEIGHT / MAP_WIDTH) * cosLat };
}

/** Where a coordinate falls in the viewBox for `viewport`. */
export function projectPoint(lat: number, lng: number, viewport: MapViewport): MapPoint {
  const degrees = degreesPerScreen(viewport);
  return {
    x: MAP_WIDTH / 2 + ((lng - viewport.centerLng) / degrees.lng) * MAP_WIDTH,
    y: MAP_HEIGHT / 2 - ((lat - viewport.centerLat) / degrees.lat) * MAP_HEIGHT,
  };
}

/** Where the SVG (`xMidYMid slice`) draws viewBox `point` in a box `boxWidth` px wide, in px. */
export function drawnPointPx(point: MapPoint, boxWidth: number): MapPoint {
  const scale = sliceScale(boxWidth);
  return {
    x: (boxWidth - MAP_WIDTH * scale) / 2 + point.x * scale,
    y: (MAP_BOX_HEIGHT_PX - MAP_HEIGHT * scale) / 2 + point.y * scale,
  };
}

/** A pin's `left` and `top` inside the pin layer, in percent. */
export function pinPercent(point: MapPoint): { left: number; top: number } {
  return { left: (point.x / MAP_WIDTH) * 100, top: (point.y / MAP_HEIGHT) * 100 };
}

/**
 * Where the pin layer (`PIN_LAYER_STYLE`, centred) puts the centre of the pin for viewBox `point`
 * in a box `boxWidth` px wide, in px. The browser does this in CSS; this mirrors it for tests.
 */
export function pinCentrePx(point: MapPoint, boxWidth: number): MapPoint {
  const layerWidth = Math.max(boxWidth, PIN_LAYER_MIN_WIDTH_PX);
  const layerHeight = (layerWidth * MAP_HEIGHT) / MAP_WIDTH;
  const { left, top } = pinPercent(point);
  return {
    x: (boxWidth - layerWidth) / 2 + (left / 100) * layerWidth,
    y: (MAP_BOX_HEIGHT_PX - layerHeight) / 2 + (top / 100) * layerHeight,
  };
}

/** True when the SVG draws viewBox `point` inside the visible box (edges included). */
export function isDrawnInBox(point: MapPoint, boxWidth: number): boolean {
  const { x, y } = drawnPointPx(point, boxWidth);
  return x >= 0 && x <= boxWidth && y >= 0 && y <= MAP_BOX_HEIGHT_PX;
}

/**
 * The viewport after dragging the map by (`dxPx`, `dyPx`) in a box `boxWidth` px wide. The move is
 * divided by the slice scale, so the point under the pointer follows it.
 */
export function panViewport(
  start: MapViewport,
  dxPx: number,
  dyPx: number,
  boxWidth: number,
): MapViewport {
  const scale = sliceScale(boxWidth);
  const degrees = degreesPerScreen(start);
  return {
    ...start,
    centerLng: clamp(start.centerLng - (dxPx / (MAP_WIDTH * scale)) * degrees.lng, -180, 180),
    centerLat: clamp(start.centerLat + (dyPx / (MAP_HEIGHT * scale)) * degrees.lat, -80, 80),
  };
}
