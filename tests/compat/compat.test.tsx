import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { z } from 'zod';
import { useFieldValue } from '../../src';
import {
  Controller,
  FormProvider,
  useFieldArray,
  useForm,
  useFormContext,
  useFormState,
  useWatch,
  type UseFormReturn,
} from '../../src/compat';
import { zodResolver } from '../../src/zod';

type Login = { email: string; password: string; remember: boolean; role: string };
const loginDefaults: Login = { email: '', password: '', remember: false, role: 'user' };

describe('watch(callback)', () => {
  it('fires on value changes only, not on blur', () => {
    const seen: string[] = [];
    function Form() {
      const { register, watch } = useForm<Login>({ defaultValues: loginDefaults });
      useEffect(() => {
        const { unsubscribe } = watch((values) => seen.push(values.email));
        return unsubscribe;
      }, [watch]);
      return <input data-testid="email" {...register('email')} />;
    }
    const { getByTestId } = render(<Form />);
    fireEvent.blur(getByTestId('email'));
    expect(seen).toEqual([]);
    fireEvent.change(getByTestId('email'), { target: { value: 'a' } });
    expect(seen).toEqual(['a']);
  });
});

describe('register + handleSubmit', () => {
  it('blocks submit on built-in rules and exposes nested errors, then submits the values', async () => {
    const onValid = vi.fn();
    const onInvalid = vi.fn();
    let form: UseFormReturn<Login> | null = null;
    function LoginForm() {
      form = useForm<Login>({ defaultValues: loginDefaults });
      const { register, handleSubmit, formState } = form;
      return (
        <form onSubmit={handleSubmit(onValid, onInvalid)}>
          <input data-testid="email" {...register('email', { required: 'Email is required' })} />
          <input
            data-testid="password"
            {...register('password', { minLength: { value: 6, message: 'Too short' } })}
          />
          <input data-testid="remember" type="checkbox" {...register('remember')} />
          <p data-testid="error">{formState.errors.email?.message ?? ''}</p>
          <button data-testid="submit" type="submit" />
        </form>
      );
    }
    const { getByTestId } = render(<LoginForm />);

    fireEvent.change(getByTestId('password'), { target: { value: '123' } });
    await act(async () => fireEvent.click(getByTestId('submit')));
    expect(onValid).not.toHaveBeenCalled();
    expect(onInvalid.mock.calls[0]![0]).toEqual({
      email: { type: 'required', message: 'Email is required' },
      password: { type: 'minLength', message: 'Too short' },
    });
    expect(getByTestId('error').textContent).toBe('Email is required');
    expect(document.activeElement).toBe(getByTestId('email'));

    fireEvent.change(getByTestId('email'), { target: { value: 'a@b.co' } });
    fireEvent.change(getByTestId('password'), { target: { value: '123456' } });
    fireEvent.click(getByTestId('remember'));
    await act(async () => fireEvent.click(getByTestId('submit')));
    expect(onValid).toHaveBeenCalledTimes(1);
    expect(onValid.mock.calls[0]![0]).toEqual({
      email: 'a@b.co',
      password: '123456',
      remember: true,
      role: 'user',
    });
    expect(form!.control.store.getState().isSubmitSuccessful).toBe(true);
  });

  it('revalidates on change after the first submit (reValidateMode onChange)', async () => {
    function LoginForm() {
      const { register, handleSubmit, formState } = useForm<Login>({
        defaultValues: loginDefaults,
      });
      return (
        <form onSubmit={handleSubmit(() => {})}>
          <input data-testid="email" {...register('email', { required: 'Required' })} />
          <p data-testid="error">{formState.errors.email?.message ?? ''}</p>
          <button data-testid="submit" type="submit" />
        </form>
      );
    }
    const { getByTestId } = render(<LoginForm />);
    fireEvent.change(getByTestId('email'), { target: { value: 'x' } });
    expect(getByTestId('error').textContent).toBe('');
    fireEvent.change(getByTestId('email'), { target: { value: '' } });
    await act(async () => fireEvent.click(getByTestId('submit')));
    expect(getByTestId('error').textContent).toBe('Required');
    fireEvent.change(getByTestId('email'), { target: { value: 'x' } });
    await waitFor(() => expect(getByTestId('error').textContent).toBe(''));
  });

  it('validates on blur in mode onBlur', async () => {
    function LoginForm() {
      const { register, formState } = useForm<Login>({
        defaultValues: loginDefaults,
        mode: 'onBlur',
      });
      return (
        <>
          <input data-testid="email" {...register('email', { required: 'Required' })} />
          <p data-testid="error">{formState.errors.email?.message ?? ''}</p>
        </>
      );
    }
    const { getByTestId } = render(<LoginForm />);
    fireEvent.change(getByTestId('email'), { target: { value: '' } });
    expect(getByTestId('error').textContent).toBe('');
    fireEvent.blur(getByTestId('email'));
    await waitFor(() => expect(getByTestId('error').textContent).toBe('Required'));
  });

  it('shows programmatic writes in uncontrolled inputs', () => {
    let form: UseFormReturn<Login> | null = null;
    function LoginForm() {
      form = useForm<Login>({ defaultValues: { ...loginDefaults, email: 'first@x.co' } });
      return (
        <>
          <input data-testid="email" {...form.register('email')} />
          <input data-testid="admin" type="radio" value="admin" {...form.register('role')} />
          <input data-testid="user" type="radio" value="user" {...form.register('role')} />
        </>
      );
    }
    const { getByTestId } = render(<LoginForm />);
    const email = getByTestId('email') as HTMLInputElement;
    expect(email.value).toBe('first@x.co');
    expect((getByTestId('user') as HTMLInputElement).checked).toBe(true);

    act(() => form!.setValue('email', 'second@x.co'));
    expect(email.value).toBe('second@x.co');
    act(() => form!.setValue('role', 'admin'));
    expect((getByTestId('admin') as HTMLInputElement).checked).toBe(true);
    act(() => form!.reset());
    expect(email.value).toBe('first@x.co');

    fireEvent.click(getByTestId('admin'));
    expect(form!.getValues('role')).toBe('admin');
  });

  it('parses with valueAsNumber', () => {
    let form: UseFormReturn<{ qty: number }> | null = null;
    function QtyForm() {
      form = useForm<{ qty: number }>({ defaultValues: { qty: 1 } });
      return (
        <input data-testid="qty" type="number" {...form.register('qty', { valueAsNumber: true })} />
      );
    }
    const { getByTestId } = render(<QtyForm />);
    fireEvent.change(getByTestId('qty'), { target: { value: '12' } });
    expect(form!.getValues('qty')).toBe(12);
  });
});

type Profile = { name: string; city: string; age: number };

describe('Controller, resolver and render isolation', () => {
  it('typing in one Controller re-renders neither its sibling nor the useForm host', async () => {
    const renders = { host: 0, name: 0, city: 0 };
    const schema = z.object({
      name: z.string().min(1, 'Name required'),
      city: z.string(),
      age: z.number(),
    });
    function ProfileForm() {
      renders.host++;
      const { control, handleSubmit, formState } = useForm<Profile>({
        defaultValues: { name: '', city: 'Hanoi', age: 1 },
        resolver: zodResolver(schema),
      });
      return (
        <form onSubmit={handleSubmit(() => {})}>
          <Controller
            control={control}
            name="name"
            render={({ field, fieldState }) => {
              renders.name++;
              return (
                <>
                  <input data-testid="name" {...field} />
                  <span data-testid="name-error">{fieldState.error?.message ?? ''}</span>
                </>
              );
            }}
          />
          <Controller
            control={control}
            name="city"
            render={({ field }) => {
              renders.city++;
              return <input data-testid="city" {...field} />;
            }}
          />
          <span data-testid="submitting">{String(formState.isSubmitting)}</span>
          <button data-testid="submit" type="submit" />
        </form>
      );
    }
    const { getByTestId } = render(<ProfileForm />);
    const before = { ...renders };
    fireEvent.change(getByTestId('name'), { target: { value: 'An' } });
    expect(renders.name).toBe(before.name + 1);
    expect(renders.city).toBe(before.city);
    expect(renders.host).toBe(before.host);

    fireEvent.change(getByTestId('name'), { target: { value: '' } });
    await act(async () => fireEvent.click(getByTestId('submit')));
    expect(getByTestId('name-error').textContent).toBe('Name required');
  });

  it('accepts nested errors from an @hookform/resolvers-style resolver', async () => {
    const onInvalid = vi.fn();
    function ProfileForm() {
      const { register, handleSubmit, formState } = useForm<Profile>({
        defaultValues: { name: '', city: '', age: 0 },
        resolver: () => ({
          values: {},
          errors: { city: { type: 'custom', message: 'Pick a city', ref: null } },
        }),
      });
      return (
        <form onSubmit={handleSubmit(() => {}, onInvalid)}>
          <input {...register('city')} />
          <span data-testid="city-error">{formState.errors.city?.message ?? ''}</span>
          <button data-testid="submit" type="submit" />
        </form>
      );
    }
    const { getByTestId } = render(<ProfileForm />);
    await act(async () => fireEvent.click(getByTestId('submit')));
    expect(getByTestId('city-error').textContent).toBe('Pick a city');
    expect(onInvalid.mock.calls[0]![0]).toEqual({
      city: { type: 'custom', message: 'Pick a city' },
    });
  });

  it('reports isDirty from a value-to-default comparison', () => {
    let form: UseFormReturn<Profile> | null = null;
    function ProfileForm() {
      form = useForm<Profile>({ defaultValues: { name: 'a', city: 'b', age: 1 } });
      return <span data-testid="dirty">{String(form.formState.isDirty)}</span>;
    }
    const { getByTestId } = render(<ProfileForm />);
    act(() => form!.setValue('name', 'changed'));
    expect(getByTestId('dirty').textContent).toBe('true');
    act(() => form!.setValue('name', 'a'));
    expect(getByTestId('dirty').textContent).toBe('false');
  });
});

describe('useWatch, watch and useFormState', () => {
  it('useWatch re-renders on its path only; compute re-renders only when the result changes', () => {
    const renders = { city: 0, long: 0 };
    let form: UseFormReturn<Profile> | null = null;
    function City() {
      renders.city++;
      return <span data-testid="city">{useWatch<Profile, 'city'>({ name: 'city' })}</span>;
    }
    function LongName() {
      renders.long++;
      const long = useWatch<Profile, 'name', boolean>({
        name: 'name',
        compute: (n) => n.length > 3,
      });
      return <span data-testid="long">{String(long)}</span>;
    }
    function ProfileForm() {
      form = useForm<Profile>({ defaultValues: { name: '', city: 'Hanoi', age: 1 } });
      return (
        <FormProvider {...form}>
          <City />
          <LongName />
        </FormProvider>
      );
    }
    const { getByTestId } = render(<ProfileForm />);
    const before = { ...renders };
    act(() => form!.setValue('name', 'ab'));
    expect(renders).toEqual(before);
    act(() => form!.setValue('name', 'abcd'));
    expect(getByTestId('long').textContent).toBe('true');
    expect(renders.long).toBe(before.long + 1);
    expect(renders.city).toBe(before.city);
    act(() => form!.setValue('city', 'Hue'));
    expect(getByTestId('city').textContent).toBe('Hue');
  });

  it('watch(name) re-renders the host for the watched field only', () => {
    let hostRenders = 0;
    let form: UseFormReturn<Profile> | null = null;
    function ProfileForm() {
      hostRenders++;
      form = useForm<Profile>({ defaultValues: { name: 'n', city: 'c', age: 1 } });
      return <span data-testid="name">{form.watch('name')}</span>;
    }
    const { getByTestId } = render(<ProfileForm />);
    const before = hostRenders;
    act(() => form!.setValue('city', 'other'));
    expect(hostRenders).toBe(before);
    act(() => form!.setValue('name', 'watched'));
    expect(getByTestId('name').textContent).toBe('watched');
  });

  it('useFormState with name scopes errors to that field', () => {
    let form: UseFormReturn<Profile> | null = null;
    let cityRenders = 0;
    function CityError() {
      cityRenders++;
      const { errors } = useFormState<Profile>({ name: 'city' });
      return <span data-testid="city-error">{errors.city?.message ?? ''}</span>;
    }
    function ProfileForm() {
      form = useForm<Profile>({ defaultValues: { name: '', city: '', age: 1 } });
      return (
        <FormProvider {...form}>
          <CityError />
        </FormProvider>
      );
    }
    const { getByTestId } = render(<ProfileForm />);
    const before = cityRenders;
    act(() => form!.setError('name', { type: 'x', message: 'name error' }));
    expect(cityRenders).toBe(before);
    act(() => form!.setError('city', { type: 'x', message: 'city error' }));
    expect(getByTestId('city-error').textContent).toBe('city error');
  });
});

type Invoice = { lines: { item: string; qty: number }[] };

describe('useFieldArray', () => {
  it('keeps row ids across append and remove', () => {
    let api: ReturnType<typeof useFieldArray<Invoice, 'lines'>> | null = null;
    function Lines() {
      const { control } = useFormContext<Invoice>();
      api = useFieldArray<Invoice, 'lines'>({ control, name: 'lines' });
      return (
        <ul>
          {api.fields.map((f) => (
            <li key={f.id} data-testid="line">
              {f.item}
            </li>
          ))}
        </ul>
      );
    }
    function InvoiceForm() {
      const form = useForm<Invoice>({ defaultValues: { lines: [{ item: 'a', qty: 1 }] } });
      return (
        <FormProvider {...form}>
          <Lines />
        </FormProvider>
      );
    }
    const { getAllByTestId } = render(<InvoiceForm />);
    act(() =>
      api!.append([
        { item: 'b', qty: 2 },
        { item: 'c', qty: 3 },
      ])
    );
    const ids = api!.fields.map((f) => f.id);
    expect(getAllByTestId('line').map((li) => li.textContent)).toEqual(['a', 'b', 'c']);
    act(() => api!.remove(1));
    expect(api!.fields.map((f) => f.id)).toEqual([ids[0], ids[2]]);
    expect(getAllByTestId('line').map((li) => li.textContent)).toEqual(['a', 'c']);
    act(() => api!.move(1, 0));
    expect(api!.fields.map((f) => f.item)).toEqual(['c', 'a']);
  });
});

describe('FormProvider interop and loading', () => {
  it('core hooks read the store of a compat form', () => {
    let form: UseFormReturn<Profile> | null = null;
    function Name() {
      return <span data-testid="name">{useFieldValue<Profile, 'name'>('name')}</span>;
    }
    function ProfileForm() {
      form = useForm<Profile>({ defaultValues: { name: 'x', city: '', age: 1 } });
      return (
        <FormProvider {...form}>
          <Name />
        </FormProvider>
      );
    }
    const { getByTestId } = render(<ProfileForm />);
    act(() => form!.setValue('name', 'y'));
    expect(getByTestId('name').textContent).toBe('y');
  });

  it('loads async defaultValues and reports isLoading meanwhile', async () => {
    let resolve: (v: Profile) => void = () => {};
    function ProfileForm() {
      const { formState, register } = useForm<Profile>({
        defaultValues: () => new Promise<Profile>((r) => (resolve = r)),
      });
      return (
        <>
          <span data-testid="loading">{String(formState.isLoading)}</span>
          <input data-testid="name" {...register('name')} />
        </>
      );
    }
    const { getByTestId } = render(<ProfileForm />);
    expect(getByTestId('loading').textContent).toBe('true');
    await act(async () => resolve({ name: 'loaded', city: '', age: 1 }));
    expect(getByTestId('loading').textContent).toBe('false');
    expect((getByTestId('name') as HTMLInputElement).value).toBe('loaded');
  });

  it('reloads when the values prop changes', () => {
    function ProfileForm({ values }: { values: Profile }) {
      const { register } = useForm<Profile>({ values });
      return <input data-testid="name" {...register('name')} />;
    }
    const { getByTestId, rerender } = render(
      <ProfileForm values={{ name: 'one', city: '', age: 1 }} />
    );
    expect((getByTestId('name') as HTMLInputElement).value).toBe('one');
    rerender(<ProfileForm values={{ name: 'two', city: '', age: 1 }} />);
    expect((getByTestId('name') as HTMLInputElement).value).toBe('two');
  });
});
