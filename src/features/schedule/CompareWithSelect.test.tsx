import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Schedule } from '@/data/types';
import { CompareWithSelect } from '@/features/schedule/CompareWithSelect';

function makeSchedule(overrides: Partial<Schedule> = {}): Schedule {
  return {
    id: 'sched-1',
    projectId: 'proj-1',
    folderId: null,
    copiedFromId: null,
    name: 'Update 2',
    code: 'UP-02',
    isCurrent: false,
    baseline: 'none',
    updateNumber: null,
    statusDate: '2026-11-27',
    notes: null,
    activityCount: 6,
    source: 'blank',
    sourceFormat: null,
    sourceFileName: null,
    hasImportReport: false,
    hasImportMapping: false,
    hasScheduleData: true,
    dataRevision: 1,
    calculationMode: 'calculated',
    lock: null,
    archivedAt: null,
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-11-27T00:00:00Z',
    ...overrides,
  };
}

// The seed project 003's schedules, in the order they were created.
const baseline = makeSchedule({
  id: 'bl-01',
  name: 'Baseline',
  code: 'BL-01',
  baseline: 'primary',
  statusDate: '2026-10-05',
});
const update1 = makeSchedule({
  id: 'up-01',
  name: 'Update 1',
  code: 'UP-01',
  updateNumber: 1,
  statusDate: '2026-11-04',
});
const update2 = makeSchedule({ id: 'up-02', isCurrent: true, updateNumber: 2 });

describe('CompareWithSelect (R14)', () => {
  it('lists None and the other schedules with their tags, and None turns comparison off', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <CompareWithSelect
        schedules={[baseline, update1, update2]}
        currentId="up-02"
        value="bl-01"
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole('combobox', { name: 'Compare with' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'None',
      'Baseline (BL-01) · Primary baseline',
      'Update 1 (UP-01) · Update 1',
    ]);

    await user.click(screen.getByRole('option', { name: 'None' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('lists the baselines first, whatever order the schedules come in', async () => {
    const user = userEvent.setup();
    const update3 = makeSchedule({ id: 'up-03', name: 'Update 3', code: 'UP-03', updateNumber: 3 });
    const extraBaseline = makeSchedule({
      id: 'bl-02',
      name: 'Re-baseline',
      code: 'BL-02',
      baseline: 'baseline',
      statusDate: '2026-11-10',
    });
    render(
      <CompareWithSelect
        // listSchedules order: status date, newest first.
        schedules={[update3, update2, extraBaseline, update1, baseline]}
        currentId="up-03"
        value={null}
        onChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('combobox', { name: 'Compare with' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'None',
      'Baseline (BL-01) · Primary baseline',
      'Re-baseline (BL-02) · Baseline',
      'Update 2 (UP-02) · Current · Update 2',
      'Update 1 (UP-01) · Update 1',
    ]);
  });

  it('leaves out archived schedules and passes the chosen schedule id', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const archived = makeSchedule({
      id: 'old',
      name: 'Old draft',
      code: 'DR-01',
      archivedAt: '2026-11-01T00:00:00Z',
    });
    render(
      <CompareWithSelect
        schedules={[baseline, archived, update1, update2]}
        currentId="up-02"
        value={null}
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole('combobox', { name: 'Compare with' }));
    expect(screen.queryByRole('option', { name: /Old draft/ })).toBeNull();
    await user.click(screen.getByRole('option', { name: 'Update 1 (UP-01) · Update 1' }));
    expect(onChange).toHaveBeenCalledWith('up-01');
  });
});
