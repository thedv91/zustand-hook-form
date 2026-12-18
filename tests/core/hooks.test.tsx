/**
 * Scenario coverage map:
 * - single-field render isolation → form-hooks "Re-render isolation on single field change"
 * - multi-field shallow equality → form-hooks "Shallow equality prevents redundant render"
 * - batch → form-state-store "setValues updates multiple fields in one commit"
 * - metadata subscription independence → form-hooks "Subscribe isSubmitting only"
 * - controller full cycle → form-hooks "Controller wires up controlled input"
 * - useFormApi stable reference → form-hooks "Imperative hook returns stable reference"
 * - useFormSubmit happy + invalid + concurrency → form-hooks "useFormSubmit hook"
 */
import { act, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import {
  FormProvider,
  createFormStore,
  type FormStore,
  useController,
  useFieldValue,
  useFieldValues,
  useFormApi,
  useFormMetadata,
  useFormMeta,
  useFormSelector,
  useFormSubmit,
  bindFormHooks,
} from '../../src';

interface Shape {
  a: number;
  b: number;
  c: number;
  user: { address: { city: string } };
}

const defaults: Shape = {
  a: 0,
  b: 0,
  c: 0,
  user: { address: { city: 'Hanoi' } },
};

function wrap(): {
  wrapper: ({ children }: { children: React.ReactNode }) => React.ReactElement;
} {
  return {
    wrapper: ({ children }) => (
      <FormProvider<Shape> defaultValues={defaults}>{children}</FormProvider>
    ),
  };
}

describe('useFormSubmit as a form onSubmit handler', () => {
  it('stops the native submit', async () => {
    const onValid = vi.fn();
    function Form() {
      const submit = useFormSubmit<Shape>({ onValid });
      return (
        <form data-testid="form" onSubmit={submit}>
          <button type="submit" />
        </form>
      );
    }
    const { getByTestId } = render(
      <FormProvider<Shape> defaultValues={defaults}>
        <Form />
      </FormProvider>,
    );
    const event = new Event('submit', { bubbles: true, cancelable: true });
    await act(async () => {
      getByTestId('form').dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(onValid).toHaveBeenCalledTimes(1);
  });
});

describe('single-field subscription', () => {
  it("component subscribed to 'a' does not re-render when 'b' changes", () => {
    const renders = { a: 0, b: 0 };
    function A() {
      renders.a++;
      useFieldValue<Shape, 'a'>('a');
      return null;
    }
    function B() {
      renders.b++;
      useFieldValue<Shape, 'b'>('b');
      return null;
    }
    function ApiProbe({ onApi }: { onApi: (api: ReturnType<typeof useFormApi<Shape>>) => void }) {
      onApi(useFormApi<Shape>());
      return null;
    }
    let api: ReturnType<typeof useFormApi<Shape>> | null = null;
    render(
      <FormProvider<Shape> defaultValues={defaults}>
        <A />
        <B />
        <ApiProbe onApi={(a) => (api = a)} />
      </FormProvider>,
    );
    const beforeA = renders.a;
    const beforeB = renders.b;
    act(() => {
      api!.setValue('b', 1);
    });
    expect(renders.a).toBe(beforeA);
    expect(renders.b).toBe(beforeB + 1);
  });

  it('batch setValues re-renders each subscriber exactly once', () => {
    const renders = { a: 0, b: 0, c: 0 };
    function Sub({
      name,
      count,
    }: {
      name: 'a' | 'b' | 'c';
      count: { a: number; b: number; c: number };
    }) {
      count[name]++;
      useFieldValue<Shape, typeof name>(name);
      return null;
    }
    function ApiProbe({ onApi }: { onApi: (api: ReturnType<typeof useFormApi<Shape>>) => void }) {
      onApi(useFormApi<Shape>());
      return null;
    }
    let api: ReturnType<typeof useFormApi<Shape>> | null = null;
    render(
      <FormProvider<Shape> defaultValues={defaults}>
        <Sub name="a" count={renders} />
        <Sub name="b" count={renders} />
        <Sub name="c" count={renders} />
        <ApiProbe onApi={(a) => (api = a)} />
      </FormProvider>,
    );
    const before = { ...renders };
    act(() => {
      api!.setValues({ a: 1, b: 2, c: 3 });
    });
    expect(renders.a).toBe(before.a + 1);
    expect(renders.b).toBe(before.b + 1);
    expect(renders.c).toBe(before.c + 1);
  });

  it('nested-path subscription updates', () => {
    function Probe({ onCity }: { onCity: (v: string) => void }) {
      const v = useFieldValue<Shape, 'user.address.city'>('user.address.city');
      onCity(v);
      return null;
    }
    const cities: string[] = [];
    function ApiProbe({ onApi }: { onApi: (api: ReturnType<typeof useFormApi<Shape>>) => void }) {
      onApi(useFormApi<Shape>());
      return null;
    }
    let api: ReturnType<typeof useFormApi<Shape>> | null = null;
    render(
      <FormProvider<Shape> defaultValues={defaults}>
        <Probe onCity={(v) => cities.push(v)} />
        <ApiProbe onApi={(a) => (api = a)} />
      </FormProvider>,
    );
    act(() => {
      api!.setValue('user.address.city', 'Saigon');
    });
    expect(cities.at(-1)).toBe('Saigon');
  });
});

describe('multi-field subscription with shallow equality', () => {
  it('stable paths: does not re-render when unrelated field changes', () => {
    const pathsRef = ['a', 'b'] as const;
    let renderCount = 0;
    function Sub() {
      renderCount++;
      useFieldValues<Shape, typeof pathsRef>(pathsRef);
      return null;
    }
    function ApiProbe({ onApi }: { onApi: (api: ReturnType<typeof useFormApi<Shape>>) => void }) {
      onApi(useFormApi<Shape>());
      return null;
    }
    let api: ReturnType<typeof useFormApi<Shape>> | null = null;
    render(
      <FormProvider<Shape> defaultValues={defaults}>
        <Sub />
        <ApiProbe onApi={(a) => (api = a)} />
      </FormProvider>,
    );
    const before = renderCount;
    act(() => {
      api!.setValue('c', 7);
    });
    expect(renderCount).toBe(before);
  });
});

describe('metadata subscription', () => {
  it('isSubmitting subscriber does not re-render on value changes', () => {
    let renderCount = 0;
    function Sub() {
      renderCount++;
      useFormMetadata<Shape, boolean>((m) => m.isSubmitting);
      return null;
    }
    function ApiProbe({ onApi }: { onApi: (api: ReturnType<typeof useFormApi<Shape>>) => void }) {
      onApi(useFormApi<Shape>());
      return null;
    }
    let api: ReturnType<typeof useFormApi<Shape>> | null = null;
    render(
      <FormProvider<Shape> defaultValues={defaults}>
        <Sub />
        <ApiProbe onApi={(a) => (api = a)} />
      </FormProvider>,
    );
    const before = renderCount;
    act(() => {
      api!.setValue('a', 1);
    });
    expect(renderCount).toBe(before);
  });
});

describe('controller', () => {
  it('wires value, onChange, onBlur', () => {
    function NameInput() {
      const c = useController<Shape, 'user.address.city'>('user.address.city');
      return (
        <input
          data-testid="city"
          value={c.value}
          onChange={(e) => c.onChange(e.target.value)}
          onBlur={c.onBlur}
        />
      );
    }
    const { getByTestId } = render(
      <FormProvider<Shape> defaultValues={defaults}>
        <NameInput />
      </FormProvider>,
      wrap(),
    );
    const input = getByTestId('city') as HTMLInputElement;
    expect(input.value).toBe('Hanoi');
    fireEvent.change(input, { target: { value: 'Saigon' } });
    expect(input.value).toBe('Saigon');
    fireEvent.blur(input);
  });
});

describe('useFormApi', () => {
  it('returns a stable reference across store updates', () => {
    let renderCount = 0;
    const seen: unknown[] = [];
    function Probe() {
      renderCount++;
      const api = useFormApi<Shape>();
      const first = useRef<typeof api | null>(null);
      if (first.current === null) first.current = api;
      seen.push(api === first.current);
      return null;
    }
    function Sub() {
      useFieldValue<Shape, 'a'>('a');
      return null;
    }
    function ApiProbe({ onApi }: { onApi: (api: ReturnType<typeof useFormApi<Shape>>) => void }) {
      onApi(useFormApi<Shape>());
      return null;
    }
    let api: ReturnType<typeof useFormApi<Shape>> | null = null;
    render(
      <FormProvider<Shape> defaultValues={defaults}>
        <Probe />
        <Sub />
        <ApiProbe onApi={(a) => (api = a)} />
      </FormProvider>,
    );
    const before = renderCount;
    act(() => {
      api!.setValue('a', 10);
    });
    expect(renderCount).toBe(before);
    expect(seen.every(Boolean)).toBe(true);
  });

  it('getValues reads current state without subscribing', () => {
    function Probe({ onApi }: { onApi: (api: ReturnType<typeof useFormApi<Shape>>) => void }) {
      const api = useFormApi<Shape>();
      onApi(api);
      return null;
    }
    let api: ReturnType<typeof useFormApi<Shape>> | null = null;
    render(
      <FormProvider<Shape> defaultValues={defaults}>
        <Probe onApi={(a) => (api = a)} />
      </FormProvider>,
    );
    act(() => {
      api!.setValue('a', 5);
    });
    expect(api!.getValues().a).toBe(5);
  });
});

describe('useFormSubmit', () => {
  it('calls onValid with current values when no resolver', async () => {
    const onValid = vi.fn();
    function SubmitButton() {
      const submit = useFormSubmit<Shape>({ onValid });
      return (
        <button data-testid="submit" onClick={() => void submit()}>
          submit
        </button>
      );
    }
    function ApiProbe({ onApi }: { onApi: (api: ReturnType<typeof useFormApi<Shape>>) => void }) {
      onApi(useFormApi<Shape>());
      return null;
    }
    let api: ReturnType<typeof useFormApi<Shape>> | null = null;
    const { getByTestId } = render(
      <FormProvider<Shape> defaultValues={defaults}>
        <SubmitButton />
        <ApiProbe onApi={(a) => (api = a)} />
      </FormProvider>,
    );
    act(() => {
      api!.setValue('a', 7);
    });
    await act(async () => {
      fireEvent.click(getByTestId('submit'));
      await Promise.resolve();
    });
    expect(onValid).toHaveBeenCalledTimes(1);
    expect(onValid.mock.calls[0]![0].a).toBe(7);
    expect(api!.getState().submitCount).toBe(1);
    expect(api!.getState().isSubmitting).toBe(false);
  });

  it('calls onInvalid when resolver reports errors; populates errors slice', async () => {
    const onValid = vi.fn();
    const onInvalid = vi.fn();
    const resolver = vi.fn(async (v: Shape) => ({
      errors: v.a < 0 ? { a: { type: 'neg' } } : {},
    }));
    function SubmitButton() {
      const submit = useFormSubmit<Shape>({ resolver, onValid, onInvalid });
      return (
        <button data-testid="submit" onClick={() => void submit()}>
          submit
        </button>
      );
    }
    function ApiProbe({ onApi }: { onApi: (api: ReturnType<typeof useFormApi<Shape>>) => void }) {
      onApi(useFormApi<Shape>());
      return null;
    }
    let api: ReturnType<typeof useFormApi<Shape>> | null = null;
    const { getByTestId } = render(
      <FormProvider<Shape> defaultValues={defaults}>
        <SubmitButton />
        <ApiProbe onApi={(a) => (api = a)} />
      </FormProvider>,
    );
    act(() => {
      api!.setValue('a', -1);
    });
    await act(async () => {
      fireEvent.click(getByTestId('submit'));
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(onInvalid).toHaveBeenCalledTimes(1);
    expect(onValid).not.toHaveBeenCalled();
    expect(api!.getState().errors['a']).toEqual({ type: 'neg' });
  });

  it('concurrent submits — newer wins (race-safe via tokens)', async () => {
    const onValid = vi.fn();
    const onInvalid = vi.fn();
    let callIdx = 0;
    const resolver = async () => {
      const idx = callIdx++;
      await new Promise((r) => setTimeout(r, idx === 0 ? 30 : 5));
      return { errors: idx === 0 ? { a: { type: 'stale' } } : {} };
    };
    function SubmitButton() {
      const submit = useFormSubmit<Shape>({ resolver, onValid, onInvalid });
      return (
        <button data-testid="submit" onClick={() => void submit()}>
          submit
        </button>
      );
    }
    const { getByTestId } = render(
      <FormProvider<Shape> defaultValues={defaults}>
        <SubmitButton />
      </FormProvider>,
    );
    await act(async () => {
      fireEvent.click(getByTestId('submit'));
      fireEvent.click(getByTestId('submit'));
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(onValid).toHaveBeenCalledTimes(1);
    expect(onInvalid).not.toHaveBeenCalled();
  });
});

describe('useFormSelector', () => {
  it('compares a selected object field by field', () => {
    const store = createFormStore<Shape>({ defaultValues: defaults });
    let renders = 0;
    function Sum() {
      renders++;
      const { a } = useFormSelector((s: FormStore<Shape>) => ({ a: s.values.a }));
      return <p>{a}</p>;
    }
    render(
      <FormProvider store={store}>
        <Sum />
      </FormProvider>,
    );
    renders = 0;
    act(() => store.getState().setValue('b', 3));
    expect(renders).toBe(0);
    act(() => store.getState().setValue('a', 5));
    expect(renders).toBe(1);
  });

  it('re-renders when a selected Date or a Date in meta is replaced', () => {
    type Dated = { dueDate: Date };
    const store = createFormStore<Dated, { syncedAt: Date }>({
      defaultValues: { dueDate: new Date('2020-01-01') },
      defaultMeta: { syncedAt: new Date('2020-01-01') },
    });
    function DueDate() {
      const dueDate = useFormSelector((s: FormStore<Dated>) => s.values.dueDate);
      const syncedAt = useFormMeta((m: { syncedAt: Date }) => m.syncedAt);
      return <p>{`${dueDate.getUTCFullYear()} ${syncedAt.getUTCFullYear()}`}</p>;
    }
    const view = render(
      <FormProvider store={store}>
        <DueDate />
      </FormProvider>,
    );
    act(() => store.getState().setValue('dueDate', new Date('2030-01-01')));
    act(() => store.getState().setMeta(() => ({ syncedAt: new Date('2031-01-01') })));
    expect(view.container.textContent).toBe('2030 2031');
  });

  it('applies the same default to bound hooks and lets an equality function override it', () => {
    const store = createFormStore<Shape>({ defaultValues: defaults });
    const hooks = bindFormHooks(store);
    const renders = { bound: 0, byReference: 0 };
    function Bound() {
      renders.bound++;
      return <p>{hooks.useFormSelector((s) => ({ a: s.values.a })).a}</p>;
    }
    function ByReference() {
      renders.byReference++;
      const values = hooks.useFormSelector((s) => s.values, Object.is);
      return <p>{values.a}</p>;
    }
    render(
      <>
        <Bound />
        <ByReference />
      </>,
    );
    renders.bound = renders.byReference = 0;
    act(() => store.getState().setValue('b', 3));
    expect(renders).toEqual({ bound: 0, byReference: 1 });
  });
});
