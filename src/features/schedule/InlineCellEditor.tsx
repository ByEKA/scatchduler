import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import { cn } from '@/lib/utils';

export interface InlineCellEditorProps {
  initialValue: string;
  ariaLabel: string;
  align?: 'left' | 'right';
  mono?: boolean;
  /**
   * `'text'` (the default) is a text box. `'date'` is a date input whose value is `YYYY-MM-DD`; an
   * empty commit means "clear". `'select'` is a select of `options` that commits on change.
   */
  kind?: 'text' | 'date' | 'select';
  options?: ReadonlyArray<{ value: string; label: string }>;
  onCommit(value: string): void;
  onCancel(): void;
}

const FIELD_CLASSES =
  'h-6 w-full min-w-0 rounded-xs border border-ring bg-background px-1.5 text-xs text-foreground outline-none';

/**
 * Compact inline editor mounted inside an active `ScheduleGrid` cell in Edit mode (spec §7.2;
 * Release 1 spec R7, R10, R24). A text or date editor commits on Enter or blur; a select commits on
 * change. Escape cancels cleanly without committing.
 */
export function InlineCellEditor({
  initialValue,
  ariaLabel,
  align = 'left',
  mono = false,
  kind = 'text',
  options = [],
  onCommit,
  onCancel,
}: InlineCellEditorProps): ReactElement {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    const input = inputRef.current;
    if (input) {
      input.focus();
      if (input.type === 'text') input.select();
      return;
    }
    selectRef.current?.focus();
  }, []);

  const commit = (next: string) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCommit(next);
  };

  const cancel = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCancel();
  };

  // A date input reads '' while only part of a date is typed; that cancels rather than clears.
  const commitInput = () => {
    if (kind === 'date' && inputRef.current?.validity.badInput) {
      cancel();
      return;
    }
    commit(value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    event.stopPropagation();
    if (event.key === 'Enter') {
      event.preventDefault();
      if (kind === 'select') commit(value);
      else commitInput();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
    }
  };

  if (kind === 'select') {
    return (
      <select
        ref={selectRef}
        aria-label={ariaLabel}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          commit(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        onBlur={cancel}
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        className={cn(FIELD_CLASSES, 'min-w-[6.5rem] px-1')}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <input
      ref={inputRef}
      type={kind === 'date' ? 'date' : 'text'}
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={handleKeyDown}
      onBlur={commitInput}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      className={cn(
        FIELD_CLASSES,
        align === 'right' && 'text-right tabular-nums',
        mono && 'font-mono',
        // Wide enough for the whole date and the picker button, past a 96 px column.
        kind === 'date' && 'min-w-[7.5rem] px-1 tabular-nums',
      )}
    />
  );
}
