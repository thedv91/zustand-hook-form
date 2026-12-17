import { act, renderHook } from '@testing-library/react';
import { FormProvider, createFormStore } from 'zustand-hook-form';

// recipe:start (docs/recipes/stale-submit.md shows this block; tests/recipes/docs-match.test.ts keeps them equal)
import { createTypedFormHooks } from 'zustand-hook-form';

type Booking = { code: string; quantity: number };

export type BookingServer = {
  /** A message when the code is taken, else null. */
  checkCode: (code: string) => Promise<string | null>;
  save: (booking: Booking) => Promise<Booking>;
};

const bookingForm = createTypedFormHooks<Booking>();

export function useSaveBooking(server: BookingServer) {
  const api = bookingForm.useFormApi();
  return bookingForm.useFormSubmit({
    // A reset or a reload while this runs makes the submit stale: its errors are not written
    // and onValid does not run.
    resolver: async (values) => {
      const message = await server.checkCode(values.code);
      // Returning the values hands onValid what was checked, not what the form holds by then.
      return { values, errors: message ? { code: { type: 'server', message } } : {} };
    },
    // onValid is not cancelled once it runs, so it checks for itself before it writes.
    onValid: async (checked) => {
      const saved = await server.save(checked);
      if (api.getValues() !== checked) return; // edited or reloaded meanwhile: keep what is there
      api.reset(saved);
    },
  });
}
// recipe:end

describe('recipe: a slow submit after a reload', () => {
  type Booking = { code: string; quantity: number };
  const loaded: Booking = { code: 'B-1', quantity: 10 };

  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
  }

  function setup(server: BookingServer) {
    const store = createFormStore<Booking>({ defaultValues: loaded });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <FormProvider store={store}>{children}</FormProvider>
    );
    const { result } = renderHook(() => useSaveBooking(server), { wrapper });
    return { store, submit: result.current };
  }

  it('drops the check of a booking the user has left', async () => {
    const check = deferred<string | null>();
    const save = vi.fn();
    const { store, submit } = setup({ checkCode: () => check.promise, save });
    let running!: Promise<void>;
    act(() => void (running = submit()));
    act(() => store.getState().reset({ code: 'B-2', quantity: 3 }));
    await act(async () => {
      check.resolve('Code B-1 is taken');
      await running;
    });
    expect(store.getState().errors).toEqual({});
    expect(save).not.toHaveBeenCalled();
    expect(store.getState().values).toEqual({ code: 'B-2', quantity: 3 });
  });

  it('saves the values the check passed, not an edit typed during the check', async () => {
    const check = deferred<string | null>();
    const save = vi.fn(async (booking: Booking) => booking);
    const { store, submit } = setup({ checkCode: () => check.promise, save });
    let running!: Promise<void>;
    act(() => void (running = submit()));
    act(() => store.getState().setValue('quantity', 20));
    await act(async () => {
      check.resolve(null);
      await running;
    });
    expect(save).toHaveBeenCalledWith(loaded);
    expect(store.getState().values.quantity).toBe(20);
    expect(store.getState().defaultValues).toEqual(loaded);
  });

  it('keeps an edit typed while the save ran', async () => {
    const saving = deferred<Booking>();
    const { store, submit } = setup({ checkCode: async () => null, save: () => saving.promise });
    act(() => store.getState().setValue('quantity', 12));
    let running!: Promise<void>;
    act(() => void (running = submit()));
    await act(async () => {
      await Promise.resolve();
    });
    act(() => store.getState().setValue('quantity', 15));
    await act(async () => {
      saving.resolve({ code: 'B-1', quantity: 12 });
      await running;
    });
    expect(store.getState().values.quantity).toBe(15);
    expect(store.getState().defaultValues).toEqual(loaded);
  });

  it('takes the saved booking as the new baseline', async () => {
    const { store, submit } = setup({
      checkCode: async () => null,
      save: async (booking) => ({ ...booking, code: 'B-1/2026' }),
    });
    act(() => store.getState().setValue('quantity', 12));
    await act(() => submit());
    expect(store.getState().values).toEqual({ code: 'B-1/2026', quantity: 12 });
    expect(store.getState().dirty).toEqual({});
  });
});
