import type { ArrayFieldPath, ArrayItem, FieldPath, FieldValue } from '../../src';
import type { GeneratedDto0, GeneratedDto1 } from './fixtures/generated-dto';
import { getAtPath, setAtPath } from '../../src';

interface NestedShape {
  user: {
    address: {
      city: string;
      zipcode: number;
    };
    age: number;
  };
  items: { name: string; qty: number }[];
  flag: boolean;
}

describe('FieldPath / FieldValue (type-level)', () => {
  it('accepts nested object paths', () => {
    expectTypeOf<'user.address.city'>().toExtend<FieldPath<NestedShape>>();
    expectTypeOf<'user.age'>().toExtend<FieldPath<NestedShape>>();
    expectTypeOf<'flag'>().toExtend<FieldPath<NestedShape>>();
  });

  it('accepts array index paths', () => {
    expectTypeOf<'items.0.name'>().toExtend<FieldPath<NestedShape>>();
    expectTypeOf<'items.5.qty'>().toExtend<FieldPath<NestedShape>>();
  });

  it('resolves value types at nested paths', () => {
    expectTypeOf<FieldValue<NestedShape, 'user.address.city'>>().toEqualTypeOf<string>();
    expectTypeOf<FieldValue<NestedShape, 'user.address.zipcode'>>().toEqualTypeOf<number>();
    expectTypeOf<FieldValue<NestedShape, 'user.address'>>().toEqualTypeOf<{
      city: string;
      zipcode: number;
    }>();
    expectTypeOf<FieldValue<NestedShape, 'items.0'>>().toEqualTypeOf<{
      name: string;
      qty: number;
    }>();
    expectTypeOf<FieldValue<NestedShape, 'items.0.name'>>().toEqualTypeOf<string>();
  });

  it('resolves value types through optional and nullable containers', () => {
    type Doc = { rows?: { name: string; tags?: string[] | null }[] | null; meta?: { by: string } };
    expectTypeOf<FieldValue<Doc, 'rows.0.name'>>().toEqualTypeOf<string>();
    expectTypeOf<FieldValue<Doc, 'rows.0.tags'>>().toEqualTypeOf<string[] | null | undefined>();
    expectTypeOf<FieldValue<Doc, 'meta.by'>>().toEqualTypeOf<string>();
  });

  it('rejects invalid paths at compile time', () => {
    // @ts-expect-error "user.address.nope" is not a valid path
    const _bad: FieldPath<NestedShape> = 'user.address.nope';
    void _bad;
  });
});

interface TreeNode {
  label: string;
  tags: string[];
  pair: [{ xs: number[] }, string];
  children?: TreeNode[] | null;
}

describe('ArrayFieldPath / ArrayItem (type-level)', () => {
  it('accepts optional and nullable arrays, as generated DTOs declare them', () => {
    expectTypeOf<'children'>().toExtend<ArrayFieldPath<TreeNode>>();
    expectTypeOf<'tags'>().toExtend<ArrayFieldPath<TreeNode>>();
    expectTypeOf<ArrayItem<TreeNode, 'children'>>().toEqualTypeOf<TreeNode>();
  });

  it('follows a type that nests itself', () => {
    expectTypeOf<'children.0.children'>().toExtend<ArrayFieldPath<TreeNode>>();
    expectTypeOf<'children.0.children.3.tags'>().toExtend<ArrayFieldPath<TreeNode>>();
    expectTypeOf<ArrayItem<TreeNode, 'children.0.children'>>().toEqualTypeOf<TreeNode>();
  });

  it('reaches arrays inside tuples', () => {
    expectTypeOf<'pair.0.xs'>().toExtend<ArrayFieldPath<TreeNode>>();
    expectTypeOf<ArrayItem<TreeNode, 'pair.0.xs'>>().toEqualTypeOf<number>();
  });

  it('rejects paths that do not hold an array', () => {
    // @ts-expect-error "label" holds a string
    const _scalar: ArrayFieldPath<TreeNode> = 'label';
    // @ts-expect-error "children.0" is one row, not the array
    const _row: ArrayFieldPath<TreeNode> = 'children.0';
    void _scalar;
    void _row;
  });

  it('covers paths across a large self-nesting generated DTO', () => {
    expectTypeOf<'children.0.many0'>().toExtend<ArrayFieldPath<GeneratedDto0>>();
    expectTypeOf<'one1.many0.0.children'>().toExtend<ArrayFieldPath<GeneratedDto0>>();
    expectTypeOf<ArrayItem<GeneratedDto0, 'children.0.many0'>>().toEqualTypeOf<GeneratedDto1>();
  });
});

describe('getAtPath / setAtPath (runtime)', () => {
  it('reads nested paths', () => {
    const obj = { user: { address: { city: 'Hanoi' } } };
    expect(getAtPath(obj, 'user.address.city')).toBe('Hanoi');
  });

  it('reads array-index paths', () => {
    const obj = { items: [{ name: 'a' }, { name: 'b' }] };
    expect(getAtPath(obj, 'items.1.name')).toBe('b');
  });

  it('returns undefined for missing paths', () => {
    expect(getAtPath({ a: 1 }, 'a.b.c')).toBeUndefined();
    expect(getAtPath(null, 'a')).toBeUndefined();
  });

  it('writes nested paths on an existing object', () => {
    const obj: { user: { address: { city: string } } } = {
      user: { address: { city: 'Hanoi' } },
    };
    setAtPath(obj, 'user.address.city', 'Saigon');
    expect(obj.user.address.city).toBe('Saigon');
  });

  it('writes array-index paths on an existing array', () => {
    const obj: { items: { name: string }[] } = {
      items: [{ name: 'a' }, { name: 'b' }],
    };
    setAtPath(obj, 'items.1.name', 'B');
    expect(obj.items[1]!.name).toBe('B');
  });

  it('creates intermediate containers when missing', () => {
    const obj: Record<string, unknown> = {};
    setAtPath(obj, 'user.address.city', 'Hanoi');
    expect(obj).toEqual({ user: { address: { city: 'Hanoi' } } });
  });

  it('creates arrays when next segment is numeric', () => {
    const obj: Record<string, unknown> = {};
    setAtPath(obj, 'items.0.name', 'a');
    expect(obj).toEqual({ items: [{ name: 'a' }] });
  });
});
