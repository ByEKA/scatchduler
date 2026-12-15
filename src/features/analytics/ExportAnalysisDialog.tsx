import { zodResolver } from '@hookform/resolvers/zod';
import { format } from 'date-fns';
import { useId, useMemo, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormDialog, FormDialogPresence } from '@/components/common/FormDialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { brand } from '@/config/brand';
import type { DashboardData } from '@/features/analytics/dashboard-data';
import { codeText } from '@/features/analytics/labels';
import { milestoneOptions } from '@/features/analytics/overview';
import {
  ANALYSIS_PAGE_IDS,
  ANALYSIS_PAGE_LABELS,
  buildAnalysisReportModel,
  type AnalysisPageId,
  type AnalysisReportContext,
} from '@/features/report/analysis-report-model';
import { analysisFileName, exportAnalysisPdf } from '@/features/report/export-pdf';
import type { PaperSize } from '@/features/report/report-model';
import { useMilestoneChoice } from '@/hooks/useMilestoneChoice';
import { useNow } from '@/hooks/useNow';
import { saveFile } from '@/lib/download';

export interface ExportAnalysisDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  data: DashboardData;
}

interface ExportAnalysisValues {
  paper: PaperSize;
  pages: Record<AnalysisPageId, boolean>;
}

/** A4 first: it is the default (R32). */
const PAPERS = ['a4', 'a3'] as const satisfies readonly PaperSize[];
const PAPER_LABELS: Record<PaperSize, string> = { a3: 'A3 landscape', a4: 'A4 landscape' };

const EXPORT_FAILED = "The PDF couldn't be created. Try again, or export fewer pages.";

/** R32: the paper, and at least one page. */
const exportAnalysisSchema = z.object({
  paper: z.enum(PAPERS),
  pages: z
    .object({
      overview: z.boolean(),
      delays: z.boolean(),
      'critical-path': z.boolean(),
      progress: z.boolean(),
    })
    .refine((pages) => ANALYSIS_PAGE_IDS.some((id) => pages[id]), {
      error: 'Choose at least one page.',
    }),
}) satisfies z.ZodType<ExportAnalysisValues, ExportAnalysisValues>;

const DEFAULT_VALUES: ExportAnalysisValues = {
  paper: 'a4',
  pages: { overview: true, delays: true, 'critical-path': true, progress: true },
};

function ExportAnalysisForm({
  open,
  onOpenChange,
  data,
  onExited,
}: ExportAnalysisDialogProps & { onExited(): void }): ReactElement {
  const baseId = useId();
  const paperLabelId = `${baseId}-paper`;
  const pagesErrorId = `${baseId}-pages-error`;
  // The control that opened the dialog gets focus back when it closes.
  const [opener] = useState<Element | null>(() => window.document.activeElement);
  const [progress, setProgress] = useState<{ page: number; total: number } | null>(null);
  // "Printed {date} {time}" (Release 1 R29) reads the clock through useNow, never while rendering.
  const now = useNow(1_000);
  // The finish trend prints the milestones the Overview's picker shows (R9).
  const latest = data.members.at(-1) ?? data.to;
  const options = useMemo(() => milestoneOptions(latest), [latest]);
  const { chosen } = useMilestoneChoice(data.project.id, options);

  const {
    control,
    handleSubmit,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<ExportAnalysisValues>({
    resolver: zodResolver(exportAnalysisSchema),
    defaultValues: DEFAULT_VALUES,
  });

  // The PDF prints the period's analyses: Export waits while any of them is still loading.
  const loading =
    data.period.status === 'loading' ||
    data.split.status === 'loading' ||
    data.curves.status === 'loading';
  const pagesError = errors.pages?.message;
  const progressText =
    isSubmitting && progress !== null ? `Page ${progress.page} of ${progress.total}` : '';

  async function exportPdf(values: ExportAnalysisValues): Promise<void> {
    setProgress(null);
    try {
      const pages = ANALYSIS_PAGE_IDS.filter((id) => values.pages[id]);
      const model = buildAnalysisReportModel(data, chosen, pages);
      const context: AnalysisReportContext = {
        paper: values.paper,
        projectCode: data.project.code,
        projectName: data.project.name,
        memberCount: data.members.length,
        fromCode: codeText(data.from.schedule.code),
        toCode: codeText(data.to.schedule.code),
        statusDate: data.to.digest.statusDate,
        printedAt: format(now, "yyyy-MM-dd'T'HH:mm"),
        brandName: brand.name,
      };
      const blob = await exportAnalysisPdf({ model, context }, (page, total) =>
        setProgress({ page, total }),
      );
      saveFile(blob, analysisFileName(data.project.code, data.to.digest.statusDate));
      onOpenChange(false);
    } catch {
      toast.error(EXPORT_FAILED);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    if (loading) {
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
        submitLabel="Export"
        pendingLabel="Preparing PDF…"
        submitDisabled={loading}
        onSubmit={onSubmit}
        onClose={() => onOpenChange(false)}
      >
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
          <legend className="mb-2 text-xs font-semibold">Pages</legend>
          {ANALYSIS_PAGE_IDS.map((id) => (
            <Controller
              key={id}
              control={control}
              name={`pages.${id}`}
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Checkbox
                    ref={field.ref}
                    id={`${baseId}-page-${id}`}
                    checked={field.value}
                    disabled={isSubmitting}
                    aria-invalid={pagesError ? true : undefined}
                    aria-describedby={pagesError ? pagesErrorId : undefined}
                    onBlur={field.onBlur}
                    onCheckedChange={(checked) => {
                      field.onChange(checked === true);
                      void trigger('pages');
                    }}
                  />
                  <Label htmlFor={`${baseId}-page-${id}`} className="text-sm font-normal">
                    {ANALYSIS_PAGE_LABELS[id]}
                  </Label>
                </div>
              )}
            />
          ))}
          {pagesError && (
            <p id={pagesErrorId} className="text-xs text-destructive">
              {pagesError}
            </p>
          )}
        </fieldset>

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
 * "Export PDF" on the Dashboard (Release 2 spec §4.11 R32–R33; Release 1 R28, R33): the paper and
 * the pages of the analysis report for the period chosen on the page. The PDF downloads as
 * `{project code}_analysis_{To's status date}.pdf`. Export waits while an analysis it prints is
 * loading. Each opening starts from the defaults; a closed dialog unmounts once its exit animation
 * has played.
 */
export function ExportAnalysisDialog(props: ExportAnalysisDialogProps): ReactElement | null {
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
    <ExportAnalysisForm
      key={session.id}
      {...props}
      onExited={() => setSession((prev) => (prev.open ? prev : { ...prev, exited: true }))}
    />
  );
}
