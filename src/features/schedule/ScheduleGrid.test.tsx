import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Toaster } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScheduleComparison } from '@/data/schedule-types';
import { makeActivity, makeDocument } from '@/engine/testing';
import { GRID_COLUMN_HEADERS, GRID_VIEWS, type GridViewId } from '@/features/schedule/grid-views';
import { buildVisibleRows } from '@/features/schedule/rows';
import { ScheduleGrid } from '@/features/schedule/ScheduleGrid';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    bottom: 320,
    right: 600,
    width: 600,
    height: 320,
    toJSON: () => ({}),
  });
});

describe('ScheduleGrid', () => {
  it('renders columns, ARIA treegrid row indices, WBS toggle, and arrow-key navigation', async () => {
    const user = userEvent.setup();
    const doc = makeDocument({
      wbs: [{ id: 'w1', parentId: null, code: '1', name: 'Phase 1', order: 0 }],
      activities: [
        makeActivity({ id: 'a1', code: 'A1010', name: 'Excavation', wbsId: 'w1', order: 0 }),
        makeActivity({ id: 'a2', code: 'A1020', name: 'Backfill', wbsId: 'w1', order: 1 }),
      ],
    });
    const rows = buildVisibleRows(doc, null, {}, new Set());
    const onSelectKey = vi.fn();
    const onToggleWbs = vi.fn();

    const { rerender } = render(
      <ScheduleGrid
        rows={rows}
        selectedKey="wbs:w1"
        onSelectKey={onSelectKey}
        onToggleWbs={onToggleWbs}
      />,
    );

    const grid = screen.getByRole('treegrid', { name: 'Schedule activities' });
    expect(grid).toHaveAttribute('aria-rowcount', '4');

    const headers = within(grid)
      .getAllByRole('columnheader')
      .map((el) => el.textContent);
    expect(headers).toEqual([
      '#',
      'Code',
      'Name',
      'Duration',
      'Start',
      'Finish',
      'Total float',
      '% complete',
      'Predecessors',
    ]);

    expect(screen.getByText('Phase 1')).toBeInTheDocument();
    expect(screen.getByText('A1010')).toBeInTheDocument();
    expect(screen.getByText('Excavation')).toBeInTheDocument();

    const dataRows = within(grid).getAllByRole('row').slice(1);
    expect(dataRows[0]).toHaveAttribute('aria-rowindex', '2');
    expect(dataRows[1]).toHaveAttribute('aria-rowindex', '3');

    // ArrowDown moves selection from wbs:w1 to act:a1
    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    expect(onSelectKey).toHaveBeenCalledWith('act:a1');

    // ArrowLeft on expanded WBS collapses it
    fireEvent.keyDown(grid, { key: 'ArrowLeft' });
    expect(onToggleWbs).toHaveBeenCalledWith('w1');

    // Click WBS expand/collapse button
    await user.click(screen.getByRole('button', { name: 'Collapse Phase 1' }));
    expect(onToggleWbs).toHaveBeenCalledTimes(2);

    // ArrowRight on collapsed WBS expands it
    const collapsedRows = buildVisibleRows(doc, null, {}, new Set(['w1']));
    rerender(
      <ScheduleGrid
        rows={collapsedRows}
        selectedKey="wbs:w1"
        onSelectKey={onSelectKey}
        onToggleWbs={onToggleWbs}
      />,
    );
    fireEvent.keyDown(grid, { key: 'ArrowRight' });
    expect(onToggleWbs).toHaveBeenCalledTimes(3);
  });

  it('selects rows with Ctrl and Shift clicks and marks every selected row (R25)', () => {
    const doc = makeDocument({
      wbs: [{ id: 'w1', parentId: null, code: '1', name: 'Phase 1', order: 0 }],
      activities: [
        makeActivity({ id: 'a1', code: 'A1010', name: 'Excavation', wbsId: 'w1', order: 0 }),
        makeActivity({ id: 'a2', code: 'A1020', name: 'Backfill', wbsId: 'w1', order: 1 }),
      ],
    });
    const rows = buildVisibleRows(doc, null, {}, new Set());
    const onSelectRow = vi.fn();
    render(
      <ScheduleGrid
        rows={rows}
        selectedKey="act:a1"
        selectedKeys={new Set(['act:a1', 'act:a2'])}
        onSelectKey={vi.fn()}
        onSelectRow={onSelectRow}
        onToggleWbs={vi.fn()}
      />,
    );
    const grid = screen.getByRole('treegrid', { name: 'Schedule activities' });
    const [wbsRow, a1Row, a2Row] = within(grid).getAllByRole('row').slice(1);
    expect(wbsRow).toHaveAttribute('aria-selected', 'false');
    expect(a1Row).toHaveAttribute('aria-selected', 'true');
    expect(a2Row).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(a2Row!, { ctrlKey: true });
    expect(onSelectRow).toHaveBeenLastCalledWith('act:a2', 'toggle');

    fireEvent.click(a2Row!, { shiftKey: true });
    expect(onSelectRow).toHaveBeenLastCalledWith('act:a2', 'range');
  });

  it('shows the Progress and Baseline views’ columns', () => {
    const doc = makeDocument({
      activities: [
        makeActivity({
          id: 'a',
          code: 'A',
          status: 'in_progress',
          actualStart: '2026-01-05T08:00',
          // An imported early start apart from the actual start, so only the Actual start cell
          // reads 05.01.2026 (controller fix of the plan's fixture).
          sourceDates: {
            planned: { start: '2026-01-06T08:00', finish: '2026-01-09T17:00' },
            early: { start: '2026-01-06T08:00', finish: '2026-01-09T17:00' },
            late: { start: null, finish: null },
            remaining: { start: null, finish: null },
            totalFloat: null,
            freeFloat: null,
          },
        }),
      ],
    });
    const rows = buildVisibleRows(doc, null, {}, new Set());
    const { rerender } = render(
      <ScheduleGrid
        rows={rows}
        selectedKey={null}
        onSelectKey={vi.fn()}
        onToggleWbs={vi.fn()}
        view="progress"
      />,
    );
    const grid = screen.getByRole('treegrid', { name: 'Schedule activities' });
    expect(
      within(grid)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toContain('Actual start');
    expect(within(grid).getByText('In progress')).toBeInTheDocument();
    expect(within(grid).getByText('05.01.2026')).toBeInTheDocument();
    rerender(
      <ScheduleGrid
        rows={rows}
        selectedKey={null}
        onSelectKey={vi.fn()}
        onToggleWbs={vi.fn()}
        view="baseline"
        hasComparison={false}
      />,
    );
    expect(screen.getByRole('columnheader', { name: 'BL start' })).toHaveAttribute(
      'title',
      'Choose a schedule to compare with.',
    );
  });

  it('renders each view’s columns in order, signed variances, and the BL hint only without a comparison', () => {
    const doc = makeDocument({
      activities: [
        makeActivity({
          id: 'a',
          code: 'A',
          status: 'in_progress',
          actualStart: '2026-01-05T08:00',
          originalDuration: 2400,
          remainingDuration: 960,
        }),
      ],
    });
    const comparison: ScheduleComparison = {
      activities: {
        a: {
          baselineStart: '2026-01-02T08:00',
          baselineFinish: '2026-01-07T17:00',
          startVariance: 480,
          finishVariance: -480,
        },
      },
      added: 0,
      removed: 0,
      duplicateCodes: 0,
      baselineFinish: null,
      forecastFinish: null,
      finishVariance: null,
    };
    const rows = buildVisibleRows(doc, null, {}, new Set(), null, comparison);
    const props = { rows, selectedKey: null, onSelectKey: vi.fn(), onToggleWbs: vi.fn() };
    const headers = () => screen.getAllByRole('columnheader').map((h) => h.textContent);
    const viewHeaders = (view: GridViewId) =>
      GRID_VIEWS[view].columns.map((c) => GRID_COLUMN_HEADERS[c]);
    const cellText = (header: string) => {
      const activityRow = screen.getAllByRole('row')[1]!;
      return within(activityRow).getAllByRole('gridcell')[headers().indexOf(header)]?.textContent;
    };

    const { rerender } = render(<ScheduleGrid {...props} />);
    expect(headers()).toEqual(viewHeaders('planning'));

    rerender(<ScheduleGrid {...props} view="progress" />);
    expect(headers()).toEqual(viewHeaders('progress'));
    expect(cellText('Status')).toBe('In progress');
    expect(cellText('Actual start')).toBe('05.01.2026');
    expect(cellText('Actual finish')).toBe('—');
    expect(cellText('Remaining')).toBe('2 d');

    rerender(<ScheduleGrid {...props} view="baseline" hasComparison={false} />);
    expect(headers()).toEqual(viewHeaders('baseline'));
    for (const name of ['BL start', 'BL finish']) {
      expect(screen.getByRole('columnheader', { name })).toHaveAttribute(
        'title',
        'Choose a schedule to compare with.',
      );
    }
    for (const name of ['Start', 'Finish', 'Start var.', 'Finish var.', 'Total float']) {
      expect(screen.getByRole('columnheader', { name })).not.toHaveAttribute('title');
    }

    rerender(<ScheduleGrid {...props} view="baseline" hasComparison />);
    for (const name of ['BL start', 'BL finish']) {
      expect(screen.getByRole('columnheader', { name })).not.toHaveAttribute('title');
    }
    expect(cellText('BL start')).toBe('02.01.2026');
    expect(cellText('BL finish')).toBe('07.01.2026');
    expect(cellText('Start var.')).toBe('+1 d');
    expect(cellText('Finish var.')).toBe('-1 d');
  });
});

describe('inline progress editing (R7–R10)', () => {
  it('edits remaining duration in progress, clears a date, and follows the milestone rules', async () => {
    const doc = makeDocument({
      activities: [
        makeActivity({
          id: 'a',
          code: 'A',
          status: 'in_progress',
          actualStart: '2026-01-05T08:00',
          originalDuration: 2400,
          remainingDuration: 1200,
        }),
        makeActivity({ id: 's', code: 'S', type: 'start_milestone', order: 1 }),
      ],
    });
    const rows = buildVisibleRows(doc, null, {}, new Set());
    const onDispatch = vi.fn().mockReturnValue({ ok: true });
    render(
      <ScheduleGrid
        rows={rows}
        selectedKey={null}
        onSelectKey={vi.fn()}
        onToggleWbs={vi.fn()}
        view="progress"
        mode="edit"
        document={doc}
        onDispatch={onDispatch}
      />,
    );
    const cells = within(
      screen.getByRole('treegrid', { name: 'Schedule activities' }),
    ).getAllByRole('gridcell');
    const perRow = cells.length / 2;

    // Remaining on the activity in progress: 1d on an 8-hour day is 480 minutes.
    await userEvent.dblClick(cells[6]!);
    const remaining = screen.getByLabelText('Edit remaining duration for A');
    fireEvent.change(remaining, { target: { value: '1d' } });
    fireEvent.keyDown(remaining, { key: 'Enter' });
    expect(onDispatch).toHaveBeenLastCalledWith({
      type: 'setRemainingDuration',
      activityId: 'a',
      minutes: 480,
    });

    // Emptying the actual start clears it.
    await userEvent.dblClick(cells[4]!);
    const start = screen.getByLabelText('Edit actual start for A');
    fireEvent.change(start, { target: { value: '' } });
    fireEvent.keyDown(start, { key: 'Enter' });
    expect(onDispatch).toHaveBeenLastCalledWith({
      type: 'setActualDate',
      activityId: 'a',
      field: 'start',
      date: null,
    });

    // A start milestone has an actual start but no actual finish.
    await userEvent.dblClick(cells[perRow + 5]!);
    expect(screen.queryByLabelText('Edit actual finish for S')).toBeNull();
    await userEvent.dblClick(cells[perRow + 4]!);
    expect(screen.getByLabelText('Edit actual start for S')).toBeInTheDocument();
  });

  function setup(activity: Parameters<typeof makeActivity>[0]) {
    const doc = makeDocument({ activities: [makeActivity(activity)] });
    const rows = buildVisibleRows(doc, null, {}, new Set());
    const onDispatch = vi.fn().mockReturnValue({ ok: true });
    render(
      <ScheduleGrid
        rows={rows}
        selectedKey={null}
        onSelectKey={vi.fn()}
        onToggleWbs={vi.fn()}
        view="progress"
        mode="edit"
        document={doc}
        onDispatch={onDispatch}
      />,
    );
    return { onDispatch, grid: screen.getByRole('treegrid', { name: 'Schedule activities' }) };
  }

  it('commits a picked actual start as a date-only value', async () => {
    const { onDispatch, grid } = setup({ id: 'a', code: 'A' });
    await userEvent.dblClick(within(grid).getAllByRole('gridcell')[4]!);
    const input = screen.getByLabelText('Edit actual start for A');
    fireEvent.change(input, { target: { value: '2026-01-05' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onDispatch).toHaveBeenCalledWith({
      type: 'setActualDate',
      activityId: 'a',
      field: 'start',
      date: '2026-01-05',
    });
  });

  it('commits the status select on change and skips an unchanged value', async () => {
    const { onDispatch, grid } = setup({ id: 'a', code: 'A' });
    await userEvent.dblClick(within(grid).getAllByRole('gridcell')[3]!);
    await userEvent.selectOptions(screen.getByLabelText('Edit status for A'), 'Not started');
    expect(onDispatch).not.toHaveBeenCalled();
    await userEvent.dblClick(within(grid).getAllByRole('gridcell')[3]!);
    await userEvent.selectOptions(screen.getByLabelText('Edit status for A'), 'Completed');
    expect(onDispatch).toHaveBeenCalledWith({
      type: 'setActivityStatus',
      activityId: 'a',
      status: 'completed',
    });
  });

  it('offers remaining duration only on an activity in progress', async () => {
    const { grid } = setup({ id: 'a', code: 'A' });
    await userEvent.dblClick(within(grid).getAllByRole('gridcell')[6]!);
    expect(screen.queryByLabelText('Edit remaining duration for A')).toBeNull();
  });

  it('shows the command’s error as a toast', async () => {
    const doc = makeDocument({ activities: [makeActivity({ id: 'a', code: 'A' })] });
    const rows = buildVisibleRows(doc, null, {}, new Set());
    const onDispatch = vi.fn().mockReturnValue({
      ok: false,
      error: "Actual dates can't be after the status date (05.01.2026 08:00).",
    });
    render(
      <>
        <Toaster />
        <ScheduleGrid
          rows={rows}
          selectedKey={null}
          onSelectKey={vi.fn()}
          onToggleWbs={vi.fn()}
          view="progress"
          mode="edit"
          document={doc}
          onDispatch={onDispatch}
        />
      </>,
    );
    await userEvent.dblClick(
      within(screen.getByRole('treegrid', { name: 'Schedule activities' })).getAllByRole(
        'gridcell',
      )[4]!,
    );
    const input = screen.getByLabelText('Edit actual start for A');
    fireEvent.change(input, { target: { value: '2026-01-06' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(
      await screen.findByText("Actual dates can't be after the status date (05.01.2026 08:00)."),
    ).toBeInTheDocument();
  });
});
