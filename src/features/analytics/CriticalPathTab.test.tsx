import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import type { CriticalChange } from '@/data/schedule-types';
import { CriticalPathTab } from '@/features/analytics/CriticalPathTab';
import { seedDashboardData } from '@/test/analytics';
import { renderWithProviders } from '@/test/render';

it('switches between joined, left and still critical (R16, R17)', async () => {
  const user = userEvent.setup();
  const data = await seedDashboardData();
  renderWithProviders(<CriticalPathTab data={data} />);
  expect(
    screen.getByText(/^Critical activities: \d+ → \d+ · \d+ joined · \d+ left$/),
  ).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: /^Joined \(\d+\)$/ })).toBeChecked();
  expect(
    within(screen.getByRole('table', { name: 'Joined' })).getAllByRole('row').length,
  ).toBeGreaterThan(1);
  await user.click(screen.getByRole('radio', { name: /^Still critical \(\d+\)$/ }));
  const still = screen.getByRole('table', { name: 'Still critical' });
  expect(within(still).queryByRole('columnheader', { name: 'Reason' })).not.toBeInTheDocument();
  expect(screen.getByRole('table', { name: 'Float erosion' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'Critical activities by update' })).toBeInTheDocument();
});

it('counts each list on its own segment (R16)', async () => {
  const user = userEvent.setup();
  const data = await seedDashboardData();
  const { joined, left, still } = data.period.analysis!.critical;
  expect(still.length).not.toBe(joined.length);
  renderWithProviders(<CriticalPathTab data={data} />);
  const expected = [
    `Joined (${joined.length})`,
    `Left (${left.length})`,
    `Still critical (${still.length})`,
  ];
  const labels = () => screen.getAllByRole('radio').map((radio) => radio.textContent);
  expect(labels()).toEqual(expected);
  await user.click(screen.getByRole('radio', { name: expected[2] }));
  expect(labels()).toEqual(expected);
});

it("links a removed activity to From's schedule and the others to To's (R16, R28)", async () => {
  const user = userEvent.setup();
  const data = await seedDashboardData();
  const analysis = data.period.analysis!;
  const removed: CriticalChange = {
    key: 'r',
    side: 'from',
    id: 'act:R',
    code: 'R',
    name: 'R',
    floatBefore: 0,
    floatNow: null,
    finishNow: null,
    reason: 'removed',
    hoursPerDay: 8,
  };
  const left = [...analysis.critical.left, removed];
  renderWithProviders(
    <CriticalPathTab
      data={{
        ...data,
        period: {
          ...data.period,
          analysis: { ...analysis, critical: { ...analysis.critical, left } },
        },
      }}
    />,
  );
  const href = (scheduleId: string, activity: string) =>
    `/w/${data.workspaceId}/p/${data.project.id}/schedule?${new URLSearchParams({ scheduleId, activity }).toString()}`;
  expect(data.to.schedule.id).not.toBe(data.from.schedule.id);
  const joined = analysis.critical.joined[0]!;
  const list = (name: string) => within(screen.getByRole('table', { name }));
  expect(
    list('Joined').getByRole('link', { name: `Show in schedule: ${joined.code}` }),
  ).toHaveAttribute('href', href(data.to.schedule.id, joined.id));
  await user.click(screen.getByRole('radio', { name: `Left (${left.length})` }));
  for (const change of analysis.critical.left) {
    expect(change.side).toBe('to');
    expect(
      list('Left').getByRole('link', { name: `Show in schedule: ${change.code}` }),
    ).toHaveAttribute('href', href(data.to.schedule.id, change.id));
  }
  expect(list('Left').getByRole('link', { name: 'Show in schedule: R' })).toHaveAttribute(
    'href',
    href(data.from.schedule.id, 'act:R'),
  );
});

it("links each Float erosion row to To's schedule (R17, R28, D30)", async () => {
  const data = await seedDashboardData();
  const erosion = data.period.analysis!.floatErosion;
  expect(erosion.length).toBeGreaterThan(0);
  renderWithProviders(<CriticalPathTab data={data} />);
  const table = screen.getByRole('table', { name: 'Float erosion' });
  expect(within(table).getAllByRole('link')).toHaveLength(erosion.length);
  for (const row of erosion) {
    expect(
      within(table).getByRole('link', { name: `Show in schedule: ${row.code}` }),
    ).toHaveAttribute(
      'href',
      `/w/${data.workspaceId}/p/${data.project.id}/schedule?${new URLSearchParams({ scheduleId: data.to.schedule.id, activity: row.id }).toString()}`,
    );
  }
});

it('shows skeletons while the period analysis loads, and a dash when it failed', async () => {
  const data = await seedDashboardData();
  const { unmount } = renderWithProviders(
    <CriticalPathTab data={{ ...data, period: { status: 'loading', analysis: null } }} />,
  );
  expect(screen.getByTestId('critical-change-skeleton')).toBeInTheDocument();
  expect(screen.getByTestId('float-erosion-skeleton')).toBeInTheDocument();
  expect(screen.queryByText('—')).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Critical path change' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  expect(screen.getByRole('region', { name: 'Float erosion' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  unmount();
  renderWithProviders(
    <CriticalPathTab data={{ ...data, period: { status: 'error', analysis: null } }} />,
  );
  expect(screen.getAllByText('—')).toHaveLength(2);
  expect(screen.queryByTestId('critical-change-skeleton')).not.toBeInTheDocument();
  expect(screen.queryByTestId('float-erosion-skeleton')).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Critical path change' })).toHaveAttribute(
    'aria-busy',
    'false',
  );
});
