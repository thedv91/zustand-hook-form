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
// recipe:end

describe('recipe: a generated type that nests itself', () => {
  const voyage = {
    id: 'v1',
    code: 'V-001',
    calls: [
      {
        id: 'c1',
        portName: 'Hamburg',
        createdBy: 'import',
        children: [
          { id: 'c1a', portName: 'Hamburg anchorage', createdBy: 'import', children: null },
        ],
      },
      { id: 'c2', portName: 'Rotterdam', createdBy: 'import', children: null },
    ],
  };

  it('edits and adds rows at any depth and saves the server object with them', async () => {
    const onSave = vi.fn();
    render(<VoyageEditor voyage={voyage} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('calls.0.children.0.portName'), {
      target: { value: 'Elbe anchorage' },
    });
    fireEvent.click(screen.getByText('Add call to calls.1.children'));
    fireEvent.change(screen.getByLabelText('calls.1.children.0.portName'), {
      target: { value: 'Europoort' },
    });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

    const saved = onSave.mock.calls[0][0];
    expect(saved.id).toBe('v1');
    expect(saved.calls[0]).toEqual({
      id: 'c1',
      portName: 'Hamburg',
      createdBy: 'import',
      children: [{ id: 'c1a', portName: 'Elbe anchorage', createdBy: 'import', children: null }],
    });
    expect(saved.calls[1]).toEqual({
      id: 'c2',
      portName: 'Rotterdam',
      createdBy: 'import',
      children: [{ portName: 'Europoort' }],
    });
  });

  it('with the default keyName, the row key hides the row id in fields but not in values', () => {
    const store = createFormStore({ defaultValues: voyage });
    const { result } = renderHook(() => bindFormHooks(store).useFieldArray('calls'));
    expect(result.current.fields[0].id).not.toBe('c1');
    expect(store.getState().values.calls[0].id).toBe('c1');
  });
});
