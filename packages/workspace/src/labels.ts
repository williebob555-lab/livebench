import {
  effectiveParams,
  type ParamDefinition,
  type ParamValue,
  type PartDefinition,
} from '@livebench/catalog';
import type { Part } from '@livebench/document';
import { formatQuantity } from '@livebench/ui';

export function formatParam(param: ParamDefinition, value: ParamValue | undefined): string {
  if (param.kind === 'number') {
    return typeof value === 'number' ? formatQuantity(value, param.unit) : '';
  }
  if (param.kind === 'choice') {
    return param.options.find((option) => option.value === value)?.label ?? String(value ?? '');
  }
  return value ? 'On' : 'Off';
}

/** For use inside a sentence. Abbreviations such as 'NPN' keep their capitals. */
export const inSentence = (name: string): string =>
  /^[A-Z][a-z]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name;

/** The name, then the real part's name or the values that matter most. */
export function labelLines(part: Part, definition: PartDefinition): string[] {
  const values = effectiveParams(definition, part);
  const label = definition.labelFor?.(values) ?? definition.label ?? [];
  const shown = label.flatMap((id) => {
    const param = definition.params.find((candidate) => candidate.id === id);
    // A real part's name already says what its values are, except where they were changed.
    const matters = part.preset === undefined || id in part.params;
    const text = param && matters ? formatParam(param, values[id]) : '';
    return text ? [text] : [];
  });
  const detail = [...(part.preset ? [part.preset] : []), ...shown].join('  ');
  return [part.name, ...(detail ? [detail] : [])];
}
