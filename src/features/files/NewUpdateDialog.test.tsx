import { screen, waitFor } from '@testing-library/react';
import { addDays, format, parseISO } from 'date-fns';
import type { ReactElement } from 'react';
import { useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { createTestDataLayer } from '@/test/fakes';
import { OpenDialog, renderWithProviders } from '@/test/render';

/** The route's state, next to the location probe: what the editor is asked to do (R22). */
function RouteStateProbe(): ReactElement {
  const { state } = useLocation();
  return (
    <div hidden data-testid="location-state">
      {JSON.stringify(state ?? null)}
    </div>
  );
}

/** Opens "New update" on seed project 003's Update 2 (UP-02). */
async function openNewUpdate() {
  const dataLayer = createTestDataLayer();
  const db = dataLayer.store.read();
  const harbor = db.projects.find((p) => p.code === '003')!;
  const update2 = db.schedules.find((s) => s.projectId === harbor.id && s.code === 'UP-02')!;
  const utils = renderWithProviders(
    <>
      <OpenDialog kind="newUpdate" options={{ projectId: harbor.id, scheduleId: update2.id }} />
      <RouteStateProbe />
    </>,
    { dataLayer },
  );
  await screen.findByRole('dialog', { name: 'New update' });
  return { ...utils, harbor, update2 };
}

describe('NewUpdateDialog (R19–R22)', () => {
  it('starts on the next update, made current and not progressed', async () => {
    await openNewUpdate();
    expect(await screen.findByLabelText('Name')).toHaveValue('Update 3');
    expect(screen.getByLabelText('Code')).toHaveValue('UP-03');
    expect(screen.getByLabelText('Update number')).toHaveValue('3');
    expect(screen.getByRole('checkbox', { name: 'Make it the current schedule' })).toBeChecked();
    expect(
      screen.getByRole('checkbox', {
        name: 'Progress activities as planned up to the new status date',
      }),
    ).not.toBeChecked();
  });

  it('starts the update and opens it in the editor with the route state', async () => {
    const { user, dataLayer, harbor, update2 } = await openNewUpdate();
    const start = vi.spyOn(dataLayer.repository, 'startScheduleUpdate');
    const statusDate = format(addDays(parseISO(update2.statusDate!), 7), 'yyyy-MM-dd');
    await user.type(await screen.findByLabelText('Status date'), statusDate);
    await user.click(screen.getByRole('button', { name: 'Create update' }));

    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    expect(start).toHaveBeenCalledWith({
      scheduleId: update2.id,
      name: 'Update 3',
      code: 'UP-03',
      statusDate,
      updateNumber: 3,
      makeCurrent: true,
    });
    const created = await start.mock.results[0]!.value;
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        `/w/${harbor.workspaceId}/p/${harbor.id}/schedule?scheduleId=${created.id}`,
      ),
    );
    expect(JSON.parse(screen.getByTestId('location-state').textContent ?? 'null')).toEqual({
      startUpdate: { progressAsPlanned: false, updateNumber: 3 },
    });
  });
});
