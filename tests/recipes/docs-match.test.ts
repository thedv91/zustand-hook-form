// Vite resolves import.meta.glob at build time; the type is declared here so the package needs no
// vite/client types.
declare global {
  interface ImportMeta {
    glob(
      pattern: string,
      options: { query: '?raw'; import: 'default'; eager: true },
    ): Record<string, string>;
  }
}

const recipeTests = import.meta.glob('./*.test.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const recipeDocs = import.meta.glob('../../docs/recipes/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const slugOf = (path: string) =>
  path
    .split('/')
    .pop()!
    .replace(/\.(test\.tsx|md)$/, '');

function codeInTest(source: string): string {
  const start = source.indexOf('\n', source.indexOf('// recipe:start')) + 1;
  return source.slice(start, source.indexOf('// recipe:end')).trimEnd();
}

function codeInDoc(source: string): string {
  const recipe = source.slice(source.indexOf('## Recipe'));
  const start = recipe.indexOf('\n', recipe.indexOf('```tsx')) + 1;
  return recipe.slice(start, recipe.indexOf('\n```', start)).trimEnd();
}

describe('every recipe doc shows the code its test runs', () => {
  const docs = Object.fromEntries(
    Object.entries(recipeDocs).map(([path, text]) => [slugOf(path), text]),
  );

  it.each(Object.entries(recipeTests).map(([path, text]) => [slugOf(path), text] as const))(
    '%s',
    (slug, test) => {
      expect(docs[slug], `docs/recipes/${slug}.md is missing`).toBeDefined();
      expect(codeInDoc(docs[slug]!)).toBe(codeInTest(test));
    },
  );

  it('every recipe doc has a test', () => {
    const tested = new Set(Object.keys(recipeTests).map(slugOf));
    const untested = Object.keys(docs).filter((slug) => slug !== 'README' && !tested.has(slug));
    expect(untested).toEqual([]);
  });
});

export {};
