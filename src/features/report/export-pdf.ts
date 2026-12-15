import type { WallClock } from '@/data/schedule-types';
import type { AnalysisReportContext, AnalysisReportModel } from './analysis-report-model';
import type { ReportContext } from './render-report';
import type { ReportModel } from './report-model';

// The one entry to the PDF report code (Release 1 spec R33; Release 2 spec R33): jspdf, the
// embedded font and the rendering load here with import(), so they stay in lazy chunks until the
// user exports.

/**
 * The report's file name (R28): `{project code}_{schedule code}_{status date}.pdf`, the status date
 * as `YYYY-MM-DD`, or `nodate` without one.
 */
export function reportFileName(
  projectCode: string,
  scheduleCode: string,
  statusDate: WallClock | null,
): string {
  const day = statusDate === null ? 'nodate' : statusDate.slice(0, 10);
  return `${projectCode}_${scheduleCode}_${day}.pdf`;
}

/**
 * Builds the progress report as a PDF (R28–R33): a landscape document in points on the context's
 * paper, with the embedded font, drawn page by page. `onProgress(page, total)` follows each page.
 */
export async function exportSchedulePdf(
  input: { model: ReportModel; context: ReportContext },
  onProgress?: (page: number, total: number) => void,
): Promise<Blob> {
  const [{ jsPDF }, { registerPdfFonts }, { renderReport }] = await Promise.all([
    import('jspdf'),
    import('./pdf-fonts'),
    import('./render-report'),
  ]);
  const doc = new jsPDF({ unit: 'pt', format: input.context.paper, orientation: 'landscape' });
  registerPdfFonts(doc);
  await renderReport(doc, input.model, input.context, onProgress);
  return doc.output('blob');
}

/**
 * The analysis PDF's file name (Release 2 R32): `{project code}_analysis_{status date}.pdf`, To's
 * status date as `YYYY-MM-DD`, or `nodate` without one.
 */
export function analysisFileName(projectCode: string, statusDate: WallClock | null): string {
  const day = statusDate === null ? 'nodate' : statusDate.slice(0, 10);
  return `${projectCode}_analysis_${day}.pdf`;
}

/**
 * Builds the analysis report as a PDF (Release 2 R32–R33): a landscape document in points on the
 * context's paper, with the embedded font, drawn page by page. `onProgress(page, total)` follows
 * each page.
 */
export async function exportAnalysisPdf(
  input: { model: AnalysisReportModel; context: AnalysisReportContext },
  onProgress?: (page: number, total: number) => void,
): Promise<Blob> {
  const [{ jsPDF }, { registerPdfFonts }, { renderAnalysisReport }] = await Promise.all([
    import('jspdf'),
    import('./pdf-fonts'),
    import('./render-analysis-report'),
  ]);
  const doc = new jsPDF({ unit: 'pt', format: input.context.paper, orientation: 'landscape' });
  registerPdfFonts(doc);
  await renderAnalysisReport(doc, input.model, input.context, onProgress);
  return doc.output('blob');
}
