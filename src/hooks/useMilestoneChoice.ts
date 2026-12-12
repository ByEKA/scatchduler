import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { ID } from '@/data/types';
import { readKey, writeKey } from '@/lib/storage';

/** The most milestones the finish trend draws (R9). */
const MAX_CHOSEN = 8;
/** With this many milestones or fewer, every one is chosen by default (R9). */
const DEFAULT_ALL_UP_TO = 6;

function milestonesKey(projectId: ID): string {
  return `ui.analysisMilestones.${projectId}`;
}

// Every user of a project's choice (the Overview's picker, the export dialog) reads the same
// stored value and re-renders when any of them sets it.
const listeners = new Set<() => void>();
/** Choices the browser refused to store; they hold until the page reloads. */
const unstored = new Map<string, string>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The stored JSON for `key`; a string, so an unchanged value reads as unchanged. */
function readChoice(key: string): string | null {
  return unstored.get(key) ?? readKey(key);
}

function writeChoice(key: string, value: string): void {
  writeKey(key, value);
  if (readKey(key) === value) unstored.delete(key);
  else unstored.set(key, value);
  listeners.forEach((listener) => listener());
}

/** The stored keys, or `null` when nothing usable is stored. */
function parseStoredKeys(raw: string | null): string[] | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((key) => typeof key === 'string')) {
      return parsed as string[];
    }
  } catch {
    // Unreadable values read as nothing stored.
  }
  return null;
}

/**
 * The milestones the "Finish date trend" draws (Release 2 spec §4.3 R9), kept per user and per
 * project in `ui.analysisMilestones.<projectId>` as a JSON array of keys. With nothing stored, every
 * milestone is chosen when there are 6 or fewer, else none. Stored keys that aren't among
 * `milestones` are dropped, and at most the first 8 are kept; the stored value keeps what was set.
 * Every instance for a project shares the choice, so a change shows wherever it is read.
 */
export function useMilestoneChoice(
  projectId: ID,
  milestones: ReadonlyArray<{ key: string }>,
): { chosen: string[]; setChosen(keys: readonly string[]): void } {
  const raw = useSyncExternalStore(subscribe, () => readChoice(milestonesKey(projectId)));
  const stored = useMemo(() => parseStoredKeys(raw), [raw]);

  const chosen = useMemo(() => {
    const keys = milestones.map((milestone) => milestone.key);
    if (stored === null) return keys.length <= DEFAULT_ALL_UP_TO ? keys : [];
    const available = new Set(keys);
    return [...new Set(stored)].filter((key) => available.has(key)).slice(0, MAX_CHOSEN);
  }, [milestones, stored]);

  const setChosen = useCallback(
    (keys: readonly string[]) => writeChoice(milestonesKey(projectId), JSON.stringify([...keys])),
    [projectId],
  );

  return { chosen, setChosen };
}
