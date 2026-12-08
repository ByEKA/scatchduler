import { zodResolver } from '@hookform/resolvers/zod';
import { CheckIcon } from 'lucide-react';
import { Checkbox as CheckboxPrimitive } from 'radix-ui';
import { useId, useLayoutEffect, useMemo, useRef } from 'react';
import type { FormEvent, ReactElement, ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { DialogShell, FormDialog } from '@/components/common/FormDialog';
import { SectionError } from '@/components/common/SectionError';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RepositoryError } from '@/data/errors';
import type { ID, Schedule } from '@/data/types';
import { useDialogs } from '@/features/dialogs/DialogsProvider';
import {
  makeNewUpdateSchema,
  suggestNewUpdate,
  type NewUpdateValues,
  type StartUpdateState,
} from '@/features/files/new-update-schema';
import { SCHEDULE_CODE_HINT } from '@/features/schedules/schedule-schema';
import { useCurrentContext } from '@/hooks/useCurrentContext';
import { useProjectSchedules } from '@/hooks/useProjectSchedules';
import { useStartScheduleUpdate } from '@/hooks/useSchedules';
import { errorMessage } from '@/lib/format';

const TITLE = 'New update';
const INVALID_DATE_MESSAGE = 'Enter a valid date';

/** The field a refused start belongs under (R21 reuses the copy of P3 core R7, R8), if any. */
function errorField(error: unknown): 'code' | 'statusDate' | 'updateNumber' | null {
  if (!(error instanceof RepositoryError)) return null;
  const message = error.message.toLowerCase();
  if (error.code === 'conflict') {
    if (message.includes('update number')) return 'updateNumber';
    if (message.includes('code')) return 'code';
    return null;
  }
  if (error.code === 'validation') {
    if (message.includes('status date')) return 'statusDate';
    if (message.includes('update number')) return 'updateNumber';
  }
  return null;
}

/**
 * A checkbox named by its own text. The text sits inside the control rather than in a separate
 * label, so "Progress activities as planned up to the new status date" never also reads as a
 * label for "Status date"; the whole row is the hit target.
 */
function CheckboxOption({
  checked,
  disabled,
  onCheckedChange,
  children,
}: {
  checked: boolean;
  disabled: boolean;
  onCheckedChange(checked: boolean): void;
  children: ReactNode;
}): ReactElement {
  return (
    <CheckboxPrimitive.Root
      checked={checked}
      disabled={disabled}
      onCheckedChange={(value) => onCheckedChange(value === true)}
      className="group/option flex items-start gap-2 self-start rounded-sm text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input shadow-xs group-data-[state=checked]/option:border-primary group-data-[state=checked]/option:bg-primary group-data-[state=checked]/option:text-primary-foreground"
      >
        <CheckboxPrimitive.Indicator className="grid place-content-center text-current transition-none">
          <CheckIcon className="size-3.5" />
        </CheckboxPrimitive.Indicator>
      </span>
      <span>{children}</span>
    </CheckboxPrimitive.Root>
  );
}

function NewUpdateForm({
  schedule,
  schedules,
}: {
  schedule: Schedule;
  schedules: readonly Schedule[];
}): ReactElement {
  const { closeDialog } = useDialogs();
  const { workspace, projects } = useCurrentContext();
  const navigate = useNavigate();
  const startUpdate = useStartScheduleUpdate();

  const nameId = useId();
  const nameErrorId = useId();
  const codeId = useId();
  const codeHintId = useId();
  const codeErrorId = useId();
  const statusDateId = useId();
  const statusDateErrorId = useId();
  const updateNumberId = useId();
  const updateNumberErrorId = useId();

  // Drops a second submit that arrives before the pending state has rendered.
  const submittingRef = useRef(false);
  const statusDateInputRef = useRef<HTMLInputElement | null>(null);

  const takenCodes = useMemo(
    () =>
      schedules.flatMap((item) =>
        item.projectId === schedule.projectId && item.code !== null ? [item.code] : [],
      ),
    [schedules, schedule.projectId],
  );
  // The codes as the last render knew them; the resolver runs on submit, after that render.
  const takenCodesRef = useRef<readonly string[]>(takenCodes);

  useLayoutEffect(() => {
    takenCodesRef.current = takenCodes;
  }, [takenCodes]);

  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<NewUpdateValues>({
    resolver: (values, context, options) =>
      zodResolver(makeNewUpdateSchema(takenCodesRef.current, schedule.statusDate))(
        values,
        context,
        options,
      ),
    defaultValues: (() => {
      const suggested = suggestNewUpdate(schedules, schedule);
      return {
        name: suggested.name,
        code: suggested.code,
        statusDate: '',
        updateNumber: String(suggested.updateNumber),
        makeCurrent: true,
        progressAsPlanned: false,
      };
    })(),
  });

  const isPending = isSubmitting || startUpdate.isPending;

  async function save(values: NewUpdateValues): Promise<void> {
    if (statusDateInputRef.current?.validity.badInput) {
      setError(
        'statusDate',
        { type: 'badInput', message: INVALID_DATE_MESSAGE },
        { shouldFocus: true },
      );
      return;
    }
    if (submittingRef.current) return;
    submittingRef.current = true;
    const updateNumber = Number(values.updateNumber.trim());
    try {
      const created = await startUpdate.mutateAsync({
        scheduleId: schedule.id,
        name: values.name.trim(),
        code: values.code.trim(),
        statusDate: values.statusDate,
        updateNumber,
        makeCurrent: values.makeCurrent,
      });
      closeDialog();
      // R22: the schedule page opens the new update in Edit mode, then says it was created.
      const workspaceId =
        projects.find((project) => project.id === created.projectId)?.workspaceId ?? workspace?.id;
      if (workspaceId !== undefined) {
        const state: StartUpdateState = {
          startUpdate: { progressAsPlanned: values.progressAsPlanned, updateNumber },
        };
        void navigate(
          `/w/${workspaceId}/p/${created.projectId}/schedule?scheduleId=${created.id}`,
          { state },
        );
      }
    } catch (error) {
      // Only a failure re-arms the form; after a success the dialog is closing.
      submittingRef.current = false;
      const field = errorField(error);
      if (field !== null) {
        setError(field, { type: 'server', message: errorMessage(error) }, { shouldFocus: true });
      } else {
        toast.error(errorMessage(error));
      }
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    void handleSubmit(save, () => {
      if (statusDateInputRef.current?.validity.badInput) {
        setError('statusDate', { type: 'badInput', message: INVALID_DATE_MESSAGE });
      }
    })(event);
  }

  const nameError = errors.name?.message;
  const codeError = errors.code?.message;
  const statusDateError = errors.statusDate?.message;
  const updateNumberError = errors.updateNumber?.message;
  const statusDateField = register('statusDate');

  return (
    <FormDialog
      title={TITLE}
      description={`Copies ${schedule.name} as the next status update.`}
      width="md"
      isDirty={isDirty}
      isPending={isPending}
      submitLabel="Create update"
      pendingLabel="Creating…"
      onSubmit={onSubmit}
      onClose={closeDialog}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        setFocus('name', { shouldSelect: true });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={nameId} className="text-xs font-semibold">
          Name
        </Label>
        <Input
          id={nameId}
          autoComplete="off"
          aria-required="true"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? nameErrorId : undefined}
          readOnly={isPending}
          {...register('name')}
        />
        {nameError && (
          <p id={nameErrorId} className="text-xs text-destructive">
            {nameError}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={codeId} className="text-xs font-semibold">
          Code
        </Label>
        <Input
          id={codeId}
          autoComplete="off"
          spellCheck={false}
          aria-required="true"
          aria-invalid={codeError ? true : undefined}
          aria-describedby={codeError ? `${codeHintId} ${codeErrorId}` : codeHintId}
          readOnly={isPending}
          className="font-mono"
          {...register('code')}
        />
        <p id={codeHintId} className="text-xs text-muted-foreground">
          {SCHEDULE_CODE_HINT}
        </p>
        {codeError && (
          <p id={codeErrorId} className="text-xs text-destructive">
            {codeError}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={statusDateId} className="text-xs font-semibold">
          Status date
        </Label>
        <Input
          id={statusDateId}
          type="date"
          autoComplete="off"
          aria-required="true"
          aria-invalid={statusDateError ? true : undefined}
          aria-describedby={statusDateError ? statusDateErrorId : undefined}
          readOnly={isPending}
          className="dark:scheme-dark"
          {...statusDateField}
          ref={(node) => {
            statusDateField.ref(node);
            statusDateInputRef.current = node;
          }}
        />
        {statusDateError && (
          <p id={statusDateErrorId} className="text-xs text-destructive">
            {statusDateError}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={updateNumberId} className="text-xs font-semibold">
          Update number
        </Label>
        <Input
          id={updateNumberId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-required="true"
          aria-invalid={updateNumberError ? true : undefined}
          aria-describedby={updateNumberError ? updateNumberErrorId : undefined}
          readOnly={isPending}
          {...register('updateNumber')}
        />
        {updateNumberError && (
          <p id={updateNumberErrorId} className="text-xs text-destructive">
            {updateNumberError}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2.5 pt-1">
        <Controller
          control={control}
          name="makeCurrent"
          render={({ field }) => (
            <CheckboxOption
              checked={field.value}
              disabled={isPending}
              onCheckedChange={field.onChange}
            >
              Make it the current schedule
            </CheckboxOption>
          )}
        />
        <Controller
          control={control}
          name="progressAsPlanned"
          render={({ field }) => (
            <CheckboxOption
              checked={field.value}
              disabled={isPending}
              onCheckedChange={field.onChange}
            >
              Progress activities as planned up to the new status date
            </CheckboxOption>
          )}
        />
      </div>
    </FormDialog>
  );
}

/**
 * "New update" (Release 1 R19–R22): copies a schedule as the project's next status update in one
 * step, then opens it in the editor, which applies the new status date or progresses the
 * activities as planned (`StartUpdateState`).
 */
export function NewUpdateDialog({
  projectId,
  scheduleId,
}: {
  projectId: ID;
  scheduleId: ID;
}): ReactElement {
  const { closeDialog } = useDialogs();
  const schedules = useProjectSchedules(projectId);
  const schedule = schedules.data?.find((item) => item.id === scheduleId);

  if (schedules.data !== undefined && schedule !== undefined) {
    return <NewUpdateForm key={schedule.id} schedule={schedule} schedules={schedules.data} />;
  }

  if (schedules.isError || (schedules.isSuccess && schedule === undefined)) {
    return (
      <DialogShell title={TITLE} width="md" onCloseRequest={closeDialog}>
        <SectionError
          error={schedules.error}
          onRetry={() => void schedules.refetch()}
          className="py-6"
        />
      </DialogShell>
    );
  }

  return (
    <DialogShell title={TITLE} width="md" onCloseRequest={closeDialog}>
      <div className="py-6 text-sm text-muted-foreground">Loading schedule…</div>
    </DialogShell>
  );
}
