import { describe, expect, it } from 'vitest';
import { GRID_COLUMN_HEADERS, GRID_VIEWS } from '@/features/schedule/grid-views';

describe('grid views (R24)', () => {
  it('lists each view’s columns in order', () => {
    expect(GRID_VIEWS.progress.columns.map((c) => GRID_COLUMN_HEADERS[c])).toEqual([
      '#',
      'Code',
      'Name',
      'Status',
      'Actual start',
      'Actual finish',
      'Remaining',
      '% complete',
      'Start',
      'Finish',
      'Total float',
    ]);
    expect(GRID_VIEWS.baseline.columns.map((c) => GRID_COLUMN_HEADERS[c])).toEqual([
      '#',
      'Code',
      'Name',
      'Start',
      'Finish',
      'BL start',
      'BL finish',
      'Start var.',
      'Finish var.',
      'Total float',
    ]);
    expect(GRID_VIEWS.planning.columns.map((c) => GRID_COLUMN_HEADERS[c])).toEqual([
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
  });
});
