import { createRule } from '../../src/cascade/rule';
import { collectUndeclaredReads } from '../../src/cascade/testing';

type S = { a: number; rows: { rate: number }[]; nested: { x: number; y: number } };
const state: S = { a: 1, rows: [{ rate: 2 }], nested: { x: 3, y: 4 } };

describe('collectUndeclaredReads', () => {
  it('returns nothing when every read is covered by deps', () => {
    const rule = createRule<S>({
      name: 'ok',
      deps: ['a', 'rows', 'nested.x'],
      writes: [],
      compute: (s) => {
        void (s.a + s.rows.reduce((acc, r) => acc + r.rate, 0) + s.nested.x);
      },
    });
    expect(collectUndeclaredReads(rule, state)).toEqual([]);
  });

  it('lists the paths the compute reads without declaring', () => {
    const rule = createRule<S>({
      name: 'leaky',
      deps: ['a'],
      writes: [],
      compute: (s) => {
        void (s.a + s.rows.length + s.nested.y);
      },
    });
    expect(collectUndeclaredReads(rule, state)).toEqual(['nested.y', 'rows']);
  });
});
