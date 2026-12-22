import type { BenchModule } from '@livebench/module';
import { Activity, Gauge, PlugZap } from 'lucide-react';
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
  commands: [
    {
      id: 'instruments.showScope',
      title: 'Show oscilloscope',
      description: 'Opens the scope, which draws voltage over time.',
      icon: Activity,
      keywords: ['scope', 'waveform', 'generator', 'fft', 'spectrum'],
      menu: { name: 'View', group: 2 },
      run: (context) => context.showPanel('instruments.scope'),
    },
    {
      id: 'instruments.showSupply',
      title: 'Show power supply',
      description: 'Opens the bench supply, which sets voltage and current limit.',
      icon: PlugZap,
      keywords: ['psu', 'korad', 'voltage', 'current limit'],
      menu: { name: 'View', group: 2 },
      run: (context) => context.showPanel('instruments.supply'),
    },
    {
      id: 'instruments.showMeters',
      title: 'Show multimeter',
      description: 'Opens the meter, which reads a voltage or current as a number.',
      icon: Gauge,
      keywords: ['dmm', 'voltmeter', 'ammeter'],
      menu: { name: 'View', group: 2 },
      run: (context) => context.showPanel('instruments.meters'),
    },
  ],
};
