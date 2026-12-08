import type { ActivityType, RelationshipType } from '@/data/schedule-types';
import type { GanttInteractionOverlay } from '@/features/schedule/gantt/drag';
import type { Draw2D } from '@/features/schedule/gantt/draw2d';
import { routeOrthogonalLink } from '@/features/schedule/gantt/links';
import type { GanttTheme } from '@/features/schedule/gantt/theme';
import type { Timescale } from '@/features/schedule/gantt/timescale';
import { MINUTES_PER_DAY } from '@/lib/civil-date';

export const GANTT_ROW_HEIGHT = 32;
export const GANTT_HEADER_HEIGHT = 44;

export interface GanttRow {
  key: string;
  kind: 'wbs' | 'activity';
  activityType: ActivityType | null;
  start: number | null;
  finish: number | null;
  progressFinish: number | null;
  isCritical: boolean;
  isNearCritical: boolean;
  label: string;
  /** The compared schedule's start and finish (Release 1 spec R16), or `null` without a match. */
  baselineStart: number | null;
  baselineFinish: number | null;
}

export interface GanttLink {
  id: string;
  fromRow: number;
  toRow: number;
  type: RelationshipType;
  fromMinute: number;
  toMinute: number;
  isDriving: boolean;
  isCritical: boolean;
}

export interface GanttScene {
  rows: readonly GanttRow[];
  links: readonly GanttLink[];
  timescale: Timescale;
  scrollTop: number;
  scrollLeft: number;
  statusMinute: number | null;
  todayMinute: number | null;
  nonWorkingDays: (dayMinute: number) => boolean;
  /** `baseline`: a schedule is compared, so rows with both baseline dates draw them (R26). */
  show: {
    critical: boolean;
    links: boolean;
    drivingPath: ReadonlySet<string> | null;
    baseline: boolean;
  };
  selectedKey: string | null;
  hoveredRowKey?: string | null;
  editMode?: boolean;
  interactionOverlay?: GanttInteractionOverlay | null;
  theme: GanttTheme;
}

const BAR_HEIGHT = 16;
const BAR_OFFSET_Y = (GANTT_ROW_HEIGHT - BAR_HEIGHT) / 2;
const MIN_BAR_WIDTH = 4;
const MILESTONE_RADIUS = 6;
const PORT_OFFSET = 8;
const PORT_HALF = 3.5;
const HORIZONTAL_CULL_MARGIN = 24;
// While comparing (Release 1 spec R26): a task or LOE bar takes the top of the row and the
// baseline sits under it; a baseline milestone is a hollow diamond under the milestone.
const COMPARED_BAR_HEIGHT = 12;
const COMPARED_BAR_OFFSET_Y = 5;
const BASELINE_BAR_HEIGHT = 4;
const BASELINE_BAR_OFFSET_Y = 22;
const BASELINE_MILESTONE_RADIUS = 4;
const BASELINE_MILESTONE_CENTER_Y = 24;
const BASELINE_MILESTONE_LINE_WIDTH = 1.5;
const HEADER_TOP_FONT = '500 11px Inter Variable, ui-sans-serif, system-ui, sans-serif';
const HEADER_BOTTOM_FONT = '400 11px Inter Variable, ui-sans-serif, system-ui, sans-serif';

/** Space a timescale label keeps free in its cell, besides the label itself. */
const HEADER_LABEL_PADDING = 4;
/** How far a top-tier label starts into its cell, or into the view when its cell starts earlier. */
const HEADER_TOP_LABEL_INSET = 6;

export interface TimescaleHeaderOptions {
  /**
   * Print (the PDF report): also label the cells only partly in view, so a fitted span's edge
   * months are named. A bottom-tier label is centred in its cell's visible part, and a top-tier
   * label left out unless it fits whole in its cell's visible part. Off (the screen), a bottom-tier
   * label sits at its cell's centre when that centre is in view, and a top-tier label sticks to the
   * view's left edge.
   */
  labelPartialCells?: boolean;
}

/**
 * Renders the sticky two-tier Gantt timescale header (44 px tall) aligned with the Grid header. A
 * bottom-tier label is left out when its cell is narrower than the label and its padding.
 */
export function renderTimescaleHeader(
  draw: Draw2D,
  timescale: Timescale,
  scrollLeft: number,
  theme: GanttTheme,
  options: TimescaleHeaderOptions = {},
): void {
  const labelPartialCells = options.labelPartialCells ?? false;
  const half = Math.floor(draw.height / 2);
  draw.fillRect(0, 0, draw.width, draw.height, theme.card);
  const [topCells, bottomCells] = timescale.tiers(scrollLeft, scrollLeft + draw.width);

  // Top tier
  for (const cell of topCells) {
    const x = cell.x - scrollLeft;
    if (x + cell.width < 0 || x > draw.width) continue;
    draw.line(x, 0, x, half, theme.gridLine, { width: 1 });
    const labelX = Math.max(x + HEADER_TOP_LABEL_INSET, HEADER_TOP_LABEL_INSET);
    const fits = labelPartialCells
      ? labelX + draw.measureText(cell.label, HEADER_TOP_FONT) + HEADER_LABEL_PADDING <=
        Math.min(x + cell.width, draw.width)
      : labelX < x + cell.width - HEADER_LABEL_PADDING;
    if (fits) {
      draw.text(labelX, half / 2, cell.label, {
        color: theme.foreground,
        font: HEADER_TOP_FONT,
        align: 'left',
        baseline: 'middle',
      });
    }
  }

  // Tier divider
  draw.line(0, half, draw.width, half, theme.gridLine, { width: 1 });

  // Bottom tier
  for (const cell of bottomCells) {
    const x = cell.x - scrollLeft;
    if (x + cell.width < 0 || x > draw.width) continue;
    draw.line(x, half, x, draw.height, theme.gridLine, { width: 1 });
    // Where the label is centred, and how wide the space for it is there.
    let center = x + cell.width / 2;
    let room = cell.width;
    if (labelPartialCells) {
      const visibleLeft = Math.max(x, 0);
      const visibleRight = Math.min(x + cell.width, draw.width);
      center = (visibleLeft + visibleRight) / 2;
      room = visibleRight - visibleLeft;
    } else if (center < 0 || center > draw.width) {
      continue;
    }
    if (draw.measureText(cell.label, HEADER_BOTTOM_FONT) + HEADER_LABEL_PADDING > room) continue;
    draw.text(center, half + (draw.height - half) / 2, cell.label, {
      color: theme.mutedForeground,
      font: HEADER_BOTTOM_FONT,
      align: 'center',
      baseline: 'middle',
    });
  }

  // Bottom border matching grid header
  draw.line(0, draw.height - 1, draw.width, draw.height - 1, theme.gridLine, { width: 1 });
}

/** R26: while comparing, a row with both baseline dates draws its baseline under its own shape. */
function hasBaseline(row: GanttRow, show: GanttScene['show']): boolean {
  return show.baseline && row.baselineStart !== null && row.baselineFinish !== null;
}

function isMilestone(row: GanttRow): boolean {
  return row.activityType === 'start_milestone' || row.activityType === 'finish_milestone';
}

/**
 * Viewport x of a start/finish pair (a missing end takes the other's), or `null` when the pair is
 * undated or lies outside the horizontal cull bounds.
 */
function visibleSpan(
  start: number | null,
  finish: number | null,
  timescale: Timescale,
  scrollLeft: number,
  cullLeft: number,
  cullRight: number,
): { startMin: number; x1: number; x2: number } | null {
  if (start === null && finish === null) return null;
  const startMin = start ?? finish!;
  const finishMin = finish ?? start!;
  const x1 = timescale.x(startMin) - scrollLeft;
  const x2 = timescale.x(finishMin) - scrollLeft;
  if (x2 < cullLeft || x1 > cullRight) return null;
  return { startMin, x1, x2 };
}

/**
 * Pure headless Gantt renderer drawing only visible rows and visible day columns onto `Draw2D`
 * (spec §7.2, S6, S10, S12).
 */
export function renderGantt(draw: Draw2D, scene: GanttScene): void {
  const { rows, timescale, scrollTop, scrollLeft, theme, show } = scene;
  const viewWidth = draw.width;
  const viewHeight = draw.height;

  // 1. Card background
  draw.fillRect(0, 0, viewWidth, viewHeight, theme.card);

  // 2. Weekend / non-working day vertical bands (day & week zoom only)
  if (timescale.zoom === 'day' || timescale.zoom === 'week') {
    const startMin = timescale.minuteAt(scrollLeft);
    const endMin = timescale.minuteAt(scrollLeft + viewWidth);
    const firstDay = Math.floor(startMin / MINUTES_PER_DAY);
    const lastDay = Math.ceil(endMin / MINUTES_PER_DAY);
    for (let d = firstDay; d <= lastDay; d++) {
      const dayMin = d * MINUTES_PER_DAY;
      if (!scene.nonWorkingDays(dayMin)) continue;
      const x1 = timescale.x(dayMin) - scrollLeft;
      const x2 = timescale.x(dayMin + MINUTES_PER_DAY) - scrollLeft;
      if (x2 < 0 || x1 > viewWidth) continue;
      draw.fillRect(x1, 0, Math.max(1, x2 - x1), viewHeight, theme.weekend);
    }
  }

  // Viewport row bounds (O(viewport rows))
  const firstRow = Math.max(0, Math.floor(scrollTop / GANTT_ROW_HEIGHT));
  const lastRow = Math.min(rows.length - 1, Math.ceil((scrollTop + viewHeight) / GANTT_ROW_HEIGHT));

  // 3. Selected row highlight + horizontal row dividers
  for (let i = firstRow; i <= lastRow; i++) {
    const row = rows[i]!;
    const y = i * GANTT_ROW_HEIGHT - scrollTop;
    if (row.key === scene.selectedKey) {
      draw.fillRect(0, y, viewWidth, GANTT_ROW_HEIGHT, theme.accent);
    }
    draw.line(0, y + GANTT_ROW_HEIGHT, viewWidth, y + GANTT_ROW_HEIGHT, theme.gridLine, {
      width: 1,
    });
  }

  // 4. Today dashed line & status-date solid line
  if (scene.todayMinute !== null) {
    const tx = timescale.x(scene.todayMinute) - scrollLeft;
    if (tx >= -2 && tx <= viewWidth + 2) {
      draw.line(tx, 0, tx, viewHeight, theme.todayLine, { width: 1, dash: [4, 4] });
    }
  }
  if (scene.statusMinute !== null) {
    const sx = timescale.x(scene.statusMinute) - scrollLeft;
    if (sx >= -2 && sx <= viewWidth + 2) {
      draw.line(sx, 0, sx, viewHeight, theme.statusLine, { width: 1.5 });
    }
  }

  // 5. Row shapes (WBS brackets, LOE bars, task bars + progress fill, milestone diamonds)
  const cullLeft = -HORIZONTAL_CULL_MARGIN;
  const cullRight = viewWidth + HORIZONTAL_CULL_MARGIN;
  const spotlight = show.drivingPath;

  for (let i = firstRow; i <= lastRow; i++) {
    const row = rows[i]!;
    const compared = hasBaseline(row, show);
    const shape = visibleSpan(row.start, row.finish, timescale, scrollLeft, cullLeft, cullRight);
    const baseline = compared
      ? visibleSpan(
          row.baselineStart,
          row.baselineFinish,
          timescale,
          scrollLeft,
          cullLeft,
          cullRight,
        )
      : null;
    if (shape === null && baseline === null) continue;

    const y = i * GANTT_ROW_HEIGHT - scrollTop;
    const isDimmed = spotlight !== null && !spotlight.has(row.key);

    if (isDimmed && draw.setAlpha) {
      draw.save();
      draw.setAlpha(0.25);
    }

    if (shape !== null) {
      const { startMin, x1, x2 } = shape;
      if (row.kind === 'wbs') {
        const width = Math.max(MIN_BAR_WIDTH, x2 - x1);
        const topY = y + 9;
        draw.fillRect(x1, topY, width, 5, theme.summary);
        draw.fillPolygon(
          [
            [x1, topY + 5],
            [x1 + 5, topY + 5],
            [x1, topY + 11],
          ],
          theme.summary,
        );
        draw.fillPolygon(
          [
            [x1 + width, topY + 5],
            [x1 + width - 5, topY + 5],
            [x1 + width, topY + 11],
          ],
          theme.summary,
        );
      } else if (isMilestone(row)) {
        const cx = row.activityType === 'finish_milestone' ? x2 : x1;
        const cy = y + GANTT_ROW_HEIGHT / 2;
        const color = row.isCritical && show.critical ? theme.critical : theme.milestone;
        draw.fillPolygon(
          [
            [cx, cy - MILESTONE_RADIUS],
            [cx + MILESTONE_RADIUS, cy],
            [cx, cy + MILESTONE_RADIUS],
            [cx - MILESTONE_RADIUS, cy],
          ],
          color,
        );
      } else if (row.activityType === 'level_of_effort') {
        const width = Math.max(MIN_BAR_WIDTH, x2 - x1);
        const barY = compared ? y + COMPARED_BAR_OFFSET_Y : y + (GANTT_ROW_HEIGHT - 6) / 2;
        draw.fillRect(x1, barY, width, compared ? COMPARED_BAR_HEIGHT : 6, theme.summary);
      } else {
        const width = Math.max(MIN_BAR_WIDTH, x2 - x1);
        const barY = y + (compared ? COMPARED_BAR_OFFSET_Y : BAR_OFFSET_Y);
        const barHeight = compared ? COMPARED_BAR_HEIGHT : BAR_HEIGHT;
        const useCrit = row.isCritical && show.critical;
        const barColor = useCrit ? theme.critical : theme.bar;
        draw.fillRect(x1, barY, width, barHeight, barColor);
        if (row.progressFinish !== null && row.progressFinish > startMin) {
          const px = Math.min(x1 + width, timescale.x(row.progressFinish) - scrollLeft);
          if (px > x1) {
            const progressColor = useCrit ? theme.criticalProgress : theme.barProgress;
            draw.fillRect(x1, barY, px - x1, barHeight, progressColor);
          }
        }
      }
    }

    // The compared schedule's dates, under the row's own shape (R26).
    if (baseline !== null) {
      if (isMilestone(row)) {
        const cx = row.activityType === 'finish_milestone' ? baseline.x2 : baseline.x1;
        const cy = y + BASELINE_MILESTONE_CENTER_Y;
        const r = BASELINE_MILESTONE_RADIUS;
        draw.polyline(
          [
            [cx, cy - r],
            [cx + r, cy],
            [cx, cy + r],
            [cx - r, cy],
            [cx, cy - r],
          ],
          theme.baseline,
          { width: BASELINE_MILESTONE_LINE_WIDTH },
        );
      } else {
        const width = Math.max(MIN_BAR_WIDTH, baseline.x2 - baseline.x1);
        draw.fillRect(
          baseline.x1,
          y + BASELINE_BAR_OFFSET_Y,
          width,
          BASELINE_BAR_HEIGHT,
          theme.baseline,
        );
      }
    }

    if (isDimmed && draw.setAlpha) {
      draw.restore();
    }
  }

  // 6. Relationship links layer (orthogonal routing, viewport-culled)
  if (show.links && scene.links.length > 0) {
    const minLinkRow = firstRow - 5;
    const maxLinkRow = lastRow + 5;
    for (let i = 0; i < scene.links.length; i++) {
      const link = scene.links[i]!;
      if (
        (link.fromRow < minLinkRow && link.toRow < minLinkRow) ||
        (link.fromRow > maxLinkRow && link.toRow > maxLinkRow)
      ) {
        continue;
      }

      const fromX = timescale.x(link.fromMinute) - scrollLeft;
      const toX = timescale.x(link.toMinute) - scrollLeft;
      if ((fromX < cullLeft && toX < cullLeft) || (fromX > cullRight && toX > cullRight)) {
        continue;
      }

      const fromY = link.fromRow * GANTT_ROW_HEIGHT + GANTT_ROW_HEIGHT / 2 - scrollTop;
      const toY = link.toRow * GANTT_ROW_HEIGHT + GANTT_ROW_HEIGHT / 2 - scrollTop;
      const routed = routeOrthogonalLink({
        type: link.type,
        fromX,
        fromY,
        toX,
        toY,
        rowHeight: GANTT_ROW_HEIGHT,
      });

      const inSpotlight =
        spotlight === null || spotlight.has(`rel:${link.id}`) || spotlight.has(link.id);
      const isDimmed = !inSpotlight;
      const highlightDriving = link.isDriving || (spotlight !== null && inSpotlight);
      const color = highlightDriving ? theme.linkDriving : theme.link;

      if (isDimmed && draw.setAlpha) {
        draw.save();
        draw.setAlpha(0.18);
      }

      draw.polyline(
        routed.points,
        color,
        highlightDriving ? { width: 1.25 } : { width: 1, dash: [4, 3] },
      );
      draw.fillPolygon(routed.arrowHead, color);

      if (isDimmed && draw.setAlpha) {
        draw.restore();
      }
    }
  }

  // 7. Connector ports on selected/hovered activity row in Edit mode
  if (scene.editMode) {
    for (let i = firstRow; i <= lastRow; i++) {
      const row = rows[i]!;
      if (
        row.kind !== 'activity' ||
        row.activityType === 'wbs_summary' ||
        row.activityType === 'level_of_effort'
      ) {
        continue;
      }
      if (row.key !== scene.selectedKey && row.key !== scene.hoveredRowKey) continue;
      if (row.start === null && row.finish === null) continue;

      const startMin = row.start ?? row.finish!;
      const finishMin = row.finish ?? row.start!;
      const x1 = timescale.x(startMin) - scrollLeft;
      const x2 = timescale.x(finishMin) - scrollLeft;
      const cy = i * GANTT_ROW_HEIGHT + GANTT_ROW_HEIGHT / 2 - scrollTop;

      let startPortX: number;
      let finishPortX: number;
      if (row.activityType === 'start_milestone' || row.activityType === 'finish_milestone') {
        const cx = row.activityType === 'finish_milestone' ? x2 : x1;
        startPortX = cx - MILESTONE_RADIUS - PORT_OFFSET;
        finishPortX = cx + MILESTONE_RADIUS + PORT_OFFSET;
      } else {
        const width = Math.max(MIN_BAR_WIDTH, x2 - x1);
        startPortX = x1 - PORT_OFFSET;
        finishPortX = x1 + width + PORT_OFFSET;
      }

      for (const px of [startPortX, finishPortX]) {
        draw.fillRect(px - PORT_HALF, cy - PORT_HALF, PORT_HALF * 2, PORT_HALF * 2, theme.card);
        draw.strokeRect(
          px - PORT_HALF,
          cy - PORT_HALF,
          PORT_HALF * 2,
          PORT_HALF * 2,
          theme.linkDriving,
          1,
        );
      }
    }
  }

  // 8. Interactive drag overlay (ghost bar + badge or rubber-band link + relationship badge)
  const overlay = scene.interactionOverlay;
  if (overlay?.kind === 'bar-ghost') {
    const gx1 = timescale.x(overlay.startMinute) - scrollLeft;
    const gx2 = timescale.x(overlay.finishMinute) - scrollLeft;
    const gw = Math.max(MIN_BAR_WIDTH, gx2 - gx1);
    // The ghost takes the box of the bar it previews, which is shorter while comparing (R26).
    const ghostRow = rows[overlay.rowIndex];
    const ghostCompared = ghostRow !== undefined && hasBaseline(ghostRow, show);
    const gh = ghostCompared ? COMPARED_BAR_HEIGHT : BAR_HEIGHT;
    const gy =
      overlay.rowIndex * GANTT_ROW_HEIGHT -
      scrollTop +
      (ghostCompared ? COMPARED_BAR_OFFSET_Y : BAR_OFFSET_Y);

    draw.save();
    draw.setAlpha?.(0.45);
    draw.fillRect(gx1, gy, gw, gh, theme.bar);
    if (overlay.progressMinute !== null && overlay.progressMinute > overlay.startMinute) {
      const gpx = Math.min(gx1 + gw, timescale.x(overlay.progressMinute) - scrollLeft);
      if (gpx > gx1) {
        draw.fillRect(gx1, gy, gpx - gx1, gh, theme.barProgress);
      }
    }
    draw.restore();
    draw.strokeRect(gx1, gy, gw, gh, theme.foreground, 1);

    const badgeW = Math.max(36, draw.measureText(overlay.badgeLabel, HEADER_TOP_FONT) + 12);
    const badgeX = Math.max(4, Math.min(viewWidth - badgeW - 4, gx1 + gw / 2 - badgeW / 2));
    const badgeY = Math.max(2, gy - 18);
    draw.fillRect(badgeX, badgeY, badgeW, 16, theme.card);
    draw.strokeRect(badgeX, badgeY, badgeW, 16, theme.border, 1);
    draw.text(badgeX + badgeW / 2, badgeY + 8, overlay.badgeLabel, {
      color: theme.foreground,
      font: HEADER_TOP_FONT,
      align: 'center',
      baseline: 'middle',
    });
  } else if (overlay?.kind === 'link-draw') {
    draw.line(overlay.fromX, overlay.fromY, overlay.toX, overlay.toY, theme.linkDriving, {
      width: 1.5,
      dash: [4, 3],
    });
    draw.fillRect(
      overlay.fromX - PORT_HALF,
      overlay.fromY - PORT_HALF,
      PORT_HALF * 2,
      PORT_HALF * 2,
      theme.linkDriving,
    );
    draw.fillRect(
      overlay.toX - PORT_HALF,
      overlay.toY - PORT_HALF,
      PORT_HALF * 2,
      PORT_HALF * 2,
      theme.linkDriving,
    );
    if (overlay.relType !== null) {
      const badgeW = 28;
      const badgeX = Math.max(4, Math.min(viewWidth - badgeW - 4, overlay.toX - badgeW / 2));
      const badgeY = Math.max(2, overlay.toY - 22);
      draw.fillRect(badgeX, badgeY, badgeW, 16, theme.card);
      draw.strokeRect(badgeX, badgeY, badgeW, 16, theme.linkDriving, 1);
      draw.text(badgeX + badgeW / 2, badgeY + 8, overlay.relType, {
        color: theme.foreground,
        font: HEADER_TOP_FONT,
        align: 'center',
        baseline: 'middle',
      });
    }
  }
}
