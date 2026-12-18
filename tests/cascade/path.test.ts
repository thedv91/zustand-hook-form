import { setIn } from '../../src/cascade';

describe('setIn — containers missing on the way down', () => {
  it('creates an array when the missing container is addressed by an index', () => {
    const next = setIn({} as { rows?: Array<{ total: number }> }, 'rows.0.total', 1);

    expect(Array.isArray(next.rows)).toBe(true);
    expect(next.rows).toEqual([{ total: 1 }]);
  });

  it('creates an array in place of a null container addressed by an index', () => {
    const next = setIn(
      { rows: null } as { rows: Array<{ total: number }> | null },
      'rows.0.total',
      1,
    );

    expect(Array.isArray(next.rows)).toBe(true);
    expect(next.rows).toEqual([{ total: 1 }]);
  });

  it('creates an object when the missing container is addressed by a name', () => {
    const next = setIn({} as { price?: { total: number } }, 'price.total', 1);

    expect(Array.isArray(next.price)).toBe(false);
    expect(next.price).toEqual({ total: 1 });
  });

  it('creates an object when the name only contains a digit', () => {
    const next = setIn({} as { price?: { tier2: number } }, 'price.tier2', 1);

    expect(Array.isArray(next.price)).toBe(false);
    expect(next.price).toEqual({ tier2: 1 });
  });
});
