import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProgressChanges } from '@/data/schedule-types';
import { makeActivity, makeDocument } from '@/engine/testing';
import { UpdateProgressDialog } from '@/features/schedule/UpdateProgressDialog';
import { renderWithProviders } from '@/test/render';

const progressAsPlannedMock = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useScheduleEngine', () => ({
  useScheduleEngine: () => ({ progressAsPlanned: progressAsPlannedMock }),
}));

const DOC = makeDocument({
  activities: [
    makeActivity({ id: 'a', code: 'A1000', order: 0 }),
    makeActivity({ id: 'b', code: 'A1010', order: 1 }),
    makeActivity({ id: 'c', code: 'A1020', order: 2 }),
  ],
});

const CHANGE: ProgressChanges = {
  status: 'completed',
  actualStart: '2026-01-05T08:00',
  actualFinish: '2026-01-05T17:00',
  remainingDuration: 0,
  percent: { duration: 100, physical: 100, type: 'duration' },
};

describe('UpdateProgressDialog', () => {
  beforeEach(() => {
    progressAsPlannedMock.mockReset();
    progressAsPlannedMock.mockResolvedValue({
      changes: { a: CHANGE },
      counts: { completed: 1, inProgress: 0, unchanged: 2 },
    });
  });

  it('previews and applies progress for the selected activities at the new status date', async () => {
    const onApply = vi.fn();
    renderWithProviders(
      <UpdateProgressDialog
        open
        onOpenChange={vi.fn()}
        scheduleId="s1"
        document={DOC}
        selectedActivityIds={['a']}
        onApply={onApply}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Selected activities (1)' })).toBeChecked();
    const date = screen.getByLabelText('New status date');
    expect(date).toHaveValue('2026-01-05');
    fireEvent.change(date, { target: { value: '2026-01-14' } });
    expect(
      await screen.findByText('1 will be completed · 0 will be in progress · 2 unchanged'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith('2026-01-14T08:00', { a: CHANGE });
    expect(progressAsPlannedMock).toHaveBeenLastCalledWith(DOC, ['a'], '2026-01-14T08:00');
  });

  it('refuses a status date before the current one', async () => {
    renderWithProviders(
      <UpdateProgressDialog
        open
        onOpenChange={vi.fn()}
        scheduleId="s1"
        document={DOC}
        selectedActivityIds={[]}
        onApply={vi.fn()}
      />,
    );
    expect(screen.queryByRole('radio', { name: /Selected activities/ })).toBeNull();
    fireEvent.change(screen.getByLabelText('New status date'), {
      target: { value: '2026-01-02' },
    });
    expect(
      await screen.findByText('Choose the current status date or a later one.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
  });

  it('keeps the status date’s time of day', async () => {
    const onApply = vi.fn();
    const late = { ...DOC, settings: { ...DOC.settings, statusDate: '2026-01-05T17:00' } };
    renderWithProviders(
      <UpdateProgressDialog
        open
        onOpenChange={vi.fn()}
        scheduleId="s1"
        document={late}
        selectedActivityIds={[]}
        onApply={onApply}
      />,
    );
    fireEvent.change(screen.getByLabelText('New status date'), { target: { value: '2026-01-14' } });
    await screen.findByText('1 will be completed · 0 will be in progress · 2 unchanged');
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith('2026-01-14T17:00', { a: CHANGE });
  });

  it('keeps Apply disabled when the preview fails', async () => {
    progressAsPlannedMock.mockRejectedValue(new Error('cancelled'));
    renderWithProviders(
      <UpdateProgressDialog
        open
        onOpenChange={vi.fn()}
        scheduleId="s1"
        document={DOC}
        selectedActivityIds={[]}
        onApply={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText('New status date'), { target: { value: '2026-01-14' } });
    await vi.waitFor(() => expect(progressAsPlannedMock).toHaveBeenCalled());
    expect(screen.queryByText(/will be completed/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
  });

  it('needs a date when the schedule has no status date, and uses 08:00 (Review Focus 1)', async () => {
    const onApply = vi.fn();
    const none = { ...DOC, settings: { ...DOC.settings, statusDate: null } };
    renderWithProviders(
      <UpdateProgressDialog
        open
        onOpenChange={vi.fn()}
        scheduleId="s1"
        document={none}
        selectedActivityIds={[]}
        onApply={onApply}
      />,
    );
    const date = screen.getByLabelText('New status date');
    expect(date).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
    fireEvent.change(date, { target: { value: '2026-01-14' } });
    await screen.findByText('1 will be completed · 0 will be in progress · 2 unchanged');
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith('2026-01-14T08:00', { a: CHANGE });
  });
});
