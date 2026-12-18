import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { bindFormHooks, createFormStore } from 'zustand-hook-form';

// recipe:start (docs/recipes/self-nesting-dto.md shows this block; tests/recipes/docs-match.test.ts keeps them equal)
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
// recipe:end

describe('recipe: a generated type that nests itself', () => {
  const project = {
    id: 'p1',
    code: 'P-001',
    tasks: [
      {
        id: 'c1',
        title: 'Design',
        createdBy: 'import',
        children: [{ id: 'c1a', title: 'Design review', createdBy: 'import', children: null }],
      },
      { id: 'c2', title: 'Launch', createdBy: 'import', children: null },
    ],
  };

  it('edits and adds rows at any depth and saves the server object with them', async () => {
    const onSave = vi.fn();
    render(<ProjectEditor project={project} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('tasks.0.children.0.title'), {
      target: { value: 'Design sign-off' },
    });
    fireEvent.click(screen.getByText('Add task to tasks.1.children'));
    fireEvent.change(screen.getByLabelText('tasks.1.children.0.title'), {
      target: { value: 'Release notes' },
    });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

    const saved = onSave.mock.calls[0][0];
    expect(saved.id).toBe('p1');
    expect(saved.tasks[0]).toEqual({
      id: 'c1',
      title: 'Design',
      createdBy: 'import',
      children: [{ id: 'c1a', title: 'Design sign-off', createdBy: 'import', children: null }],
    });
    expect(saved.tasks[1]).toEqual({
      id: 'c2',
      title: 'Launch',
      createdBy: 'import',
      children: [{ title: 'Release notes' }],
    });
  });

  it('with the default keyName, the row key hides the row id in fields but not in values', () => {
    const store = createFormStore({ defaultValues: project });
    const { result } = renderHook(() => bindFormHooks(store).useFieldArray('tasks'));
    expect(result.current.fields[0].id).not.toBe('c1');
    expect(store.getState().values.tasks[0].id).toBe('c1');
  });
});
