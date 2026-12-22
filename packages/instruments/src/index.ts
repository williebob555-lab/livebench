import { multimeter, oscilloscope, powerSupply } from '@livebench/catalog';
import type { BenchModule } from '@livebench/module';
import './instruments.css';
import { MeterFace } from './meter/meter-face.tsx';
import { HantekFace } from './scope/hantek-face.tsx';
import { KoradFace } from './supply/korad-face.tsx';

export const instruments: BenchModule = {
  id: 'instruments',
  faces: {
    [oscilloscope.type]: HantekFace,
    [powerSupply.type]: KoradFace,
    [multimeter.type]: MeterFace,
  },
};
