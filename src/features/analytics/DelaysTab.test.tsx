import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { DelaysTab } from '@/features/analytics/DelaysTab';
import { seedDashboardData } from '@/test/analytics';
import { renderWithProviders } from '@/test/render';

it('lists the activities with a chosen change and links them to the schedule (R11, R12, R28, D19)', async () => {
  const user = userEvent.setup();
  const data = await seedDashboardData();
  renderWithProviders(<DelaysTab data={data} />);
  expect(screen.getByRole('img', { name: 'Finish movement by update' })).toBeInTheDocument();
  expect(screen.getByText("Estimated with this app's calculation.")).toBeInTheDocument();
  const criticalOnly = screen.getByRole('switch', { name: 'Critical activities only' });
  expect(criticalOnly).toBeChecked();
  await user.click(screen.getByRole('button', { name: /logic changes?$/ }));
  expect(criticalOnly).not.toBeChecked();
  const table = screen.getByRole('table', { name: 'Activities that moved' });
  const row = within(table)
    .getAllByRole('row')
    .find((r) => /Logic changed/.test(r.textContent ?? ''))!;
  const link = within(row).getByRole('link', { name: /^Show in schedule: .+$/ });
  expect(link.getAttribute('href')).toMatch(
    /\/schedule\?scheduleId=.+&activity=act%3A|\/schedule\?scheduleId=.+&activity=act:/,
  );
});

it("links a row to To's schedule with its activity (R28)", async () => {
  const data = await seedDashboardData();
  renderWithProviders(<DelaysTab data={data} />);
  const activity = data.period.analysis!.activities.find((candidate) => candidate.criticalNow)!;
  const link = screen.getByRole('link', { name: `Show in schedule: ${activity.code}` });
  const search = new URLSearchParams({ scheduleId: data.to.schedule.id, activity: activity.id });
  expect(data.to.schedule.id).not.toBe(data.from.schedule.id);
  expect(link).toHaveAttribute(
    'href',
    `/w/${data.workspaceId}/p/${data.project.id}/schedule?${search.toString()}`,
  );
});

it("writes each row's slip in days of the activity's own calendar (R12)", async () => {
  const data = await seedDashboardData();
  const analysis = data.period.analysis!;
  const target = analysis.activities.find((candidate) => candidate.criticalNow)!;
  expect(data.analysisCalendar.hoursPerDay).toBe(8);
  const activities = analysis.activities.map((activity) =>
    activity.key === target.key ? { ...activity, hoursPerDay: 10, slip: -6000 } : activity,
  );
  renderWithProviders(
    <DelaysTab
      data={{ ...data, period: { ...data.period, analysis: { ...analysis, activities } } }}
    />,
  );
  const table = screen.getByRole('table', { name: 'Activities that moved' });
  const row = within(table)
    .getAllByRole('row')
    .find((r) => within(r).queryByText(target.code) !== null)!;
  expect(within(row).getByText('-10 d')).toBeInTheDocument();
});

it('shows the split loading, then why it is not available (R13)', async () => {
  const data = await seedDashboardData();
  const { unmount } = renderWithProviders(
    <DelaysTab data={{ ...data, split: { status: 'loading', split: null } }} />,
  );
  expect(screen.getByText('Estimating the split…')).toBeInTheDocument();
  expect(screen.getByTestId('split-skeleton')).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Progress and plan changes' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  unmount();
  renderWithProviders(
    <DelaysTab
      data={{
        ...data,
        split: {
          status: 'ready',
          split: { ok: false, message: 'The analysis calendar has no working time.' },
        },
      }}
    />,
  );
  expect(
    screen.getByText("The split isn't available: The analysis calendar has no working time."),
  ).toBeInTheDocument();
  expect(screen.queryByTestId('split-skeleton')).not.toBeInTheDocument();
});

it("names From in the note on this app's finish (R13)", async () => {
  const data = await seedDashboardData();
  renderWithProviders(
    <DelaysTab
      data={{
        ...data,
        split: {
          status: 'ready',
          split: { ok: true, progress: -2400, planChanges: -6240, engineFinishGap: -960 },
        },
      }}
    />,
  );
  expect(data.from.schedule.name).not.toBe(data.to.schedule.name);
  expect(
    screen.getByText(
      `This app calculates ${data.from.schedule.name}'s finish 2 days later than the dates it shows, so the split is approximate.`,
    ),
  ).toBeInTheDocument();
});

it('says how many rows it shows only when the table is capped (R12)', async () => {
  const data = await seedDashboardData();
  const { unmount } = renderWithProviders(<DelaysTab data={data} />);
  const table = screen.getByRole('table', { name: 'Activities that moved' });
  expect(within(table).getAllByRole('row').length).toBeGreaterThan(1);
  expect(screen.queryByText(/^Showing \d+ of \d+\.$/)).not.toBeInTheDocument();
  unmount();

  const analysis = data.period.analysis!;
  const many = Array.from({ length: 600 }, (_, i) => ({
    ...analysis.activities[0]!,
    key: `x${i}`,
    id: `act:x${i}`,
    code: `X${i}`,
    criticalNow: true,
  }));
  renderWithProviders(
    <DelaysTab
      data={{ ...data, period: { status: 'ready', analysis: { ...analysis, activities: many } } }}
    />,
  );
  expect(screen.getByText('Showing 500 of 600.')).toBeInTheDocument();
});
