import { Profiler } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useFormApi } from 'zustand-hook-form';

// recipe:start (docs/recipes/form-ui-state.md shows this block; tests/recipes/docs-match.test.ts keeps them equal)
import { FormProvider, createTypedFormHooks } from 'zustand-hook-form';

type Voyage = { vessel: string; remarks: string };
type VoyageMeta = { openSection: 'ports' | 'costs'; warnings: string[] };

const voyageForm = createTypedFormHooks<Voyage, VoyageMeta>();

export function SectionTabs() {
  const open = voyageForm.useFormMeta((m) => m.openSection);
  const api = voyageForm.useFormApi();
  return (['ports', 'costs'] as const).map((section) => (
    <button
      key={section}
      aria-pressed={open === section}
      onClick={() => api.setMeta((m) => ({ ...m, openSection: section }))}
    >
      {section}
    </button>
  ));
}

export function Warnings() {
  const warnings = voyageForm.useFormMeta((m) => m.warnings);
  return warnings.map((warning) => <p key={warning}>{warning}</p>);
}

// A load restores defaultMeta; carry over what should survive it, in the same commit.
export function useLoadVoyage() {
  const api = voyageForm.useFormApi();
  return (voyage: Voyage, warnings: string[]) =>
    api.replaceValues(voyage, {
      meta: (defaults) => ({ ...defaults, openSection: api.getMeta().openSection, warnings }),
    });
}

export function VoyageForm({ voyage, children }: { voyage: Voyage; children: React.ReactNode }) {
  return (
    <FormProvider<Voyage, VoyageMeta>
      defaultValues={voyage}
      defaultMeta={{ openSection: 'ports', warnings: [] }}
    >
      {children}
    </FormProvider>
  );
}
// recipe:end

describe('recipe: UI state next to the values', () => {
  const voyage = { vessel: 'Aurora', remarks: '' };

  function Probe({
    onApi,
  }: {
    onApi: (api: ReturnType<typeof useFormApi<typeof voyage, any>>) => void;
  }) {
    onApi(useFormApi<typeof voyage, any>());
    return null;
  }

  it('switching a section re-renders the tabs only and leaves the form clean', () => {
    const commits = { warnings: 0 };
    let api!: ReturnType<typeof useFormApi<typeof voyage, any>>;
    render(
      <VoyageForm voyage={voyage}>
        <SectionTabs />
        <Profiler id="warnings" onRender={() => commits.warnings++}>
          <Warnings />
        </Profiler>
        <Probe onApi={(a) => (api = a)} />
      </VoyageForm>,
    );
    commits.warnings = 0;
    fireEvent.click(screen.getByText('costs'));
    expect(screen.getByText('costs').getAttribute('aria-pressed')).toBe('true');
    expect(commits.warnings).toBe(0);
    expect(api.getState().dirty).toEqual({});
  });

  it('a load keeps the open section and takes the server warnings', () => {
    let load!: ReturnType<typeof useLoadVoyage>;
    function Loader() {
      load = useLoadVoyage();
      return null;
    }
    render(
      <VoyageForm voyage={voyage}>
        <SectionTabs />
        <Warnings />
        <Loader />
      </VoyageForm>,
    );
    fireEvent.click(screen.getByText('costs'));
    act(() => load({ vessel: 'Aurora', remarks: 'recalculated' }, ['Laycan is in the past']));
    expect(screen.getByText('costs').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Laycan is in the past')).toBeTruthy();
  });
});
