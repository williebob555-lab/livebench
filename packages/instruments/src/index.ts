import type { BenchModule } from '@livebench/module';
import './instruments.css';
import { MeterPanel } from './meter/meter-panel.tsx';
import { ScopePanel } from './scope/scope-panel.tsx';
import { SupplyPanel } from './supply/supply-panel.tsx';

export const instruments: BenchModule = {
  id: 'instruments',
  panels: [
    {
      id: 'instruments.scope',
      title: 'Oscilloscope',
      component: ScopePanel,
      placement: 'below',
      size: 520,
    },
    {
      id: 'instruments.supply',
      title: 'Power supply',
      component: SupplyPanel,
      placement: 'right',
      size: 360,
    },
    {
      id: 'instruments.meters',
      title: 'Multimeter',
      component: MeterPanel,
      placement: 'closed',
      size: 320,
    },
  ],
};
