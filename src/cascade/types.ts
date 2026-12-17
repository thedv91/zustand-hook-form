export type PathInput = string | ReadonlyArray<string | number>;

export type Patch = Record<string, unknown>;

/**
 * Autocomplete-friendly path type for `deps` / `writes`. Suggests top-level keys
 * of `S` while still accepting dotted paths (`'commission.businessPartnerId'`).
 */
export type DepPath<S> = (keyof S & string) | (string & {});

export type UserEditEvent = {
  kind: 'USER_EDIT';
  path: PathInput;
  value: unknown;
  reason?: string;
};

export type LoadEvent<S = unknown> = {
  kind: 'LOAD';
  values: S;
  reason?: string;
};

export type BatchEdit = { path: PathInput; value: unknown };

export type BatchEvent = {
  kind: 'BATCH';
  edits: ReadonlyArray<BatchEdit>;
  reason?: string;
};

/**
 * Re-run the rules that depend on `paths` without claiming user ownership of
 * those paths. The trigger for a structural change that already committed its
 * own value (a `useFieldArray` append/remove) and now needs dependent fields
 * recomputed, including fields inside the changed array.
 */
export type NotifyEvent = {
  kind: 'NOTIFY';
  paths: ReadonlyArray<PathInput>;
  reason?: string;
};

export type CascadeEvent<S = unknown> = UserEditEvent | LoadEvent<S> | BatchEvent | NotifyEvent;

export type RuleContext<S> = {
  /** State before this dispatch, for "did the user still hold the old default?" checks. */
  prev: S;
  /**
   * Whether `path` (or an ancestor/descendant) changed earlier in this dispatch.
   * Lets a rule with several triggers answer only the one that fired. Always
   * true on LOAD.
   */
  touched: (path: DepPath<S>) => boolean;
};

export type RuleCompute<S> = (state: S, ctx: RuleContext<S>) => Partial<S> | void;

export type RuleOptions<S = unknown> = {
  /** Shown in `writers`, `onPatch` and error reports. Always set it. */
  name: string;
  /**
   * Paths the rule reads. It runs when one of them (or an ancestor/descendant)
   * changed in the dispatch. Declare arrays at the parent: `'commissions'`
   * covers every `commissions.N.*` edit.
   */
  deps: ReadonlyArray<DepPath<S>>;
  /**
   * Paths the rule may write. Every path has exactly one owner across the rule
   * set, which the orchestrator checks when it is created. A patch key outside
   * these paths is reported and dropped.
   */
  writes: ReadonlyArray<DepPath<S>>;
  compute: RuleCompute<S>;
  /** Also run on LOAD. Off by default: loaded values are the source of truth. */
  runOnLoad?: boolean;
};

export type Rule<S> = {
  name: string;
  runOnLoad: boolean;
  compute: RuleCompute<S>;
  deps: ReadonlySet<string>;
  writes: ReadonlySet<string>;
};

export type PatchInfo = {
  rule: string;
  path: string;
  prev: unknown;
  next: unknown;
};

export type DispatchSummary<S> = {
  state: S;
  /** path → rule name, or `'__user__'` for the edit itself. */
  writers: Record<string, string>;
};

export type Middleware<S> = {
  onBeforeDispatch?: (event: CascadeEvent<S>, state: S) => void;
  onPatch?: (info: PatchInfo) => void;
  onAfterDispatch?: (result: DispatchSummary<S>, prev: S) => void;
};

export type SubscriberInfo = { path: string; value: unknown };
export type Subscriber = (info: SubscriberInfo) => void;

export type RuleErrorInfo =
  | { ruleName: string; phase: 'dispatch'; error: unknown }
  | { ruleName: string; phase: 'undeclared-write'; path: string };
