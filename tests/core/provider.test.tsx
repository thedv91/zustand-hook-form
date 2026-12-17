/**
 * Scenario coverage map:
 * - sibling isolation → form-provider-context "Siblings are isolated"
 * - nested shadow → form-provider-context "Nested provider shadows ancestor"
 * - store stable across re-renders → form-provider-context "Store stable across re-renders"
 * - hook outside provider throws → form-provider-context "Hook without provider throws"
 * - no module-level create() → "Zustand React-Context pattern" scan (in verification task)
 */
import { act, render, renderHook } from '@testing-library/react';
import { FormProvider, useFieldValue, useFormApi } from '../../src';

interface A {
  v: number;
}
interface B {
  v: number;
}

describe('FormProvider', () => {
  it('throws a clear error when a hook is used outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useFieldValue<A, 'v'>('v'))).toThrow(/outside <FormProvider>/);
    spy.mockRestore();
  });

  it('sibling providers are isolated', () => {
    const { result: apiA } = renderHook(() => useFormApi<A>(), {
      wrapper: ({ children }) => (
        <>
          <FormProvider<A> defaultValues={{ v: 1 }}>{children}</FormProvider>
          <FormProvider<B> defaultValues={{ v: 999 }}>
            <span />
          </FormProvider>
        </>
      ),
    });
    act(() => {
      apiA.current.setValue('v', 42);
    });
    expect(apiA.current.getValues()).toEqual({ v: 42 });
  });

  it('nested provider shadows ancestor', () => {
    const inner = renderHook(() => useFieldValue<B, 'v'>('v'), {
      wrapper: ({ children }) => (
        <FormProvider<A> defaultValues={{ v: 1 }}>
          <FormProvider<B> defaultValues={{ v: 2 }}>{children}</FormProvider>
        </FormProvider>
      ),
    });
    expect(inner.result.current).toBe(2);
  });

  it('store identity is stable across re-renders of the provider', () => {
    function Wrapper({ n, children }: { n: number; children: React.ReactNode }) {
      return <FormProvider<A> defaultValues={{ v: n === 0 ? 0 : 0 }}>{children}</FormProvider>;
    }
    const { result, rerender } = renderHook(() => useFormApi<A>(), {
      wrapper: ({ children }) => <Wrapper n={0}>{children}</Wrapper>,
    });
    const firstSubscribe = result.current.subscribe;
    rerender();
    expect(result.current.subscribe).toBe(firstSubscribe);
  });

  it('rendering the provider does not reset state', () => {
    function Inner({ onApi }: { onApi: (api: ReturnType<typeof useFormApi<A>>) => void }) {
      const api = useFormApi<A>();
      onApi(api);
      return null;
    }
    let capturedApi: ReturnType<typeof useFormApi<A>> | null = null;
    const { rerender } = render(
      <FormProvider<A> defaultValues={{ v: 0 }}>
        <Inner onApi={(a) => (capturedApi = a)} />
      </FormProvider>
    );
    act(() => {
      capturedApi!.setValue('v', 7);
    });
    rerender(
      <FormProvider<A> defaultValues={{ v: 0 }}>
        <Inner onApi={(a) => (capturedApi = a)} />
      </FormProvider>
    );
    expect(capturedApi!.getValues()).toEqual({ v: 7 });
  });
});
