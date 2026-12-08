import { GState, type jsPDF } from 'jspdf';
import type { Draw2D } from '@/features/schedule/gantt/draw2d';
import { PDF_FONT_FAMILY } from './pdf-fonts';

/**
 * Where a {@link PdfDraw2D} draws on the page, in points (the document's unit must be `pt`).
 * `scale` is points per renderer pixel.
 */
export interface PdfFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
}

type TextOptions = Parameters<Draw2D['text']>[3];
type StrokeOptions = { width?: number; dash?: number[] };

const FONT_SIZE_PX = /(\d+(?:\.\d+)?)px\b/;

/**
 * The weight and pixel size of a CSS font shorthand such as `'600 11px Inter Variable, sans-serif'`,
 * the form the Gantt renderer uses. A missing weight is 400, a number from 1 to 1000 is the weight
 * (as in CSS), and `bold` and `bolder` count as 700.
 */
function parseCssFont(font: string): { weight: number; sizePx: number } {
  const size = FONT_SIZE_PX.exec(font);
  if (size === null) {
    throw new Error(`The PDF can't draw the font "${font}": it has no px size.`);
  }
  let weight = 400;
  for (const token of font.slice(0, size.index).trim().split(/\s+/)) {
    const value = /^\d+(?:\.\d+)?$/.test(token) ? Number(token) : Number.NaN;
    if (value >= 1 && value <= 1000) weight = value;
    else if (token === 'bold' || token === 'bolder') weight = 700;
  }
  return { weight, sizePx: Number(size[1]) };
}

/**
 * A {@link Draw2D} over a jsPDF page (Release 1 spec R32), so the Gantt renderer draws the report
 * as vector graphics. Renderer pixels map into `frame`: `x` → `frame.x + x * scale` (points).
 * Fonts map to the embedded Inter (`registerPdfFonts`): weight 600 and up is `bold`, the rest
 * `normal`. Colours pass through unchanged, so the renderer gets a hex theme (`LIGHT_GANTT_THEME`).
 */
export class PdfDraw2D implements Draw2D {
  readonly width: number;
  readonly height: number;
  private readonly doc: jsPDF;
  private readonly frame: PdfFrame;

  constructor(doc: jsPDF, frame: PdfFrame) {
    if (!(frame.scale > 0)) throw new RangeError('PdfDraw2D needs a scale above 0.');
    if (doc.internal.scaleFactor !== 1) {
      throw new RangeError('PdfDraw2D needs a document whose unit is pt.');
    }
    this.doc = doc;
    this.frame = { ...frame };
    this.width = frame.width / frame.scale;
    this.height = frame.height / frame.scale;
  }

  private x(px: number): number {
    return this.frame.x + px * this.frame.scale;
  }

  private y(px: number): number {
    return this.frame.y + px * this.frame.scale;
  }

  private size(px: number): number {
    return px * this.frame.scale;
  }

  private setStroke(color: string, options?: StrokeOptions): void {
    this.doc.setDrawColor(color);
    this.doc.setLineWidth(this.size(options?.width ?? 1));
    const dash = (options?.dash ?? []).map((part) => this.size(part));
    this.doc.setLineDashPattern(dash, 0);
  }

  private setFont(font: string): void {
    const { weight, sizePx } = parseCssFont(font);
    this.doc.setFont(PDF_FONT_FAMILY, weight >= 600 ? 'bold' : 'normal');
    this.doc.setFontSize(sizePx * this.frame.scale);
  }

  private tracePath(points: ReadonlyArray<readonly [number, number]>): void {
    const [first, ...rest] = points;
    if (first === undefined) return;
    this.doc.moveTo(this.x(first[0]), this.y(first[1]));
    for (const [px, py] of rest) this.doc.lineTo(this.x(px), this.y(py));
  }

  save(): void {
    this.doc.saveGraphicsState();
  }

  restore(): void {
    this.doc.restoreGraphicsState();
  }

  /** Like Canvas `globalAlpha`, it applies to fills and strokes until `restore`. */
  setAlpha(alpha: number): void {
    this.doc.setGState(new GState({ opacity: alpha, 'stroke-opacity': alpha }));
  }

  clipRect(x: number, y: number, w: number, h: number): void {
    this.doc.rect(this.x(x), this.y(y), this.size(w), this.size(h), null);
    this.doc.clip();
    this.doc.discardPath();
  }

  fillRect(x: number, y: number, w: number, h: number, color: string): void {
    this.doc.setFillColor(color);
    this.doc.rect(this.x(x), this.y(y), this.size(w), this.size(h), 'F');
  }

  strokeRect(x: number, y: number, w: number, h: number, color: string, lineWidth = 1): void {
    this.setStroke(color, { width: lineWidth });
    this.doc.rect(this.x(x), this.y(y), this.size(w), this.size(h), 'S');
  }

  line(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    options?: StrokeOptions,
  ): void {
    this.setStroke(color, options);
    this.doc.line(this.x(x1), this.y(y1), this.x(x2), this.y(y2), 'S');
  }

  polyline(
    points: ReadonlyArray<readonly [number, number]>,
    color: string,
    options?: StrokeOptions,
  ): void {
    if (points.length < 2) return;
    this.setStroke(color, options);
    this.tracePath(points);
    this.doc.stroke();
  }

  fillPolygon(points: ReadonlyArray<readonly [number, number]>, color: string): void {
    if (points.length < 3) return;
    this.doc.setFillColor(color);
    this.tracePath(points);
    this.doc.close();
    this.doc.fill();
  }

  text(x: number, y: number, value: string, options: TextOptions): void {
    this.setFont(options.font);
    this.doc.setTextColor(options.color);
    this.doc.text(value, this.x(x), this.y(y), {
      align: options.align ?? 'left',
      baseline: options.baseline ?? 'middle',
    });
  }

  measureText(value: string, font: string): number {
    this.setFont(font);
    return this.doc.getTextWidth(value) / this.frame.scale;
  }
}
