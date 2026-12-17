import { deepEqual } from '../core/paths';
import type { RegisterOptions } from './types';

type InputLike = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isInputLike(el: unknown): el is InputLike {
  return typeof HTMLElement !== 'undefined' && el instanceof HTMLElement && 'value' in el;
}

const isCheckbox = (el: InputLike): el is HTMLInputElement => el.type === 'checkbox';
const isRadio = (el: InputLike): el is HTMLInputElement => el.type === 'radio';
const isFile = (el: InputLike): el is HTMLInputElement => el.type === 'file';
const isMultiSelect = (el: InputLike): el is HTMLSelectElement => el.type === 'select-multiple';

/** The value a change event carries: `checked` for a checkbox, `target.value` for an input, or the argument itself. */
export function getEventValue(event: unknown): unknown {
  if (event && typeof event === 'object' && 'target' in event) {
    const target = (event as { target: unknown }).target;
    if (target && typeof target === 'object') {
      const t = target as { type?: unknown; checked?: unknown; value?: unknown };
      return t.type === 'checkbox' ? t.checked : t.value;
    }
  }
  return event;
}

/** Reads a registered field from its DOM elements (radios and checkbox groups share one name). */
export function readElements(
  elements: ReadonlySet<unknown>,
  options: RegisterOptions<any> | undefined
): unknown {
  const inputs = [...elements].filter(isInputLike);
  const [first] = inputs;
  if (!first) return undefined;

  let raw: unknown;
  if (isRadio(first)) {
    raw = (inputs as HTMLInputElement[]).find((el) => el.checked)?.value ?? null;
  } else if (isCheckbox(first)) {
    const boxes = inputs as HTMLInputElement[];
    raw =
      boxes.length > 1
        ? boxes.filter((el) => el.checked).map((el) => el.value)
        : first.checked
          ? first.hasAttribute('value') && first.value !== ''
            ? first.value
            : true
          : false;
  } else if (isMultiSelect(first)) {
    raw = Array.from(first.selectedOptions, (o) => o.value);
  } else if (isFile(first)) {
    raw = first.files;
  } else {
    raw = first.value;
  }

  if (options?.valueAsNumber) return raw === '' ? NaN : Number(raw);
  if (options?.valueAsDate) return raw === '' ? null : new Date(raw as string);
  if (options?.setValueAs) return options.setValueAs(raw);
  return raw;
}

/** Shows a store value in the DOM, unless the DOM already holds it (keeps the caret and a typed "1.").*/
export function writeElements(
  elements: ReadonlySet<unknown>,
  value: unknown,
  options: RegisterOptions<any> | undefined
): void {
  if (deepEqual(readElements(elements, options), value)) return;
  for (const el of elements) {
    if (!isInputLike(el)) continue;
    if (isRadio(el)) el.checked = value != null && el.value === String(value);
    else if (isCheckbox(el)) {
      el.checked = Array.isArray(value)
        ? value.includes(el.value)
        : value === true || (value !== false && value != null && value === el.value);
    } else if (isMultiSelect(el)) {
      const selected = Array.isArray(value) ? value.map(String) : [];
      for (const option of Array.from(el.options))
        option.selected = selected.includes(option.value);
    } else if (!isFile(el)) {
      const text =
        value == null || (typeof value === 'number' && Number.isNaN(value))
          ? ''
          : value instanceof Date
            ? value.toISOString().slice(0, 10)
            : String(value);
      if (el.value !== text) el.value = text;
    }
  }
}

export function focusable(el: unknown): { focus: () => void; select?: () => void } | null {
  if (el && typeof el === 'object' && typeof (el as { focus?: unknown }).focus === 'function') {
    return el as { focus: () => void; select?: () => void };
  }
  return null;
}
