import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  ScheduleStatusBar,
  type ScheduleStatusBarProps,
} from '@/features/schedule/ScheduleStatusBar';

const baseProps: ScheduleStatusBarProps = {
  code: 'UP-02',
  statusDate: '2026-01-05T08:00',
  displayMode: 'calculated',
  profile: 'p6',
  stale: false,
  totalActivities: 120,
  shownActivities: 120,
  isFiltered: false,
  zoom: 'week',
  durationMs: null,
};

describe('ScheduleStatusBar', () => {
  it('formats As imported, Calculated (P6/MSP/Default), Recalculate needed, filter counts, zoom, and solve ms', () => {
    const { rerender } = render(
      <ScheduleStatusBar
        code="UP-02"
        statusDate="2026-10-15T08:00"
        displayMode="as_imported"
        profile="p6"
        stale={false}
        totalActivities={120}
        shownActivities={120}
        isFiltered={false}
        zoom="week"
        durationMs={null}
      />,
    );

    const bar = screen.getByRole('region', { name: 'Schedule status' });
    expect(bar).toHaveTextContent('UP-02 · Status date 15.10.2026 · As imported');
    expect(bar).toHaveTextContent('120 activities · Week');

    rerender(
      <ScheduleStatusBar
        code="UP-02"
        statusDate={null}
        displayMode="calculated"
        profile="p6"
        stale={false}
        totalActivities={120}
        shownActivities={5}
        isFiltered
        zoom="day"
        durationMs={14.6}
      />,
    );
    expect(bar).toHaveTextContent('UP-02 · Status date — · Calculated (P6)');
    expect(bar).toHaveTextContent('5 of 120 activities · Day · Calculated in 15 ms');

    rerender(
      <ScheduleStatusBar
        code="UP-02"
        statusDate="2026-10-15T08:00"
        displayMode="calculated"
        profile="msp"
        stale
        totalActivities={120}
        shownActivities={120}
        isFiltered={false}
        zoom="quarter"
        durationMs={8}
      />,
    );
    expect(bar).toHaveTextContent('UP-02 · Status date 15.10.2026 · Recalculate needed');
    expect(bar).toHaveTextContent('120 activities · Quarter · Calculated in 8 ms');
  });

  it('shows notices after the code and status date', () => {
    render(
      <ScheduleStatusBar
        {...baseProps}
        notices={[
          'Dates were calculated with the status date 05.01.2026. Edit and calculate to use 02.02.2026.',
        ]}
      />,
    );
    expect(screen.getByRole('region', { name: 'Schedule status' })).toHaveTextContent(
      'Dates were calculated with the status date 05.01.2026. Edit and calculate to use 02.02.2026.',
    );
  });
});
