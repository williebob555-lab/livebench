import { engineModel } from './models.ts';
import { dualInLine } from './packages.ts';
import type {
  Conductor,
  PartDefinition,
  Point,
  Stroke,
  SymbolDefinition,
  TerminalDefinition,
} from './types.ts';

/** Something drawn inside a chip, between its legs. */
export interface Inside {
  kind: GateKind;
  /** Terminals on the same side of the chip as the output. */
  inputs: string[];
  out: string;
  /** Lets go of the output. It is next to the input. */
  enable?: string;
}

export type GateKind =
  | 'and'
  | 'nand'
  | 'or'
  | 'nor'
  | 'xor'
  | 'xnor'
  | 'not'
  | 'buffer'
  | 'schmitt-not'
  | 'schmitt-nand'
  | 'amplifier';

interface PinoutOptions {
  inside?: readonly Inside[];
  /** More to draw, for a chip whose gates do not fit that pattern. */
  extra?: { conductors: Conductor[]; strokes: Stroke[] };
  /** Terminals that may be left open. */
  optional?: readonly string[];
  /** A terminal's name in words, for chips whose leg names say too little. */
  nameOf?(terminal: string): string;
  /** Written in the middle of a chip that has nothing drawn inside. */
  code?: string;
}

/** Where the legs end, and where the case begins. */
const LEG = 4;
const CASE = 3;

const inverts = (kind: GateKind) =>
  ['nand', 'nor', 'xnor', 'not'].some((end) => kind.endsWith(end));

/** The name of a leg without the slash that marks an input that works while low. */
export const legName = (terminal: string): string => {
  const name = terminal.replace(/^\//, '');
  return (SHORT[name] ?? name).replace('-', '−').toUpperCase();
};

/** For legs whose name in the data sheet does not fit between the two rows. */
const SHORT: Record<string, string> = {
  rc_common: 'RC',
  astable: 'ast',
  'trigger-': 'trg-',
  'trigger+': 'trg+',
  retrigger: 'retrg',
  osc_out: 'osc',
};

/**
 * A chip drawn like the connection diagram in its data sheet: every leg where it really is, seen
 * from above, with what is inside between them. The engine lists the terminals in the order of the
 * legs, so names, places and numbers all follow from the model.
 */
export function pinout(
  model: string,
  { inside = [], extra, optional = [], nameOf, code }: PinoutOptions = {},
): Pick<PartDefinition, 'terminals' | 'symbol' | 'packageFor'> {
  const known = engineModel(model).terminals;
  const numbers = known.map(({ leg }, index) => leg ?? index + 1);
  const count = Math.max(...numbers);
  const side = count / 2;
  // Legs that go nowhere have no terminal.
  const legs = Array.from({ length: count }, (_, index) => {
    const terminal = known[numbers.indexOf(index + 1)];
    return terminal ? terminal.name : null;
  });
  const terminals: TerminalDefinition[] = legs.flatMap((id, index) => {
    if (id === null) return [];
    const isLeft = index < side;
    const row = isLeft ? index : count - 1 - index;
    const { about, role } = known.find(({ name }) => name === id) ?? {};
    return [
      {
        id,
        label: `${nameOf?.(id) ?? id.toUpperCase()} (${index + 1})`,
        ...(about && { help: about.replaceAll('`', '') }),
        ...(role && { role }),
        at: { x: isLeft ? -LEG : LEG, y: 2 * row - side + 1 },
        leaves: isLeft ? ('left' as const) : ('right' as const),
        // An output that nobody listens to is no mistake, and an input that hangs in the air is.
        ...((optional.includes(id) || role === 'output') && { optional: true }),
      },
    ];
  });
  const at = (id: string): Point => {
    const terminal = terminals.find((candidate) => candidate.id === id);
    if (!terminal) throw new Error(`Model '${model}' has no terminal '${id}'`);
    return terminal.at;
  };

  const drawn = inside.map((gate) => drawInside(gate, at));
  const conductors = [...drawn.flatMap((gate) => gate.conductors), ...(extra?.conductors ?? [])];
  const strokes = [...drawn.flatMap((gate) => gate.strokes), ...(extra?.strokes ?? [])];
  const marks: NonNullable<SymbolDefinition['marks']> = [];
  for (const { id, at: leg } of terminals) {
    if (conductors.some(({ from }) => from === id)) continue;
    const out = Math.sign(leg.x);
    conductors.push({ d: `M${leg.x} ${leg.y}H${out * CASE}`, from: id });
    const name = legName(id);
    const width = name.length * 0.38;
    const x = round(out * (CASE - 0.2 - width / 2));
    marks.push({ text: name, at: { x, y: leg.y } });
    if (id.startsWith('/')) {
      const from = round(x - width / 2);
      strokes.push({ d: `M${from} ${leg.y - 0.42}H${round(from + width)}`, weight: 'fine' });
    }
  }
  if (code) marks.push({ text: code, at: { x: 0, y: 0 } });
  const top = side - 0.2;
  return {
    terminals,
    packageFor: () => dualInLine(legs),
    symbol: {
      bounds: { x: -LEG, y: -side, width: 2 * LEG, height: 2 * side },
      conductors,
      strokes: [
        { d: `M-${CASE} -${top}H${CASE}V${top}H-${CASE}Z`, fill: 'body' },
        // The notch shows which end is the top.
        {
          d: `M-0.4 -${top}Q-0.4 ${round(0.4 - top)} 0 ${round(0.4 - top)}Q0.4 ${round(0.4 - top)} 0.4 -${top}`,
        },
        ...strokes,
      ],
      marks,
    },
  };
}

function drawInside({ kind, inputs, out, enable }: Inside, at: (id: string) => Point) {
  const ins = inputs.map(at);
  const end = at(out);
  const side = Math.sign(end.x);
  const rows = ins.map(({ y }) => y);
  const [low, high] = [Math.min(...rows), Math.max(...rows)];
  const middle = (low + high) / 2;
  const back = side * 2.3;
  const tip = side * (inverts(kind) ? 1.1 : 0.75);
  const gate = drawGate(kind, { x: back, y: middle }, tip, inputs.length > 1 ? 1.25 : 0.75);
  const conductors: Conductor[] = inputs.map((id, index) => {
    const { x, y } = ins[index] as Point;
    // Lines meet the hollow back of an OR gate a little further in.
    const reach = /or$/.test(kind) ? back - side * 0.22 : back;
    return { d: `M${x} ${y}H${round(reach)}`, from: id };
  });
  conductors.push({
    d: `M${end.x} ${end.y}H${side * 0.3}V${middle}H${round(gate.out)}`,
    from: out,
  });
  if (enable) {
    const { x, y } = at(enable);
    const across = side * 1.6;
    const edge = middle + Math.sign(y - middle) * 0.42;
    conductors.push({ d: `M${x} ${y}H${across}V${round(edge)}`, from: enable });
  }
  const strokes = [...gate.strokes];
  if (high - low > 2) strokes.push({ d: `M${back} ${low}V${high}` });
  if (kind === 'amplifier') {
    inputs.forEach((id, index) => {
      const { y } = ins[index] as Point;
      const x = back - side * 0.3;
      const inward = y + Math.sign(middle - y) * 0.38;
      strokes.push({ d: `M${round(x - 0.16)} ${inward}H${round(x + 0.16)}`, weight: 'fine' });
      if (id.startsWith('in+')) {
        strokes.push({
          d: `M${round(x)} ${round(inward - 0.16)}V${round(inward + 0.16)}`,
          weight: 'fine',
        });
      }
    });
  }
  return { conductors, strokes };
}

/**
 * A gate that points from the middle of its back to its tip, in the shapes that everyone knows.
 * `out` is where its output begins, behind the ring of an inverting one.
 */
export function drawGate(
  kind: GateKind,
  back: Point,
  tip: number,
  half: number,
): { strokes: Stroke[]; out: number } {
  const forward = Math.sign(tip - back.x);
  const top = back.y - half;
  const bottom = back.y + half;
  const waist = round(back.x + 0.45 * (tip - back.x));
  const strokes: Stroke[] = [];
  if (kind.endsWith('and')) {
    strokes.push({
      d: `M${back.x} ${top}H${waist}Q${tip} ${top} ${tip} ${back.y}Q${tip} ${bottom} ${waist} ${bottom}H${back.x}Z`,
      fill: 'body',
    });
  } else if (kind.endsWith('or')) {
    const hollow = round(back.x + forward * 0.45);
    strokes.push({
      d: `M${back.x} ${top}Q${waist} ${top} ${tip} ${back.y}Q${waist} ${bottom} ${back.x} ${bottom}Q${hollow} ${back.y} ${back.x} ${top}Z`,
      fill: 'body',
    });
    if (kind.startsWith('x')) {
      const behind = round(back.x - forward * 0.3);
      const bend = round(hollow - forward * 0.3);
      strokes.push({ d: `M${behind} ${top}Q${bend} ${back.y} ${behind} ${bottom}` });
    }
  } else {
    strokes.push({
      d: `M${back.x} ${top}L${tip} ${back.y}L${back.x} ${bottom}Z`,
      fill: 'body',
    });
  }
  if (kind.startsWith('schmitt')) {
    const x = back.x + forward * 0.42;
    const y = back.y;
    // The loop of hysteresis: it switches at one level on the way up and at another going down.
    strokes.push({
      d: `M${round(x - 0.3)} ${y + 0.16}H${round(x + 0.12)}V${round(y - 0.16)}H${round(x + 0.3)}M${round(x - 0.12)} ${y + 0.16}V${round(y - 0.16)}H${round(x + 0.12)}`,
      weight: 'fine',
    });
  }
  if (!inverts(kind)) return { strokes, out: tip };
  const centre = round(tip + forward * 0.17);
  strokes.push({
    d: `M${round(centre - 0.17)} ${back.y}A0.17 0.17 0 1 0 ${round(centre + 0.17)} ${back.y}A0.17 0.17 0 1 0 ${round(centre - 0.17)} ${back.y}Z`,
    fill: 'body',
    weight: 'fine',
  });
  return { strokes, out: round(tip + forward * 0.34) };
}

const round = (value: number): number => Number(value.toFixed(3));
