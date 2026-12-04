import type { ActivityStatus } from '@/data/schedule-types';

/** The grid's fixed views (Release 1 spec §4.8 R24, D11). */
export type GridViewId = 'planning' | 'progress' | 'baseline';

export type GridColumnId =
  | 'index'
  | 'code'
  | 'name'
  | 'duration'
  | 'start'
  | 'finish'
  | 'totalFloat'
  | 'percent'
  | 'predecessors'
  | 'status'
  | 'actualStart'
  | 'actualFinish'
  | 'remaining'
  | 'blStart'
  | 'blFinish'
  | 'startVariance'
  | 'finishVariance';

export const GRID_VIEW_IDS: readonly GridViewId[] = ['planning', 'progress', 'baseline'];

export const GRID_VIEWS: Record<GridViewId, { label: string; columns: readonly GridColumnId[] }> = {
  planning: {
    label: 'Planning',
    columns: [
      'index',
      'code',
      'name',
      'duration',
      'start',
      'finish',
      'totalFloat',
      'percent',
      'predecessors',
    ],
  },
  progress: {
    label: 'Progress',
    columns: [
      'index',
      'code',
      'name',
      'status',
      'actualStart',
      'actualFinish',
      'remaining',
      'percent',
      'start',
      'finish',
      'totalFloat',
    ],
  },
  baseline: {
    label: 'Baseline',
    columns: [
      'index',
      'code',
      'name',
      'start',
      'finish',
      'blStart',
      'blFinish',
      'startVariance',
      'finishVariance',
      'totalFloat',
    ],
  },
};

export const GRID_COLUMN_HEADERS: Record<GridColumnId, string> = {
  index: '#',
  code: 'Code',
  name: 'Name',
  duration: 'Duration',
  start: 'Start',
  finish: 'Finish',
  totalFloat: 'Total float',
  percent: '% complete',
  predecessors: 'Predecessors',
  status: 'Status',
  actualStart: 'Actual start',
  actualFinish: 'Actual finish',
  remaining: 'Remaining',
  blStart: 'BL start',
  blFinish: 'BL finish',
  startVariance: 'Start var.',
  finishVariance: 'Finish var.',
};

/** How an activity status reads in the grid's Status column (R24). */
export const ACTIVITY_STATUS_LABELS: Record<ActivityStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
};

/** The hint on the Baseline view's BL headers while comparison is off (R24). */
export const NO_COMPARISON_HINT = 'Choose a schedule to compare with.';
