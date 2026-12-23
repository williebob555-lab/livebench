import type { BenchModule } from '@livebench/module';
import { LibraryBig } from 'lucide-react';
import './examples.css';
import { EXAMPLES_SCREEN, ExamplesHome, ExamplesScreen } from './gallery.tsx';

export { type Showpiece, showpieces } from './showpieces.ts';

export const examplesModule: BenchModule = {
  id: 'examples',
  screens: [{ id: EXAMPLES_SCREEN, title: 'Ready-made circuits', component: ExamplesScreen }],
  home: [{ id: 'examples.home', component: ExamplesHome }],
  commands: [
    {
      id: 'examples.browse',
      title: 'Ready-made circuits',
      description: 'Working circuits to open, play with and take apart.',
      icon: LibraryBig,
      keywords: ['example', 'template', 'sample', 'demo', 'premade', 'pedal', 'amplifier', 'synth'],
      menu: { name: 'File', group: 1 },
      run: (bench) => bench.showScreen(EXAMPLES_SCREEN),
    },
  ],
};
