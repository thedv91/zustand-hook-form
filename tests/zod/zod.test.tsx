import { act, fireEvent, render } from '@testing-library/react';
import { z } from 'zod';
import { FormProvider, useFormApi } from '../../src';
import { useZodSubmit, zodErrorsToFieldErrors, zodResolver } from '../../src/zod';

const schema = z.object({
  email: z.string().email('bad email'),
  password: z.string().min(6, 'too short'),
  tags: z.array(z.object({ label: z.string().min(1, 'empty tag') })),
});
type Shape = z.infer<typeof schema>;

// zod 3 reports a bad email as invalid_string, zod 4 as invalid_format.
const INVALID_EMAIL = expect.stringMatching(/^invalid_(string|format)$/);

describe('zodErrorsToFieldErrors', () => {
  it('keys issues by dot path and puts path-less issues under root', () => {
    const result = schema.safeParse({ email: 'x', password: '1', tags: [{ label: '' }] });
    if (result.success) throw new Error('expected failure');
    expect(zodErrorsToFieldErrors(result.error.issues)).toEqual({
      email: { type: INVALID_EMAIL, message: 'bad email' },
      password: { type: 'too_small', message: 'too short' },
      'tags.0.label': { type: 'too_small', message: 'empty tag' },
    });
    const root = schema.safeParse(1);
    if (root.success) throw new Error('expected failure');
    expect(Object.keys(zodErrorsToFieldErrors(root.error.issues))).toEqual(['root']);
  });
});

describe('zodResolver', () => {
  it('returns parsed values on success', async () => {
    const coerce = z.object({ qty: z.coerce.number() });
    const result = await zodResolver(coerce)({ qty: '3' }, undefined, { fields: {} });
    expect(result).toEqual({ values: { qty: 3 }, errors: {} });
  });

  it('returns flat errors and empty values on failure', async () => {
    const result = await zodResolver(schema)(
      { email: 'x', password: 'secret1', tags: [] },
      undefined,
      {
        fields: {},
      },
    );
    expect(result).toEqual({
      values: {},
      errors: { email: { type: INVALID_EMAIL, message: 'bad email' } },
    });
  });
});

describe('useZodSubmit', () => {
  it('writes errors and skips onValid when the schema fails, then passes parsed data', async () => {
    const onValid = vi.fn();
    let api: ReturnType<typeof useFormApi<Shape>> | null = null;
    function Submit() {
      api = useFormApi<Shape>();
      const submit = useZodSubmit(schema, { onValid });
      return <button data-testid="s" onClick={() => void submit()} />;
    }
    const { getByTestId } = render(
      <FormProvider<Shape> defaultValues={{ email: '', password: '', tags: [] }}>
        <Submit />
      </FormProvider>,
    );
    await act(async () => fireEvent.click(getByTestId('s')));
    expect(onValid).not.toHaveBeenCalled();
    expect(Object.keys(api!.getState().errors).sort()).toEqual(['email', 'password']);

    act(() => api!.setValues({ email: 'a@b.co', password: 'secret1' }));
    await act(async () => fireEvent.click(getByTestId('s')));
    expect(onValid).toHaveBeenCalledWith({ email: 'a@b.co', password: 'secret1', tags: [] });
    expect(api!.getState().errors).toEqual({});
  });

  it('parses once per submit and hands onValid the parsed output', async () => {
    const trimmed = z.object({ name: z.string().trim() });
    const parse = vi.spyOn(trimmed, 'safeParseAsync');
    const onValid = vi.fn();
    function Submit() {
      const submit = useZodSubmit(trimmed, { onValid });
      return <button data-testid="s" onClick={() => void submit()} />;
    }
    const { getByTestId } = render(
      <FormProvider<{ name: string }> defaultValues={{ name: '  Ann  ' }}>
        <Submit />
      </FormProvider>,
    );
    await act(async () => fireEvent.click(getByTestId('s')));
    expect(parse).toHaveBeenCalledTimes(1);
    expect(onValid).toHaveBeenCalledWith({ name: 'Ann' });
  });
});
