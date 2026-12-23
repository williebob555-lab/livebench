import { effectiveParams, type PartDefinition } from '@livebench/catalog';
import type { Part } from '@livebench/document';
import { useBench } from '@livebench/module';
import { formatQuantity } from '@livebench/ui';
import { useEffect, useState } from 'react';

/** Often enough to follow a knob, an exchanged part, or time running backwards past an edit. */
const INTERVAL = 400;

function useRealParams(device: string): Record<string, number> {
  const { core } = useBench();
  const [values, setValues] = useState<Record<string, number>>({});
  useEffect(() => {
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      const found =
        core.status.get() === 'ready'
          ? await core.request('circuit.realParams', { device }).catch(() => ({}))
          : {};
      if (!isCurrent) return;
      setValues((before) => (JSON.stringify(before) === JSON.stringify(found) ? before : found));
      timer = setTimeout(ask, INTERVAL);
    };
    void ask();
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [core, device]);
  return values;
}

/** What a good meter would find on this very part, while parts stray as real ones do. */
export function RealValues({ part, definition }: { part: Part; definition: PartDefinition }) {
  const real = useRealParams(part.id);
  const printed = effectiveParams(definition, part);
  const rows = definition.params.flatMap((param) => {
    const value = real[param.id];
    if (param.kind !== 'number' || value === undefined) return [];
    return [{ param, value, off: strayed(value, Number(printed[param.id])) }];
  });
  if (rows.length === 0) return null;
  return (
    <section>
      <h3 className="lb-section-title">This very part</h3>
      <table className="ws-readings">
        <thead>
          <tr>
            <th scope="col">Really is</th>
            <th scope="col">Value</th>
            <th scope="col">Off by</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ param, value, off }) => (
            <tr key={param.id}>
              <th scope="row" title={param.help}>
                {param.label}
              </th>
              <td>{formatQuantity(value, param.unit, 4)}</td>
              <td>{off}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** In percent, or nothing for values that should be zero, such as the offset of an op-amp. */
export function strayed(value: number, printed: number): string {
  if (!printed) return '–';
  const percent = (value / printed - 1) * 100;
  const sign = percent < 0 ? '−' : '+';
  return `${sign}${Math.abs(percent).toFixed(Math.abs(percent) < 10 ? 1 : 0)}\u202f%`;
}
