import type { View } from '../types.ts';
import { Curve } from './curve.tsx';
import { Heights } from './heights.tsx';

export function Figure({ view }: { view: View }) {
  return view.kind === 'curve' ? <Curve view={view} /> : <Heights view={view} />;
}
