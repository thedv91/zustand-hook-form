# Edit a generated type that nests itself

A generated API type for a project holds tasks, and each task holds tasks of its own through `children`. Every field is optional and nullable. The form should edit the tree as the server sent it and save it back with every field it holds, including ids and audit fields no input shows.

## With react-hook-form

```tsx
const { fields } = useFieldArray({ control, name: 'tasks.0.children' });
// Type error: react-hook-form's path types stop where Task repeats, so
// 'tasks.0.children' is not an array path and 'tasks.0.children.0.title' is not a field.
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
type Task = {
  id?: string | null;
  title?: string | null;
  createdBy?: string | null;
  children?: Task[] | null;
};
type Project = { id?: string | null; code?: string | null; tasks?: Task[] | null };

type TasksPath = ArrayFieldPath<Project>;
type TitlePath = Extract<FieldPath<Project>, `${string}title`>;

const { useController, useFieldArray, useFormSubmit } = createTypedFormHooks<Project>();

function TitleInput({ path }: { path: TitlePath }) {
  const { value, onChange } = useController(path);
  return <input aria-label={path} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
}

export function Tasks({ path }: { path: TasksPath }) {
  // keyName: the rows carry their own id, which the row key must not hide.
  const { fields, append } = useFieldArray(path, { keyName: 'rowKey' });
  return (
    <ul>
      {fields.map((field, index) => (
        <li key={field.rowKey}>
          <TitleInput path={`${path}.${index}.title` as TitlePath} />
          <Tasks path={`${path}.${index}.children` as TasksPath} />
        </li>
      ))}
      <li>
        <button onClick={() => append({ title: '' })}>Add task to {path}</button>
      </li>
    </ul>
  );
}

function SaveButton({ onSave }: { onSave: (project: Project) => void }) {
  const submit = useFormSubmit({ onValid: onSave });
  return <button onClick={() => void submit()}>Save</button>;
}

// The form holds the object the server sent; Save hands it back with the edits applied.
export function ProjectEditor({
  project,
  onSave,
}: {
  project: Project;
  onSave: (v: Project) => void;
}) {
  return (
    <FormProvider<Project> defaultValues={project}>
      <Tasks path="tasks" />
      <SaveButton onSave={onSave} />
    </FormProvider>
  );
}
```

## What you get

- Paths follow the nesting: one `Tasks` component renders and edits tasks at every level.
- Save hands back the object the server sent, with the edits applied: ids, `createdBy` and tasks
  the user never opened go back as they came.
- Optional and nullable arrays work as field arrays; `append` on a `null` array starts it.

## Watch out

- Paths are typed up to seven segments, array indices included:
  `tasks.0.children.0.children.0.title` is typed, deeper paths compile through the recipe's
  casts and work the same at runtime.
- The default `keyName` is `id`, so `field.id` is the row key and hides the row's own `id` in
  `fields` (the values keep it). Pick another `keyName` when the rows carry an `id`.
- The template-literal paths need a cast: the compiler cannot prove that `${path}.${index}.children`
  is one of the array paths.
- A zod schema run on submit (`useZodSubmit`, `zodResolver`) returns its parsed output, which
  drops keys the schema does not declare. Declare the object as loose (`.passthrough()` in zod 3,
  `z.looseObject` in zod 4), or save `getValues()`.

The recipe runs in [`tests/recipes/self-nesting-dto.test.tsx`](https://github.com/thedv91/zustand-hook-form/blob/main/tests/recipes/self-nesting-dto.test.tsx), which checks each point under "What you get".
