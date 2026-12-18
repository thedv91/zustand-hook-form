import { Profiler } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

// recipe:start (docs/recipes/re-render-only-what-changes.md shows this block; tests/recipes/docs-match.test.ts keeps them equal)
import { memo } from 'react';
import { FormProvider, createTypedFormHooks } from 'zustand-hook-form';

type Line = { product: string; qty: number };
type Order = { customer: string; lines: Line[] };

const { useController, useFieldArray, useFormSelector } = createTypedFormHooks<Order>();

export function CustomerInput() {
  const { value, onChange } = useController('customer');
  return <input aria-label="customer" value={value} onChange={(e) => onChange(e.target.value)} />;
}

// Selects one number: editing a quantity changes the lines, not their count, so this skips.
export function LineCount() {
  const count = useFormSelector((s) => s.values.lines.length);
  return <p>{count} lines</p>;
}

// Each row reads its own paths; memo keeps the other rows still while one is edited.
const LineRow = memo(function LineRow({ index }: { index: number }) {
  const { value, onChange } = useController(`lines.${index}.qty`);
  return (
    <input
      aria-label={`qty ${index}`}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
});

export function Lines() {
  const { fields } = useFieldArray('lines');
  return fields.map((field, index) => <LineRow key={field.id} index={index} />);
}

export function OrderForm({ order }: { order: Order }) {
  return (
    <FormProvider<Order> defaultValues={order}>
      <CustomerInput />
      <LineCount />
      <Lines />
    </FormProvider>
  );
}
// recipe:end

// Records the path of every useController call the recipe makes, so a test can see which rows ran.
const controllerReads = vi.hoisted(() => [] as string[]);
vi.mock('zustand-hook-form', async (importOriginal) => {
  const actual = await importOriginal<typeof import('zustand-hook-form')>();
  return {
    ...actual,
    createTypedFormHooks: () => {
      const hooks = actual.createTypedFormHooks<Record<string, unknown>>();
      const useController = (path: string) => {
        controllerReads.push(path);
        return hooks.useController(path);
      };
      return { ...hooks, useController };
    },
  };
});

describe('recipe: re-render only what changes', () => {
  const order = {
    customer: '',
    lines: [
      { product: 'steel', qty: 1 },
      { product: 'pipes', qty: 2 },
    ],
  };

  function renderCounted() {
    const commits: Record<string, number> = { customer: 0, count: 0, lines: 0 };
    const count = (id: string) => commits[id]++;
    render(
      <FormProvider<typeof order> defaultValues={order}>
        <Profiler id="customer" onRender={count}>
          <CustomerInput />
        </Profiler>
        <Profiler id="count" onRender={count}>
          <LineCount />
        </Profiler>
        <Profiler id="lines" onRender={count}>
          <Lines />
        </Profiler>
      </FormProvider>,
    );
    for (const id of Object.keys(commits)) commits[id] = 0;
    return commits;
  }

  it('typing the customer re-renders the customer input only', () => {
    const commits = renderCounted();
    fireEvent.change(screen.getByLabelText('customer'), { target: { value: 'ACME' } });
    expect(commits).toEqual({ customer: 1, count: 0, lines: 0 });
  });

  it('editing a quantity leaves the customer and the line count alone', () => {
    const commits = renderCounted();
    fireEvent.change(screen.getByLabelText('qty 1'), { target: { value: '5' } });
    expect(commits.customer).toBe(0);
    expect(commits.count).toBe(0);
    expect(commits.lines).toBeGreaterThan(0);
    expect(screen.getByText('2 lines')).toBeTruthy();
  });

  it('editing a quantity leaves the other rows alone', () => {
    renderCounted();
    controllerReads.length = 0;
    fireEvent.change(screen.getByLabelText('qty 1'), { target: { value: '5' } });
    expect(controllerReads).toContain('lines.1.qty');
    expect(controllerReads).not.toContain('lines.0.qty');
  });

  it('renders the whole form from the order', () => {
    render(<OrderForm order={order} />);
    expect((screen.getByLabelText('qty 0') as HTMLInputElement).value).toBe('1');
  });
});
