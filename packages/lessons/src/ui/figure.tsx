import type { View } from '../types.ts';
import { Blocks } from './blocks.tsx';
import { Curve } from './curve.tsx';
import { Filter } from './filter.tsx';
import { Heights } from './heights.tsx';
import { Partials } from './partials.tsx';
import { Traces } from './traces.tsx';

/** Small is for a card: without text and without motion. */
export function Figure({ view, isSmall = false }: { view: View; isSmall?: boolean }) {
  switch (view.kind) {
    case 'heights':
      return <Heights view={view} isSmall={isSmall} />;
    case 'curve':
      return <Curve view={view} />;
    case 'traces':
      return <Traces view={view} isSmall={isSmall} />;
    case 'partials':
      return <Partials view={view} isSmall={isSmall} />;
    case 'blocks':
      return <Blocks view={view} isSmall={isSmall} />;
    case 'filter':
      return <Filter view={view} isSmall={isSmall} />;
  }
}
