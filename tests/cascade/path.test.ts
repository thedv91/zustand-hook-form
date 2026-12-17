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
      1
    );

    expect(Array.isArray(next.rows)).toBe(true);
    expect(next.rows).toEqual([{ total: 1 }]);
  });

  it('creates an object when the missing container is addressed by a name', () => {
    const next = setIn({} as { freight?: { total: number } }, 'freight.total', 1);

    expect(Array.isArray(next.freight)).toBe(false);
    expect(next.freight).toEqual({ total: 1 });
  });

  it('creates an object when the name only contains a digit', () => {
    const next = setIn({} as { freight?: { leg2: number } }, 'freight.leg2', 1);

    expect(Array.isArray(next.freight)).toBe(false);
    expect(next.freight).toEqual({ leg2: 1 });
  });
});
