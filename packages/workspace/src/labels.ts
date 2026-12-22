import type { ParamDefinition, ParamValue, PartDefinition } from '@livebench/catalog';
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

/** The name, then the real part's name or the values that matter most. */
export function labelLines(part: Part, definition: PartDefinition): string[] {
  const values = (definition.label ?? []).flatMap((id) => {
    const param = definition.params.find((candidate) => candidate.id === id);
    const text = param && id in part.params ? formatParam(param, part.params[id]) : '';
    return text ? [text] : [];
  });
  const detail = [...(part.preset ? [part.preset] : []), ...values].join('  ');
  return [part.name, ...(detail ? [detail] : [])];
}
