import type { BenchContext, BenchModule } from '@livebench/module';
import { BookOpenText } from 'lucide-react';
import { sheetFor } from './library.ts';
import { openSheet, PANEL } from './state.ts';
import { SheetPanel } from './ui/panel.tsx';

export * from './library.ts';

/** The selected part, if it is the only one. */
function selectedPart(context: BenchContext) {
  const document = context.circuit.get()?.get();
  const parts = [...context.selection.get()].flatMap((id) => document?.parts[id] ?? []);
  return parts.length === 1 ? parts[0] : undefined;
}

/** Data sheets of the real parts, beside the circuit they are used in. */
export const dataSheets: BenchModule = {
  id: 'datasheets',
  panels: [
    {
      id: PANEL,
      title: 'Data sheet',
      component: SheetPanel,
      placement: 'closed',
      opens: 'right',
      size: 500,
      minimumWidth: 340,
    },
  ],
  dataSheets: {
    has: (type, preset) => sheetFor(type, preset) !== undefined,
    open(context, type, preset) {
      openSheet.set(sheetFor(type, preset)?.id ?? null);
      context.showPanel(PANEL);
    },
  },
  commands: [
    {
      id: 'datasheets.open',
      title: 'Data sheet',
      description:
        'Shows the limits, pins, curves and uses of the selected part. Without one, lists all data sheets.',
      icon: BookOpenText,
      keywords: ['datasheet', 'pinout', 'limits', 'ratings', 'specifications', 'reference'],
      shortcut: 'I',
      menu: { name: 'Help', group: 1 },
      enabled: (context) => context.circuit.get() !== null,
      run(context) {
        const part = selectedPart(context);
        if (part) context.dataSheets.open(part.type, part.preset);
        else {
          openSheet.set(null);
          context.showPanel(PANEL);
        }
      },
    },
  ],
};
