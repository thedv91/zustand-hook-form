import { createOrchestrator, createRule } from '../../src/cascade';
import { deepEqual } from '../../src';
import dayJS from 'dayjs';

describe('deepEqual — value-objects (Date / dayjs)', () => {
  it('treats two Date instances of the same instant as equal', () => {
    expect(deepEqual(new Date('2026-01-01T00:00:00Z'), new Date('2026-01-01T00:00:00Z'))).toBe(
      true
    );
  });

  it('treats two Date instances of different instants as unequal', () => {
    expect(deepEqual(new Date('2026-01-01T00:00:00Z'), new Date('2026-01-02T00:00:00Z'))).toBe(
      false
    );
  });

  it('treats two dayjs instances of the same instant as equal', () => {
    expect(deepEqual(dayJS('2026-01-01T00:00:00Z'), dayJS('2026-01-01T00:00:00Z'))).toBe(true);
  });

  it('still compares plain objects/arrays structurally', () => {
    expect(deepEqual({ a: 1, b: [1, 2] }, { a: 1, b: [1, 2] })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 2 })).toBe(false);
  });

  it('does not report a change when a rule re-writes an equal Date value', () => {
    type S = { trigger: number; mirror: Date };
    const mirror = new Date('2026-01-01T00:00:00Z');
    // Depends on `mirror` AND writes a *fresh* Date with the same instant.
    // Under reference equality the write would count as a change and the rule
    // would be reported as a writer; under valueOf comparison the equal write
    // is skipped.
    const rule = createRule<S>({
      name: 'mirror-date',
      deps: ['trigger', 'mirror'],
      writes: ['mirror'],
      compute: (s) => ({ mirror: new Date(s.mirror.getTime()) }),
    });
    const orch = createOrchestrator<S>({
      rules: [rule],
      initialState: { trigger: 0, mirror },
    });

    const { writers } = orch.dispatchEdit('trigger', 1, { trigger: 0, mirror });

    expect(writers.mirror).toBeUndefined();
  });
});

describe('deepEqual — structural edge cases', () => {
  it('treats objects with different keys as unequal when the differing values are undefined', () => {
    expect(deepEqual({ a: undefined }, { b: undefined })).toBe(false);
    expect(deepEqual({ a: 1, b: undefined }, { a: 1, c: undefined })).toBe(false);
  });

  it('does not let a hole in a sparse array equal a value at that index', () => {
    const sparse: unknown[] = [];
    sparse[1] = 1;

    expect(deepEqual(sparse, [5, 1])).toBe(false);
    expect(deepEqual([5, 1], sparse)).toBe(false);
  });

  it('compares objects without a prototype by their keys', () => {
    const bare = (value: number) => Object.assign(Object.create(null), { value });

    expect(deepEqual(bare(1), bare(1))).toBe(true);
    expect(deepEqual(bare(1), bare(2))).toBe(false);
  });
});
