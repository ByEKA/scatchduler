import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import type { ID } from '@/data/types';
import type { AnalysisMember } from '@/hooks/analysis-members';

const FROM_PARAM = 'from';
const TO_PARAM = 'to';

/**
 * The period's member indexes for the given ids (R7), or `null` with fewer than two members. An
 * unknown From, or one without a member after it, falls back to the default (the second-to-last
 * member); an unknown To falls back to the last member. A To that isn't after From becomes the
 * member after From.
 */
function resolvePeriod(
  members: readonly AnalysisMember[],
  fromId: string | null,
  toId: string | null,
): { from: number; to: number } | null {
  const count = members.length;
  if (count < 2) return null;
  const indexOf = (id: string | null): number =>
    id === null ? -1 : members.findIndex((member) => member.schedule.id === id);
  let from = indexOf(fromId);
  if (from < 0 || from > count - 2) from = count - 2;
  let to = indexOf(toId);
  if (to < 0) to = count - 1;
  if (to <= from) to = from + 1;
  return { from, to };
}

/**
 * The period every Dashboard tab analyses (Release 2 spec §4.3 R7): From before To in the series,
 * kept in the URL as `?from={scheduleId}&to={scheduleId}` and replaced, not pushed, on a change.
 * The default is the last two members; an unknown id falls back to it. Choosing a From at or after
 * To moves To to the member after From. With fewer than two members there is no period.
 */
export function useAnalysisPeriod(members: readonly AnalysisMember[]): {
  from: AnalysisMember | null;
  to: AnalysisMember | null;
  setFrom(scheduleId: ID): void;
  setTo(scheduleId: ID): void;
} {
  const [searchParams, setSearchParams] = useSearchParams();
  const fromId = searchParams.get(FROM_PARAM);
  const toId = searchParams.get(TO_PARAM);
  const period = useMemo(() => resolvePeriod(members, fromId, toId), [members, fromId, toId]);

  const choose = useCallback(
    (side: 'from' | 'to', scheduleId: ID) => {
      if (!members.some((member) => member.schedule.id === scheduleId)) return;
      setSearchParams(
        (previous) => {
          const current = resolvePeriod(members, previous.get(FROM_PARAM), previous.get(TO_PARAM));
          if (current === null) return previous;
          const next = resolvePeriod(
            members,
            side === 'from' ? scheduleId : members[current.from]!.schedule.id,
            side === 'to' ? scheduleId : members[current.to]!.schedule.id,
          )!;
          const params = new URLSearchParams(previous);
          params.set(FROM_PARAM, members[next.from]!.schedule.id);
          params.set(TO_PARAM, members[next.to]!.schedule.id);
          return params;
        },
        { replace: true },
      );
    },
    [members, setSearchParams],
  );
  const setFrom = useCallback((scheduleId: ID) => choose('from', scheduleId), [choose]);
  const setTo = useCallback((scheduleId: ID) => choose('to', scheduleId), [choose]);

  return {
    from: period === null ? null : members[period.from]!,
    to: period === null ? null : members[period.to]!,
    setFrom,
    setTo,
  };
}
