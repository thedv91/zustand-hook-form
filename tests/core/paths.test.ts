import type { FieldPath, FieldValue } from '../../src';
import { getAtPath, setAtPath } from '../../src';

interface NestedShape {
  user: {
    address: {
      city: string;
      zipcode: number;
    };
    age: number;
  };
  items: { name: string; qty: number }[];
  flag: boolean;
}

describe('FieldPath / FieldValue (type-level)', () => {
  it('accepts nested object paths', () => {
    expectTypeOf<'user.address.city'>().toExtend<FieldPath<NestedShape>>();
    expectTypeOf<'user.age'>().toExtend<FieldPath<NestedShape>>();
    expectTypeOf<'flag'>().toExtend<FieldPath<NestedShape>>();
  });

  it('accepts array index paths', () => {
    expectTypeOf<'items.0.name'>().toExtend<FieldPath<NestedShape>>();
    expectTypeOf<'items.5.qty'>().toExtend<FieldPath<NestedShape>>();
  });

  it('resolves value types at nested paths', () => {
    expectTypeOf<FieldValue<NestedShape, 'user.address.city'>>().toEqualTypeOf<string>();
    expectTypeOf<FieldValue<NestedShape, 'user.address.zipcode'>>().toEqualTypeOf<number>();
    expectTypeOf<FieldValue<NestedShape, 'user.address'>>().toEqualTypeOf<{
      city: string;
      zipcode: number;
    }>();
    expectTypeOf<FieldValue<NestedShape, 'items.0'>>().toEqualTypeOf<{
      name: string;
      qty: number;
    }>();
    expectTypeOf<FieldValue<NestedShape, 'items.0.name'>>().toEqualTypeOf<string>();
  });

  it('rejects invalid paths at compile time', () => {
    // @ts-expect-error "user.address.nope" is not a valid path
    const _bad: FieldPath<NestedShape> = 'user.address.nope';
    void _bad;
  });
});

describe('getAtPath / setAtPath (runtime)', () => {
  it('reads nested paths', () => {
    const obj = { user: { address: { city: 'Hanoi' } } };
    expect(getAtPath(obj, 'user.address.city')).toBe('Hanoi');
  });

  it('reads array-index paths', () => {
    const obj = { items: [{ name: 'a' }, { name: 'b' }] };
    expect(getAtPath(obj, 'items.1.name')).toBe('b');
  });

  it('returns undefined for missing paths', () => {
    expect(getAtPath({ a: 1 }, 'a.b.c')).toBeUndefined();
    expect(getAtPath(null, 'a')).toBeUndefined();
  });

  it('writes nested paths on an existing object', () => {
    const obj: { user: { address: { city: string } } } = {
      user: { address: { city: 'Hanoi' } },
    };
    setAtPath(obj, 'user.address.city', 'Saigon');
    expect(obj.user.address.city).toBe('Saigon');
  });

  it('writes array-index paths on an existing array', () => {
    const obj: { items: { name: string }[] } = {
      items: [{ name: 'a' }, { name: 'b' }],
    };
    setAtPath(obj, 'items.1.name', 'B');
    expect(obj.items[1]!.name).toBe('B');
  });

  it('creates intermediate containers when missing', () => {
    const obj: Record<string, unknown> = {};
    setAtPath(obj, 'user.address.city', 'Hanoi');
    expect(obj).toEqual({ user: { address: { city: 'Hanoi' } } });
  });

  it('creates arrays when next segment is numeric', () => {
    const obj: Record<string, unknown> = {};
    setAtPath(obj, 'items.0.name', 'a');
    expect(obj).toEqual({ items: [{ name: 'a' }] });
  });
});
