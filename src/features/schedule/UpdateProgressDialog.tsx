import { zodResolver } from '@hookform/resolvers/zod';
import { skipToken, useQuery } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { FormDialog, FormDialogPresence } from '@/components/common/FormDialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import type { ProgressChanges, ScheduleDocument, WallClock } from '@/data/schedule-types';
import type { ID, ISODate } from '@/data/types';
import { isIsoDate } from '@/features/files/details-schema';
import { retryOnNewEngineClient } from '@/hooks/engine-retry';
import { queryKeys } from '@/hooks/query-keys';
import { useScheduleEngine } from '@/hooks/useScheduleEngine';

export interface UpdateProgressDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  scheduleId: ID;
  document: ScheduleDocument;
  /** The selected activities (R25); empty when nothing is selected, which leaves "All activities". */
  selectedActivityIds: readonly string[];
  /** Apply: the new status date and the progress as planned, for one `applyProgressUpdate` (R12). */
  onApply(statusDate: WallClock, changes: Record<string, ProgressChanges>): void;
}

type UpdateProgressScope = 'selected' | 'all';

interface UpdateProgressValues {
  statusDate: string;
  scope: UpdateProgressScope;
}

const SCOPES = ['selected', 'all'] as const satisfies readonly UpdateProgressScope[];
const DEFAULT_STATUS_TIME = '08:00';
const TIME_OF_DAY_RE = /T(\d{2}:\d{2})/;
const HINT =
  'Progress follows the dates as last calculated. Calculating first with the new status date leaves nothing to progress.';

/** R12: the new status date is required, and it may not be earlier than the current one. */
function makeUpdateProgressSchema(currentDay: ISODate | null) {
  return z.object({
    statusDate: z
      .string()
      .refine((value) => isIsoDate(value), { error: 'Enter the new status date.', abort: true })
      .refine((value) => currentDay === null || value >= currentDay, {
        error: 'Choose the current status date or a later one.',
      }),
    scope: z.enum(SCOPES),
  }) satisfies z.ZodType<UpdateProgressValues, UpdateProgressValues>;
}

// A number per document object. The editor makes a new document on every successful edit, Undo,
// Redo and finished calculation, so a preview keyed by it never outlives the document it was
// computed from.
const documentStamps = new WeakMap<ScheduleDocument, number>();
let lastDocumentStamp = 0;

function documentStampOf(document: ScheduleDocument): number {
  let stamp = documentStamps.get(document);
  if (stamp === undefined) {
    lastDocumentStamp += 1;
    stamp = lastDocumentStamp;
    documentStamps.set(document, stamp);
  }
  return stamp;
}

function UpdateProgressForm({
  open,
  onOpenChange,
  scheduleId,
  document,
  selectedActivityIds,
  onApply,
  onExited,
}: UpdateProgressDialogProps & { onExited(): void }): ReactElement {
  const dateId = useId();
  const dateErrorId = useId();
  const scopeId = useId();
  // The control that opened the dialog gets focus back when it closes.
  const [opener] = useState<Element | null>(() => window.document.activeElement);
  const { progressAsPlanned } = useScheduleEngine();

  const current = document.settings.statusDate;
  const currentDay = current === null ? null : current.slice(0, 10);
  // The status date passed on keeps the current time of day (08:00 without one).
  const statusTime =
    (current === null ? undefined : TIME_OF_DAY_RE.exec(current)?.[1]) ?? DEFAULT_STATUS_TIME;
  const hasSelection = selectedActivityIds.length > 0;

  const schema = useMemo(() => makeUpdateProgressSchema(currentDay), [currentDay]);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<UpdateProgressValues>({
    mode: 'onChange',
    resolver: zodResolver(schema),
    defaultValues: { statusDate: currentDay ?? '', scope: hasSelection ? 'selected' : 'all' },
  });

  const watchedDate = useWatch({ control, name: 'statusDate' });
  const watchedScope = useWatch({ control, name: 'scope' });
  const scope: UpdateProgressScope = hasSelection ? watchedScope : 'all';
  const newStatusDate: WallClock | null = schema.shape.statusDate.safeParse(watchedDate).success
    ? `${watchedDate}T${statusTime}`
    : null;
  const activityIds = scope === 'selected' ? selectedActivityIds : 'all';

  // R13: the engine computes the preview from the dates as last calculated. A rejected request
  // (the engine cancelled or disposed) leaves no preview, and Apply stays disabled.
  const preview = useQuery({
    queryKey: queryKeys.progressPreview(
      scheduleId,
      newStatusDate ?? '',
      scope,
      documentStampOf(document),
    ),
    queryFn:
      newStatusDate === null
        ? skipToken
        : () => progressAsPlanned(document, activityIds, newStatusDate),
    staleTime: Infinity,
    // Dropped as soon as the dialog no longer shows it, so it keeps no document alive.
    gcTime: 0,
    // A preview cancelled by StrictMode's simulated unmount runs once more on a new client.
    retry: retryOnNewEngineClient,
    retryDelay: 0,
  });

  const dateError = errors.statusDate?.message;
  // Apply needs a valid new status date and its preview: never while there is an error, the
  // preview is pending, or it failed.
  const applyDisabled = newStatusDate === null || dateError !== undefined || !preview.isSuccess;

  let previewText: string | null = null;
  if (newStatusDate !== null && dateError === undefined) {
    if (preview.isSuccess) {
      const { completed, inProgress, unchanged } = preview.data.counts;
      previewText = `${completed} will be completed · ${inProgress} will be in progress · ${unchanged} unchanged`;
    } else if (preview.isPending) {
      previewText = 'Calculating…';
    }
  }

  function apply(values: UpdateProgressValues): void {
    const statusDate = `${values.statusDate}T${statusTime}`;
    if (statusDate !== newStatusDate || !preview.isSuccess) return;
    onApply(statusDate, preview.data.changes);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    void handleSubmit(apply)(event);
  }

  return (
    <FormDialogPresence open={open} opener={opener} onExitComplete={onExited}>
      <FormDialog
        title="Update progress"
        description="Progress activities as planned up to the new status date."
        width="md"
        isDirty={isDirty}
        isPending={isSubmitting}
        submitLabel="Apply"
        pendingLabel="Applying…"
        submitDisabled={applyDisabled}
        onSubmit={onSubmit}
        onClose={() => onOpenChange(false)}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={dateId} className="text-xs font-semibold">
            New status date
          </Label>
          <Input
            id={dateId}
            type="date"
            autoComplete="off"
            min={currentDay ?? undefined}
            aria-required="true"
            aria-invalid={dateError ? true : undefined}
            aria-describedby={dateError ? dateErrorId : undefined}
            readOnly={isSubmitting}
            className="dark:scheme-dark"
            {...register('statusDate')}
          />
          {dateError && (
            <p id={dateErrorId} className="text-xs text-destructive">
              {dateError}
            </p>
          )}
        </div>

        <Controller
          control={control}
          name="scope"
          render={({ field }) => (
            <RadioGroup
              aria-label="Scope"
              value={hasSelection ? field.value : 'all'}
              onValueChange={field.onChange}
              disabled={isSubmitting}
              className="gap-2"
            >
              {hasSelection && (
                <div className="flex items-center gap-2">
                  <RadioGroupItem
                    id={`${scopeId}-selected`}
                    value="selected"
                    className="focus-visible:ring-ring"
                  />
                  <Label htmlFor={`${scopeId}-selected`} className="text-sm font-normal">
                    {`Selected activities (${selectedActivityIds.length})`}
                  </Label>
                </div>
              )}
              <div className="flex items-center gap-2">
                <RadioGroupItem
                  id={`${scopeId}-all`}
                  value="all"
                  className="focus-visible:ring-ring"
                />
                <Label htmlFor={`${scopeId}-all`} className="text-sm font-normal">
                  All activities
                </Label>
              </div>
            </RadioGroup>
          )}
        />

        <div className="flex flex-col gap-1">
          <p aria-live="polite" className="min-h-5 text-sm tabular-nums">
            {previewText}
          </p>
          <p className="text-xs text-muted-foreground">{HINT}</p>
        </div>
      </FormDialog>
    </FormDialogPresence>
  );
}

/**
 * "Update progress" (Release 1 R11–R13, D14): takes a new status date and progresses the selected
 * activities, or all of them, as planned against the dates as last calculated. Apply hands the
 * status date and the engine's changes to `onApply`, which dispatches them as one edit. Each
 * opening starts from the current status date; a closed dialog unmounts once its exit animation
 * has played.
 */
export function UpdateProgressDialog(props: UpdateProgressDialogProps): ReactElement | null {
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
    <UpdateProgressForm
      key={session.id}
      {...props}
      onExited={() => setSession((prev) => (prev.open ? prev : { ...prev, exited: true }))}
    />
  );
}
