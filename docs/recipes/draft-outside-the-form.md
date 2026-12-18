# Share a draft with components outside the form

A route editor sits in one part of the page, and a map panel in another shows the stops being edited. The panel is not inside the form, and a map layer outside React has to redraw when the stops change.

## With react-hook-form

```tsx
// The form context reaches only its children, so the panel gets a copy kept in sync by hand.
useEffect(() => {
  mapStore.setStops(getValues('stops')); // watch(callback) fires on changes only
  const subscription = watch((values) => mapStore.setStops(values.stops ?? []));
  return () => subscription.unsubscribe();
}, [watch, getValues]);
```

The panel reads a second store that has to be seeded and kept in step with the form, and every new reader means another copy or lifting the whole form above both parts of the page.

## Recipe

```tsx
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
```

## What you get

- `StopCount` has no provider above it and still re-renders when the form changes the stops.
- `followStops` runs outside React and fires for stop changes only: values share every untouched
  sub-tree, so a reference check tells whether the stops changed.
- The form and the panel read one store, so there is no copy to keep in sync.

## Watch out

- A module-level store outlives the screen. Reset it when the user leaves the screen or opens
  another record, or the next visit starts with the last draft.
- Call `bindFormHooks` once, next to the store; called inside a component it builds new hook
  functions on every render.
- When rendering on the server, a module-level store is shared by every request. Create the store
  per request there (in a component, with `useState(() => createFormStore(...))`) and pass it to
  `<FormProvider store>`.

The recipe runs in [`tests/recipes/draft-outside-the-form.test.tsx`](https://github.com/thedv91/zustand-hook-form/blob/main/tests/recipes/draft-outside-the-form.test.tsx), which checks each point under "What you get".
