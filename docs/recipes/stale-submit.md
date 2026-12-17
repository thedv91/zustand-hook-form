# Keep a slow submit from landing on newer data

Save checks the booking code on the server, then saves. While either request runs, the user may open another booking or keep typing. Neither answer should land on what the form holds by then.

## With react-hook-form

```tsx
const onSubmit = handleSubmit(async (values) => {
  const saved = await save(values);
  reset(saved);
});
```

react-hook-form's `handleSubmit` does not know that another record was loaded: errors from a slow resolver are written to whatever the form holds when it answers, and the `reset` after the save replaces the booking the user opened meanwhile.

## Recipe

```tsx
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
```

## What you get

- A `reset`, a `replaceValues` or a newer submit while the resolver runs makes this submit stale:
  the code check's errors are not written and `onValid` does not run.
- The save sends the values the code check passed. An edit typed during the check or the save
  stays in the form, and the next save sends it.
- A save nobody overtook becomes the new baseline: the form is clean, holding what the server
  returned.

## Watch out

- Once `onValid` has started, nothing cancels it; the check before `reset` is what keeps its
  answer from landing on newer data.
- `reset` inside `onValid` makes this submit stale as well, so `isSubmitSuccessful` stays false and
  `submitCount` starts again from 0. Show "saved" from the save's own result.
- After an edit during the save, the baseline stays the old one and the form stays dirty, which
  is right: the newest edit is not saved yet.
- An edit during the save also skips the fields the server assigned, such as the id of a new
  record. Write those with `api.setValue` before the `return`, or the next save creates the
  record again.

The recipe runs in [`tests/recipes/stale-submit.test.tsx`](https://github.com/thedv91/zustand-hook-form/blob/main/tests/recipes/stale-submit.test.tsx), which checks each point under "What you get".
