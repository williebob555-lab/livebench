import type { Work } from '../types.ts';

export const milliamps: Work['unit'] = { name: 'mA', base: 'A', size: 1e-3 };
export const volts: Work['unit'] = { name: 'V', base: 'V', size: 1 };
export const ohms: Work['unit'] = { name: 'Ω', base: 'Ω', size: 1 };
export const kilohms: Work['unit'] = { name: 'kΩ', base: 'Ω', size: 1e3 };
export const milliseconds: Work['unit'] = { name: 'ms', base: 's', size: 1e-3 };
export const seconds: Work['unit'] = { name: 's', base: 's', size: 1 };
export const hertz: Work['unit'] = { name: 'Hz', base: 'Hz', size: 1 };
export const microfarads: Work['unit'] = { name: 'µF', base: 'F', size: 1e-6 };
export const milliwatts: Work['unit'] = { name: 'mW', base: 'W', size: 1e-3 };
export const watts: Work['unit'] = { name: 'W', base: 'W', size: 1 };
export const percent: Work['unit'] = { name: '%', base: '%', size: 1 };
