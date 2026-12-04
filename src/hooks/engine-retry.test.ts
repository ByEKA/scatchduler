import { describe, expect, it } from 'vitest';
import { EngineClientError } from '@/engine/client';
import { retryOnNewEngineClient } from '@/hooks/engine-retry';

describe('retryOnNewEngineClient', () => {
  it('retries once after the client was cancelled or disposed, and never otherwise', () => {
    expect(retryOnNewEngineClient(0, new EngineClientError('cancelled'))).toBe(true);
    expect(retryOnNewEngineClient(0, new EngineClientError('disposed'))).toBe(true);
    expect(retryOnNewEngineClient(1, new EngineClientError('cancelled'))).toBe(false);
    expect(retryOnNewEngineClient(0, new EngineClientError('timeout'))).toBe(false);
    expect(retryOnNewEngineClient(0, new Error('loop'))).toBe(false);
  });
});
