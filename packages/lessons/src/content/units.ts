import type { Work } from '../types.ts';

export const milliamps: Work['unit'] = { name: 'mA', base: 'A', size: 1e-3 };
export const volts: Work['unit'] = { name: 'V', base: 'V', size: 1 };
export const ohms: Work['unit'] = { name: 'Ω', base: 'Ω', size: 1 };
export const kilohms: Work['unit'] = { name: 'kΩ', base: 'Ω', size: 1e3 };
