# Edit a generated type that nests itself

A generated API type for a voyage holds port calls, and each call holds calls of its own through `children`. Every field is optional and nullable. The form should edit the tree as the server sent it and save it back with every field it holds, including ids and audit fields no input shows.

## With react-hook-form

```tsx
const { fields } = useFieldArray({ control, name: 'calls.0.children' });
// Type error: react-hook-form's path types stop where PortCall repeats, so
// 'calls.0.children' is not an array path and 'calls.0.children.0.portName' is not a field.
```

Forms built on react-hook-form flatten such a tree into a list the path types accept, then rebuild the request from the flat list at save time. Every field the flat copy leaves out has to be carried over by hand, or the save writes it empty.

## Recipe

```tsx
import {
  FormProvider,
  createTypedFormHooks,
  type ArrayFieldPath,
  type FieldPath,
} from 'zustand-hook-form';

// Shaped like a generated API type: optional, nullable, and nesting itself through children.
type PortCall = {
  id?: string | null;
  portName?: string | null;
  createdBy?: string | null;
  children?: PortCall[] | null;
};
type Voyage = { id?: string | null; code?: string | null; calls?: PortCall[] | null };

type CallsPath = ArrayFieldPath<Voyage>;
type PortNamePath = Extract<FieldPath<Voyage>, `${string}portName`>;

const voyageForm = createTypedFormHooks<Voyage>();

function PortNameInput({ path }: { path: PortNamePath }) {
  const { value, onChange } = voyageForm.useController(path);
  return <input aria-label={path} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
}

export function Calls({ path }: { path: CallsPath }) {
  // keyName: the rows carry their own id, which the row key must not hide.
  const { fields, append } = voyageForm.useFieldArray(path, { keyName: 'rowKey' });
  return (
    <ul>
      {fields.map((field, index) => (
        <li key={field.rowKey}>
          <PortNameInput path={`${path}.${index}.portName` as PortNamePath} />
          <Calls path={`${path}.${index}.children` as CallsPath} />
        </li>
      ))}
      <li>
        <button onClick={() => append({ portName: '' })}>Add call to {path}</button>
      </li>
    </ul>
  );
}

function SaveButton({ onSave }: { onSave: (voyage: Voyage) => void }) {
  const submit = voyageForm.useFormSubmit({ onValid: onSave });
  return <button onClick={() => void submit()}>Save</button>;
}

// The form holds the object the server sent; Save hands it back with the edits applied.
export function VoyageEditor({ voyage, onSave }: { voyage: Voyage; onSave: (v: Voyage) => void }) {
  return (
    <FormProvider<Voyage> defaultValues={voyage}>
      <Calls path="calls" />
      <SaveButton onSave={onSave} />
    </FormProvider>
  );
}
```

## What you get

- Paths follow the nesting: one `Calls` component renders and edits calls at every level.
- Save hands back the object the server sent, with the edits applied: ids, `createdBy` and calls
  the user never opened go back as they came.
- Optional and nullable arrays work as field arrays; `append` on a `null` array starts it.

## Watch out

- Paths are typed up to seven segments, array indices included:
  `calls.0.children.0.children.0.portName` is typed, deeper paths compile through the recipe's
  casts and work the same at runtime.
- The default `keyName` is `id`, so `field.id` is the row key and hides the row's own `id` in
  `fields` (the values keep it). Pick another `keyName` when the rows carry an `id`.
- The template-literal paths need a cast: the compiler cannot prove that `${path}.${index}.children`
  is one of the array paths.
- A zod schema run on submit (`useZodSubmit`, `zodResolver`) returns its parsed output, which
  drops keys the schema does not declare. Declare the object as loose (`.passthrough()` in zod 3,
  `z.looseObject` in zod 4), or save `getValues()`.

The recipe runs in [`tests/recipes/self-nesting-dto.test.tsx`](https://github.com/thedv91/zustand-hook-form/blob/main/tests/recipes/self-nesting-dto.test.tsx), which checks each point under "What you get".
