import { catalog, defaultParams, type ParamValue } from '@livebench/catalog';
import { type Part, setParam } from '@livebench/document';
import { useBench } from '@livebench/module';
import { useObservable } from '@livebench/ui';
import { useSyncExternalStore } from 'react';

const never = () => () => {};

export interface PartControls {
  part: Part;
  /** Every parameter. The document itself only holds what the user changed. */
  values: Record<string, ParamValue>;
  /** One undo step. `what` completes 'Change … of OUT1'. */
  set(what: string, id: string, value: ParamValue): void;
}

/** The part behind a device on the bench, or null once it is deleted. */
export function usePart(partId: string): PartControls | null {
  const { circuit } = useBench();
  const store = useObservable(circuit);
  const document = useSyncExternalStore(store?.subscribe ?? never, () => store?.get() ?? null);
  const part = document?.parts[partId];
  if (!store || !part) return null;
  const definition = catalog.get(part.type);
  return {
    part,
    values: { ...(definition && defaultParams(definition)), ...part.params },
    set: (what, id, value) =>
      store.edit(`Change ${what} of ${part.name}`, (draft) => setParam(draft, partId, id, value)),
  };
}
