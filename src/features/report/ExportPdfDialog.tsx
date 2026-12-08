import { zodResolver } from '@hookform/resolvers/zod';
import { format } from 'date-fns';
import { useId, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormDialog, FormDialogPresence } from '@/components/common/FormDialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { brand } from '@/config/brand';
import type {
  ComputedScheduleSummary,
  ComputedWbsRollup,
  ScheduleComparison,
  ScheduleDocument,
} from '@/data/schedule-types';
import type { Project, Schedule } from '@/data/types';
import type { GridViewId } from '@/features/schedule/grid-views';
import type { VisibleRow } from '@/features/schedule/rows';
import type { ScheduleEditorController } from '@/features/schedule/useScheduleEditor';
import { useNow } from '@/hooks/useNow';
import { saveFile } from '@/lib/download';
import { exportSchedulePdf, reportFileName } from './export-pdf';
import type { ReportContext } from './render-report';
import { buildReportModel, type PaperSize, type ReportOptions } from './report-model';

/** The dates and the comparison a report prints. */
export interface ReportDates {
  document: ScheduleDocument;
  /** The solve the dates come from, as the grid takes it. */
  summary: ComputedScheduleSummary | null;
  rollups: Record<string, ComputedWbsRollup>;
  comparison: ScheduleComparison | null;
}

type CompareDocument = (document: ScheduleDocument) => Promise<ScheduleComparison>;

export interface ExportPdfDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  editor: ScheduleEditorController;
  schedule: Schedule;
  project: Pick<Project, 'code' | 'name'>;
  /** The comparison on screen, or `null` when nothing is compared (R14) or it is still loading. */
  comparison: ScheduleComparison | null;
  /** The compared schedule while a comparison is chosen and loading or ready, else `null`. */
  comparedWith: Pick<Schedule, 'name' | 'code'> | null;
  /** The grid's rows now, with the filters and collapsed WBS applied (R28 "Rows shown now"). */
  shownRows: readonly VisibleRow[];
  /**
   * The rows the grid shows for other dates (R28 "Rows shown now"): the page's filters, search and
   * collapsed WBS over the dates and comparison the report prints (`shownScheduleRows`).
   */
  buildShownRows(dates: ReportDates): VisibleRow[];
  view: GridViewId;
  /**
   * Compares a version of the open document with the compared schedule (`useScheduleComparison`),
   * given once that schedule is loaded. The export compares the dates it prints with it, so a report
   * never pairs them with variances from before a calculation (R27, D18). While `comparedWith` is
   * set without it or `comparison`, the compared schedule is still loading and Export is disabled.
   */
  compareDocument?: CompareDocument;
}

type RowsChoice = ReportOptions['rows'];

interface ExportPdfValues {
  paper: PaperSize;
  content: { summaryPage: boolean; tablePages: boolean };
  rows: RowsChoice;
}

const PAPERS = ['a3', 'a4'] as const satisfies readonly PaperSize[];
const ROWS_CHOICES = ['all', 'shown'] as const satisfies readonly RowsChoice[];

const PAPER_LABELS: Record<PaperSize, string> = { a3: 'A3 landscape', a4: 'A4 landscape' };
const ROWS_LABELS: Record<RowsChoice, string> = { all: 'All activities', shown: 'Rows shown now' };

const STALE_NOTICE =
  "The dates aren't calculated with the latest changes. They'll be calculated before the PDF is made.";
const LARGE_NOTICE = 'Large schedules can take a minute.';
const EXPORT_FAILED = "The PDF couldn't be created. Try again, or export fewer rows.";
/** Over this many table rows, the dialog says the export can take a while (R28). */
const LARGE_ROW_COUNT = 5_000;

/** R28: the paper, at least one content part, and the rows. */
const exportPdfSchema = z.object({
  paper: z.enum(PAPERS),
  content: z
    .object({ summaryPage: z.boolean(), tablePages: z.boolean() })
    .refine((content) => content.summaryPage || content.tablePages, {
      error: 'Choose at least one part.',
    }),
  rows: z.enum(ROWS_CHOICES),
}) satisfies z.ZodType<ExportPdfValues, ExportPdfValues>;

const DEFAULT_VALUES: ExportPdfValues = {
  paper: 'a3',
  content: { summaryPage: true, tablePages: true },
  rows: 'all',
};

/**
 * R27: the dates are stale when the schedule needs recalculating, or when the solve on screen used
 * another status date than the document's.
 */
function datesAreStale(editor: ScheduleEditorController): boolean {
  return (
    editor.stale ||
    (editor.summary?.statusDate !== undefined &&
      editor.summary.statusDate !== editor.document.settings.statusDate)
  );
}

function ExportPdfForm({
  open,
  onOpenChange,
  editor,
  schedule,
  project,
  comparison,
  comparedWith,
  shownRows,
  buildShownRows,
  view,
  compareDocument,
  onExited,
}: ExportPdfDialogProps & { onExited(): void }): ReactElement {
  const baseId = useId();
  const paperLabelId = `${baseId}-paper`;
  const rowsLabelId = `${baseId}-rows`;
  const contentErrorId = `${baseId}-content-error`;
  // The control that opened the dialog gets focus back when it closes.
  const [opener] = useState<Element | null>(() => window.document.activeElement);
  const [progress, setProgress] = useState<{ page: number; total: number } | null>(null);
  // "Printed {date} {time}" (R29) reads the clock through useNow, never while rendering.
  const now = useNow(1_000);

  const {
    control,
    handleSubmit,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<ExportPdfValues>({
    resolver: zodResolver(exportPdfSchema),
    defaultValues: DEFAULT_VALUES,
  });
  const tablePages = useWatch({ control, name: 'content.tablePages' });
  const rowsChoice = useWatch({ control, name: 'rows' });
  // A chosen comparison whose schedule is still loading: Export stays disabled until it can
  // compare, as the report would otherwise leave the comparison out (as UpdateProgressDialog's
  // Apply waits for its preview).
  const comparisonLoading =
    comparedWith !== null && comparison === null && compareDocument === undefined;

  const stale = datesAreStale(editor);
  const contentError = errors.content?.message;
  const tableRowCount =
    rowsChoice === 'shown'
      ? shownRows.length
      : editor.document.wbs.length + editor.document.activities.length;
  const large = tablePages && tableRowCount > LARGE_ROW_COUNT;
  const progressText =
    isSubmitting && progress !== null ? `Page ${progress.page} of ${progress.total}` : '';
  const scheduleCode = schedule.code ?? schedule.name;

  async function exportPdf(values: ExportPdfValues): Promise<void> {
    setProgress(null);
    try {
      let document = editor.document;
      let summary = editor.summary;
      let rollups = editor.rollups;
      let unsaved = editor.dirty;

      // D18: never print stale dates. The calculation runs as Calculate does; its error stops
      // the export.
      if (stale) {
        const result = await editor.calculate();
        if (!result.ok) {
          toast.error(result.error.message);
          return;
        }
        // The document as the editor keeps it after a calculation (useScheduleEditor).
        document = {
          ...editor.document,
          computed: result.summary,
          settings: { ...editor.document.settings, displayMode: 'calculated' },
        };
        summary = result.summary;
        rollups = result.summary.wbsRollups;
        // In Edit mode a calculation is an unsaved change, as `editor.dirty` then says.
        unsaved = editor.dirty || editor.mode === 'edit';
      }

      // R27: the comparison is made again for the dates printed, never taken from the screen, which
      // may still show the one from before the latest calculation while a newer one runs.
      const datesDocument: ScheduleDocument =
        summary === document.computed ? document : { ...document, computed: summary };
      const currentComparison =
        compareDocument !== undefined ? await compareDocument(datesDocument) : comparison;
      // R28: "Rows shown now" applies the page's filters to the printed dates and comparison.
      const rows =
        values.rows === 'shown'
          ? buildShownRows({ document, summary, rollups, comparison: currentComparison })
          : shownRows;

      const model = buildReportModel(
        { document, summary, rollups, comparison: currentComparison, shownRows: rows, view },
        {
          paper: values.paper,
          summaryPage: values.content.summaryPage,
          tablePages: values.content.tablePages,
          rows: values.rows,
        },
      );
      const context: ReportContext = {
        paper: values.paper,
        projectCode: project.code,
        projectName: project.name,
        scheduleName: schedule.name,
        scheduleCode,
        statusDate: document.settings.statusDate,
        comparedWith:
          currentComparison === null || comparedWith === null
            ? null
            : { name: comparedWith.name, code: comparedWith.code ?? comparedWith.name },
        printedAt: format(now, "yyyy-MM-dd'T'HH:mm"),
        unsaved,
        brandName: brand.name,
      };
      const blob = await exportSchedulePdf({ model, context }, (page, total) =>
        setProgress({ page, total }),
      );
      saveFile(blob, reportFileName(project.code, scheduleCode, document.settings.statusDate));
      onOpenChange(false);
    } catch {
      toast.error(EXPORT_FAILED);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    if (comparisonLoading) {
      event.preventDefault();
      return;
    }
    void handleSubmit(exportPdf)(event);
  }

  return (
    <FormDialogPresence open={open} opener={opener} onExitComplete={onExited}>
      <FormDialog
        title="Export PDF"
        width="md"
        isDirty={false}
        isPending={isSubmitting}
        submitLabel={stale ? 'Calculate and export' : 'Export'}
        pendingLabel="Preparing PDF…"
        submitDisabled={comparisonLoading}
        onSubmit={onSubmit}
        onClose={() => onOpenChange(false)}
      >
        {stale && (
          <p className="rounded-md border border-warning-border bg-warning-bg px-3 py-2 text-xs text-warning-foreground">
            {STALE_NOTICE}
          </p>
        )}

        <div className="flex flex-col gap-2">
          <p id={paperLabelId} className="text-xs font-semibold">
            Paper
          </p>
          <Controller
            control={control}
            name="paper"
            render={({ field }) => (
              <RadioGroup
                aria-labelledby={paperLabelId}
                value={field.value}
                onValueChange={field.onChange}
                disabled={isSubmitting}
                className="gap-2"
              >
                {PAPERS.map((paper) => (
                  <div key={paper} className="flex items-center gap-2">
                    <RadioGroupItem
                      id={`${baseId}-paper-${paper}`}
                      value={paper}
                      className="focus-visible:ring-ring"
                    />
                    <Label htmlFor={`${baseId}-paper-${paper}`} className="text-sm font-normal">
                      {PAPER_LABELS[paper]}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            )}
          />
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-xs font-semibold">Content</legend>
          <Controller
            control={control}
            name="content.summaryPage"
            render={({ field }) => (
              <div className="flex items-center gap-2">
                <Checkbox
                  ref={field.ref}
                  id={`${baseId}-summary`}
                  checked={field.value}
                  disabled={isSubmitting}
                  aria-invalid={contentError ? true : undefined}
                  aria-describedby={contentError ? contentErrorId : undefined}
                  onBlur={field.onBlur}
                  onCheckedChange={(checked) => {
                    field.onChange(checked === true);
                    void trigger('content');
                  }}
                />
                <Label htmlFor={`${baseId}-summary`} className="text-sm font-normal">
                  Summary page
                </Label>
              </div>
            )}
          />
          <Controller
            control={control}
            name="content.tablePages"
            render={({ field }) => (
              <div className="flex items-center gap-2">
                <Checkbox
                  ref={field.ref}
                  id={`${baseId}-table`}
                  checked={field.value}
                  disabled={isSubmitting}
                  aria-invalid={contentError ? true : undefined}
                  aria-describedby={contentError ? contentErrorId : undefined}
                  onBlur={field.onBlur}
                  onCheckedChange={(checked) => {
                    field.onChange(checked === true);
                    void trigger('content');
                  }}
                />
                <Label htmlFor={`${baseId}-table`} className="text-sm font-normal">
                  Activity table and Gantt chart
                </Label>
              </div>
            )}
          />
          {contentError && (
            <p id={contentErrorId} className="text-xs text-destructive">
              {contentError}
            </p>
          )}
        </fieldset>

        <div className="flex flex-col gap-2">
          <p id={rowsLabelId} className="text-xs font-semibold">
            Rows
          </p>
          <Controller
            control={control}
            name="rows"
            render={({ field }) => (
              <RadioGroup
                aria-labelledby={rowsLabelId}
                value={field.value}
                onValueChange={field.onChange}
                disabled={isSubmitting}
                className="gap-2"
              >
                {ROWS_CHOICES.map((choice) => (
                  <div key={choice} className="flex items-center gap-2">
                    <RadioGroupItem
                      id={`${baseId}-rows-${choice}`}
                      value={choice}
                      className="focus-visible:ring-ring"
                    />
                    <Label htmlFor={`${baseId}-rows-${choice}`} className="text-sm font-normal">
                      {ROWS_LABELS[choice]}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            )}
          />
        </div>

        {large && <p className="text-xs text-muted-foreground">{LARGE_NOTICE}</p>}
        {/* Mounted from the start, so screen readers announce the first page too. */}
        <p
          role="status"
          aria-live="polite"
          className={progressText === '' ? 'sr-only' : 'text-xs text-muted-foreground tabular-nums'}
        >
          {progressText}
        </p>
      </FormDialog>
    </FormDialogPresence>
  );
}

/**
 * "Export PDF" (Release 1 spec R27–R29, R33, D18): exports the open document as the progress
 * report, unsaved edits included. When the dates are stale it calculates first, as Calculate does,
 * and a calculation error stops the export. The file downloads as
 * `{project code}_{schedule code}_{status date}.pdf`. Each opening starts from the defaults; a
 * closed dialog unmounts once its exit animation has played.
 */
export function ExportPdfDialog(props: ExportPdfDialogProps): ReactElement | null {
  const { open } = props;
  const [session, setSession] = useState({ open, id: 0, exited: !open });
  if (session.open !== open) {
    setSession({
      open,
      id: open ? session.id + 1 : session.id,
      exited: open ? false : session.exited,
    });
  }
  if (!open && session.exited) return null;
  return (
    <ExportPdfForm
      key={session.id}
      {...props}
      onExited={() => setSession((prev) => (prev.open ? prev : { ...prev, exited: true }))}
    />
  );
}
