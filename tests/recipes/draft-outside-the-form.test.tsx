import { act, fireEvent, render, screen } from '@testing-library/react';
import { useFormApi } from 'zustand-hook-form';

// recipe:start (docs/recipes/draft-outside-the-form.md shows this block; tests/recipes/docs-match.test.ts keeps them equal)
import { FormProvider, bindFormHooks, createFormStore } from 'zustand-hook-form';

type Route = { name: string; stops: string[] };

// The draft lives as long as this module, not as long as the form component.
export const routeStore = createFormStore<Route>({ defaultValues: { name: '', stops: [] } });
export const { useFieldValue: useRouteFieldValue } = bindFormHooks(routeStore);

// A panel anywhere in the app, with no provider above it.
export function StopCount() {
  const stops = useRouteFieldValue('stops');
  return <p>Stops: {stops.length}</p>;
}

// The form publishes the same store to the hooks below it.
export function RouteForm({ children }: { children: React.ReactNode }) {
  return <FormProvider store={routeStore}>{children}</FormProvider>;
}

// Outside React: redraw a map layer when the stops change, and only then.
export function followStops(draw: (stops: readonly string[]) => void): () => void {
  return routeStore.subscribe((state, prev) => {
    if (state.values.stops !== prev.values.stops) draw(state.values.stops);
  });
}
// recipe:end

describe('recipe: a draft outside the form', () => {
  afterEach(() => act(() => routeStore.getState().reset()));

  function AddStop() {
    const api = useFormApi<{ name: string; stops: string[] }>();
    return (
      <button onClick={() => api.updateValue('stops', (stops) => void stops.push('City Hall'))}>
        add
      </button>
    );
  }

  it('a panel outside the provider follows the form', () => {
    render(
      <>
        <StopCount />
        <RouteForm>
          <AddStop />
        </RouteForm>
      </>,
    );
    expect(screen.getByText('Stops: 0')).toBeTruthy();
    fireEvent.click(screen.getByText('add'));
    expect(screen.getByText('Stops: 1')).toBeTruthy();
  });

  it('a subscriber outside React hears stop changes only', () => {
    const draw = vi.fn();
    const stop = followStops(draw);
    routeStore.getState().setValue('name', 'North loop');
    expect(draw).not.toHaveBeenCalled();
    routeStore.getState().setValue('stops', ['Central Station']);
    expect(draw).toHaveBeenCalledWith(['Central Station']);
    stop();
  });
});
