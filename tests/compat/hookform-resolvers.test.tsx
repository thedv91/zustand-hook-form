import { zodResolver } from '@hookform/resolvers/zod';
import { act, fireEvent, render } from '@testing-library/react';
import { z } from 'zod';
import { useForm } from '../../src/compat';

const schema = z.object({
  name: z.string().min(1, 'Name required'),
  lines: z.array(z.object({ qty: z.number().min(1, 'At least 1') })),
});
type Shape = z.infer<typeof schema>;

describe('@hookform/resolvers interop', () => {
  it('reads the nested errors of the official zod resolver', async () => {
    const onInvalid = vi.fn();
    const onValid = vi.fn();
    function ShapeForm() {
      const { register, handleSubmit, formState } = useForm<Shape>({
        defaultValues: { name: '', lines: [{ qty: 0 }] },
        resolver: zodResolver(schema),
      });
      return (
        <form onSubmit={handleSubmit(onValid, onInvalid)}>
          <input data-testid="name" {...register('name')} />
          <span data-testid="qty-error">{formState.errors.lines?.[0]?.qty?.message ?? ''}</span>
          <button data-testid="submit" type="submit" />
        </form>
      );
    }
    const { getByTestId } = render(<ShapeForm />);
    await act(async () => fireEvent.click(getByTestId('submit')));
    expect(onValid).not.toHaveBeenCalled();
    expect(getByTestId('qty-error').textContent).toBe('At least 1');
    expect(onInvalid.mock.calls[0]![0]).toEqual({
      name: { type: 'too_small', message: 'Name required' },
      lines: [{ qty: { type: 'too_small', message: 'At least 1' } }],
    });
  });
});
