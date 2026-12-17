import { useEffect } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { saveInvoice } from './api';

const invoiceSchema = z.object({
  customer: z.string().min(1, 'Customer is required'),
  taxRate: z.number().min(0).max(100),
  lines: z
    .array(z.object({ description: z.string().min(1, 'Required'), amount: z.number().min(0) }))
    .min(1, 'Add at least one line'),
  subtotal: z.number(),
  tax: z.number(),
  total: z.number(),
});

export type Invoice = z.infer<typeof invoiceSchema>;

export function InvoiceForm({ invoice }: { invoice: Invoice }) {
  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<Invoice>({ defaultValues: invoice, resolver: zodResolver(invoiceSchema) });
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  const lines = watch('lines');
  const taxRate = watch('taxRate');

  useEffect(() => {
    const subtotal = lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
    const tax = (subtotal * taxRate) / 100;
    setValue('subtotal', subtotal);
    setValue('tax', tax);
    setValue('total', subtotal + tax);
  }, [lines, taxRate, setValue]);

  const total = watch('total');

  return (
    <form onSubmit={handleSubmit(saveInvoice)}>
      <label>
        Customer
        <input {...register('customer')} />
      </label>
      {errors.customer && <p role="alert">{errors.customer.message}</p>}

      <label>
        Tax rate (%)
        <input type="number" {...register('taxRate', { valueAsNumber: true })} />
      </label>

      {fields.map((field, index) => (
        <div key={field.id}>
          <input {...register(`lines.${index}.description`)} />
          <input type="number" {...register(`lines.${index}.amount`, { valueAsNumber: true })} />
          <button type="button" onClick={() => remove(index)}>
            Remove
          </button>
        </div>
      ))}
      <button type="button" onClick={() => append({ description: '', amount: 0 })}>
        Add line
      </button>
      {errors.lines?.root && <p role="alert">{errors.lines.root.message}</p>}

      <p>Total: {total.toFixed(2)}</p>
      {isDirty && <span>Unsaved changes</span>}
      <button type="submit" disabled={isSubmitting}>
        Save
      </button>
    </form>
  );
}
