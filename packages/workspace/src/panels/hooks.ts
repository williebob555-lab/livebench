import { useBench } from '@livebench/module';
import { type Readable, useObservable } from '@livebench/ui';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { type Editor, editorFor } from '../editor.ts';
import { SteadyReadings } from '../live/steady.ts';

export const useEditor = (): Editor => editorFor(useBench());

const nothing = () => () => {};

/** The open circuit, or null on the start screen. */
export function useDocument() {
  const store = useObservable(useBench().circuit);
  return useSyncExternalStore(store?.subscribe ?? nothing, () => store?.get() ?? null);
}

/** The newest readings, a few times a second. Null while nothing is simulated. */
export function useLive() {
  const editor = useEditor();
  useObservable(editor.pulse as Readable<number>);
  const readings = editor.view?.readings;
  const frame = editor.view?.frame;
  return readings && frame ? { readings, frame } : null;
}

/** Keeps the numbers of one panel readable while the values behind them move. */
export function useSteady(): SteadyReadings {
  const document = useDocument();
  const [steady] = useState(() => new SteadyReadings());
  useEffect(() => {
    if (document) steady.disturb();
  }, [document, steady]);
  return steady;
}
