import { useBench } from '@livebench/module';
import { useObservable } from '@livebench/ui';
import { openedFrom } from '../state.ts';

/** To where the lessons were opened. */
export function useWayBack(): { title: string; isWork: boolean; go(): void } {
  const { circuit, showScreen } = useBench();
  const from = useObservable(openedFrom);
  const hasCircuit = useObservable(circuit) !== null;
  return {
    title: from ? `Back to ${from.title}` : hasCircuit ? 'Back to the bench' : 'Start screen',
    isWork: from !== null || hasCircuit,
    go: () => showScreen(from?.id ?? null),
  };
}
