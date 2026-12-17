# Write several fields at once

Picking a business partner fills the partner id, the name and two address fields. Sorting the lines reorders an array without changing any row.

## With react-hook-form

```tsx
const pickPartner = (partner: Partner) => {
  setValue('partnerId', partner.id);
  setValue('partnerName', partner.name);
  setValue('address.street', partner.street);
  setValue('address.city', partner.city);
};
```

Each `setValue` is a write of its own: subscribers hear four times, and anything derived from these fields is recomputed after each one, three times from half-updated data.

## Recipe

```tsx
import { createTypedFormHooks } from 'zustand-hook-form';

type Partner = { id: string; name: string; street: string; city: string };
type Line = { position: number; product: string };
type Booking = {
  partnerId: string;
  partnerName: string;
  address: { street: string; city: string };
  lines: Line[];
};

const bookingForm = createTypedFormHooks<Booking>();

export function useBookingActions() {
  const api = bookingForm.useFormApi();
  return {
    // One commit: every subscriber hears once, and the rules run once over all four fields.
    pickPartner: (partner: Partner) =>
      api.setValues({
        partnerId: partner.id,
        partnerName: partner.name,
        'address.street': partner.street,
        'address.city': partner.city,
      }),
    // An Immer recipe on one sub-tree: rows keep their objects, so memoized rows skip rendering.
    sortLines: () =>
      api.updateValue('lines', (lines) => {
        lines.sort((a, b) => a.position - b.position);
      }),
  };
}
```

## What you get

- `setValues` commits the four fields as one write: one store update, and rules that read them run
  once, over all four values.
- `updateValue` runs an Immer recipe on one sub-tree. Sorting moves the rows without copying them,
  so each row keeps its object and memoized rows skip rendering.

## Watch out

- `setValues` takes dot paths. An object value replaces the whole sub-tree at its path, so
  `{ address: { city } }` drops the street; write `'address.city'` instead.
- An Immer recipe either changes the draft or returns a new value, not both.

The recipe runs in [`tests/recipes/batch-writes.test.tsx`](https://github.com/thedv91/zustand-hook-form/blob/main/tests/recipes/batch-writes.test.tsx), which checks each point under "What you get".
