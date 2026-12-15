import { Table2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactElement, ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import type { ChartBox, ChartLayout, ChartPoint } from '@/features/analytics/charts/axes';
import { readChartTheme, type ChartTheme } from '@/features/analytics/charts/chart-theme';
import { CanvasDraw2D, createRecordingDraw2D, type Draw2D } from '@/features/schedule/gantt/draw2d';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';

/** The width used until the element is measured, and when `ResizeObserver` doesn't exist. */
const DEFAULT_WIDTH = 640;
/** How far from the plot the pointer may be and still show the nearest point. */
const POINTER_MARGIN = 12;
const TOOLTIP_OFFSET = 12;

export interface ChartCanvasProps {
  title: string;
  height: number;
  render(draw: Draw2D, box: ChartBox, theme: ChartTheme): ChartLayout;
  /** The same data as an HTML table (R30); `caption` names it, the chart's title by default. */
  table: { columns: string[]; rows: string[][]; caption?: string };
  /**
   * The chart's own controls (such as the finish trend's milestone picker): drawn at the start of
   * the control row, opposite the Table toggle, and placed after the heading so they read as part
   * of the chart.
   */
  controls?: ReactNode;
}

type Render = ChartCanvasProps['render'];

/**
 * Draws the chart on `canvas` at its CSS width and the device pixel ratio, with the theme's
 * tokens. Without a canvas or a 2D context (jsdom), the layout comes from a recording Draw2D.
 */
function paintChart(
  canvas: HTMLCanvasElement | null,
  width: number,
  height: number,
  render: Render,
): ChartLayout {
  const theme = readChartTheme();
  const box: ChartBox = { x: 0, y: 0, width, height };
  const context = canvas?.getContext('2d') ?? null;
  if (canvas === null || context === null) {
    return render(createRecordingDraw2D(width, height), box, theme);
  }
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  return render(new CanvasDraw2D(context, width, height, ratio), box, theme);
}

function tooltipStyle(point: ChartPoint, width: number, height: number): CSSProperties {
  const flipX = point.x > width / 2;
  const flipY = point.y > height / 2;
  return {
    left: point.x + (flipX ? -TOOLTIP_OFFSET : TOOLTIP_OFFSET),
    top: point.y + (flipY ? -TOOLTIP_OFFSET : TOOLTIP_OFFSET),
    transform: `translate(${flipX ? '-100%' : '0'}, ${flipY ? '-100%' : '0'})`,
  };
}

/**
 * A chart drawn through Draw2D on a canvas (R30): a Table toggle that shows the same data as an
 * HTML table, and a tooltip with the nearest point's values on pointer hover and on keyboard focus
 * (ArrowRight and ArrowLeft move between points, Home and End jump to the ends, Escape hides it).
 * The canvas draws the title itself, as the PDF does, so the heading is for screen readers.
 */
export function ChartCanvas({
  title,
  height,
  render,
  table,
  controls,
}: ChartCanvasProps): ReactElement {
  const { theme: themeName } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layoutRef = useRef<ChartLayout | null>(null);
  const paintedThemeRef = useRef(themeName);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [showTable, setShowTable] = useState(false);
  const [hovered, setActive] = useState<{
    index: number;
    point: ChartPoint;
    render: Render;
  } | null>(null);
  // A tooltip belongs to the drawing it was read from: new chart data moves the points.
  const active = hovered !== null && hovered.render === render ? hovered : null;

  useEffect(() => {
    const element = containerRef.current;
    if (element === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const next = Math.floor(entries[0]?.contentRect.width ?? 0);
      if (next <= 0) return;
      setWidth(next);
      // The points move with the size, so a shown tooltip would point at the old place.
      setActive(null);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Painting in a layout effect keeps the layout ready for the first key press or pointer move.
  useLayoutEffect(() => {
    if (showTable) {
      layoutRef.current = null;
      return;
    }
    const canvas = canvasRef.current;
    layoutRef.current = paintChart(canvas, width, height, render);
    if (paintedThemeRef.current === themeName) return;
    paintedThemeRef.current = themeName;
    // ThemeProvider switches the `dark` class in its own effect, which runs after this one, so
    // the new theme's tokens are read again on the next frame.
    if (typeof requestAnimationFrame !== 'function') return;
    const frame = requestAnimationFrame(() => {
      layoutRef.current = paintChart(canvas, width, height, render);
    });
    return () => cancelAnimationFrame(frame);
  }, [height, render, showTable, themeName, width]);

  const show = (index: number, points: readonly ChartPoint[]) => {
    const point = points[index];
    if (point === undefined) return;
    setActive((current) =>
      current !== null &&
      current.index === index &&
      current.point === point &&
      current.render === render
        ? current
        : { index, point, render },
    );
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    if (event.key === 'Escape') {
      if (active === null) return;
      event.preventDefault();
      setActive(null);
      return;
    }
    const points = layoutRef.current?.points ?? [];
    if (points.length === 0) return;
    const last = points.length - 1;
    const current = active === null ? null : Math.min(active.index, last);
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = current === null ? 0 : Math.min(last, current + 1);
        break;
      case 'ArrowLeft':
        next = current === null ? last : Math.max(0, current - 1);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    show(next, points);
  };

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const layout = layoutRef.current;
    if (layout === null || layout.points.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const { plot } = layout;
    if (
      x < plot.x - POINTER_MARGIN ||
      x > plot.x + plot.width + POINTER_MARGIN ||
      y < plot.y - POINTER_MARGIN ||
      y > plot.y + plot.height + POINTER_MARGIN
    ) {
      setActive(null);
      return;
    }
    let nearest = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    layout.points.forEach((point, index) => {
      const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
      if (distance < nearestDistance) {
        nearest = index;
        nearestDistance = distance;
      }
    });
    show(nearest, layout.points);
  };

  return (
    <div ref={containerRef} className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-end gap-2">
        <h3 className="sr-only">{title}</h3>
        {controls !== undefined && (
          <div className="mr-auto flex min-w-0 items-center gap-2">{controls}</div>
        )}
        <Button
          type="button"
          variant={showTable ? 'secondary' : 'outline'}
          size="xs"
          aria-pressed={showTable}
          onClick={() => {
            setShowTable((current) => !current);
            setActive(null);
          }}
        >
          <Table2 className="size-3.5" aria-hidden="true" />
          Table
        </Button>
      </div>

      {showTable ? (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full border-collapse text-left text-xs">
            <caption className="px-3 py-2 text-left text-xs font-semibold text-foreground">
              {table.caption ?? title}
            </caption>
            <thead>
              <tr className="border-y border-border bg-muted/50 text-muted-foreground">
                {table.columns.map((column) => (
                  <th key={column} scope="col" className="px-3 py-2 font-medium">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {table.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="px-3 py-2 text-foreground tabular-nums">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={title}
            tabIndex={0}
            onKeyDown={handleKeyDown}
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            style={{ width: '100%', height }}
            className="block rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
          {active !== null && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground"
              style={{ left: active.point.x, top: active.point.y }}
            />
          )}
          <div
            role="status"
            className={cn(
              active === null
                ? 'sr-only'
                : 'pointer-events-none absolute z-10 max-w-64 rounded-md border border-border bg-popover px-2 py-1.5 text-xs text-popover-foreground shadow-popover',
            )}
            style={active === null ? undefined : tooltipStyle(active.point, width, height)}
          >
            {active !== null && (
              <>
                <p className="font-medium">{active.point.title}</p>
                {active.point.lines.map((line, index) => (
                  <p key={index} className="text-muted-foreground">
                    {line}
                  </p>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
