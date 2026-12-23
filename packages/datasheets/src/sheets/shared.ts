import type { Characteristic, Check, Probe, Rating, Source } from '../types.ts';

/** [min, typical, max], with null for what the maker does not state. */
export type Values = readonly [number | null, number | null, number | null];

interface Extra {
  symbol?: string;
  at?: string;
  meaning?: string;
  source?: number;
}

export function measured(
  name: string,
  unit: string,
  [min, typ, max]: Values,
  extra: Extra & { check?: Check } = {},
): Characteristic {
  return {
    name,
    unit,
    ...(min !== null && { min }),
    ...(typ !== null && { typ }),
    ...(max !== null && { max }),
    ...extra,
  };
}

export const limit = (
  name: string,
  unit: string,
  max: number,
  extra: Extra & { min?: number; probe?: Probe } = {},
): Rating => ({ name, unit, max, ...extra });

export const across = (from: string, to: string): Probe => ({ across: [from, to] });

export const power: Probe = { reading: 'power' };
export const temperature: Probe = { reading: 'temperature' };

/** A current as it is written in a data sheet's conditions. */
export function amps(value: number): string {
  if (value >= 1) return `${value} A`;
  if (value >= 1e-3) return `${Number((value * 1e3).toPrecision(4))} mA`;
  return `${Number((value * 1e6).toPrecision(4))} µA`;
}

export const onsemi = (title: string, edition: string, file: string): Source => ({
  maker: 'onsemi',
  title,
  edition,
  url: `https://www.onsemi.com/pdf/datasheet/${file}`,
});

export const ti = (title: string, edition: string, part: string): Source => ({
  maker: 'Texas Instruments',
  title,
  edition,
  url: `https://www.ti.com/lit/ds/symlink/${part}.pdf`,
});

export const vishay = (title: string, edition: string, file: string): Source => ({
  maker: 'Vishay',
  title,
  edition,
  url: `https://www.vishay.com/docs/${file}`,
});

export const st = (title: string, edition: string, part: string): Source => ({
  maker: 'STMicroelectronics',
  title,
  edition,
  url: `https://www.st.com/resource/en/datasheet/${part}.pdf`,
});

export const jscj = (title: string, edition: string, path: string): Source => ({
  maker: 'JSCJ',
  title,
  edition,
  url: `https://www.jscj-elec.com/${path}`,
});
