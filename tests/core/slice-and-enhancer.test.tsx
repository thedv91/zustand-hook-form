import { act, render } from '@testing-library/react';
import { createStore, type StateCreator } from 'zustand/vanilla';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  bindFormHooks,
  createFormSlice,
  createFormStore,
  formSliceApi,
  FormProvider,
  useFieldValue,
  type FormStore,
} from '../../src';

type Draft = { name: string; qty: number };

describe('createFormStore enhancer', () => {
  it('wraps the state creator in middleware that sees every form write', () => {
    const labels: number[] = [];
    const counting =
      <S,>(creator: StateCreator<S, [], []>): StateCreator<S, [], []> =>
      (set, get, api) =>
        creator(
          (partial, replace) => {
            labels.push(labels.length);
            set(partial as never, replace as never);
          },
          get,
          api,
        );
    const store = createFormStore<Draft>({ defaultValues: { name: '', qty: 0 } }, counting);
    store.getState().setValue('qty', 1);
    store.getState().setValue('name', 'x');
    expect(labels).toEqual([0, 1]);
    expect(store.getState().dirty).toEqual({ qty: true, name: true });
  });

  it('persist restores values, baseline and dirty together through partialize', () => {
    const memory = new Map<string, string>();
    const storage = createJSONStorage(() => ({
      getItem: (k: string) => memory.get(k) ?? null,
      setItem: (k: string, v: string) => void memory.set(k, v),
      removeItem: (k: string) => void memory.delete(k),
    }));
    const make = () =>
      createFormStore<Draft>({ defaultValues: { name: '', qty: 0 } }, (creator) =>
        persist(creator, {
          name: 'draft',
          storage,
          partialize: (s) => ({ values: s.values, defaultValues: s.defaultValues, dirty: s.dirty }),
        }),
      );
    make().getState().setValue('qty', 3);

    const restored = make().getState();
    expect(restored.values).toEqual({ name: '', qty: 3 });
    expect(restored.dirty).toEqual({ qty: true });
    restored.setValue('qty', 0);
    expect(make().getState().dirty).toEqual({});
  });
});

type Feature = {
  selectedStep: number;
  selectStep: (step: number) => void;
  draft: FormStore<Draft>;
};

const makeFeatureStore = () =>
  createStore<Feature>()((set, get) => ({
    selectedStep: 0,
    selectStep: (step) => set({ selectedStep: step }),
    ...createFormSlice<Draft, Record<string, unknown>, 'draft'>('draft', {
      defaultValues: { name: 'a', qty: 1 },
    })(set, get),
  }));

describe('createFormSlice', () => {
  it('keeps the form under its key and writes through the slice actions', () => {
    const feature = makeFeatureStore();
    feature.getState().draft.setValue('qty', 4);
    expect(feature.getState().draft.values.qty).toBe(4);
    expect(feature.getState().draft.dirty).toEqual({ qty: true });
    expect(feature.getState().selectedStep).toBe(0);
  });

  it('formSliceApi notifies form readers only when the slice changes', () => {
    const feature = makeFeatureStore();
    const api = formSliceApi<Draft, Record<string, unknown>, 'draft'>(feature, 'draft');
    const listener = vi.fn();
    api.subscribe(listener);
    feature.getState().selectStep(2);
    expect(listener).not.toHaveBeenCalled();
    api.getState().setValue('name', 'b');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('the slice view drives the React hooks through <FormProvider store>', () => {
    const feature = makeFeatureStore();
    const api = formSliceApi<Draft, Record<string, unknown>, 'draft'>(feature, 'draft');
    let renders = 0;
    function Qty() {
      renders++;
      return <span data-testid="qty">{useFieldValue<Draft, 'qty'>('qty')}</span>;
    }
    const { getByTestId } = render(
      <FormProvider store={api}>
        <Qty />
      </FormProvider>,
    );
    const before = renders;
    act(() => feature.getState().selectStep(3));
    expect(renders).toBe(before);
    act(() => api.getState().setValue('qty', 9));
    expect(getByTestId('qty').textContent).toBe('9');
  });
});

describe('bindFormHooks', () => {
  it('reads a module-level store without a provider', () => {
    const store = createFormStore<Draft>({ defaultValues: { name: 'n', qty: 1 } });
    const hooks = bindFormHooks(store);
    function Name() {
      return <span data-testid="name">{hooks.useFieldValue('name')}</span>;
    }
    const { getByTestId } = render(<Name />);
    act(() => store.getState().setValue('name', 'changed'));
    expect(getByTestId('name').textContent).toBe('changed');
  });
});
