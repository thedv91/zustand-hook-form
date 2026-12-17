import type { PathInput } from './types';

export {
  deepEqual,
  getAtPath as getIn,
  hasAtPath as hasIn,
  isSelfOrDescendant,
  pathsIntersect,
  setInCopy as setIn,
} from '../core/paths';

export function toPathString(path: PathInput): string {
  if (typeof path === 'string') return path;
  return path.join('.');
}

export function pathOf(...segments: ReadonlyArray<string | number>): string {
  return segments.join('.');
}
