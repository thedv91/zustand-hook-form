import { Profiler } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useFormApi as useAnyFormApi } from 'zustand-hook-form';

// recipe:start (docs/recipes/form-ui-state.md shows this block; tests/recipes/docs-match.test.ts keeps them equal)
import { FormProvider, createTypedFormHooks } from 'zustand-hook-form';

type Order = { customer: string; notes: string };
type OrderMeta = { openSection: 'items' | 'payment'; warnings: string[] };

const { useFormApi, useFormMeta } = createTypedFormHooks<Order, OrderMeta>();

export function SectionTabs() {
  const open = useFormMeta((m) => m.openSection);
  const api = useFormApi();
  return (['items', 'payment'] as const).map((section) => (
    <button
      key={section}
      aria-pressed={open === section}
      onClick={() => api.setMeta((m) => ({ ...m, openSection: section }))}
    >
      {section}
    </button>
  ));
}

export function Warnings() {
  const warnings = useFormMeta((m) => m.warnings);
  return warnings.map((warning) => <p key={warning}>{warning}</p>);
}

// A load restores defaultMeta; carry over what should survive it, in the same commit.
export function useLoadOrder() {
  const api = useFormApi();
  return (order: Order, warnings: string[]) =>
    api.replaceValues(order, {
      meta: (defaults) => ({ ...defaults, openSection: api.getMeta().openSection, warnings }),
    });
}

export function OrderForm({ order, children }: { order: Order; children: React.ReactNode }) {
  return (
    <FormProvider<Order, OrderMeta>
      defaultValues={order}
      defaultMeta={{ openSection: 'items', warnings: [] }}
    >
      {children}
    </FormProvider>
  );
}
// recipe:end

describe('recipe: UI state next to the values', () => {
  const order = { customer: 'Acme', notes: '' };

  function Probe({
    onApi,
  }: {
    onApi: (api: ReturnType<typeof useAnyFormApi<typeof order, any>>) => void;
  }) {
    onApi(useAnyFormApi<typeof order, any>());
    return null;
  }

  it('switching a section re-renders the tabs only and leaves the form clean', () => {
    const commits = { warnings: 0 };
    let api!: ReturnType<typeof useAnyFormApi<typeof order, any>>;
    render(
      <OrderForm order={order}>
        <SectionTabs />
        <Profiler id="warnings" onRender={() => commits.warnings++}>
          <Warnings />
        </Profiler>
        <Probe onApi={(a) => (api = a)} />
      </OrderForm>,
    );
    commits.warnings = 0;
    fireEvent.click(screen.getByText('payment'));
    expect(screen.getByText('payment').getAttribute('aria-pressed')).toBe('true');
    expect(commits.warnings).toBe(0);
    expect(api.getState().dirty).toEqual({});
  });

  it('a load keeps the open section and takes the server warnings', () => {
    let load!: ReturnType<typeof useLoadOrder>;
    function Loader() {
      load = useLoadOrder();
      return null;
    }
    render(
      <OrderForm order={order}>
        <SectionTabs />
        <Warnings />
        <Loader />
      </OrderForm>,
    );
    fireEvent.click(screen.getByText('payment'));
    act(() =>
      load({ customer: 'Acme', notes: 'recalculated' }, ['The delivery date is in the past']),
    );
    expect(screen.getByText('payment').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('The delivery date is in the past')).toBeTruthy();
  });
});
