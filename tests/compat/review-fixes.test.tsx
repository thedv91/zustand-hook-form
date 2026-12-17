import { act, fireEvent, render, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { createFormStore } from '../../src';
import { getAtPath } from '../../src/core/paths';
import { z } from 'zod';
import { useForm, useFormState, type UseFormReturn } from '../../src/compat';
import { zodResolver } from '../../src/zod';

describe('submit lifecycle', () => {
  it('replaceValues inside onValid does not leave isSubmitting stuck', async () => {
    const { result } = renderHook(() => useForm<{ a: number }>({ defaultValues: { a: 1 } }));
    await act(async () => {
      await result.current.handleSubmit(async () => {
        result.current.control.store.getState().replaceValues({ a: 2 });
      })();
    });
    expect(result.current.control.store.getState().isSubmitting).toBe(false);
  });

  it('replaceValues cancels a submit in flight and clears isSubmitting', () => {
    const store = createFormStore({ defaultValues: { a: 1 } });
    const token = store.getState().beginSubmit();
    store.getState().replaceValues({ a: 2 });
    expect(store.getState().isCurrentSubmitToken(token)).toBe(false);
    expect(store.getState().isSubmitting).toBe(false);
  });
});

describe('register', () => {
  it('skips the rules of an input that unmounted', async () => {
    const onValid = vi.fn();
    let toggle: (show: boolean) => void = () => {};
    function Form() {
      const [show, setShow] = useState(true);
      toggle = setShow;
      const { register, handleSubmit } = useForm<{ a: string; b: string }>({
        defaultValues: { a: '', b: 'x' },
      });
      return (
        <form onSubmit={handleSubmit(onValid)}>
          {show && <input data-testid="a" {...register('a', { required: 'req' })} />}
          <input data-testid="b" {...register('b', { required: 'req' })} />
          <button data-testid="submit" type="submit" />
        </form>
      );
    }
    const { getByTestId } = render(<Form />);
    act(() => toggle(false));
    await act(async () => fireEvent.click(getByTestId('submit')));
    expect(onValid).toHaveBeenCalledTimes(1);
  });

  it('applies the newest result when an older async validation settles last', async () => {
    const pending: Array<(message: string | true) => void> = [];
    let form: UseFormReturn<{ a: string }> | null = null;
    function Form() {
      form = useForm<{ a: string }>({ defaultValues: { a: '' }, mode: 'onChange' });
      return (
        <input
          data-testid="a"
          {...form.register('a', {
            validate: () => new Promise<string | true>((resolve) => pending.push(resolve)),
          })}
        />
      );
    }
    const { getByTestId } = render(<Form />);
    fireEvent.change(getByTestId('a'), { target: { value: 'x' } });
    fireEvent.change(getByTestId('a'), { target: { value: 'xy' } });
    await act(async () => pending[1]!(true));
    await act(async () => pending[0]!('stale'));
    expect(form!.control.store.getState().errors).toEqual({});
  });

  it("keeps types for a single failure under criteriaMode 'all'", async () => {
    const { result } = renderHook(() =>
      useForm<{ a: string }>({ defaultValues: { a: '' }, criteriaMode: 'all' }),
    );
    result.current.register('a', { required: 'req' });
    await act(async () => {
      await result.current.trigger('a');
    });
    expect(result.current.control.store.getState().errors.a?.types).toEqual({ required: 'req' });
  });
});

describe('dirty state', () => {
  it('dirtyFields follows a second write to an already dirty container', () => {
    type Shape = { items: Array<{ n: string }> };
    let form: UseFormReturn<Shape> | null = null;
    let seen: unknown = null;
    function Form() {
      form = useForm<Shape>({ defaultValues: { items: [] } });
      seen = form.formState.dirtyFields;
      return null;
    }
    render(<Form />);
    act(() => form!.setValue('items', [{ n: 'a' }]));
    act(() => form!.setValue('items', [{ n: 'a' }, { n: 'b' }]));
    expect(seen).toEqual({ items: [true, true] });
  });

  it('useFormState({ name }) is dirty when an ancestor was written whole', () => {
    type Shape = { user: { name: string } };
    const { result } = renderHook(() => {
      const form = useForm<Shape>({ defaultValues: { user: { name: 'a' } } });
      const state = useFormState({ control: form.control, name: 'user.name' });
      return { form, isDirty: state.isDirty };
    });
    act(() => result.current.form.setValue('user', { name: 'b' }));
    expect(result.current.isDirty).toBe(true);
  });
});

describe('resolver errors on arrays follow @hookform/resolvers', () => {
  type Shape = { tags: string[]; lines: Array<{ d: string }> };
  const schema = z.object({
    tags: z.array(z.string()).min(1, 'Pick a tag'),
    lines: z.array(z.object({ d: z.string() })).min(2, 'Add two lines'),
  });

  async function submitErrors(lines: Shape['lines']) {
    let form: UseFormReturn<Shape> | null = null;
    let shown: { tags?: string; linesRoot?: string; lines?: string } = {};
    function Form() {
      form = useForm<Shape>({ defaultValues: { tags: [], lines }, resolver: zodResolver(schema) });
      const { errors } = form.formState;
      shown = {
        tags: errors.tags?.message,
        linesRoot: errors.lines?.root?.message,
        lines: errors.lines?.message,
      };
      return (
        <form>
          <input type="checkbox" value="a" {...form.register('tags')} />
          <input type="checkbox" value="b" {...form.register('tags')} />
          {lines.map((_, i) => (
            <input key={i} {...form!.register(`lines.${i}.d` as const)} />
          ))}
        </form>
      );
    }
    render(<Form />);
    const onInvalid = vi.fn();
    await act(async () => {
      await form!.handleSubmit(() => {}, onInvalid)();
    });
    return { shown, invalid: onInvalid.mock.calls[0]![0] };
  }

  it('puts a field array error under root once a row field is registered', async () => {
    const { shown, invalid } = await submitErrors([{ d: 'x' }]);
    expect(shown.linesRoot).toBe('Add two lines');
    expect(invalid.lines.root.message).toBe('Add two lines');
  });

  it('keeps the error at the path when no row field is registered', async () => {
    const { shown } = await submitErrors([]);
    expect(shown.lines).toBe('Add two lines');
    expect(shown.linesRoot).toBeUndefined();
  });

  it('keeps an array-valued field such as a checkbox group at its path', async () => {
    const { shown } = await submitErrors([]);
    expect(shown.tags).toBe('Pick a tag');
  });
});

describe('register in a container outside the document', () => {
  it('still validates the field on submit', async () => {
    let form: UseFormReturn<{ name: string }> | null = null;
    function Form() {
      form = useForm<{ name: string }>({ defaultValues: { name: '' } });
      return <input {...form.register('name', { required: 'Name is required' })} />;
    }
    render(<Form />, { container: document.createElement('div') });
    const onValid = vi.fn();
    await act(async () => {
      await form!.handleSubmit(onValid)();
    });
    expect(onValid).not.toHaveBeenCalled();
    expect(form!.control.store.getState().errors.name?.message).toBe('Name is required');
  });
});

describe('paths', () => {
  it('reads and writes a digit-only object key that is not a canonical index', () => {
    const store = createFormStore<{ codes: Record<string, number> }>({
      defaultValues: { codes: { '007': 1 } },
    });
    expect(getAtPath(store.getState().values, 'codes.007')).toBe(1);
    store.getState().setValue('codes.007' as never, 2 as never);
    expect(store.getState().values.codes).toEqual({ '007': 2 });
  });
});
