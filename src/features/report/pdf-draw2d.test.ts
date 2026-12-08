import { jsPDF } from 'jspdf';
import { describe, expect, it, vi } from 'vitest';
import { PdfDraw2D } from '@/features/report/pdf-draw2d';
import { registerPdfFonts } from '@/features/report/pdf-fonts';

function makeDoc() {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  registerPdfFonts(doc);
  return doc;
}

describe('PdfDraw2D (R32)', () => {
  it('maps renderer pixels into its frame in points', () => {
    const doc = makeDoc();
    const rect = vi.spyOn(doc, 'rect');
    const draw = new PdfDraw2D(doc, { x: 20, y: 40, width: 200, height: 100, scale: 0.5 });
    expect([draw.width, draw.height]).toEqual([400, 200]);
    draw.fillRect(10, 8, 100, 16, '#4f46e5');
    expect(rect).toHaveBeenLastCalledWith(25, 44, 50, 8, 'F');
  });
  it('draws Turkish text with the embedded font', () => {
    const doc = makeDoc();
    const text = vi.spyOn(doc, 'text');
    const setFont = vi.spyOn(doc, 'setFont');
    const draw = new PdfDraw2D(doc, { x: 0, y: 0, width: 400, height: 200, scale: 1 });
    draw.text(10, 10, 'İş programı ğüşöçı', {
      color: '#18181b',
      font: '600 11px Inter Variable, sans-serif',
    });
    expect(setFont).toHaveBeenLastCalledWith('Inter', 'bold');
    expect(text.mock.calls.at(-1)?.[0]).toBe('İş programı ğüşöçı');
    expect(doc.getFontList().Inter).toEqual(expect.arrayContaining(['normal', 'bold']));
    expect(doc.output().startsWith('%PDF-')).toBe(true);
  });

  // Beyond the plan's tests: the subsets hold the Turkish letters (a missing one draws a box), and
  // the other Draw2D calls map as the interface says.
  it('embeds the Turkish letters in both font styles', () => {
    const doc = makeDoc();
    for (const style of ['normal', 'bold']) {
      doc.setFont('Inter', style);
      const metadata = doc.getFont().metadata as { characterToGlyph(codePoint: number): number };
      const glyph = (char: string) => metadata.characterToGlyph(char.codePointAt(0) ?? 0);
      for (const char of 'İıŞşĞğÜüÖöÇç') expect(glyph(char), `${style} ${char}`).not.toBe(0);
      expect(glyph('中'), 'a letter outside the subset').toBe(0);
    }
  });

  it('clips to a rectangle without painting it', () => {
    const doc = makeDoc();
    const rect = vi.spyOn(doc, 'rect');
    const clip = vi.spyOn(doc, 'clip');
    const discardPath = vi.spyOn(doc, 'discardPath');
    const stroke = vi.spyOn(doc, 'stroke');
    const fill = vi.spyOn(doc, 'fill');
    const draw = new PdfDraw2D(doc, { x: 20, y: 40, width: 200, height: 100, scale: 0.5 });
    draw.clipRect(10, 8, 100, 16);
    expect(rect).toHaveBeenCalledExactlyOnceWith(25, 44, 50, 8, null);
    expect(clip).toHaveBeenCalledOnce();
    expect(discardPath).toHaveBeenCalledOnce();
    const order = [rect, clip, discardPath].map((spy) => spy.mock.invocationCallOrder[0] ?? 0);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(stroke).not.toHaveBeenCalled();
    expect(fill).not.toHaveBeenCalled();
  });

  it('sets the alpha for fills and strokes', () => {
    const doc = makeDoc();
    const draw = new PdfDraw2D(doc, { x: 0, y: 0, width: 400, height: 200, scale: 1 });
    draw.save();
    draw.setAlpha(0.4);
    draw.fillRect(0, 0, 10, 10, '#4f46e5');
    draw.restore();
    const pdf = doc.output();
    expect(pdf).toMatch(/\/ca 0\.4\b/);
    expect(pdf).toMatch(/\/CA 0\.4\b/);
  });

  it('scales line widths and dashes, and resets the dash for a solid line', () => {
    const doc = makeDoc();
    const width = vi.spyOn(doc, 'setLineWidth');
    const dash = vi.spyOn(doc, 'setLineDashPattern');
    const line = vi.spyOn(doc, 'line');
    const draw = new PdfDraw2D(doc, { x: 20, y: 40, width: 200, height: 100, scale: 0.5 });
    draw.line(10, 8, 30, 8, '#18181b', { width: 2, dash: [4, 2] });
    expect(line).toHaveBeenLastCalledWith(25, 44, 35, 44, 'S');
    expect(width).toHaveBeenLastCalledWith(1);
    expect(dash).toHaveBeenLastCalledWith([2, 1], 0);
    draw.strokeRect(0, 0, 10, 10, '#18181b');
    expect(width).toHaveBeenLastCalledWith(0.5);
    expect(dash).toHaveBeenLastCalledWith([], 0);
  });

  it('traces polylines and filled polygons in points', () => {
    const doc = makeDoc();
    const moveTo = vi.spyOn(doc, 'moveTo');
    const lineTo = vi.spyOn(doc, 'lineTo');
    const stroke = vi.spyOn(doc, 'stroke');
    const close = vi.spyOn(doc, 'close');
    const fill = vi.spyOn(doc, 'fill');
    const draw = new PdfDraw2D(doc, { x: 20, y: 40, width: 200, height: 100, scale: 0.5 });
    const points = [
      [0, 0],
      [10, 0],
      [10, 10],
    ] as const;
    draw.polyline(points, '#18181b');
    expect(moveTo.mock.calls).toEqual([[20, 40]]);
    expect(lineTo.mock.calls).toEqual([
      [25, 40],
      [25, 45],
    ]);
    expect(stroke).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
    draw.fillPolygon(points, '#4f46e5');
    expect(moveTo).toHaveBeenLastCalledWith(20, 40);
    expect(lineTo).toHaveBeenLastCalledWith(25, 45);
    expect(close).toHaveBeenCalledOnce();
    expect(fill).toHaveBeenCalledOnce();
    expect(stroke).toHaveBeenCalledOnce();
  });

  it('measures text in renderer pixels whatever the scale', () => {
    const doc = makeDoc();
    const font = '400 11px Inter Variable, sans-serif';
    const full = new PdfDraw2D(doc, { x: 0, y: 0, width: 400, height: 200, scale: 1 });
    const half = new PdfDraw2D(doc, { x: 0, y: 0, width: 400, height: 200, scale: 0.5 });
    const width = full.measureText('İş programı', font);
    expect(width).toBeGreaterThan(0);
    expect(half.measureText('İş programı', font)).toBeCloseTo(width, 6);
  });

  it('draws weights from 600 to 1000 in SemiBold and lower ones in Regular', () => {
    const doc = makeDoc();
    const setFont = vi.spyOn(doc, 'setFont');
    const draw = new PdfDraw2D(doc, { x: 0, y: 0, width: 400, height: 200, scale: 1 });
    const styleOf = (font: string) => {
      draw.measureText('a', font);
      return setFont.mock.calls.at(-1)?.[1];
    };
    expect(
      ['11px Inter', '500 11px Inter', '550 11px Inter', 'italic 599 11px Inter'].map(styleOf),
    ).toEqual(['normal', 'normal', 'normal', 'normal']);
    expect(
      [
        '600 11px Inter',
        '650 11px Inter',
        'italic 750 11px Inter',
        'bold 11px Inter',
        '1000 11px Inter',
      ].map(styleOf),
    ).toEqual(['bold', 'bold', 'bold', 'bold', 'bold']);
  });
});
