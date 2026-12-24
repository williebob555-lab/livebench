import { Catalog } from '../catalog.ts';
import { opamp, pentode, triode } from './amplifiers.ts';
import { centerTappedTransformer, fuse, lamp, loudspeaker, transformer } from './audio.ts';
import { audioFile, audioInput, audioOutput } from './audio-io.ts';
import { breadboard, breadboardFull, breadboardMini } from './breadboard.ts';
import { comparator, dualComparator } from './comparators.ts';
import { componentTester } from './component-tester.ts';
import { pinHeader, screwTerminal2, screwTerminal3 } from './connectors.ts';
import {
  changeoverSwitch,
  potentiometer,
  pushButton,
  relay,
  toggleSwitch,
  trimmer,
} from './controls.ts';
import {
  dipSwitch4,
  dipSwitch8,
  ledBar,
  logicClock,
  logicToggle,
  sevenSegmentAnode,
  sevenSegmentCathode,
} from './digital-io.ts';
import { diode, led, schottky, zener } from './diodes.ts';
import {
  andGate,
  bufferGate,
  nandGate,
  norGate,
  notGate,
  orGate,
  xnorGate,
  xorGate,
} from './gates.ts';
import { ground } from './ground.ts';
import { multimeter, oscilloscope, powerSupply } from './instruments.ts';
import { lm386, negativeRegulator, regulator, timer555 } from './integrated.ts';
import { logicAnalyzer } from './logic-analyzer.ts';
import { logicBlockChips, logicGateChips } from './logic-chips.ts';
import { dualOpamp, quadOpamp } from './op-amp-chips.ts';
import {
  capacitor,
  crystal,
  electrolyticCapacitor,
  inductor,
  photoresistor,
  resistor,
} from './passive.ts';
import { perfboards } from './perfboard.ts';
import { dynamicMicrophone, electretMicrophone, guitarPickup } from './pickups.ts';
import {
  driverArray,
  multivibrator,
  optocoupler,
  shuntReference,
  switchingController,
} from './power-chips.ts';
import { battery, currentSource, signalSource, voltageSource } from './sources.ts';
import { njfet, nmos, npn, pjfet, pmos, pnp } from './transistors.ts';
import { unmarkedTransistorA, unmarkedTransistorB, wornCapacitor } from './unmarked.ts';

/** In the order they are listed to the user, most used first within each category. */
export const catalog = new Catalog([
  ground,
  battery,
  voltageSource,
  currentSource,
  resistor,
  capacitor,
  electrolyticCapacitor,
  inductor,
  photoresistor,
  crystal,
  transformer,
  centerTappedTransformer,
  diode,
  led,
  zener,
  schottky,
  npn,
  pnp,
  nmos,
  pmos,
  njfet,
  pjfet,
  opamp,
  dualOpamp,
  quadOpamp,
  comparator,
  dualComparator,
  regulator,
  negativeRegulator,
  shuntReference,
  timer555,
  multivibrator,
  optocoupler,
  driverArray,
  switchingController,
  logicToggle,
  logicClock,
  dipSwitch4,
  dipSwitch8,
  ledBar,
  sevenSegmentCathode,
  sevenSegmentAnode,
  andGate,
  orGate,
  notGate,
  nandGate,
  norGate,
  xorGate,
  xnorGate,
  bufferGate,
  ...logicGateChips,
  ...logicBlockChips,
  potentiometer,
  trimmer,
  toggleSwitch,
  changeoverSwitch,
  pushButton,
  relay,
  screwTerminal2,
  screwTerminal3,
  pinHeader,
  fuse,
  lamp,
  signalSource,
  loudspeaker,
  electretMicrophone,
  dynamicMicrophone,
  guitarPickup,
  lm386,
  triode,
  pentode,
  breadboard,
  breadboardFull,
  breadboardMini,
  ...perfboards,
  powerSupply,
  oscilloscope,
  logicAnalyzer,
  componentTester,
  multimeter,
  audioInput,
  audioFile,
  audioOutput,
  unmarkedTransistorA,
  unmarkedTransistorB,
  wornCapacitor,
]);
