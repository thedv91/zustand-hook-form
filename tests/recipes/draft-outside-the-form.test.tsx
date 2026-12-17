import { act, fireEvent, render, screen } from '@testing-library/react';
import { useFormApi } from 'zustand-hook-form';

// recipe:start (docs/recipes/draft-outside-the-form.md shows this block; tests/recipes/docs-match.test.ts keeps them equal)
import { FormProvider, bindFormHooks, createFormStore } from 'zustand-hook-form';

type Route = { name: string; ports: string[] };

// The draft lives as long as this module, not as long as the form component.
export const routeStore = createFormStore<Route>({ defaultValues: { name: '', ports: [] } });
export const routeHooks = bindFormHooks(routeStore);

// A panel anywhere in the app, with no provider above it.
export function PortCount() {
  const ports = routeHooks.useFieldValue('ports');
  return <p>Ports: {ports.length}</p>;
}

// The form publishes the same store to the hooks below it.
export function RouteForm({ children }: { children: React.ReactNode }) {
  return <FormProvider store={routeStore}>{children}</FormProvider>;
}

// Outside React: redraw a map layer when the ports change, and only then.
export function followPorts(draw: (ports: readonly string[]) => void): () => void {
  return routeStore.subscribe((state, prev) => {
    if (state.values.ports !== prev.values.ports) draw(state.values.ports);
  });
}
// recipe:end

describe('recipe: a draft outside the form', () => {
  afterEach(() => act(() => routeStore.getState().reset()));

  function AddPort() {
    const api = useFormApi<{ name: string; ports: string[] }>();
    return (
      <button onClick={() => api.updateValue('ports', (ports) => void ports.push('Hamburg'))}>
        add
      </button>
    );
  }

  it('a panel outside the provider follows the form', () => {
    render(
      <>
        <PortCount />
        <RouteForm>
          <AddPort />
        </RouteForm>
      </>,
    );
    expect(screen.getByText('Ports: 0')).toBeTruthy();
    fireEvent.click(screen.getByText('add'));
    expect(screen.getByText('Ports: 1')).toBeTruthy();
  });

  it('a subscriber outside React hears port changes only', () => {
    const draw = vi.fn();
    const stop = followPorts(draw);
    routeStore.getState().setValue('name', 'North loop');
    expect(draw).not.toHaveBeenCalled();
    routeStore.getState().setValue('ports', ['Rotterdam']);
    expect(draw).toHaveBeenCalledWith(['Rotterdam']);
    stop();
  });
});
