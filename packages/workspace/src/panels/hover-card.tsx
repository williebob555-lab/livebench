import type { PartControl } from '@livebench/catalog';
import type { Endpoint } from '@livebench/document';
import { useObservable } from '@livebench/ui';
import type { Editor } from '../editor.ts';
import { inSentence, labelLines } from '../labels.ts';
import type { Reading } from '../live/readings.ts';
import type { SteadyReadings } from '../live/steady.ts';
import { useEditor, useLive, useSteady } from './hooks.ts';

/** Reads out whatever is under the pointer, like a probe that is always in the hand. */
export function HoverCard() {
  const editor = useEditor();
  const hover = useObservable(editor.hover);
  const popup = useObservable(editor.popup);
  const live = useLive();
  const steady = useSteady();
  if (!hover || popup) return null;
  const content = describe(editor, hover.hit, live, steady);
  if (!content) return null;
  return (
    <div className="ws-hover" style={{ left: hover.screen.x + 16, top: hover.screen.y + 18 }}>
      <strong>{content.title}</strong>
      {content.text && <p>{content.text}</p>}
      {content.rows.map(([label, value]) => (
        <span key={label} className="ws-hover-row">
          {label}
          <span className="lb-reading">{value}</span>
        </span>
      ))}
      {content.hint && <small>{content.hint}</small>}
    </div>
  );
}

type HitOf = NonNullable<ReturnType<Editor['hover']['get']>>['hit'];

function describe(
  editor: Editor,
  hit: HitOf,
  live: ReturnType<typeof useLive>,
  steady: SteadyReadings,
): { title: string; text?: string; rows: [string, string][]; hint?: string } | null {
  const document = editor.document;
  if (!document) return null;
  // Every thing under the pointer has displays of its own.
  const id = 'id' in hit ? hit.id : `${hit.end.part}/${hit.end.terminal}`;
  const volts = (reading: Reading) => steady.line(`${id} V`, reading, 'V');
  const amperes = (reading: Reading) => steady.line(`${id} A`, reading, 'A');
  if (hit.kind === 'terminal') {
    const part = document.parts[hit.end.part];
    const terminal = part && editor.catalog.terminal(part.type, hit.end.terminal);
    if (!part || !terminal) return null;
    const rows: [string, string][] = [];
    const voltage = live?.readings.voltage(
      live.frame,
      live.readings.terminalNet(part.id, terminal.id),
    );
    const current = live?.readings.terminalCurrent(live.frame, part.id, terminal.id);
    if (voltage) rows.push(['Voltage', volts(voltage)]);
    if (current) rows.push(['Current into part', amperes(current)]);
    const board = editor.catalog.get(part.type)?.board;
    const isHole = board !== undefined;
    const joined = board?.isSoldered ? 'Connected to no other hole' : 'The lit holes are connected';
    return {
      title: isHole ? terminal.label : `${part.name}: ${terminal.label}`,
      ...(terminal.help && { text: terminal.help }),
      rows,
      hint: isHole ? `${joined}. Drag for a wire` : 'Drag to draw a wire',
    };
  }
  if (hit.kind === 'wire') {
    const rows: [string, string][] = [];
    const voltage = live?.readings.voltage(live.frame, live.readings.wireNet(hit.id));
    const current = live?.readings.wireCurrent(live.frame, hit.id);
    if (voltage) rows.push(['Voltage', volts(voltage)]);
    if (current) {
      rows.push(['Current', amperes({ ...current, mean: Math.abs(current.mean) })]);
    }
    const selected = editor.selection.has(hit.id);
    return {
      title: 'Wire',
      rows,
      hint: selected ? 'Drag to move this piece' : 'Drag to branch off. Click to select',
    };
  }
  if (hit.kind === 'lead') {
    const part = document.parts[hit.id];
    const terminal = part && editor.catalog.terminal(part.type, hit.terminal);
    if (!part || !terminal) return null;
    const isPlaced = part.leads?.[hit.terminal] !== undefined;
    const voltage = live?.readings.voltage(
      live.frame,
      live.readings.terminalNet(part.id, terminal.id),
    );
    const touches = part.leads?.[hit.terminal]?.on !== undefined;
    return {
      title: `${part.name}: ${terminal.label}`,
      rows: voltage && touches ? [['Voltage', volts(voltage)]] : [],
      hint: isPlaced
        ? 'Drag it from point to point. Double-click takes it back'
        : 'Drag it onto a wire or a terminal',
    };
  }
  if (hit.kind === 'part' || hit.kind === 'control' || hit.kind === 'broken') {
    const part = document.parts[hit.id];
    const definition = part && editor.catalog.get(part.type);
    if (!part || !definition || definition.face) return null;
    const [name, value] = labelLines(part, definition);
    const rows: [string, string][] = [];
    const drop = voltageAcross(editor, hit.id, live);
    if (drop !== null) {
      rows.push(['Voltage across', steady.number(`${id} across`, drop, 'V')]);
    }
    const power = live?.readings.part(live.frame, part.id, 'power');
    if (power) rows.push(['Power', steady.number(`${id} W`, power.mean, 'W')]);
    const temperature = live?.readings.part(live.frame, part.id, 'temperature');
    if (temperature && temperature.now > 30) {
      rows.push(['Temperature', steady.number(`${id} °C`, temperature.now, '°C')]);
    }
    if (editor.failureOf(part.id)) {
      return {
        title: titleOf(name ?? part.name, inSentence(definition.name), value),
        text: 'It is broken.',
        rows,
        hint:
          hit.kind === 'broken'
            ? 'Click to put in a fresh one'
            : 'Click its red mark to put in a fresh one',
      };
    }
    const hint = hit.kind === 'control' ? HINTS[hit.control.kind] : undefined;
    return {
      title: titleOf(name ?? part.name, inSentence(definition.name), value),
      rows,
      ...(hint ? { hint } : {}),
    };
  }
  return null;
}

const HINTS: Record<PartControl['kind'], string> = {
  slide: 'Drag the handle to change it',
  turn: 'Drag the pointer around to turn the knob',
  push: 'Hold to press',
  pulse: 'Click for one pulse',
  press: 'Click to press it',
  toggle: 'Click to switch',
};

/** For parts with two terminals, the mean voltage from the first to the second. */
export function voltageAcross(
  editor: Editor,
  id: string,
  live: ReturnType<typeof useLive>,
): number | null {
  const part = editor.document?.parts[id];
  const terminals = part && editor.catalog.get(part.type)?.terminals;
  if (!live || terminals?.length !== 2) return null;
  const [a, b] = terminals.map((terminal) => {
    const end: Endpoint = { part: id, terminal: terminal.id };
    return live.readings.voltage(live.frame, live.readings.terminalNet(end.part, end.terminal));
  });
  return a && b ? Math.abs(a.mean - b.mean) : null;
}

/** The name, what it is and its value, without saying anything twice: not "LED LED, red". */
export function titleOf(name: string, kind: string, value: string | undefined): string {
  const isSame = name.toLowerCase() === kind.toLowerCase();
  return `${isSame ? name : `${name} ${kind}`}${value ? `, ${value}` : ''}`;
}
