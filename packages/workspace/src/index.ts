import type { BenchModule } from '@livebench/module';
import { commands } from './commands.ts';
import { gestures } from './gestures.ts';
import { CircuitReferences } from './live/references.ts';
import { BenchPanel } from './panels/bench-panel.tsx';
import { InspectorPanel } from './panels/inspector-panel.tsx';
import { PartsPanel } from './panels/parts-panel.tsx';

export { Showpiece } from './panels/showpiece.tsx';

/** Building and watching circuits: the bench, the list of parts, and the inspector. */
export const workspaceModule: BenchModule = {
  id: 'workspace',
  panels: [
    {
      id: 'workspace.bench',
      title: 'Bench',
      component: BenchPanel,
      placement: 'centre',
      minimumWidth: 400,
    },
    {
      id: 'workspace.parts',
      title: 'Parts',
      component: PartsPanel,
      placement: 'left',
      size: 250,
      minimumWidth: 240,
    },
    {
      id: 'workspace.inspector',
      title: 'Inspector',
      component: InspectorPanel,
      placement: 'right',
      size: 310,
      minimumWidth: 300,
    },
  ],
  commands,
  gestures: [...gestures],
  start: (context) => new CircuitReferences(context).start(),
};
