import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useIdempotencyKey } from './use-idempotency-key';

describe('useIdempotencyKey', () => {
  it('does not throw when keyFor(undefined) is called', () => {
    const { result } = renderHook(() => useIdempotencyKey());
    expect(() => result.current.keyFor(undefined)).not.toThrow();
    const key = result.current.keyFor(undefined);
    expect(typeof key).toBe('string');
    expect(key.length).toBeGreaterThan(0);
  });

  it('reuses key for identical request and generates new key when request changes', () => {
    const { result } = renderHook(() => useIdempotencyKey());
    const key1 = result.current.keyFor({ name: 'test' });
    const key2 = result.current.keyFor({ name: 'test' });
    expect(key1).toBe(key2);

    const key3 = result.current.keyFor({ name: 'test2' });
    expect(key3).not.toBe(key1);
  });
});

