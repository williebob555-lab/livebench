import { catalog } from '@livebench/catalog';
import type { Part } from '@livebench/document';
import { terminalKey } from '@livebench/document';
import { type BenchContext, useBench } from '@livebench/module';
import { useObservable } from '@livebench/ui';
import { useEffect, useMemo, useState } from 'react';
import type { DataSheet, Probe } from '../types.ts';

/** Often enough to follow a knob, and slow enough to read. */
const EVERY = 150;

/** The part on the bench that a sheet follows: the selected one, or else the first of its kind. */
export function usePartOnBench(sheet: DataSheet): Part | undefined {
  const bench = useBench();
  const live = useObservable(bench.live);
  const selection = useObservable(bench.selection);
  return useMemo(() => {
    const all = Object.values(live?.document.parts ?? {}).filter((part) => isOne(sheet, part));
    return all.find((part) => selection.has(part.id)) ?? all[0];
  }, [live, selection, sheet]);
}

function isOne(sheet: DataSheet, part: Part): boolean {
  if (sheet.part?.type !== part.type) return false;
  if (sheet.part.preset === undefined) return true;
  return sheet.part.preset === (part.preset ?? catalog.get(part.type)?.defaultPreset);
}

export type Measure = (probe: Probe) => number | undefined;

/** Reads the bench at a part's terminals, several times a second while `part` is there. */
export function useMeasure(part: Part | undefined): Measure {
  const bench = useBench();
  const [, setBeat] = useState(0);
  const id = part?.id;
  useEffect(() => {
    if (id === undefined) return;
    let last = 0;
    return bench.core.frame.subscribe(() => {
      const now = performance.now();
      if (now - last < EVERY) return;
      last = now;
      setBeat((beat) => beat + 1);
    });
  }, [bench, id]);
  return (probe) => (id === undefined ? undefined : measure(bench, id, probe));
}

/** The mean since the previous frame, as a multimeter on DC would show it. */
function measure(bench: BenchContext, part: string, probe: Probe): number | undefined {
  const live = bench.live.get();
  const frame = bench.core.frame.get();
  if (!live || !frame) return undefined;
  if ('across' in probe) {
    const [from, to] = probe.across.map((terminal) => {
      const net = live.compiled.terminalNets.get(terminalKey(part, terminal));
      return net === undefined ? undefined : frame.netMeans[net];
    });
    return from === undefined || to === undefined ? undefined : known(from - to);
  }
  const name = 'reading' in probe ? probe.reading : `current.${terminalIndex(live, part, probe)}`;
  let position = 0;
  for (const [index, device] of live.compiled.netlist.devices.entries()) {
    const names = live.readings[index] ?? [];
    if (device.id === part) {
      const at = names.indexOf(name);
      return at < 0 ? undefined : known(frame.deviceMeans[position + at]);
    }
    position += names.length;
  }
  return undefined;
}

function terminalIndex(
  live: NonNullable<ReturnType<BenchContext['live']['get']>>,
  part: string,
  { into }: { into: string },
): number {
  const definition = catalog.get(live.document.parts[part]?.type ?? '');
  return definition?.terminals.findIndex((terminal) => terminal.id === into) ?? -1;
}

/** After going back past an edit, what did not exist yet reads as NaN. */
const known = (value: number | undefined): number | undefined =>
  value === undefined || Number.isNaN(value) ? undefined : value;
