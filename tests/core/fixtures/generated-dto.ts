// Shaped like openapi-typescript output: every field optional and nullable, DTOs nest each
// other and themselves through `children`. Large enough that filtering every path of it
// through FieldValue costs millions of type instantiations.
export interface GeneratedDto0 {
  f0?: number | null;
  f1?: string | null;
  f2?: boolean | null;
  f3?: number | null;
  f4?: string | null;
  f5?: boolean | null;
  f6?: number | null;
  f7?: string | null;
  f8?: boolean | null;
  f9?: number | null;
  f10?: string | null;
  f11?: boolean | null;
  f12?: number | null;
  f13?: string | null;
  f14?: boolean | null;
  f15?: number | null;
  f16?: string | null;
  f17?: boolean | null;
  f18?: number | null;
  f19?: string | null;
  many0?: GeneratedDto1[] | null;
  one1?: GeneratedDto2;
  children?: GeneratedDto0[] | null;
}
export interface GeneratedDto1 {
  f0?: number | null;
  f1?: string | null;
  f2?: boolean | null;
  f3?: number | null;
  f4?: string | null;
  f5?: boolean | null;
  f6?: number | null;
  f7?: string | null;
  f8?: boolean | null;
  f9?: number | null;
  f10?: string | null;
  f11?: boolean | null;
  f12?: number | null;
  f13?: string | null;
  f14?: boolean | null;
  f15?: number | null;
  f16?: string | null;
  f17?: boolean | null;
  f18?: number | null;
  f19?: string | null;
  many0?: GeneratedDto2[] | null;
  one1?: GeneratedDto3;
  children?: GeneratedDto1[] | null;
}
export interface GeneratedDto2 {
  f0?: number | null;
  f1?: string | null;
  f2?: boolean | null;
  f3?: number | null;
  f4?: string | null;
  f5?: boolean | null;
  f6?: number | null;
  f7?: string | null;
  f8?: boolean | null;
  f9?: number | null;
  f10?: string | null;
  f11?: boolean | null;
  f12?: number | null;
  f13?: string | null;
  f14?: boolean | null;
  f15?: number | null;
  f16?: string | null;
  f17?: boolean | null;
  f18?: number | null;
  f19?: string | null;
  many0?: GeneratedDto3[] | null;
  one1?: GeneratedDto0;
  children?: GeneratedDto2[] | null;
}
export interface GeneratedDto3 {
  f0?: number | null;
  f1?: string | null;
  f2?: boolean | null;
  f3?: number | null;
  f4?: string | null;
  f5?: boolean | null;
  f6?: number | null;
  f7?: string | null;
  f8?: boolean | null;
  f9?: number | null;
  f10?: string | null;
  f11?: boolean | null;
  f12?: number | null;
  f13?: string | null;
  f14?: boolean | null;
  f15?: number | null;
  f16?: string | null;
  f17?: boolean | null;
  f18?: number | null;
  f19?: string | null;
  many0?: GeneratedDto0[] | null;
  one1?: GeneratedDto1;
  children?: GeneratedDto3[] | null;
}
