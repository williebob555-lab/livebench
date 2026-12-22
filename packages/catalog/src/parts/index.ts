import { Catalog } from '../catalog.ts';
import { audioFile, audioInput, audioOutput } from './audio-io.ts';
import { ground } from './ground.ts';
import { multimeter, oscilloscope, powerSupply } from './instruments.ts';
import { capacitor, inductor, resistor } from './passive.ts';

export const catalog = new Catalog([
  ground,
  resistor,
  capacitor,
  inductor,
  powerSupply,
  oscilloscope,
  multimeter,
  audioInput,
  audioFile,
  audioOutput,
]);
