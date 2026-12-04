import { EngineClientError } from '@/engine/client';

/**
 * TanStack Query `retry` for a query that calls a component's engine client. A fetch can outlive
 * that client: in development, StrictMode's simulated unmount disposes it while the first fetch
 * runs, which cancels the fetch. The fetch then runs once more, and `useScheduleEngine` gives it a
 * new client. Other failures stay failures.
 */
export function retryOnNewEngineClient(failureCount: number, error: unknown): boolean {
  return (
    failureCount === 0 &&
    error instanceof EngineClientError &&
    (error.code === 'cancelled' || error.code === 'disposed')
  );
}
