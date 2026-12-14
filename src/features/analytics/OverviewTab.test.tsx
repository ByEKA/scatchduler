import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import { OverviewTab } from '@/features/analytics/OverviewTab';
import type { AnalysisMember } from '@/hooks/analysis-members';
import { readKey } from '@/lib/storage';
import { seedDashboardData } from '@/test/analytics';
import { renderWithProviders } from '@/test/render';

it('shows the tiles, what changed and the finish trend (R27, R29, R9)', async () => {
  const data = await seedDashboardData();
  renderWithProviders(<OverviewTab data={data} />);
  for (const label of [
    'Forecast finish',
    'Period',
    'Progress',
    'Schedule position',
    'BEI',
    'Critical activities',
  ]) {
    expect(screen.getByText(label)).toBeInTheDocument();
  }
  const changed = screen.getByRole('region', { name: 'What changed' });
  expect(within(changed).getAllByRole('listitem')[0]).toHaveTextContent(
    /^The forecast finish moved \d+ days? later from UP-01 to UP-02, to \d{2}\.\d{2}\.\d{4}\.$/,
  );
  expect(screen.getByRole('img', { name: 'Finish date trend' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Milestones (2)' })).toBeInTheDocument();
});

/** A tile's box: its label (`dt`) and its value and sub-line (`dd`). */
function tile(label: string): HTMLElement {
  return screen.getByText(label, { selector: 'dt' }).parentElement!;
}

function tileText(label: string): Array<string | null> {
  return within(tile(label))
    .getAllByRole('definition')
    .map((definition) => definition.textContent);
}

it("fills the tiles and the sentences from the period's analyses (R27, R29)", async () => {
  const data = await seedDashboardData();
  renderWithProviders(<OverviewTab data={data} />);
  expect(tileText('Forecast finish')).toEqual(['30.11.2026', '-30 d vs baseline']);
  expect(tileText('Period')).toEqual(['-18 d', 'UP-01 → UP-02']);
  expect(tileText('Progress')).toEqual(['15.5 %', 'Plan 100 %']);
  expect(tileText('Schedule position')).toEqual(['-30.5 d', 'vs baseline plan']);
  expect(tileText('BEI')).toEqual(['0.17', '1 finished · 6 due']);
  expect(tileText('Critical activities')).toEqual(['4', '1 joined · 1 left']);
  const changed = screen.getByRole('region', { name: 'What changed' });
  expect(
    within(changed)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual([
    'The forecast finish moved 18 days later from UP-01 to UP-02, to 30.11.2026.',
    'Progress moved it 16 days later and plan changes 2 days later.',
    'It is 30 days later than the baseline finish (19.10.2026).',
    '1 activity joined the critical path: A1020 Excavation and shoring.',
    'Progress (15.5 %) is 84.5 points behind the baseline plan, where the plan was on 06.10.2026.',
    'By the status date 6 activities were due and 1 is finished (BEI 0.17).',
  ]);
});

it.each([
  { loading: 'period', skeletons: ['Period', 'Critical activities'] },
  { loading: 'split', skeletons: [] },
  { loading: 'curves', skeletons: ['Progress', 'Schedule position', 'BEI'] },
] as const)(
  'waits with skeletons while the $loading analysis loads',
  async ({ loading, skeletons }) => {
    const seeded = await seedDashboardData();
    const data: DashboardData = {
      ...seeded,
      period: loading === 'period' ? { status: 'loading', analysis: null } : seeded.period,
      split: loading === 'split' ? { status: 'loading', split: null } : seeded.split,
      curves: loading === 'curves' ? { status: 'loading', curves: null } : seeded.curves,
    };
    renderWithProviders(<OverviewTab data={data} />);
    expect(screen.getByRole('region', { name: 'Overview' })).toHaveAttribute('aria-busy', 'true');
    const changed = screen.getByRole('region', { name: 'What changed' });
    expect(changed).toHaveAttribute('aria-busy', 'true');
    expect(within(changed).queryAllByRole('listitem')).toHaveLength(0);
    expect(within(changed).getByTestId('what-changed-skeleton')).toBeInTheDocument();
    const busyTiles = screen
      .queryAllByTestId('overview-tile-skeleton')
      .map((skeleton) => skeleton.closest('dd')!.parentElement!.querySelector('dt')!.textContent);
    expect(busyTiles).toEqual(skeletons);
    expect(tileText('Forecast finish')).toEqual(['30.11.2026', '-30 d vs baseline']);
  },
);

it('redraws the finish trend with the milestones chosen in the picker (R9)', async () => {
  const user = userEvent.setup();
  const data = await seedDashboardData();
  renderWithProviders(<OverviewTab data={data} />);
  const picker = screen.getByRole('button', { name: 'Milestones (2)' });
  // The picker belongs to the chart: it follows the chart's heading and comes before its Table toggle.
  const heading = screen.getByRole('heading', { name: 'Finish date trend' });
  expect(heading.compareDocumentPosition(picker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(
    picker.compareDocumentPosition(screen.getByRole('button', { name: 'Table' })) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await user.click(picker);
  expect(screen.getByRole('checkbox', { name: 'A1050 Substructure complete' })).toBeChecked();
  await user.click(screen.getByRole('checkbox', { name: 'A1000 Notice to proceed' }));

  expect(screen.getByRole('button', { name: 'Milestones (1)' })).toBeInTheDocument();
  expect(readKey(`ui.analysisMilestones.${data.project.id}`)).toBe('["a1050"]');
  await user.keyboard('{Escape}');
  await user.click(screen.getByRole('button', { name: 'Table' }));
  const table = screen.getByRole('table', { name: 'Finish date trend' });
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((header) => header.textContent),
  ).toEqual(['Schedule', 'Status date', 'Forecast finish', 'A1050 Substructure complete']);
});

it('disables the milestone picker when the latest update has no milestones (R9)', async () => {
  const data = await seedDashboardData();
  const [reference, from, latest] = data.members as [
    AnalysisMember,
    AnalysisMember,
    AnalysisMember,
  ];
  const bare: AnalysisMember = {
    ...latest,
    digest: {
      ...latest.digest,
      activities: latest.digest.activities.filter(
        (activity) => activity.type !== 'start_milestone' && activity.type !== 'finish_milestone',
      ),
    },
  };
  renderWithProviders(
    <OverviewTab data={{ ...data, members: [reference, from, bare], to: bare }} />,
  );
  expect(screen.getByRole('button', { name: 'Milestones (0)' })).toBeDisabled();
});
