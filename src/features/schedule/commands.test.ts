import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  applyPatches,
  emptyHistory,
  HISTORY_LIMIT,
  record,
  redo,
  undo,
  type ScheduleCommand,
} from '@/features/schedule/commands';
import {
  makeActivity,
  makeDocument,
  makeRelationship,
  makeStandardCalendar,
} from '@/engine/testing';

describe('schedule commands and Undo/Redo (S12)', () => {
  it('auto-generates next code on addActivity and cascades relationships on delete with exact Undo/Redo', () => {
    const start = makeDocument({
      activities: [makeActivity({ id: 'a1', code: 'A1010' })],
      relationships: [],
    });
    const added = applyCommand(
      start,
      { type: 'addActivity', wbsId: null, afterActivityId: 'a1' },
      () => 'a2',
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.document.activities[1]).toMatchObject({
      id: 'a2',
      code: 'A1020',
      originalDuration: 2400,
      remainingDuration: 2400,
    });
    expect(added.stale).toBe(true);
    expect(added.selectId).toBe('a2');

    const linked = applyCommand(
      added.document,
      {
        type: 'addRelationship',
        predecessorId: 'a1',
        successorId: 'a2',
        relType: 'FS',
        lagMinutes: 0,
        lagElapsed: false,
      },
      () => 'r1',
    );
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;

    const deleted = applyCommand(linked.document, {
      type: 'deleteActivities',
      activityIds: ['a2'],
    });
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(deleted.document.activities).toHaveLength(1);
    expect(deleted.document.relationships).toHaveLength(0);

    // JSON-serializable forward/inverse patches (S12)
    const serializedForward = JSON.parse(JSON.stringify(deleted.forward));
    expect(applyPatches(linked.document, serializedForward)).toEqual(deleted.document);

    const history = record(emptyHistory(), {
      command: { type: 'deleteActivities', activityIds: ['a2'] },
      forward: deleted.forward,
      inverse: deleted.inverse,
    });
    const undone = undo(deleted.document, history)!;
    expect(undone.document).toEqual(linked.document);
    const redone = redo(undone.document, undone.history)!;
    expect(redone.document).toEqual(deleted.document);
  });

  it('enforces spec validation copy on self-links, duplicates, and non-empty WBS deletes', () => {
    const doc = makeDocument({
      wbs: [{ id: 'w1', parentId: null, code: '1', name: 'Phase 1', order: 0 }],
      activities: [
        makeActivity({ id: 'a1', code: 'A10', wbsId: 'w1' }),
        makeActivity({ id: 'a2', code: 'A20', wbsId: 'w1' }),
      ],
      relationships: [
        makeRelationship({ id: 'r1', predecessorId: 'a1', successorId: 'a2', type: 'FS' }),
      ],
    });
    expect(
      applyCommand(doc, {
        type: 'addRelationship',
        predecessorId: 'a1',
        successorId: 'a1',
        relType: 'FS',
        lagMinutes: 0,
        lagElapsed: false,
      }),
    ).toEqual({ ok: false, error: "An activity can't link to itself." });
    expect(
      applyCommand(doc, {
        type: 'addRelationship',
        predecessorId: 'a1',
        successorId: 'a2',
        relType: 'FS',
        lagMinutes: 480,
        lagElapsed: false,
      }),
    ).toEqual({ ok: false, error: 'This relationship already exists.' });
    expect(applyCommand(doc, { type: 'deleteWbsNode', wbsId: 'w1' })).toEqual({
      ok: false,
      error: 'Move or delete the items inside this WBS element first.',
    });
  });

  it('validates updateActivity fields, milestone zero duration, and stale flag semantics', () => {
    const doc = makeDocument({
      activities: [
        makeActivity({
          id: 'a1',
          code: 'A1010',
          name: 'Excavation',
          originalDuration: 2400,
          remainingDuration: 2400,
        }),
        makeActivity({ id: 'a2', code: 'A1020', name: 'Pour' }),
      ],
    });

    expect(
      applyCommand(doc, { type: 'updateActivity', activityId: 'a1', changes: { code: '   ' } }),
    ).toEqual({ ok: false, error: 'Enter an activity code.' });

    expect(
      applyCommand(doc, { type: 'updateActivity', activityId: 'a1', changes: { code: 'a1020' } }),
    ).toEqual({ ok: false, error: 'This activity code is already used.' });

    expect(
      applyCommand(doc, { type: 'updateActivity', activityId: 'a1', changes: { name: '  ' } }),
    ).toEqual({ ok: false, error: 'Enter an activity name.' });

    expect(
      applyCommand(doc, {
        type: 'updateActivity',
        activityId: 'a1',
        changes: { originalDuration: -60 },
      }),
    ).toEqual({ ok: false, error: "Duration can't be negative." });

    const nameOnly = applyCommand(doc, {
      type: 'updateActivity',
      activityId: 'a1',
      changes: { name: 'Deep excavation', notes: 'Updated note' },
    });
    expect(nameOnly.ok).toBe(true);
    if (!nameOnly.ok) return;
    expect(nameOnly.stale).toBe(false);

    const milestone = applyCommand(nameOnly.document, {
      type: 'updateActivity',
      activityId: 'a1',
      changes: { type: 'finish_milestone', originalDuration: 960 },
    });
    expect(milestone.ok).toBe(true);
    if (!milestone.ok) return;
    expect(milestone.stale).toBe(true);
    expect(milestone.document.activities[0]).toMatchObject({
      type: 'finish_milestone',
      originalDuration: 0,
      remainingDuration: 0,
    });
  });

  it('handles WBS add/update/delete, moveActivity, relationship update/delete, and settings stale rules', () => {
    const doc = makeDocument({
      wbs: [{ id: 'w1', parentId: null, code: '1', name: 'Phase 1', order: 0 }],
      activities: [
        makeActivity({ id: 'a1', code: 'A1010', wbsId: 'w1', order: 0 }),
        makeActivity({ id: 'a2', code: 'A1020', wbsId: 'w1', order: 1 }),
      ],
      relationships: [
        makeRelationship({
          id: 'r1',
          predecessorId: 'a1',
          successorId: 'a2',
          type: 'FS',
          lagMinutes: 0,
        }),
      ],
    });

    const addedWbs = applyCommand(
      doc,
      { type: 'addWbsNode', parentId: 'w1', afterWbsId: 'w1' },
      () => 'w2',
    );
    expect(addedWbs.ok).toBe(true);
    if (!addedWbs.ok) return;
    expect(addedWbs.stale).toBe(false);
    expect(addedWbs.document.wbs[1]).toMatchObject({ id: 'w2', parentId: 'w1', code: '1.1' });

    // Parent cannot be deleted while child WBS exists
    expect(applyCommand(addedWbs.document, { type: 'deleteWbsNode', wbsId: 'w1' })).toEqual({
      ok: false,
      error: 'Move or delete the items inside this WBS element first.',
    });

    const moved = applyCommand(addedWbs.document, {
      type: 'moveActivity',
      activityId: 'a2',
      wbsId: 'w2',
      order: 0,
    });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.stale).toBe(false);
    expect(moved.document.activities[1]).toMatchObject({ wbsId: 'w2', order: 0 });

    const renamedWbs = applyCommand(moved.document, {
      type: 'updateWbsNode',
      wbsId: 'w2',
      changes: { name: 'Substructure' },
    });
    expect(renamedWbs.ok).toBe(true);
    if (!renamedWbs.ok) return;
    expect(renamedWbs.document.wbs[1]?.name).toBe('Substructure');

    // Empty WBS node can be deleted once emptied
    const movedBack = applyCommand(renamedWbs.document, {
      type: 'moveActivity',
      activityId: 'a2',
      wbsId: 'w1',
      order: 1,
    });
    expect(movedBack.ok).toBe(true);
    if (!movedBack.ok) return;

    const deletedWbs = applyCommand(movedBack.document, { type: 'deleteWbsNode', wbsId: 'w2' });
    expect(deletedWbs.ok).toBe(true);
    if (!deletedWbs.ok) return;
    expect(deletedWbs.document.wbs).toHaveLength(1);

    const updatedRel = applyCommand(deletedWbs.document, {
      type: 'updateRelationship',
      relationshipId: 'r1',
      changes: { type: 'SS', lagMinutes: 480 },
    });
    expect(updatedRel.ok).toBe(true);
    if (!updatedRel.ok) return;
    expect(updatedRel.stale).toBe(true);
    expect(updatedRel.document.relationships[0]).toMatchObject({ type: 'SS', lagMinutes: 480 });

    const deletedRel = applyCommand(updatedRel.document, {
      type: 'deleteRelationship',
      relationshipId: 'r1',
    });
    expect(deletedRel.ok).toBe(true);
    if (!deletedRel.ok) return;
    expect(deletedRel.document.relationships).toHaveLength(0);

    const displayOnly = applyCommand(deletedRel.document, {
      type: 'updateScheduleSettings',
      changes: { displayMode: 'calculated', autoCalculate: true },
    });
    expect(displayOnly.ok).toBe(true);
    if (!displayOnly.ok) return;
    expect(displayOnly.stale).toBe(false);

    const profileChange = applyCommand(displayOnly.document, {
      type: 'updateScheduleSettings',
      changes: { profile: 'msp' },
    });
    expect(profileChange.ok).toBe(true);
    if (!profileChange.ok) return;
    expect(profileChange.stale).toBe(true);
  });

  it('bounds history at HISTORY_LIMIT (100) and clears future on new record', () => {
    let h = emptyHistory();
    for (let i = 0; i < HISTORY_LIMIT + 15; i++) {
      h = record(h, {
        command: { type: 'updateScheduleSettings', changes: { autoCalculate: i % 2 === 0 } },
        forward: [],
        inverse: [],
      });
    }
    expect(h.past).toHaveLength(HISTORY_LIMIT);

    const doc = makeDocument();
    const undone = undo(doc, h)!;
    expect(undone.history.past).toHaveLength(HISTORY_LIMIT - 1);
    expect(undone.history.future).toHaveLength(1);

    const cleared = record(undone.history, {
      command: { type: 'updateScheduleSettings', changes: { autoCalculate: true } },
      forward: [],
      inverse: [],
    });
    expect(cleared.future).toHaveLength(0);
    expect(redo(doc, cleared)).toBeNull();
    expect(undo(doc, emptyHistory())).toBeNull();
  });

  it('restores multiple deleted activities and relationships at their exact original indices', () => {
    const doc = makeDocument({
      activities: [
        makeActivity({ id: 'a1', code: 'A1010' }),
        makeActivity({ id: 'a2', code: 'A1020' }),
        makeActivity({ id: 'a3', code: 'A1030' }),
        makeActivity({ id: 'a4', code: 'A1040' }),
      ],
      relationships: [
        makeRelationship({ id: 'r1', predecessorId: 'a1', successorId: 'a2' }),
        makeRelationship({ id: 'r2', predecessorId: 'a1', successorId: 'a3' }),
        makeRelationship({ id: 'r3', predecessorId: 'a3', successorId: 'a4' }),
      ],
    });

    const deleted = applyCommand(doc, { type: 'deleteActivities', activityIds: ['a4', 'a2'] });
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(deleted.document.activities.map((a) => a.id)).toEqual(['a1', 'a3']);
    expect(deleted.document.relationships.map((r) => r.id)).toEqual(['r2']);

    const inverseJson = JSON.parse(JSON.stringify(deleted.inverse));
    expect(applyPatches(deleted.document, inverseJson)).toEqual(doc);
  });

  it('validates setPercentComplete (D13)', () => {
    const doc = makeDocument({
      activities: [makeActivity({ id: 'b', code: 'B', originalDuration: 2400 })],
    });
    for (const percentComplete of [-1, 101, Number.NaN]) {
      expect(
        applyCommand(doc, { type: 'setPercentComplete', activityId: 'b', percentComplete }),
      ).toEqual({ ok: false, error: 'Percent complete must be between 0 and 100.' });
    }
    expect(
      applyCommand(doc, { type: 'setPercentComplete', activityId: 'zz', percentComplete: 50 }),
    ).toEqual({ ok: false, error: 'Activity not found.' });
  });

  it('a Status select change that fills an actual date needs a status date (R7)', () => {
    const dates = { start: '2026-01-05T08:00', finish: '2026-01-09T17:00' };
    const base = makeDocument({
      activities: [
        makeActivity({
          id: 'a',
          code: 'A',
          originalDuration: 2400,
          sourceDates: {
            planned: dates,
            early: dates,
            late: { start: null, finish: null },
            remaining: { start: null, finish: null },
            totalFloat: null,
            freeFloat: null,
          },
        }),
      ],
    });
    const doc = { ...base, settings: { ...base.settings, statusDate: null } };
    const needed = {
      ok: false,
      error: 'Set the status date in Settings before entering actual dates.',
    };
    expect(
      applyCommand(doc, { type: 'setActivityStatus', activityId: 'a', status: 'completed' }),
    ).toEqual(needed);
    expect(
      applyCommand(doc, { type: 'setActivityStatus', activityId: 'a', status: 'not_started' }),
    ).toMatchObject({ ok: true });
    // A % edit keeps P4 core D13: it fills uncapped dates without a status date.
    expect(
      applyCommand(doc, { type: 'setPercentComplete', activityId: 'a', percentComplete: 50 }),
    ).toMatchObject({ ok: true });
  });

  it('setActualDate, setRemainingDuration and setActivityStatus are one stale undo step each and return errors as messages', () => {
    const doc = makeDocument({
      activities: [makeActivity({ id: 'a', code: 'A', originalDuration: 2400 })],
    });
    const started = applyCommand(doc, {
      type: 'setActualDate',
      activityId: 'a',
      field: 'start',
      date: '2026-01-05',
    });
    expect(started).toMatchObject({ ok: true, stale: true, selectId: 'a' });
    expect(
      applyCommand(doc, {
        type: 'setActualDate',
        activityId: 'a',
        field: 'start',
        date: '2026-01-06',
      }),
    ).toEqual({
      ok: false,
      error: "Actual dates can't be after the status date (05.01.2026 08:00).",
    });
    expect(
      applyCommand(doc, { type: 'setRemainingDuration', activityId: 'a', minutes: 60 }),
    ).toEqual({
      ok: false,
      error: 'Remaining duration can be changed only on an activity in progress.',
    });
    expect(
      applyCommand(doc, { type: 'setActivityStatus', activityId: 'a', status: 'completed' }),
    ).toMatchObject({ ok: true, stale: true });
  });

  it('setActualDate stores the time of day of the activity’s own calendar, not the default one (R7)', () => {
    const earlyDay = () => [
      { start: 420, finish: 720 },
      { start: 780, finish: 960 },
    ];
    const early = makeStandardCalendar('cal:early', {
      name: 'Early',
      week: [[], earlyDay(), earlyDay(), earlyDay(), earlyDay(), earlyDay(), []],
    });
    const doc = makeDocument({
      calendars: [makeStandardCalendar('cal:standard'), early],
      settings: { ...makeDocument().settings, statusDate: '2026-01-08T07:00' },
      activities: [
        makeActivity({ id: 'a', code: 'A', calendarId: 'cal:early', originalDuration: 2400 }),
      ],
    });
    expect(doc.settings.defaultCalendarId).toBe('cal:standard');

    const started = applyCommand(doc, {
      type: 'setActualDate',
      activityId: 'a',
      field: 'start',
      date: '2026-01-05',
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.document.activities[0]).toMatchObject({
      status: 'in_progress',
      actualStart: '2026-01-05T07:00',
    });

    const finished = applyCommand(started.document, {
      type: 'setActualDate',
      activityId: 'a',
      field: 'finish',
      date: '2026-01-07',
    });
    expect(finished.ok).toBe(true);
    if (!finished.ok) return;
    expect(finished.document.activities[0]).toMatchObject({
      status: 'completed',
      actualStart: '2026-01-05T07:00',
      actualFinish: '2026-01-07T16:00',
    });

    // 07:00 on the status date's own day is not after the status date; 08:00 would be.
    expect(
      applyCommand(doc, {
        type: 'setActualDate',
        activityId: 'a',
        field: 'start',
        date: '2026-01-08',
      }),
    ).toMatchObject({ ok: true, stale: true });
  });

  it('a progress command that changes nothing is an empty result, not a stale undo step', () => {
    const doc = makeDocument({
      activities: [
        makeActivity({
          id: 'a',
          code: 'A',
          originalDuration: 2400,
          percent: { duration: 0, physical: 0, type: 'duration' },
        }),
      ],
    });
    const commands: ScheduleCommand[] = [
      { type: 'setActualDate', activityId: 'a', field: 'finish', date: null },
      { type: 'setActualDate', activityId: 'a', field: 'start', date: null },
      { type: 'setActivityStatus', activityId: 'a', status: 'not_started' },
    ];
    for (const command of commands) {
      expect(applyCommand(doc, command)).toEqual({
        ok: true,
        document: doc,
        forward: [],
        inverse: [],
        stale: false,
        selectId: 'a',
      });
    }
  });

  it('applyProgressUpdate sets the status date and every change in one undo step', () => {
    const doc = makeDocument({
      activities: [makeActivity({ id: 'a', code: 'A', originalDuration: 2400 })],
    });
    const change = {
      status: 'in_progress' as const,
      actualStart: '2026-01-05T08:00',
      actualFinish: null,
      remainingDuration: 1200,
      percent: { duration: 50, physical: 50, type: 'duration' as const },
    };
    const result = applyCommand(doc, {
      type: 'applyProgressUpdate',
      statusDate: '2026-01-07T08:00',
      changes: { a: change },
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.document.settings.statusDate).toBe('2026-01-07T08:00');
    expect(result.document.activities[0]).toMatchObject(change);
    expect(result.stale).toBe(true);
    const back = undo(
      result.document,
      record(emptyHistory(), {
        command: {
          type: 'applyProgressUpdate',
          statusDate: '2026-01-07T08:00',
          changes: { a: change },
        },
        forward: result.forward,
        inverse: result.inverse,
      }),
    );
    expect(back?.document).toEqual(doc);
    expect(
      applyCommand(doc, {
        type: 'applyProgressUpdate',
        statusDate: '2026-01-07T08:00',
        changes: { x: change },
      }),
    ).toEqual({ ok: false, error: 'Activity not found.' });
  });

  it('applyProgressUpdate is one stale edit even when nothing is left to progress (§5.1, R12)', () => {
    const doc = makeDocument({
      activities: [makeActivity({ id: 'a', code: 'A', originalDuration: 2400 })],
    });
    const command = {
      type: 'applyProgressUpdate' as const,
      statusDate: doc.settings.statusDate!,
      changes: {},
    };
    const result = applyCommand(doc, command);
    if (!result.ok) throw new Error(result.error);
    expect(result.stale).toBe(true);
    expect(result.selectId).toBeNull();
    expect(result.forward).toEqual([{ op: 'settings', value: doc.settings }]);
    expect(result.document.settings).toEqual(doc.settings);
    expect(result.document.activities).toEqual(doc.activities);
    const back = undo(
      result.document,
      record(emptyHistory(), { command, forward: result.forward, inverse: result.inverse }),
    );
    expect(back?.document).toEqual(doc);
  });
});
