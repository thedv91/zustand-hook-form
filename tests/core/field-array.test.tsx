import { act, renderHook } from '@testing-library/react';
import { createFormStore } from '../../src';
import { useFieldArrayIn } from '../../src/react/useFieldArray';

interface Row {
  v: string;
}
interface Shape {
  rows: Row[];
}

function setup(initial: string[]) {
  const store = createFormStore<Shape>({ defaultValues: { rows: initial.map((v) => ({ v })) } });
  const hook = renderHook(() => useFieldArrayIn<Shape, 'rows'>(store, 'rows'));
  const idOf = () => Object.fromEntries(hook.result.current.fields.map((f) => [f.v, f.id]));
  const order = () => hook.result.current.fields.map((f) => f.v);
  return { store, hook, idOf, order };
}

describe('useFieldArray keys follow every operation', () => {
  it.each([
    ['append', (a: any) => a.append({ v: 'x' }), ['a', 'b', 'c', 'x']],
    ['prepend', (a: any) => a.prepend([{ v: 'x' }, { v: 'y' }]), ['x', 'y', 'a', 'b', 'c']],
    ['insert', (a: any) => a.insert(1, { v: 'x' }), ['a', 'x', 'b', 'c']],
    ['remove some', (a: any) => a.remove([0, 2]), ['b']],
    ['remove all', (a: any) => a.remove(), []],
    ['swap', (a: any) => a.swap(0, 2), ['c', 'b', 'a']],
    ['move', (a: any) => a.move(0, 2), ['b', 'c', 'a']],
  ] as const)('%s keeps the id of every surviving row', (_name, op, expected) => {
    const { hook, idOf, order } = setup(['a', 'b', 'c']);
    const before = idOf();
    act(() => op(hook.result.current));
    expect(order()).toEqual(expected);
    const after = idOf();
    for (const v of expected) {
      if (v in before) expect(after[v]).toBe(before[v]);
      else expect(Object.values(before)).not.toContain(after[v]);
    }
    expect(new Set(Object.values(after)).size).toBe(expected.length);
  });

  it('update replaces the row and keeps its key; replace gives every row a new key', () => {
    const { hook, order } = setup(['a', 'b']);
    const [first, second] = hook.result.current.fields.map((f) => f.id);
    act(() => hook.result.current.update(1, { v: 'z' }));
    expect(order()).toEqual(['a', 'z']);
    expect(hook.result.current.fields.map((f) => f.id)).toEqual([first, second]);

    act(() => hook.result.current.replace([{ v: 'p' }, { v: 'q' }]));
    expect(order()).toEqual(['p', 'q']);
    const ids = hook.result.current.fields.map((f) => f.id);
    expect(ids).not.toContain(first);
    expect(ids).not.toContain(second);
  });

  it('an out-of-range swap or move changes nothing', () => {
    const { hook, order } = setup(['a', 'b']);
    const fields = hook.result.current.fields;
    act(() => hook.result.current.swap(0, 5));
    act(() => hook.result.current.move(3, 0));
    expect(order()).toEqual(['a', 'b']);
    expect(hook.result.current.fields).toBe(fields);
  });

  it('errors and touched flags move with their rows', () => {
    const { store, hook } = setup(['a', 'b', 'c']);
    act(() => {
      store.getState().setError('rows.0.v', { type: 'x', message: 'a is bad' });
      store.getState().setTouched('rows.2.v');
    });
    act(() => hook.result.current.swap(0, 2));
    expect(store.getState().errors).toEqual({ 'rows.2.v': { type: 'x', message: 'a is bad' } });
    expect(store.getState().touched).toEqual({ 'rows.0.v': true });
    act(() => hook.result.current.remove(2));
    expect(store.getState().errors).toEqual({});
    expect(store.getState().touched).toEqual({ 'rows.0.v': true });
  });

  it('ids follow the row objects when the array is reordered or filtered from outside', () => {
    const { store, hook, idOf, order } = setup(['a', 'b', 'c']);
    const before = idOf();
    act(() => store.getState().setValue('rows', [...store.getState().values.rows].reverse()));
    expect(order()).toEqual(['c', 'b', 'a']);
    expect(idOf()).toEqual(before);
    act(() =>
      store.getState().setValue(
        'rows',
        store.getState().values.rows.filter((r) => r.v !== 'b'),
      ),
    );
    expect(idOf()).toEqual({ a: before.a, c: before.c });
  });

  it('editing one row keeps the field objects of the other rows', () => {
    const { store, hook } = setup(['a', 'b', 'c']);
    const [r0, r1, r2] = hook.result.current.fields;
    act(() => store.getState().setValue('rows.1.v', 'B'));
    const [n0, n1, n2] = hook.result.current.fields;
    expect(n0).toBe(r0);
    expect(n2).toBe(r2);
    expect(n1).not.toBe(r1);
    expect(n1!.id).toBe(r1!.id);
  });
});
