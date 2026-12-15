import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { ExportAnalysisDialog } from '@/features/analytics/ExportAnalysisDialog';
import { finishTrendSpec, milestoneOptions } from '@/features/analytics/overview';
import * as report from '@/features/report/export-pdf';
import * as download from '@/lib/download';
import { seedDashboardData } from '@/test/analytics';
import { renderWithProviders } from '@/test/render';

it('exports the chosen pages on A4 by default (R32)', async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(download, 'saveFile').mockImplementation(() => {});
  const data = await seedDashboardData();
  renderWithProviders(<ExportAnalysisDialog open data={data} onOpenChange={() => {}} />);
  const dialog = screen.getByRole('dialog', { name: 'Export PDF' });
  expect(within(dialog).getByRole('radio', { name: 'A4 landscape' })).toBeChecked();
  for (const page of ['Overview', 'Delays', 'Critical path', 'Progress']) {
    await user.click(within(dialog).getByRole('checkbox', { name: page }));
  }
  await user.click(within(dialog).getByRole('button', { name: 'Export' }));
  expect(within(dialog).getByText('Choose at least one page.')).toBeInTheDocument();
  await user.click(within(dialog).getByRole('checkbox', { name: 'Overview' }));
  await user.click(within(dialog).getByRole('button', { name: 'Export' }));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(expect.any(Blob), '003_analysis_2026-11-18.pdf'),
  );
});

// Beyond the plan's test: the other paper, the failure toast and Export while an analysis loads.

it('exports every page on A3 when it is chosen (R32)', async () => {
  const user = userEvent.setup();
  vi.spyOn(download, 'saveFile').mockImplementation(() => {});
  const exportPdf = vi
    .spyOn(report, 'exportAnalysisPdf')
    .mockResolvedValue(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));
  const onOpenChange = vi.fn();
  const data = await seedDashboardData();
  renderWithProviders(<ExportAnalysisDialog open data={data} onOpenChange={onOpenChange} />);
  const dialog = screen.getByRole('dialog', { name: 'Export PDF' });
  await user.click(within(dialog).getByRole('radio', { name: 'A3 landscape' }));
  await user.click(within(dialog).getByRole('button', { name: 'Export' }));
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(exportPdf).toHaveBeenCalledOnce();
  const [input] = exportPdf.mock.calls[0]!;
  expect(input.context.paper).toBe('a3');
  expect(input.model.pages.map((page) => page.id)).toEqual([
    'overview',
    'delays',
    'critical-path',
    'progress',
  ]);
});

it('says when the PDF could not be created and keeps the dialog open (R33)', async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(download, 'saveFile').mockImplementation(() => {});
  vi.spyOn(report, 'exportAnalysisPdf').mockRejectedValue(new Error('Out of memory.'));
  const onOpenChange = vi.fn();
  const data = await seedDashboardData();
  renderWithProviders(<ExportAnalysisDialog open data={data} onOpenChange={onOpenChange} />);
  const dialog = screen.getByRole('dialog', { name: 'Export PDF' });
  await user.click(within(dialog).getByRole('button', { name: 'Export' }));
  expect(
    await screen.findByText("The PDF couldn't be created. Try again, or export fewer pages."),
  ).toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: 'Export' })).toBeEnabled();
  expect(onOpenChange).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

it.each([
  ['the split loads', 'split'],
  ['the curves load', 'curves'],
] as const)('keeps Export disabled while %s (R32)', async (_, analysis) => {
  const data = await seedDashboardData();
  const loading =
    analysis === 'split'
      ? { ...data, split: { status: 'loading' as const, split: null } }
      : { ...data, curves: { status: 'loading' as const, curves: null } };
  renderWithProviders(<ExportAnalysisDialog open data={loading} onOpenChange={() => {}} />);
  const dialog = screen.getByRole('dialog', { name: 'Export PDF' });
  expect(within(dialog).getByRole('button', { name: 'Export' })).toBeDisabled();
});

it("heads the PDF with the series and the period's From and To codes (R32)", async () => {
  const user = userEvent.setup();
  vi.spyOn(download, 'saveFile').mockImplementation(() => {});
  const exportPdf = vi
    .spyOn(report, 'exportAnalysisPdf')
    .mockResolvedValue(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));
  const data = await seedDashboardData();
  renderWithProviders(<ExportAnalysisDialog open data={data} onOpenChange={() => {}} />);
  const dialog = screen.getByRole('dialog', { name: 'Export PDF' });
  await user.click(within(dialog).getByRole('button', { name: 'Export' }));
  await waitFor(() => expect(exportPdf).toHaveBeenCalledOnce());
  const [input] = exportPdf.mock.calls[0]!;
  expect(input.context).toMatchObject({
    projectCode: '003',
    projectName: data.project.name,
    memberCount: 3,
    fromCode: 'UP-01',
    toCode: 'UP-02',
    statusDate: data.to.digest.statusDate,
  });
});

it("prints the finish trend with the Overview's chosen milestones (R9, R32)", async () => {
  const user = userEvent.setup();
  vi.spyOn(download, 'saveFile').mockImplementation(() => {});
  const exportPdf = vi
    .spyOn(report, 'exportAnalysisPdf')
    .mockResolvedValue(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));
  const data = await seedDashboardData();
  renderWithProviders(<ExportAnalysisDialog open data={data} onOpenChange={() => {}} />);
  const dialog = screen.getByRole('dialog', { name: 'Export PDF' });
  await user.click(within(dialog).getByRole('button', { name: 'Export' }));
  await waitFor(() => expect(exportPdf).toHaveBeenCalledOnce());
  const [input] = exportPdf.mock.calls[0]!;
  const overview = input.model.pages.find((page) => page.id === 'overview');
  // Nothing is stored and the latest member has at most 6 milestones, so all are chosen (R9).
  const keys = milestoneOptions(data.members.at(-1)!).map((option) => option.key);
  expect(keys.length).toBeGreaterThan(0);
  expect(overview?.kind === 'overview' && overview.trend).toEqual(
    finishTrendSpec(data.members, keys),
  );
  expect(overview?.kind === 'overview' && overview.trend.series).toHaveLength(1 + keys.length);
});
