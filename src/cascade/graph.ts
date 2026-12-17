import { pathsIntersect } from './path';
import type { Rule } from './types';

const anyIntersect = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => {
  for (const x of a) for (const y of b) if (pathsIntersect(x, y)) return true;
  return false;
};

function assertSingleOwner<S>(rules: ReadonlyArray<Rule<S>>): void {
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      for (const a of rules[i]!.writes) {
        for (const b of rules[j]!.writes) {
          if (!pathsIntersect(a, b)) continue;
          const where = a === b ? `"${a}"` : `"${a}" and "${b}"`;
          throw new Error(
            `[cascade] rules "${rules[i]!.name}" and "${rules[j]!.name}" both write ${where}. ` +
              'Every path has one owner: merge the rules or split the paths.'
          );
        }
      }
    }
  }
}

/**
 * Orders rules so that every rule runs after the rules whose output it reads
 * (Kahn's algorithm). A rule that reads its own output is fine; a cycle
 * between rules is a construction error.
 */
export function orderRules<S>(rules: ReadonlyArray<Rule<S>>): Rule<S>[] {
  assertSingleOwner(rules);

  const downstream = new Map<Rule<S>, Rule<S>[]>();
  const indegree = new Map<Rule<S>, number>();
  for (const rule of rules) {
    downstream.set(rule, []);
    indegree.set(rule, 0);
  }
  for (const writer of rules) {
    for (const reader of rules) {
      if (writer === reader || !anyIntersect(writer.writes, reader.deps)) continue;
      downstream.get(writer)!.push(reader);
      indegree.set(reader, indegree.get(reader)! + 1);
    }
  }

  const ready = rules.filter((rule) => indegree.get(rule) === 0);
  const ordered: Rule<S>[] = [];
  while (ready.length) {
    const rule = ready.shift()!;
    ordered.push(rule);
    for (const next of downstream.get(rule)!) {
      const left = indegree.get(next)! - 1;
      indegree.set(next, left);
      if (left === 0) ready.push(next);
    }
  }

  if (ordered.length !== rules.length) {
    const stuck = rules.filter((rule) => !ordered.includes(rule)).map((rule) => `"${rule.name}"`);
    throw new Error(
      `[cascade] rules form a cycle: ${stuck.join(', ')}. ` +
        'A rule may read its own output, but two rules cannot feed each other.'
    );
  }
  return ordered;
}
