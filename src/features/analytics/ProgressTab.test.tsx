import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import type { ProgressCurves } from '@/data/schedule-types';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import { ProgressTab } from '@/features/analytics/ProgressTab';
import type { AnalysisMember } from '@/hooks/analysis-members';
import { seedDashboardData } from '@/test/analytics';
import { renderWithProviders } from '@/test/render';

it('shows the curve, the deviation and what is due (R18–R22)', async () => {
  const data = await seedDashboardData();
  renderWithProviders(<ProgressTab data={data} />);
  expect(screen.getByRole('img', { name: 'Progress curve' })).toBeInTheDocument();
  expect(screen.getByText('Schedule position')).toBeInTheDocument();
  expect(
    screen.getByText(
      'Weighted by original duration. Curves weighted by labour hours or cost will follow resource import.',
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole('table', { name: 'Due but not finished' })).toBeInTheDocument();
});

it('explains a baseline without weight', async () => {
  const data = await seedDashboardData();
  const weightless = {
    ...data,
    curves: {
      status: 'ready' as const,
      curves: { ...data.curves.curves!, totalWeight: 0, samples: [] },
    },
  };
  renderWithProviders(<ProgressTab data={weightless} />);
  expect(
    screen.getByText('No planned curve: the baseline has no activities with a duration.'),
  ).toBeInTheDocument();
});

it('notes a baseline without late dates, with or without weight (R19)', async () => {
  const data = await seedDashboardData();
  const curves = { ...data.curves.curves!, hasLateDates: false };
  const noLate = { ...data, curves: { status: 'ready' as const, curves } };
  const { unmount } = renderWithProviders(<ProgressTab data={noLate} />);
  expect(
    screen.getByText('The baseline has no late dates. Calculate it to see the late curve.'),
  ).toBeInTheDocument();
  unmount();

  const weightless = {
    ...data,
    curves: { status: 'ready' as const, curves: { ...curves, totalWeight: 0, samples: [] } },
  };
  renderWithProviders(<ProgressTab data={weightless} />);
  expect(
    screen.getByText('No planned curve: the baseline has no activities with a duration.'),
  ).toBeInTheDocument();
  expect(
    screen.getByText('The baseline has no late dates. Calculate it to see the late curve.'),
  ).toBeInTheDocument();
});

const FIGURES = [
  'Planned (early)',
  'Planned (late)',
  'Actual',
  'Difference',
  'Schedule position',
  'BEI',
];

/** A figure's tile: its label (`dt`), then its value and sub-line (`dd`). */
function tileText(label: string): Array<string | null> {
  return within(screen.getByText(label, { selector: 'dt' }).parentElement!)
    .getAllByRole('definition')
    .map((definition) => definition.textContent);
}

function withCurves(data: DashboardData, curves: ProgressCurves): DashboardData {
  return { ...data, curves: { status: 'ready', curves } };
}

it("shows the deviation at To's status date, with BEI's counts only when something was due (R22)", async () => {
  const data = await seedDashboardData();
  const { unmount } = renderWithProviders(<ProgressTab data={data} />);
  expect(FIGURES.map(tileText)).toEqual([
    ['100 %'],
    ['100 %'],
    ['15.5 %'],
    ['-84.5 pts'],
    ['-30.5 d'],
    ['0.17', '1 finished · 6 due'],
  ]);
  expect(screen.queryByText(/has no status date/)).not.toBeInTheDocument();
  unmount();

  renderWithProviders(
    <ProgressTab
      data={withCurves(data, { ...data.curves.curves!, bei: { due: 0, finished: 0, value: null } })}
    />,
  );
  expect(tileText('BEI')).toEqual(['—']);
});

it("links what is due to To's schedule, and says when the list is capped (R22, R28)", async () => {
  const data = await seedDashboardData();
  const curves = data.curves.curves!;
  const { unmount } = renderWithProviders(<ProgressTab data={data} />);
  const due = curves.dueNotFinished[0]!;
  const search = new URLSearchParams({ scheduleId: data.to.schedule.id, activity: due.id });
  expect(data.to.schedule.id).not.toBe(data.members[0]!.schedule.id);
  expect(screen.getByRole('link', { name: `Show in schedule: ${due.code}` })).toHaveAttribute(
    'href',
    `/w/${data.workspaceId}/p/${data.project.id}/schedule?${search.toString()}`,
  );
  expect(screen.queryByText(/^Showing \d+ of \d+\.$/)).not.toBeInTheDocument();
  unmount();

  const many = Array.from({ length: 200 }, (_, i) => ({
    ...due,
    key: `x${i}`,
    id: `act:x${i}`,
    code: `X${i}`,
  }));
  renderWithProviders(
    <ProgressTab
      data={withCurves(data, { ...curves, dueNotFinished: many, dueNotFinishedTotal: 250 })}
    />,
  );
  const table = screen.getByRole('table', { name: 'Due but not finished' });
  expect(within(table).getAllByRole('row')).toHaveLength(201);
  expect(screen.getByText('Showing 200 of 250.')).toBeInTheDocument();
});

it('says why there is no deviation when To has no status date (R22)', async () => {
  const data = await seedDashboardData();
  const curves = data.curves.curves!;
  const to: AnalysisMember = { ...data.to, digest: { ...data.to.digest, statusDate: null } };
  // What the engine returns without To's status date: no forecast, deviation or BEI.
  const undated = {
    ...withCurves(data, {
      ...curves,
      samples: curves.samples.map((sample) => ({ ...sample, forecast: null })),
      forecastStart: null,
      deviation: null,
      members: curves.members.slice(0, 2),
      bei: null,
      dueNotFinished: [],
      dueNotFinishedTotal: 0,
    }),
    members: [data.members[0]!, data.members[1]!, to],
    to,
  };
  renderWithProviders(<ProgressTab data={undated} />);
  expect(
    screen.getByText('Update 2 has no status date, so there is no deviation to show.'),
  ).toBeInTheDocument();
  expect(FIGURES.map(tileText)).toEqual(FIGURES.map(() => ['—']));
  // Nothing can be due without a status date, so the list doesn't claim that nothing is overdue.
  const due = screen.getByRole('region', { name: 'Due but not finished' });
  expect(within(due).getByText('—')).toBeInTheDocument();
  expect(within(due).queryByText('No activities match.')).not.toBeInTheDocument();
});

it('says no activities match when nothing due is left unfinished (R22)', async () => {
  const data = await seedDashboardData();
  const curves = data.curves.curves!;
  renderWithProviders(
    <ProgressTab
      data={withCurves(data, {
        ...curves,
        bei: { due: 6, finished: 6, value: 1 },
        dueNotFinished: [],
        dueNotFinishedTotal: 0,
      })}
    />,
  );
  const due = screen.getByRole('region', { name: 'Due but not finished' });
  expect(within(due).getByText('No activities match.')).toBeInTheDocument();
  expect(within(due).queryByRole('table')).not.toBeInTheDocument();
});

it('shows skeletons while the curves load, and a dash when they failed', async () => {
  const data = await seedDashboardData();
  const { unmount } = renderWithProviders(
    <ProgressTab data={{ ...data, curves: { status: 'loading', curves: null } }} />,
  );
  expect(screen.getAllByTestId('progress-figure-skeleton')).toHaveLength(6);
  expect(screen.getByTestId('progress-curve-skeleton')).toBeInTheDocument();
  expect(screen.getByTestId('due-skeleton')).toBeInTheDocument();
  expect(screen.queryByText('—')).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Progress' })).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByRole('region', { name: 'Due but not finished' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  unmount();

  renderWithProviders(
    <ProgressTab data={{ ...data, curves: { status: 'error', curves: null } }} />,
  );
  // Six figures, the chart and the list; never the error's message.
  expect(screen.getAllByText('—')).toHaveLength(8);
  expect(FIGURES.map(tileText)).toEqual(FIGURES.map(() => ['—']));
  expect(screen.queryByRole('img', { name: 'Progress curve' })).not.toBeInTheDocument();
  expect(screen.queryByTestId('progress-figure-skeleton')).not.toBeInTheDocument();
  expect(screen.queryByTestId('progress-curve-skeleton')).not.toBeInTheDocument();
  expect(screen.queryByTestId('due-skeleton')).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Progress' })).toHaveAttribute('aria-busy', 'false');
});

it('states the weighting whatever the state of the curves (R18)', async () => {
  const data = await seedDashboardData();
  const weightNote =
    'Weighted by original duration. Curves weighted by labour hours or cost will follow resource import.';
  const loading: DashboardData = { ...data, curves: { status: 'loading', curves: null } };
  const failed: DashboardData = { ...data, curves: { status: 'error', curves: null } };
  const weightless = withCurves(data, { ...data.curves.curves!, totalWeight: 0, samples: [] });
  for (const state of [loading, failed, weightless]) {
    const { unmount } = renderWithProviders(<ProgressTab data={state} />);
    expect(screen.getByText(weightNote)).toBeInTheDocument();
    unmount();
  }
});

it("shows the progress by update as the chart's table (R22, R30)", async () => {
  const user = userEvent.setup();
  const data = await seedDashboardData();
  renderWithProviders(<ProgressTab data={data} />);
  await user.click(screen.getByRole('button', { name: 'Table' }));
  const table = screen.getByRole('table', { name: 'Progress by update' });
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((header) => header.textContent),
  ).toEqual([
    'Schedule',
    'Status date',
    'Planned (early)',
    'Planned (late)',
    'Actual',
    'Difference',
    'Schedule position',
  ]);
  expect(
    within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent),
      ),
  ).toEqual([
    ['Baseline (BL-01)', '26.09.2026', '0 %', '0 %', '0 %', '0.0 pts', '0 d'],
    ['Update 1 (UP-01)', '26.10.2026', '100 %', '100 %', '9.1 %', '-90.9 pts', '-13.9 d'],
    ['Update 2 (UP-02)', '18.11.2026', '100 %', '100 %', '15.5 %', '-84.5 pts', '-30.5 d'],
  ]);
});

it('keeps the baseline notes for a baseline with weight and late dates, and while the curves load or after they failed (R19)', async () => {
  const data = await seedDashboardData();
  const noWeight = 'No planned curve: the baseline has no activities with a duration.';
  const noLate = 'The baseline has no late dates. Calculate it to see the late curve.';
  expect(data.curves.curves!.hasLateDates).toBe(true);
  expect(data.curves.curves!.totalWeight).toBeGreaterThan(0);
  const loading: DashboardData = { ...data, curves: { status: 'loading', curves: null } };
  const failed: DashboardData = { ...data, curves: { status: 'error', curves: null } };
  for (const state of [data, loading, failed]) {
    const { unmount } = renderWithProviders(<ProgressTab data={state} />);
    expect(screen.queryByText(noWeight)).not.toBeInTheDocument();
    expect(screen.queryByText(noLate)).not.toBeInTheDocument();
    unmount();
  }
});

it('says To has no status date only when it has none, whatever the state of the curves (R22)', async () => {
  const data = await seedDashboardData();
  expect(data.to.digest.statusDate).not.toBeNull();
  const loading: DashboardData = { ...data, curves: { status: 'loading', curves: null } };
  const failed: DashboardData = { ...data, curves: { status: 'error', curves: null } };
  // To is dated but its rollup has no % complete, so there is no deviation (D24 c).
  const noDeviation = withCurves(data, { ...data.curves.curves!, deviation: null });
  for (const state of [loading, failed, noDeviation]) {
    const { unmount } = renderWithProviders(<ProgressTab data={state} />);
    expect(screen.queryByText(/has no status date/)).not.toBeInTheDocument();
    unmount();
  }
});

it('shows the schedule position in days of the analysis calendar (R22)', async () => {
  const data = await seedDashboardData();
  const curves = data.curves.curves!;
  const tenHourDays: DashboardData = {
    ...withCurves(data, { ...curves, deviation: { ...curves.deviation!, positionMinutes: -6000 } }),
    analysisCalendar: { ...data.analysisCalendar, hoursPerDay: 10 },
  };
  renderWithProviders(<ProgressTab data={tenHourDays} />);
  expect(tileText('Schedule position')).toEqual(['-10 d']);
});
