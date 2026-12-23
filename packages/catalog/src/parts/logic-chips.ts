import { engineModel, fromModel } from '../models.ts';
import { type GateKind, type Inside, pinout } from '../pinout.ts';
import { gateTable, table, wideGateTable } from '../truth.ts';
import type { PartDefinition, TruthTable } from '../types.ts';

type Drawing = NonNullable<Parameters<typeof pinout>[1]>;
type Units = TruthTable['units'];

interface Chip {
  code: string;
  /** What it is called in lists, after its number. */
  what: string;
  keywords: string[];
  howItWorks: string;
  inDepth: string;
  truth: TruthTable;
  drawing?: Drawing;
}

const FAMILY =
  'It needs 2 to 6 V, usually 5 V, so not a 9 V battery. Give it 100 nF right between its supply legs, and connect every unused input to ground or to the supply.';

function chip({ code, what, keywords, howItWorks, inDepth, truth, drawing }: Chip): PartDefinition {
  const type = `74HC${code}`;
  return {
    type,
    name: type,
    prefix: 'U',
    category: 'logic',
    keywords: [what, 'digital', 'logic', 'chip', '74', '7400 family', ...keywords],
    ...pinout(type, drawing ?? { code }),
    ...fromModel(type, {}),
    truth,
    explanation: {
      summary: engineModel(type).about.replaceAll('`', ''),
      howItWorks,
      inDepth: `${inDepth}\n\n${FAMILY}`,
    },
  };
}

const each = (count: number, inputs: (n: number) => string[], name = 'Gate'): Units =>
  Array.from({ length: count }, (_, index) => ({
    name: `${name} ${index + 1}`,
    inputs: inputs(index + 1),
  }));

/** Gates numbered 1, 2, 3 … with inputs a, b, c … and output y. */
const gates = (kind: GateKind, count: number, letters: string): Inside[] =>
  Array.from({ length: count }, (_, index) => ({
    kind,
    inputs: [...letters].map((letter) => `${index + 1}${letter}`),
    out: `${index + 1}y`,
  }));

const pairs = each(4, (n) => [`${n}a`, `${n}b`]);
const sixes = each(6, (n) => [`${n}a`]);

const quad = (
  code: string,
  kind: GateKind,
  what: string,
  high: (a: boolean, b: boolean) => boolean,
  text: Pick<Chip, 'keywords' | 'howItWorks' | 'inDepth'>,
) =>
  chip({
    code,
    what,
    ...text,
    truth: gateTable(([a, b]) => high(a === true, b === true), pairs),
    drawing: { inside: gates(kind, 4, 'ab') },
  });

const hex = (
  code: string,
  kind: GateKind,
  what: string,
  text: Pick<Chip, 'keywords' | 'howItWorks' | 'inDepth'>,
  truth = gateTable(([a]) => !a, sixes),
) => chip({ code, what, ...text, truth, drawing: { inside: gates(kind, 6, 'a') } });

export const logicGateChips: PartDefinition[] = [
  quad('00', 'nand', 'quad NAND', (a, b) => !(a && b), {
    keywords: ['universal', 'latch'],
    howItWorks:
      'Four separate gates share one supply. This is the first chip of the family and the most useful one, because every other gate can be made from NANDs. Two of them, each feeding the other, form a latch that takes the bounce out of a switch.',
    inDepth:
      'With both inputs joined, a gate is an inverter. With a resistor and a capacitor two of them oscillate, and the remaining input of one starts and stops the tone.',
  }),
  quad('02', 'nor', 'quad NOR', (a, b) => !(a || b), {
    keywords: ['universal', 'latch'],
    howItWorks:
      'Four separate gates share one supply. Mind the legs: here every gate begins with its output, the other way around than in a 74HC00. Two gates, each feeding the other, form a latch that high pulses set and reset.',
    inDepth:
      'Put into the place of a 74HC00 it joins outputs to outputs, and both chips get hot. Swap it only for other chips with these same legs.',
  }),
  hex('04', 'not', 'hex inverter', {
    keywords: ['not', 'invert', 'oscillator'],
    howItWorks:
      'Six inverters in one chip. They turn signals around, sharpen edges, and a row of an odd number of them, closed to a ring, oscillates.',
    inDepth:
      'One of them, with a resistor of a few megohms across it, amplifies a crystal into a clock. For slow signals take the 74HC14, because this one can chatter while its input passes the middle.',
  }),
  hex(
    '05',
    'not',
    'hex inverter, open drain',
    {
      keywords: ['not', 'open collector', 'wired and', 'pull-up'],
      howItWorks:
        'Its outputs can only pull down. While the input is low the output lets go, and a resistor to the supply pulls the line up. Without that resistor you will never see a high level.',
      inDepth:
        'Several such outputs may share one line, which goes low as soon as any of them pulls. That is a wired AND, and it is how I²C and interrupt lines work. A smaller resistor gives faster rises but costs more current.',
    },
    table('A', 'Y', ['H | L', 'L | lets go'], sixes),
  ),
  quad('08', 'and', 'quad AND', (a, b) => a && b, {
    keywords: ['both', 'enable'],
    howItWorks:
      'Four separate gates share one supply. Use one as a valve: a clock on one input only gets through while the other input is high.',
    inDepth:
      'Blocking a clock like this can cut a pulse in half if the other input changes at a bad moment. Counters such as the 74HC163 have enable inputs that avoid it.',
  }),
  chip({
    code: '10',
    what: 'triple NAND with 3 inputs',
    keywords: ['three'],
    howItWorks:
      'Three gates with three inputs each. An output is low only while all three of its inputs are high. An input you do not need goes to the supply.',
    inDepth:
      'Mind gate 1: two of its inputs are at the left, while its third input and its output are across, on legs 13 and 12.',
    truth: wideGateTable(
      'L',
      'H',
      each(3, (n) => [`${n}a`, `${n}b`, `${n}c`]),
    ),
    drawing: {
      inside: gates('nand', 3, 'abc').slice(1),
      extra: {
        conductors: [
          { d: 'M-4 -6H-2.3', from: '1a' },
          { d: 'M-4 -4H-2.3', from: '1b' },
          { d: 'M4 -4H1V-3.2H-2.3', from: '1c' },
          { d: 'M4 -2H.3V-5H-.76', from: '1y' },
        ],
        strokes: [
          { d: 'M-2.3 -6.25H-1.76Q-1.1 -6.25 -1.1 -5Q-1.1 -3.75 -1.76 -3.75H-2.3Z', fill: 'body' },
          { d: 'M-2.3 -3.75V-3.2' },
          {
            d: 'M-1.1 -5A0.17 0.17 0 1 0 -0.76 -5A0.17 0.17 0 1 0 -1.1 -5Z',
            fill: 'body',
            weight: 'fine',
          },
        ],
      },
    },
  }),
  hex('14', 'schmitt-not', 'hex Schmitt inverter', {
    keywords: ['not', 'schmitt trigger', 'hysteresis', 'oscillator', 'debounce'],
    howItWorks:
      'Six inverters that switch at two different levels: the input has to rise to about 2.7 V before the output goes low, and fall to about 1.6 V before it goes high again. Between them nothing changes, so noise and slow edges give one clean step.',
    inDepth:
      'One resistor from output to input and one capacitor from input to ground make an oscillator, because the capacitor is charged and emptied between the two levels. Six such square waves mixed together are the core of many first synthesizers.',
  }),
  chip({
    code: '21',
    what: 'dual AND with 4 inputs',
    keywords: ['four'],
    howItWorks:
      'Two gates with four inputs each. An output is high only while all four of its inputs are high. Legs 3 and 11 are not connected inside.',
    inDepth:
      'It recognizes one number among sixteen: feed it the four bits, each inverted first where the number has a zero.',
    truth: wideGateTable(
      'H',
      'L',
      each(2, (n) => [`${n}a`, `${n}b`, `${n}c`, `${n}d`]),
    ),
    drawing: { unused: [3, 11], inside: gates('and', 2, 'abcd') },
  }),
  chip({
    code: '30',
    what: 'NAND with 8 inputs',
    keywords: ['eight', 'address decoder'],
    howItWorks:
      'One gate with eight inputs. Its output is low only while all eight are high. Legs 9, 10 and 13 are not connected inside.',
    inDepth:
      'It was made to recognize one address among many in small computers. With a counter in front of it, it can end the count at any number and reset it.',
    truth: wideGateTable('L', 'H', [
      { name: 'Gate', inputs: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] },
    ]),
    drawing: {
      unused: [9, 10, 13],
      extra: {
        conductors: [
          ...['a', 'b', 'c', 'd', 'e', 'f'].map((from, row) => ({
            d: `M-4 ${2 * row - 6}H-1`,
            from,
          })),
          { d: 'M4 -2H-1', from: 'h' },
          { d: 'M4 0H-1', from: 'g' },
          { d: 'M4 6H1.6V3H1.14', from: 'y' },
        ],
        strokes: [
          { d: 'M-1 -6V4.25' },
          { d: 'M-1 1.75H-.2Q.8 1.75 .8 3Q.8 4.25 -.2 4.25H-1Z', fill: 'body' },
          { d: 'M.8 3A0.17 0.17 0 1 0 1.14 3A0.17 0.17 0 1 0 .8 3Z', fill: 'body', weight: 'fine' },
        ],
      },
    },
  }),
  quad('32', 'or', 'quad OR', (a, b) => a || b, {
    keywords: ['either', 'any'],
    howItWorks:
      'Four separate gates share one supply. Any high input makes its output high, so it collects signals of which each one should count.',
    inDepth:
      'For signals that are active while low, such as the outputs of a 74HC138, an AND does the collecting: its output goes low as soon as any input does.',
  }),
  quad('132', 'schmitt-nand', 'quad Schmitt NAND', (a, b) => !(a && b), {
    keywords: ['schmitt trigger', 'hysteresis', 'oscillator', 'gated'],
    howItWorks:
      'A 74HC00 with the same legs, whose inputs switch at two different levels like those of the 74HC14. With a resistor and a capacitor each gate oscillates by itself, and its second input starts and stops it.',
    inDepth:
      'Feeding a slow oscillator into the free input of a fast one gives beeps, and a chain of four makes the patterns of simple drum and noise machines.',
  }),
];

const buffers = (code: '125' | '126') => {
  const enable = code === '125' ? '/' : '';
  return chip({
    code,
    what: 'quad three-state buffer',
    keywords: ['tri-state', 'bus', 'driver', 'enable'],
    howItWorks: `Each buffer has its own enable input. While that is ${enable ? 'low' : 'high'} the output follows the input. Otherwise the output lets go completely, as if its wire were cut, and something else may use the line.`,
    inDepth: `Several of them can share one wire, as long as only one is enabled at a time. If two are, one pulls up against the other and both get hot. The ${enable ? '74HC126 is the same with enables that work while high' : '74HC125 is the same with enables that work while low'}.`,
    truth: table(
      `${enable}OE A`,
      'Y',
      enable ? ['L H | H', 'L L | L', 'H X | lets go'] : ['H H | H', 'H L | L', 'L X | lets go'],
      each(4, (n) => [`${enable}${n}oe`, `${n}a`], 'Buffer'),
    ),
    drawing: {
      inside: [1, 2, 3, 4].map((n) => ({
        kind: 'buffer' as const,
        inputs: [`${n}a`],
        out: `${n}y`,
        enable: `${enable}${n}oe`,
      })),
    },
  });
};

const digits = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => from + index);

const HOLDS = 'keeps its bits';

export const logicBlockChips: PartDefinition[] = [
  chip({
    code: '74',
    what: 'dual D flip-flop',
    keywords: ['memory', 'register', 'latch', 'divider', 'toggle'],
    howItWorks:
      'A flip-flop remembers one bit. At the moment its clock rises, it takes over what is at D and shows it at Q until the next rise. In between, D may do what it likes. Preset and clear act at once, while they are low.',
    inDepth:
      'Join /Q to D and it changes with every clock, so its output has half the frequency: exactly one octave lower, with a perfect square wave. That is how octave pedals and divide-down organs work. D must be steady for some nanoseconds around the edge, or the output can hesitate.',
    truth: table(
      '/PRE /CLR CLK D',
      'Q, /Q',
      [
        'L H X X | H, L',
        'H L X X | L, H',
        'L L X X | H, H',
        'H H ↑ H | H, L',
        'H H ↑ L | L, H',
        'H H X X | stays, stays',
      ],
      each(2, (n) => [`/${n}pre`, `/${n}clr`, `${n}clk`, `${n}d`], 'Flip-flop'),
    ),
  }),
  chip({
    code: '174',
    what: '6 D flip-flops',
    keywords: ['register', 'memory', 'hex'],
    howItWorks:
      'Six flip-flops with one clock. When it rises, all six take over their inputs together. A low clear empties them all at once.',
    inDepth:
      'Connect each output to the next input and it is a shift register of six bits. It also brings signals that change at slightly different times into step.',
    truth: table(
      '/CLR CLK D',
      'Q',
      ['L X X | L', 'H ↑ H | H', 'H ↑ L | L', 'H X X | stays'],
      each(6, (n) => ['/clr', 'clk', `${n}d`], 'Bit'),
    ),
  }),
  chip({
    code: '273',
    what: '8 D flip-flops with clear',
    keywords: ['register', 'memory', 'octal', 'byte'],
    howItWorks:
      'Eight flip-flops with one clock, enough for a byte. When it rises, all eight take over their inputs together. A low clear empties them all at once.',
    inDepth:
      'It holds the levels for LEDs or relays while the wires at its inputs are used for something else. It always drives its outputs. The 74HC374 has no clear, but can let go of them.',
    truth: table(
      '/CLR CLK D',
      'Q',
      ['L X X | L', 'H ↑ H | H', 'H ↑ L | L', 'H X X | stays'],
      each(8, (n) => ['/clr', 'clk', `${n}d`], 'Bit'),
    ),
  }),
  ...(['373', '573'] as const).map((code) =>
    chip({
      code,
      what: '8 latches, three-state',
      keywords: ['register', 'memory', 'octal', 'byte', 'bus', 'transparent'],
      howItWorks:
        'While LE is high, the outputs follow the inputs as if the chip were not there. When LE goes low, they freeze at what they are. While /OE is high the outputs let go, but the bits stay stored.',
      inDepth: `A latch is open for as long as LE is high, while a flip-flop only looks at one moment. The 74HC${code === '373' ? '573 does the same with its inputs on one side and its outputs on the other, which is easier to wire' : '373 is the older version, with inputs and outputs mixed on both sides'}.`,
      truth: table(
        '/OE LE D',
        'Q',
        ['L H H | H', 'L H L | L', 'L L X | stays', 'H X X | lets go'],
        each(8, (n) => ['/oe', 'le', `${n}d`], 'Bit'),
      ),
    }),
  ),
  ...(['374', '574'] as const).map((code) =>
    chip({
      code,
      what: '8 D flip-flops, three-state',
      keywords: ['register', 'memory', 'octal', 'byte', 'bus'],
      howItWorks:
        'Eight flip-flops with one clock. When it rises, all eight take over their inputs together. While /OE is high the outputs let go, but the bits stay stored.',
      inDepth: `Several of these can share eight wires, each enabled in its turn. The 74HC${code === '374' ? '574 does the same with its inputs on one side and its outputs on the other, which is easier to wire' : '374 is the older version, with inputs and outputs mixed on both sides'}.`,
      truth: table(
        '/OE CLK D',
        'Q',
        ['L ↑ H | H', 'L ↑ L | L', 'L X X | stays', 'H X X | lets go'],
        each(8, (n) => ['/oe', 'clk', `${n}d`], 'Bit'),
      ),
    }),
  ),
  chip({
    code: '163',
    what: '4-bit counter',
    keywords: ['binary', 'count', 'divider', 'synchronous', 'sequencer'],
    howItWorks:
      'With every rise of the clock it counts one further, from 0 to 15 and then from 0 again. QA is worth 1, QB 2, QC 4 and QD 8. It counts while both enables, /CLR and /LOAD are high.',
    inDepth:
      'Everything happens at the clock, clearing and loading included, so its outputs change together. RCO is high at 15 and enables the next chip, for 8 bits and more. A NAND that recognizes a number and pulls /CLR low makes it count to any length, such as the eight steps of a sequencer.',
    truth: table(
      '/CLR /LOAD ENP ENT CLK',
      'What it does',
      [
        'L X X X ↑ | back to 0',
        'H L X X ↑ | loads A to D',
        'H H H H ↑ | counts up',
        'H H L X X | waits',
        'H H X L X | waits',
      ],
      [{ name: 'Counter', inputs: ['/clr', '/load', 'enp', 'ent', 'clk'] }],
    ),
  }),
  chip({
    code: '393',
    what: 'dual 4-bit counter',
    keywords: ['binary', 'count', 'divider', 'octave', 'ripple'],
    howItWorks:
      'Two simple counters from 0 to 15. Each counts when its clock falls, not when it rises. A high clear holds it at 0, so CLR has to be low for it to count.',
    inDepth:
      'QA has half the frequency of the clock, QB a quarter, QC an eighth and QD a sixteenth: four octaves from one tone. Connect QD of the first to the clock of the second and it counts to 255. Each stage clocks the next one, so the outputs change one shortly after the other.',
    truth: table(
      'CLR CLK',
      'What it does',
      ['H X | stays at 0', 'L ↓ | counts up', 'L X | waits'],
      each(2, (n) => [`${n}clr`, `${n}clk`], 'Counter'),
    ),
  }),
  chip({
    code: '164',
    what: '8-bit shift register, serial in',
    keywords: ['serial to parallel', 'shift', 'delay', 'sequencer'],
    howItWorks:
      'With every rise of the clock all bits move one place, from QA towards QH, and a new one enters at QA. The new bit is high only if A and B are both high. Join them if you need just one input.',
    inDepth:
      'Eight outputs from two wires. The outputs change while the bits are passing through, which flickers on LEDs. The 74HC595 hides that. Feeding QH back to the input makes a ring in which a pattern goes round, a simple sequencer.',
    truth: table(
      '/CLR CLK A B',
      'What it does',
      [
        'L X X X | all low',
        'H ↑ H H | shifts in a high',
        'H ↑ L X | shifts in a low',
        'H ↑ X L | shifts in a low',
        `H X X X | ${HOLDS}`,
      ],
      [{ name: 'Register', inputs: ['/clr', 'clk', 'a', 'b'] }],
    ),
  }),
  chip({
    code: '165',
    what: '8-bit shift register, parallel in',
    keywords: ['parallel to serial', 'shift', 'buttons', 'inputs'],
    howItWorks:
      'While SH/LD is low it takes over all eight inputs at once. Once that is high, every rise of the clock moves the bits one place, and they leave one by one at QH, with H first. INH stops the clock while it is high.',
    inDepth:
      'It reads eight buttons with three wires. Connect QH of one to SER of the next to read as many as you like. It is the opposite of the 74HC595.',
    truth: table(
      'SH/LD INH CLK',
      'What it does',
      ['L X X | loads A to H', 'H L ↑ | shifts towards QH', `H H X | ${HOLDS}`, `H L X | ${HOLDS}`],
      [{ name: 'Register', inputs: ['sh/ld', 'inh', 'clk'] }],
    ),
  }),
  chip({
    code: '595',
    what: '8-bit shift register with output register',
    keywords: ['serial to parallel', 'shift', 'latch', 'led', 'arduino', 'driver'],
    howItWorks:
      'Bits enter at SER, one with every rise of SRCLK, and move along inside without showing. When RCLK rises, all eight appear at the outputs together. /OE has to be low for the outputs to work, and /SRCLR high for the bits to stay.',
    inDepth:
      'Three wires drive eight LEDs, and QH’ passes the bits on to the next chip, so three wires drive hundreds. Each LED needs its own resistor, and all outputs together should stay below 70 mA.',
    truth: table(
      '/OE /SRCLR SRCLK RCLK',
      'What it does',
      [
        'H X X X | outputs let go',
        'X L X X | clears the bits inside',
        'X H ↑ X | shifts in SER',
        'X X X ↑ | shows the bits',
        'L H X X | waits',
      ],
      [{ name: 'Register', inputs: ['/oe', '/srclr', 'srclk', 'rclk'] }],
    ),
  }),
  chip({
    code: '138',
    what: '3 to 8 decoder',
    keywords: ['demultiplexer', 'address', 'select'],
    howItWorks:
      'C, B and A are a binary number from 0 to 7. The output with that number goes low, and all others stay high. It only works while G1 is high and both G2 are low. Otherwise all outputs are high.',
    inDepth:
      'Low outputs suit the enable inputs of other chips, which mostly work while low. With a counter in front, it lights eight LEDs in turn, or steps through the notes of a sequencer. A signal on /G2A comes out at the chosen output, so it is also a demultiplexer.',
    truth: table(
      'G1 /G2A /G2B C B A',
      'Low output',
      [
        ...digits(0, 8).map(
          (n) => `H L L ${[4, 2, 1].map((bit) => (n & bit ? 'H' : 'L')).join(' ')} | /Y${n}`,
        ),
        'L X X X X X | none',
        'X H X X X X | none',
        'X X H X X X | none',
      ],
      [{ name: 'Decoder', inputs: ['g1', '/g2a', '/g2b', 'c', 'b', 'a'] }],
    ),
  }),
  chip({
    code: '139',
    what: 'dual 2 to 4 decoder',
    keywords: ['demultiplexer', 'address', 'select'],
    howItWorks:
      'Two separate decoders. In each, B and A are a binary number from 0 to 3, and the output with that number goes low while the enable /G is low.',
    inDepth:
      'One decoder can enable the other. Together with two inverters they make a decoder for eight outputs, though a 74HC138 is simpler for that.',
    truth: table(
      '/G B A',
      'Low output',
      ['L L L | /Y0', 'L L H | /Y1', 'L H L | /Y2', 'L H H | /Y3', 'H X X | none'],
      each(2, (n) => [`/${n}g`, `${n}b`, `${n}a`], 'Decoder'),
    ),
  }),
  chip({
    code: '157',
    what: 'quad 2 to 1 multiplexer',
    keywords: ['selector', 'switch', 'mux', 'choose'],
    howItWorks:
      'Four changeover switches for signals, all moved by S. While S is low the outputs follow the A inputs, and while it is high the B inputs. A high /G sets all outputs low.',
    inDepth:
      'It chooses between two sources of four bits, such as a counter and a row of switches. It only passes digital levels. For audio you need an analog switch such as the CD4066.',
    truth: table(
      '/G S',
      'Y',
      ['H X | L', 'L L | same as A', 'L H | same as B'],
      [{ name: 'Selector', inputs: ['/g', 's'] }],
    ),
  }),
  buffers('125'),
  buffers('126'),
  chip({
    code: '244',
    what: '8 three-state buffers',
    keywords: ['tri-state', 'bus', 'driver', 'octal', 'byte'],
    howItWorks:
      'Eight buffers in two groups of four. While the enable of a group is low, its outputs follow its inputs. While it is high, they let go of their wires.',
    inDepth:
      'It gives weak signals the strength for long wires or many inputs. Mind the legs: each output is across from its input, and the groups run in opposite directions.',
    truth: table(
      '/OE A',
      'Y',
      ['L H | H', 'L L | L', 'H X | lets go'],
      [1, 2].flatMap((group) =>
        digits(1, 4).map((n) => ({
          name: `Buffer ${group}${n}`,
          inputs: [`/${group}oe`, `${group}a${n}`],
        })),
      ),
    ),
  }),
  chip({
    code: '245',
    what: '8-bit bus transceiver',
    keywords: ['tri-state', 'bus', 'driver', 'bidirectional', 'octal', 'byte'],
    howItWorks:
      'Eight buffers that can work in either direction. While DIR is high the B side follows the A side, and while it is low A follows B. While /OE is high both sides let go.',
    inDepth:
      'It sits between two parts of a computer that both send and receive. Before DIR changes, whatever drives the other side has to let go, or two outputs work against each other.',
    truth: table(
      '/OE DIR',
      'What it does',
      ['L H | B follows A', 'L L | A follows B', 'H X | both let go'],
      [{ name: 'Transceiver', inputs: ['/oe', 'dir'] }],
    ),
  }),
];
