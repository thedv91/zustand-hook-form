import dayjs from 'dayjs';
import { createFormStore, isFormDirty, type FormDeriver } from '../../src';

interface Shape {
  a: number;
  b: number;
  user: { address: { city: string } };
  items: { name: string }[];
}

function makeStore(overrides: Partial<Parameters<typeof createFormStore<Shape>>[0]> = {}) {
  return createFormStore<Shape>({
    defaultValues: {
      a: 0,
      b: 0,
      user: { address: { city: 'Hanoi' } },
      items: [{ name: 'x' }],
    },
    ...overrides,
  });
}

describe('form store', () => {
  it('initial state matches defaults', () => {
    const store = makeStore();
    const s = store.getState();
    expect(s.values.a).toBe(0);
    expect(s.defaultValues.a).toBe(0);
    expect(s.errors).toEqual({});
    expect(s.touched).toEqual({});
    expect(s.dirty).toEqual({});
    expect(s.isSubmitting).toBe(false);
    expect(s.submitCount).toBe(0);
  });

  it('setValue updates value and dirty, preserves identity of other slices', () => {
    const store = makeStore();
    const before = store.getState();
    store.getState().setValue('a', 5);
    const after = store.getState();
    expect(after.values.a).toBe(5);
    expect(after.dirty['a']).toBe(true);
    expect(after.values).not.toBe(before.values);
  });

  it('setting a field back to its default clears dirty', () => {
    const store = makeStore();
    store.getState().setValue('a', 5);
    expect(store.getState().dirty).toEqual({ a: true });
    store.getState().setValue('a', 0);
    expect(store.getState().dirty).toEqual({});
  });

  it('an ancestor write that restores the default clears the dirty keys below it', () => {
    const store = makeStore();
    store.getState().setValue('user.address.city', 'Saigon');
    store.getState().setValue('user', { address: { city: 'Hanoi' } });
    expect(store.getState().dirty).toEqual({});
  });

  it('a descendant write that restores the default clears a dirty ancestor key', () => {
    const store = makeStore();
    store.getState().setValue('items', [{ name: 'y' }]);
    expect(store.getState().dirty).toEqual({ items: true });
    store.getState().setValue('items.0.name', 'x');
    expect(store.getState().dirty).toEqual({});
  });

  it('values share untouched sub-trees with defaults', () => {
    const store = makeStore();
    store.getState().setValue('a', 1);
    const s = store.getState();
    expect(s.values.user).toBe(s.defaultValues.user);
    expect(s.values.items).toBe(s.defaultValues.items);
  });

  it('no-op setValue (Object.is equal) does not mark dirty', () => {
    const store = makeStore();
    store.getState().setValue('a', 0);
    expect(store.getState().dirty['a']).toBeUndefined();
  });

  it('batched setValues notifies listeners exactly once', () => {
    const store = makeStore();
    const listener = vi.fn();
    const unsub = store.subscribe(listener);
    store.getState().setValues({ a: 1, b: 2 });
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
  });

  it('batched setValues preserves structural sharing on untouched paths', () => {
    const store = makeStore();
    const before = store.getState();
    store.getState().setValues({ a: 1, b: 2 });
    const after = store.getState();
    expect(after.values.user).toBe(before.values.user);
  });

  it('reset restores defaults and clears meta', () => {
    const store = makeStore();
    store.getState().setValue('a', 5);
    store.getState().setError('a', { type: 'x' });
    store.getState().setTouched('a');
    store.getState().reset();
    const s = store.getState();
    expect(s.values.a).toBe(0);
    expect(s.errors).toEqual({});
    expect(s.touched).toEqual({});
    expect(s.dirty).toEqual({});
  });

  it('reset(nextDefaults) replaces defaults', () => {
    const store = makeStore();
    store.getState().reset({
      a: 9,
      b: 9,
      user: { address: { city: 'Saigon' } },
      items: [],
    });
    const s = store.getState();
    expect(s.defaultValues.a).toBe(9);
    expect(s.values.a).toBe(9);
  });

  it('nested path roundtrip', () => {
    const store = makeStore();
    store.getState().setValue('user.address.city', 'Saigon');
    expect(store.getState().values.user.address.city).toBe('Saigon');
    expect(store.getState().dirty['user.address.city']).toBe(true);
  });

  it('array-index path roundtrip', () => {
    const store = makeStore();
    store.getState().setValue('items.0.name', 'Y');
    expect(store.getState().values.items[0]!.name).toBe('Y');
  });

  it('beginSubmit returns monotonically increasing tokens', () => {
    const store = makeStore();
    const t1 = store.getState().beginSubmit();
    const t2 = store.getState().beginSubmit();
    expect(t2).toBeGreaterThan(t1);
  });

  it('beginSubmit sets isSubmitting and increments submitCount in one notify', () => {
    const store = makeStore();
    const listener = vi.fn();
    const unsub = store.subscribe(listener);
    store.getState().beginSubmit();
    expect(store.getState().isSubmitting).toBe(true);
    expect(store.getState().submitCount).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
  });

  it('endSubmit clears isSubmitting only if token is current', () => {
    const store = makeStore();
    const tokenA = store.getState().beginSubmit();
    const tokenB = store.getState().beginSubmit();
    store.getState().endSubmit(tokenA);
    expect(store.getState().isSubmitting).toBe(true);
    store.getState().endSubmit(tokenB);
    expect(store.getState().isSubmitting).toBe(false);
  });

  it('isCurrentSubmitToken reports staleness', () => {
    const store = makeStore();
    const tokenA = store.getState().beginSubmit();
    expect(store.getState().isCurrentSubmitToken(tokenA)).toBe(true);
    const tokenB = store.getState().beginSubmit();
    expect(store.getState().isCurrentSubmitToken(tokenA)).toBe(false);
    expect(store.getState().isCurrentSubmitToken(tokenB)).toBe(true);
  });

  it('setErrors replaces the entire errors slice', () => {
    const store = makeStore();
    store.getState().setError('a', { type: 'required' });
    store.getState().setErrors({ b: { type: 'min' } });
    expect(store.getState().errors).toEqual({ b: { type: 'min' } });
  });

  it('setErrors with empty object clears errors', () => {
    const store = makeStore();
    store.getState().setError('a', { type: 'x' });
    store.getState().setErrors({});
    expect(store.getState().errors).toEqual({});
  });

  it('replaceValues invalidates in-flight submit token', () => {
    const store = makeStore();
    const token = store.getState().beginSubmit();
    store.getState().replaceValues({
      a: 9,
      b: 9,
      user: { address: { city: 'X' } },
      items: [],
    });
    expect(store.getState().isCurrentSubmitToken(token)).toBe(false);
  });

  it('reset invalidates in-flight submit token', () => {
    const store = makeStore();
    const token = store.getState().beginSubmit();
    store.getState().reset();
    expect(store.getState().isCurrentSubmitToken(token)).toBe(false);
  });

  it('replaceValues swaps values, keeps defaultValues as baseline, clears errors, preserves touched', () => {
    const store = makeStore();
    store.getState().setValue('a', 5);
    store.getState().setError('a', { type: 'x' });
    store.getState().setTouched('a');
    store.getState().replaceValues({
      a: 10,
      b: 20,
      user: { address: { city: 'X' } },
      items: [],
    });
    const s = store.getState();
    expect(s.values.a).toBe(10);
    expect(s.defaultValues.a).toBe(0);
    expect(s.dirty).toEqual({ a: true, b: true, 'user.address.city': true, 'items.0': true });
    expect(s.errors).toEqual({});
    expect(s.touched['a']).toBe(true);
  });

  it('replaceValues clears meta to defaultMeta when no meta updater', () => {
    const store = createFormStore<Shape, { hint: string }>({
      defaultValues: {
        a: 0,
        b: 0,
        user: { address: { city: 'Hanoi' } },
        items: [],
      },
      defaultMeta: { hint: '' },
    });
    store.getState().setMeta(() => ({ hint: 'stale' }));
    store.getState().replaceValues({
      a: 1,
      b: 2,
      user: { address: { city: 'X' } },
      items: [],
    });
    expect(store.getState().meta).toEqual({ hint: '' });
  });

  it('replaceValues with meta updater seeds new meta atomically', () => {
    const store = createFormStore<Shape, { hint: string; lastSync?: number }>({
      defaultValues: {
        a: 0,
        b: 0,
        user: { address: { city: 'Hanoi' } },
        items: [],
      },
      defaultMeta: { hint: '' },
    });
    store
      .getState()
      .replaceValues(
        { a: 1, b: 2, user: { address: { city: 'X' } }, items: [] },
        { meta: (m) => ({ ...m, lastSync: 1234 }) },
      );
    expect(store.getState().meta).toEqual({ hint: '', lastSync: 1234 });
  });

  it('replaceValues notifies subscribers exactly once', () => {
    const store = makeStore();
    const listener = vi.fn();
    const unsub = store.subscribe(listener);
    store.getState().replaceValues({
      a: 9,
      b: 9,
      user: { address: { city: 'X' } },
      items: [],
    });
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
  });

  it('setMeta updates meta in one notify, does NOT mark dirty', async () => {
    const store = createFormStore<Shape, { count: number }>({
      defaultValues: {
        a: 0,
        b: 0,
        user: { address: { city: 'Hanoi' } },
        items: [],
      },
      defaultMeta: { count: 0 },
    });
    const listener = vi.fn();
    const unsub = store.subscribe(listener);
    store.getState().setMeta((m) => ({ count: m.count + 1 }));
    expect(store.getState().meta.count).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getState().dirty).toEqual({});
    unsub();
  });

  it('setValue with options.meta applies value and meta in one Immer commit', () => {
    const store = createFormStore<Shape, { src: Record<string, string> }>({
      defaultValues: {
        a: 0,
        b: 0,
        user: { address: { city: 'Hanoi' } },
        items: [],
      },
      defaultMeta: { src: {} },
    });
    const listener = vi.fn();
    const unsub = store.subscribe(listener);
    store.getState().setValue('a', 5, {
      meta: (m) => ({ src: { ...m.src, a: 'cascade' } }),
    });
    expect(store.getState().values.a).toBe(5);
    expect(store.getState().meta.src['a']).toBe('cascade');
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
  });

  it('setValues with options.meta batches multi-field + meta in one notify', () => {
    const store = createFormStore<Shape, { src: Record<string, string> }>({
      defaultValues: {
        a: 0,
        b: 0,
        user: { address: { city: 'Hanoi' } },
        items: [],
      },
      defaultMeta: { src: {} },
    });
    const listener = vi.fn();
    const unsub = store.subscribe(listener);
    store
      .getState()
      .setValues(
        { a: 1, b: 2 },
        { meta: (m) => ({ src: { a: 'cascade', b: 'cascade', ...m.src } }) },
      );
    expect(store.getState().values.a).toBe(1);
    expect(store.getState().values.b).toBe(2);
    expect(store.getState().meta.src['a']).toBe('cascade');
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
  });

  it('reset() restores meta to defaultMeta', () => {
    const store = createFormStore<Shape, { hint: string }>({
      defaultValues: {
        a: 0,
        b: 0,
        user: { address: { city: 'Hanoi' } },
        items: [],
      },
      defaultMeta: { hint: 'default' },
    });
    store.getState().setMeta(() => ({ hint: 'edited' }));
    store.getState().reset();
    expect(store.getState().meta).toEqual({ hint: 'default' });
  });

  it('reset(nextDefaults, { defaultMeta }) replaces both defaults', () => {
    const store = createFormStore<Shape, { hint: string }>({
      defaultValues: {
        a: 0,
        b: 0,
        user: { address: { city: 'Hanoi' } },
        items: [],
      },
      defaultMeta: { hint: 'old' },
    });
    store
      .getState()
      .reset(
        { a: 9, b: 9, user: { address: { city: 'X' } }, items: [] },
        { defaultMeta: { hint: 'fresh' } },
      );
    const s = store.getState();
    expect(s.defaultValues.a).toBe(9);
    expect(s.defaultMeta).toEqual({ hint: 'fresh' });
    expect(s.meta).toEqual({ hint: 'fresh' });
  });

  it('keeps class instances (dayjs) by reference with their prototype', () => {
    const day = dayjs('2026-01-15');
    const store = createFormStore({ defaultValues: { day, when: new Date('2026-01-15') } });
    const s = store.getState();
    expect(s.values.day).toBe(day);
    expect(s.values.day.format('YYYY-MM-DD')).toBe('2026-01-15');
    expect(s.values.when).toBeInstanceOf(Date);
  });

  it("does not freeze the caller's defaultValues object", () => {
    const defaults = { a: 1, nested: { b: 2 } };
    createFormStore({ defaultValues: defaults });
    expect(Object.isFrozen(defaults)).toBe(false);
    expect(Object.isFrozen(defaults.nested)).toBe(false);
  });

  it('a dayjs value equal to the default does not count as dirty', () => {
    const store = createFormStore({ defaultValues: { day: dayjs('2026-01-15') } });
    store.getState().setValue('day', dayjs('2026-01-15'));
    expect(store.getState().dirty).toEqual({});
    store.getState().setValue('day', dayjs('2026-01-16'));
    expect(store.getState().dirty).toEqual({ day: true });
  });

  it("resetField restores the default and clears that field's error and touched", () => {
    const store = makeStore();
    store.getState().setValue('a', 5, { shouldTouch: true });
    store.getState().setError('a', { type: 'x' });
    store.getState().setError('b', { type: 'y' });
    store.getState().resetField('a');
    const s = store.getState();
    expect(s.values.a).toBe(0);
    expect(s.dirty).toEqual({});
    expect(s.touched).toEqual({});
    expect(s.errors).toEqual({ b: { type: 'y' } });
  });

  it('resetField with defaultValue moves the baseline', () => {
    const store = makeStore();
    store.getState().resetField('a', { defaultValue: 7 });
    expect(store.getState().values.a).toBe(7);
    expect(store.getState().defaultValues.a).toBe(7);
    expect(store.getState().dirty).toEqual({});
  });

  it('reset with keepDefaultValues loads values but keeps the baseline', () => {
    const store = makeStore();
    store
      .getState()
      .reset(
        { a: 3, b: 0, user: { address: { city: 'Hanoi' } }, items: [{ name: 'x' }] },
        { keepDefaultValues: true },
      );
    expect(store.getState().values.a).toBe(3);
    expect(store.getState().defaultValues.a).toBe(0);
    expect(store.getState().dirty).toEqual({ a: true });
  });

  it('reset with keepDirtyValues takes the new baseline and keeps the edited fields', () => {
    const store = makeStore();
    store.getState().setValue('a', 5);
    store.getState().setValue('user.address.city', 'Hue');
    store
      .getState()
      .reset(
        { a: 1, b: 2, user: { address: { city: 'Danang' } }, items: [{ name: 'y' }] },
        { keepDirtyValues: true },
      );
    const s = store.getState();
    expect(s.defaultValues).toEqual({
      a: 1,
      b: 2,
      user: { address: { city: 'Danang' } },
      items: [{ name: 'y' }],
    });
    expect(s.values).toEqual({
      a: 5,
      b: 2,
      user: { address: { city: 'Hue' } },
      items: [{ name: 'y' }],
    });
    expect(s.dirty).toEqual({ a: true, 'user.address.city': true });
  });

  it('reset with keepDirtyValues drops an edit the new baseline already holds', () => {
    const store = makeStore();
    store.getState().setValue('a', 5);
    store
      .getState()
      .reset(
        { a: 5, b: 0, user: { address: { city: 'Hanoi' } }, items: [{ name: 'x' }] },
        { keepDirtyValues: true },
      );
    expect(store.getState().values.a).toBe(5);
    expect(store.getState().dirty).toEqual({});
  });

  it('reset with keepDirtyValues keeps a row the user removed out of the new baseline', () => {
    const store = makeStore();
    store.getState().setValue('items', []);
    store
      .getState()
      .reset(
        { a: 1, b: 0, user: { address: { city: 'Hanoi' } }, items: [{ name: 'y' }] },
        { keepDirtyValues: true },
      );
    expect(store.getState().values.items).toEqual([]);
    expect(store.getState().values.a).toBe(1);
    store
      .getState()
      .reset(
        { a: 2, b: 0, user: { address: { city: 'Hanoi' } }, items: [{ name: 'z' }] },
        { keepDirtyValues: true },
      );
    expect(store.getState().values.items).toEqual([]);
    expect(store.getState().values.a).toBe(2);
  });

  it('reset with keepDirtyValues keeps a row the user added', () => {
    const store = makeStore();
    store.getState().setValue('items', [{ name: 'x' }, { name: 'z' }]);
    store
      .getState()
      .reset(
        { a: 0, b: 0, user: { address: { city: 'Hanoi' } }, items: [{ name: 'y' }] },
        { keepDirtyValues: true },
      );
    expect(store.getState().values.items).toEqual([{ name: 'x' }, { name: 'z' }]);
  });

  it('clearErrors(path) clears the errors at and below the path only', () => {
    const store = makeStore();
    store.getState().setErrors({
      items: { type: 'min' },
      'items.0.name': { type: 'required' },
      a: { type: 'x' },
    });
    store.getState().clearErrors('items');
    expect(store.getState().errors).toEqual({ a: { type: 'x' } });
  });

  it('endSubmit records the outcome', () => {
    const store = makeStore();
    const token = store.getState().beginSubmit();
    store.getState().endSubmit(token, { successful: true });
    expect(store.getState().isSubmitted).toBe(true);
    expect(store.getState().isSubmitSuccessful).toBe(true);
  });
});

describe("dirtyTracking: 'edits'", () => {
  // b follows a; the loaded b (7) is not what the rule computes, as with a server rounding.
  const doubleA: FormDeriver<Shape> = {
    onEdit: (edits) => {
      const a = edits.find((e) => e.path === 'a');
      return a ? [{ path: 'b', value: (a.value as number) * 2 }] : [];
    },
    onNotify: () => [],
    onLoad: () => [],
  };
  const makeTracked = (dirtyTracking: 'values' | 'edits') =>
    makeStore({
      defaultValues: { a: 1, b: 7, user: { address: { city: 'Hanoi' } }, items: [{ name: 'x' }] },
      deriver: doubleA,
      dirtyTracking,
    });

  it('marks the edit but not the field the deriver wrote', () => {
    const store = makeTracked('edits');
    store.getState().setValue('a', 2);
    expect(store.getState().values.b).toBe(4);
    expect(store.getState().dirty).toEqual({ a: true });
  });

  it('is clean when the edit is typed back, though the derived field kept its new value', () => {
    const store = makeTracked('edits');
    store.getState().setValue('a', 2);
    store.getState().setValue('a', 1);
    expect(store.getState().values.b).toBe(2);
    expect(isFormDirty(store.getState())).toBe(false);
  });

  it('tracking values keeps the form dirty in the same case', () => {
    const store = makeTracked('values');
    store.getState().setValue('a', 2);
    store.getState().setValue('a', 1);
    expect(store.getState().dirty).toEqual({ b: true });
  });

  it('drops the mark of an edited field that a derived write brings back to its default', () => {
    const store = makeTracked('edits');
    store.getState().setValue('b', 3);
    store.getState().setValue('a', 3.5);
    expect(store.getState().values.b).toBe(7);
    expect(store.getState().dirty).toEqual({ a: true });
  });

  it('keeps a write with shouldDirty false out of the dirty set', () => {
    const store = makeTracked('edits');
    store.getState().setValues({ user: { address: { city: 'Hue' } } }, { shouldDirty: false });
    store.getState().setValue('items.0.name', 'y', { shouldDirty: false });
    expect(store.getState().dirty).toEqual({});
  });

  it('lets a write with shouldDirty false clear a mark it brings back to the default', () => {
    const store = makeTracked('edits');
    store.getState().setValue('user.address.city', 'Hue');
    store.getState().setValue('user', { address: { city: 'Hanoi' } }, { shouldDirty: false });
    expect(store.getState().dirty).toEqual({});
  });

  it('replaceValues only settles the marks of earlier edits', () => {
    const store = makeTracked('edits');
    store.getState().setValue('a', 2);
    const server = { ...store.getState().values, b: 100, items: [{ name: 'z' }] };
    store.getState().replaceValues(server);
    expect(store.getState().dirty).toEqual({ a: true });
    store.getState().replaceValues({ ...server, a: 1 });
    expect(store.getState().dirty).toEqual({});
  });

  it('reset with keepDirtyValues re-runs the rules over the edits it carries', () => {
    const store = makeTracked('edits');
    store.getState().setValue('a', 2);
    store
      .getState()
      .reset(
        { a: 1, b: 7, user: { address: { city: 'Hue' } }, items: [{ name: 'x' }] },
        { keepDirtyValues: true },
      );
    const s = store.getState();
    expect(s.values.a).toBe(2);
    expect(s.values.b).toBe(4);
    expect(s.values.user.address.city).toBe('Hue');
    expect(s.defaultValues.b).toBe(7);
    expect(s.dirty).toEqual({ a: true });
  });

  it('reset with keepDirtyValues and no edits takes the new baseline as it is', () => {
    const store = makeTracked('edits');
    store.getState().setValue('b', 4, { shouldDirty: false });
    const next = { a: 1, b: 7, user: { address: { city: 'Hue' } }, items: [{ name: 'x' }] };
    store.getState().reset(next, { keepDirtyValues: true });
    expect(store.getState().values).toEqual(next);
    expect(store.getState().dirty).toEqual({});
  });

  it('reset with keepDirtyValues does not keep a write the user did not make', () => {
    const store = makeTracked('edits');
    store.getState().setValue('a', 2);
    store.getState().setValue('user.address.city', 'Hue', { shouldDirty: false });
    store
      .getState()
      .reset(
        { a: 1, b: 7, user: { address: { city: 'Hanoi' } }, items: [{ name: 'x' }] },
        { keepDirtyValues: true },
      );
    expect(store.getState().values.user.address.city).toBe('Hanoi');
    expect(store.getState().values.b).toBe(4);
    expect(store.getState().dirty).toEqual({ a: true });
  });

  it('reset with keepDirtyValues carries an array the user resized whole', () => {
    const store = makeTracked('edits');
    store.getState().setValue('items', [{ name: 'x' }, { name: 'y' }]);
    store
      .getState()
      .reset(
        { a: 1, b: 7, user: { address: { city: 'Hanoi' } }, items: [{ name: 'z' }] },
        { keepDirtyValues: true },
      );
    expect(store.getState().values.items).toEqual([{ name: 'x' }, { name: 'y' }]);
    expect(store.getState().dirty).toEqual({ items: true });
  });

  it('reset with keepDirtyValues and keepDefaultValues counts every difference from the kept baseline', () => {
    const store = makeTracked('edits');
    store.getState().setValue('a', 2);
    store
      .getState()
      .reset(
        { a: 1, b: 7, user: { address: { city: 'Hue' } }, items: [{ name: 'x' }] },
        { keepDirtyValues: true, keepDefaultValues: true },
      );
    const s = store.getState();
    expect(s.defaultValues.user.address.city).toBe('Hanoi');
    expect(s.values.b).toBe(4);
    expect(s.dirty).toEqual({ a: true, b: true, 'user.address.city': true });
  });

  it('ignores shouldDirty when the store tracks values', () => {
    const store = makeTracked('values');
    store.getState().setValue('a', 5, { shouldDirty: false });
    expect(store.getState().dirty).toEqual({ a: true, b: true });
  });
});
