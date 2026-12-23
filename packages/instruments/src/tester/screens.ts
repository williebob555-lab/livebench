import type { TesterContact, TesterDiode, TesterFinding } from '@livebench/protocol';
import { formatQuantity } from '@livebench/ui';
import { COLUMNS, Lcd, LETTER } from './lcd.ts';
import { breakdownOf } from './words.ts';

const { height: LINE, width: LETTER_WIDTH } = LETTER;
/** Where the second column begins, beside a drawing of a transistor. */
const BESIDE = 52;

const value = (amount: number, unit: string, digits = 3): string =>
  formatQuantity(amount, unit, digits)
    .replace(/[\s\u202f\u00a0]/g, '')
    .replace('\u2212', '-');

/** While it measures. A fresh 9 V block runs it. */
export function testingScreen(): Lcd {
  const lcd = new Lcd();
  lcd.text('Battery 9.0V OK', 0, 0);
  lcd.text('Testing...', 0, 2 * LINE);
  return lcd;
}

export function resultScreen(finding: TesterFinding): Lcd {
  const lcd = new Lcd();
  const lines = (...texts: string[]) =>
    texts.forEach((text, index) => {
      lcd.text(text, 0, (index + 1) * LINE);
    });
  switch (finding.kind) {
    case 'unknown':
      lcd.text('?', 98, 0, 3);
      lcd.text('No, unknown', 0, 0);
      lcd.text('or damaged', 0, LINE);
      lcd.text('part', 0, 2 * LINE);
      break;
    case 'cell':
      lcd.text('Cell!', 0, 0);
      lines(value(finding.volts, 'V'), `+ at ${finding.plus}, - at ${finding.minus}`);
      break;
    case 'resistors': {
      const parts = chain(finding.resistors.map(({ contacts }) => contacts));
      drawChain(
        lcd,
        parts.path,
        parts.order.map(() => resistor),
      );
      lines(...parts.order.map((index) => value(finding.resistors[index]?.ohms ?? 0, 'Ω', 4)));
      break;
    }
    case 'inductor':
      drawChain(lcd, finding.contacts, [coil]);
      lines(`L=${value(finding.henries, 'H')}`, `R=${value(finding.ohms, 'Ω')}`);
      break;
    case 'capacitor':
      drawChain(lcd, finding.contacts, [plates]);
      lines(
        `C=${value(finding.farads, 'F', 4)}`,
        ...(finding.esr === null ? [] : [`ESR=${finding.esr.toFixed(2)}Ω`]),
      );
      break;
    case 'diodes':
      drawDiodes(lcd, finding.diodes);
      break;
    case 'bipolar': {
      const { npn, emitter, base, collector } = finding;
      lcd.text(npn ? 'NPN' : 'PNP', 0, 0);
      pins(lcd, 'EBC', [emitter, base, collector]);
      drawBipolar(lcd, finding);
      beside(lcd, `hFE=${finding.gain.toFixed(0)}`, `Uf=${value(finding.volts, 'V')}`);
      break;
    }
    case 'mosfet': {
      const { nChannel, gate, drain, source, diode } = finding;
      lcd.text(nChannel ? 'N-MOS' : 'P-MOS', 0, 0);
      pins(lcd, 'GDS', [gate, drain, source]);
      drawFet(lcd, finding, true);
      beside(
        lcd,
        `Vt=${value(finding.threshold, 'V')}`,
        `C=${value(finding.farads, 'F')}`,
        ...(diode === null ? [] : [`Uf=${value(diode, 'V')}`]),
      );
      break;
    }
    case 'jfet': {
      const { nChannel, gate, drain, source } = finding;
      lcd.text(nChannel ? 'N-JFET' : 'P-JFET', 0, 0);
      pins(lcd, 'GDS', [gate, drain, source]);
      drawFet(lcd, finding, false);
      beside(lcd, `I=${value(finding.amps, 'A')}`, `Vgs=${value(finding.gateVolts, 'V', 2)}`);
    }
  }
  return lcd;
}

const pins = (lcd: Lcd, names: string, contacts: TesterContact[]) => {
  const text = `${names}=${contacts.join('')}`;
  lcd.text(text, COLUMNS - text.length * LETTER_WIDTH, 0);
};

const beside = (lcd: Lcd, ...texts: string[]) =>
  texts.forEach((text, index) => {
    lcd.text(text, BESIDE, (index + 1) * LINE);
  });

/** Puts two parts with a contact in common in a row. `order` tells which part comes first. */
export function chain(parts: [TesterContact, TesterContact][]): {
  path: TesterContact[];
  order: number[];
} {
  const [first, second] = parts;
  if (!first) return { path: [], order: [] };
  if (!second) return { path: first, order: [0] };
  const shared = first.find((contact) => second.includes(contact)) ?? first[1];
  const other = ([a, b]: [TesterContact, TesterContact]) => (a === shared ? b : a);
  const [from, to] = [other(first), other(second)];
  // The lower number is on the left.
  return from < to
    ? { path: [from, shared, to], order: [0, 1] }
    : { path: [to, shared, from], order: [1, 0] };
}

type Draw = (lcd: Lcd, x: number, isForward: boolean) => void;
/** Room for one symbol between two contacts. */
const SPAN = 40;
const MIDDLE = 8;

/** Contacts as numbers in one line, with a symbol between each two. */
function drawChain(
  lcd: Lcd,
  path: TesterContact[],
  symbols: Draw[],
  forward: boolean[] = [],
): void {
  path.forEach((contact, index) => {
    const x = index * (SPAN + LETTER_WIDTH);
    lcd.text(String(contact), x, 0);
    symbols[index]?.(lcd, x + LETTER_WIDTH, forward[index] ?? true);
  });
}

const wires = (lcd: Lcd, x: number, from: number, to: number) => {
  lcd.box(x + 2, MIDDLE, from - 2, 1);
  lcd.box(x + to, MIDDLE, SPAN - to - 2, 1);
};

const resistor: Draw = (lcd, x) => {
  wires(lcd, x, 10, 30);
  lcd.frame(x + 10, MIDDLE - 4, 21, 9);
};
const plates: Draw = (lcd, x) => {
  wires(lcd, x, 17, 23);
  lcd.box(x + 16, MIDDLE - 6, 2, 13);
  lcd.box(x + 22, MIDDLE - 6, 2, 13);
};
const coil: Draw = (lcd, x) => {
  wires(lcd, x, 8, 32);
  for (let turn = 0; turn < 4; turn += 1) {
    for (let angle = 0; angle <= 180; angle += 12) {
      const radians = (angle * Math.PI) / 180;
      const centre = x + 11 + turn * 6;
      lcd.dot(centre - 3 * Math.cos(radians), MIDDLE - 5 * Math.sin(radians));
    }
  }
};
const diode: Draw = (lcd, x, isForward) => {
  wires(lcd, x, 15, 25);
  lcd.arrow(isForward ? x + 15 : x + 25, MIDDLE, isForward ? 10 : -10, 0, 6);
  lcd.box(isForward ? x + 25 : x + 14, MIDDLE - 6, 2, 13);
};

function drawDiodes(lcd: Lcd, diodes: TesterDiode[]): void {
  const volts = ({ volts }: TesterDiode) => value(volts, 'V');
  if (diodes.length > 2 || breakdownOf(diodes) !== null) {
    // They do not fit into a line. The arrow is the direction of the current.
    diodes.slice(0, 4).forEach((its, index) => {
      lcd.text(`${its.anode}>${its.cathode} Uf=${volts(its)}`, 0, index * LINE);
    });
    return;
  }
  const { path, order } = chain(diodes.map(({ anode, cathode }) => [anode, cathode]));
  const ordered = order.flatMap((index) => diodes[index] ?? []);
  drawChain(
    lcd,
    path,
    ordered.map(() => diode),
    ordered.map(({ anode }, index) => path[index] === anode),
  );
  const [only, ...others] = ordered;
  if (!only) return;
  if (others.length > 0) {
    ordered.forEach((its, index) => {
      lcd.text(`Uf=${volts(its)}`, 0, (index + 1) * LINE);
    });
    return;
  }
  lcd.text(`Uf=${volts(only)}`, 0, LINE);
  if (only.farads > 0) lcd.text(`C=${value(only.farads, 'F', 2)}`, 0, 2 * LINE);
}

/** The three contacts beside a transistor: on the left, and on the right above and below. */
function drawEnds(lcd: Lcd, left: number, above: number, below: number): void {
  lcd.text(String(left), 0, 32);
  lcd.text(String(above), 38, 16);
  lcd.text(String(below), 38, 48);
}

function drawBipolar(
  lcd: Lcd,
  { npn, base, collector, emitter }: Extract<TesterFinding, { kind: 'bipolar' }>,
): void {
  drawEnds(lcd, base, collector, emitter);
  lcd.box(9, 40, 11, 1);
  lcd.box(20, 31, 2, 19);
  lcd.line(22, 37, 33, 28);
  lcd.box(33, 21, 1, 8);
  lcd.line(22, 43, 33, 52);
  lcd.box(33, 52, 1, 8);
  if (npn) lcd.arrow(26, 46.3, 7, 5.7, 3.4);
  else lcd.arrow(30, 49.5, -7, -5.7, 3.4);
}

/** With an insulated gate, or one that touches the channel. */
function drawFet(
  lcd: Lcd,
  { nChannel, gate, drain, source }: Extract<TesterFinding, { kind: 'mosfet' | 'jfet' }>,
  isInsulated: boolean,
): void {
  drawEnds(lcd, gate, drain, source);
  const channel = isInsulated ? 21 : 19;
  if (isInsulated) {
    lcd.box(9, 40, 8, 1);
    lcd.box(17, 31, 1, 19);
    for (const y of [30, 37, 45]) lcd.box(channel, y, 2, 6);
    lcd.box(23, 40, 10, 1);
    lcd.box(33, 40, 1, 20);
    if (nChannel) lcd.arrow(30, 40, -6, 0, 3);
    else lcd.arrow(25, 40, 6, 0, 3);
  } else {
    lcd.box(9, 40, 10, 1);
    lcd.box(channel, 30, 2, 21);
    if (nChannel) lcd.arrow(12, 40, 6, 0, 3);
    else lcd.arrow(17, 40, -6, 0, 3);
  }
  lcd.box(channel + 2, 32, 33 - channel - 1, 1);
  lcd.box(33, 21, 1, 12);
  lcd.box(channel + 2, 48, 33 - channel - 1, 1);
  lcd.box(33, 48, 1, 12);
}
