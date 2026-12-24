import type { Guide, Take } from '../../model/types.ts';
import { voltage } from '../bench.ts';

const STEPS = [0, 1, 2, 3, 4, 5, 6, 7];

const knobs: Take[] = STEPS.flatMap((step): Take[] => [
  {
    part: `d${step}`,
    as: `stripe toward /Y${step}`,
    at: { x: 40, y: 3 * step - 12 },
    rotation: 180,
  },
  {
    part: `knob${step}`,
    as: `note of step ${step + 1}`,
    at: { x: 47, y: 3 * step - 12 },
    rotation: 180,
  },
]);

const adders: Take[] = STEPS.map((bit) => ({
  part: `r${bit}`,
  as: `from Q${'ABCDEFGH'[bit]}`,
  at: { x: 42, y: 3 * bit - 19 },
}));

export const logic: Record<string, Guide> = {
  'a-gate-decides': {
    steps: [
      {
        id: 'gate',
        title: 'One rule: not both',
        why: 'A gate knows only high (1) and low (0). The output of a **NAND** is low if both inputs are high, and high in all other cases.',
        guess: {
          question: 'Cable in, switch off: what does a NAND say?',
          options: ['High', 'Low', 'Something in between'],
          right: 0,
          because: 'Only two highs make it low. That is just the opposite of what the light needs.',
        },
      },
      {
        id: 'inverter',
        title: 'Turn the answer around',
        why: 'Join both inputs of a second NAND, and it can only say the opposite: 1 becomes 0, and 0 becomes 1. "Not both", turned around, is "both".',
        yours: {
          wires: [
            ['chip.1y', 'chip.2a'],
            ['chip.1y', 'chip.2b'],
          ],
          ask: 'The first NAND answers at 1Y. Where does this answer go, so that the second NAND **turns it around**?',
          because: 'With the same signal at both inputs, "not both" simply means "not".',
        },
      },
      {
        id: 'resistor',
        title: 'And now the light',
        why: 'A high output is close to 5 V, and the LED keeps 2.1 V. A resistor takes the rest and sets the current.',
        take: [{ part: 'r', as: 'in line with the light', at: { x: 31, y: -2 } }],
        act: 'Cable and switch go to 1A and 1B, 1Y to both 2A and 2B, and 2Y through the resistor to the light. Try both toggles.',
      },
    ],
    meaning: {
      both: {
        low: 'Both are on, and the light stays dark. The first gate says low then, and the second one has to turn that around.',
      },
      cable: {
        high: 'The light only follows the cable. The switch has to have a say at the other input of the first gate.',
      },
      power: {
        high: 'The light only follows the switch. The cable has to have a say at the other input of the first gate.',
      },
      none: {
        high: 'It is lit with nothing on. That is the bare answer of a NAND. Turn it around with a second gate.',
      },
      gentle: {
        high: 'That is more than an LED and the output of a gate should stand for long. The resistor in front of the light is missing, or too small.',
      },
      'tidy/open': {
        high: 'Some inputs hang in the air. Tie the inputs of the gates that you do not use to ground: 3A, 3B, 4A and 4B.',
      },
    },
    again: {
      story:
        'A small computer has outputs of 3.3 V, not 5 V. A red LED keeps 1.9 V, and you want 5 mA. Which resistor?',
      sum: {
        question: 'Which resistor gives 5 mA?',
        formula: 'R = (V_high - V_LED) / I',
        gives: ['resistance', 'Ω'],
        known: {
          V_high: [3.3, 'V', 'a high output'],
          V_LED: [1.9, 'V', 'kept by the LED'],
          I: [0.005, 'A', 'the current that you want'],
        },
      },
      decoys: [[5, 'V']],
      because: 'What counts is the voltage of the output that really feeds the light.',
    },
  },
  'a-clock-you-can-hear': {
    steps: [
      {
        id: 'inverter',
        title: 'An inverter that chases itself',
        why: 'Its output fills a capacitor at its own input. At 2.7 V the output turns low and empties it again, until 1.6 V. The gap between the two limits is called **hysteresis**.',
        guess: {
          question: 'What would happen if both limits were the same?',
          options: ['It would stop halfway', 'It would run faster forever', 'Nothing would change'],
          right: 0,
          because: 'The capacitor needs a distance to travel. That distance is the gap.',
        },
      },
      {
        id: 'tone',
        title: 'The trip decides the note',
        why: 'The larger resistor and capacitor are, the longer one trip takes, and the lower the note is. For this chip, one full wave takes about 0.9 × R × C.',
        take: [
          { part: 'inverter', as: 'six inverters', at: { x: 18, y: 0 } },
          { part: 'c', as: 'from 1A to ground', at: { x: 6, y: 0 }, rotation: 90 },
          { part: 'r0', as: 'starts at 1Y', at: { x: 10, y: -5 }, rotation: 270 },
        ],
        act: '1Y also goes to the amplifier. The other five inputs belong at ground. The output is high for a little less than half of the time, and the average shows that.',
        watch: {
          about: 'At the amplifier, on average',
          signal: voltage('input.a', 'input.b'),
          expect: 2.1,
          far: 'Look at 1A. The voltage there should go up and down between 1.6 and 2.7 V.',
        },
        yours: {
          wires: [['r0.b', 'inverter.1a']],
          ask: 'The resistor starts at the output. Where does it lead, so that the inverter **chases itself**?',
          because: 'The output fills and empties the capacitor, and the input watches it.',
        },
      },
      {
        id: 'check',
        title: 'Predict the note',
        why: 'You took a standard value, not the exact one. So the note is a little beside the A.',
      },
    ],
    meaning: {
      tone: {
        low: 'The note is too low, so each trip takes too long. A smaller resistor or capacitor makes it higher. At 0 Hz it does not run at all.',
        high: 'The note is too high, so each trip is too short. A larger resistor or capacitor makes it lower.',
      },
      swing: {
        low: 'Take the note from the output of the inverter and not from the capacitor, where it only moves by 1 V.',
      },
      'tuned/tone': {
        low: 'Close, but too low. Build a slightly smaller resistance from two resistors in a row.',
        high: 'Close, but too high. Build a slightly larger resistance from two resistors in a row.',
      },
    },
    again: {
      story:
        'An alarm beeps at 3 kHz and hurts your ears. You want 2 kHz. The chip is the same, and the capacitor has 10 nF. Which resistor?',
      sum: {
        question: 'Which resistor beeps at 2 kHz?',
        formula: 'R = 1 / (0.9 * f * C)',
        gives: ['resistance', 'Ω'],
        known: {
          f: [2000, 'Hz', 'the beep'],
          C: [1e-8, 'F', 'the capacitor'],
        },
      },
      decoys: [[3000, 'Hz']],
      because:
        'A lower note needs a longer trip, so the resistor grows. The 0.9 stays, because it belongs to the limits of the chip.',
    },
  },
  'one-press-one-step': {
    steps: [
      {
        id: 'flipflop',
        title: 'Something that remembers',
        why: 'A **flip-flop** copies D to Q at the moment when its clock rises, and then keeps it. /Q is the opposite. Lead /Q back to D, and it changes over at every press.',
      },
      {
        id: 'debounce',
        title: 'One press is not one press',
        why: 'The contacts of a button **bounce** for a few milliseconds, and the flip-flop would count each bounce. A capacitor behind a resistor is too slow to follow them.',
        take: [
          {
            part: 'pull',
            as: 'pulls up when nobody presses',
            name: 'Rpull',
            at: { x: 8, y: -6 },
            rotation: 90,
          },
          { part: 'slow', as: 'to the capacitor', name: 'Rslow', at: { x: 13, y: -1 } },
          { part: 'c', as: 'sleeps through the bouncing', at: { x: 17, y: 5 }, rotation: 90 },
        ],
        act: 'From 5 V through 10 kΩ to the button, and from the button through 1 kΩ to the capacitor.',
        watch: {
          about: 'At the capacitor, not pressed',
          signal: voltage('c.a', 'c.b'),
          expect: 5,
          far: 'Released, the button connects to nothing. The 10 kΩ have to pull it up to 5 V.',
        },
      },
      {
        id: 'inverter',
        title: 'From a slope to an edge',
        why: 'The capacitor makes a slow slope, and a flip-flop needs a sharp edge. The two limits of the 74HC14 make one of it, and small wobbles do not matter.',
        take: [
          { part: 'inverter', as: 'makes the edge', at: { x: 25, y: 0 } },
          { part: 'flipflop', as: 'remembers', at: { x: 36, y: 0 } },
        ],
        act: '1Y goes to 1CLK, /1Q to 1D, and 1Q to the output. /1PRE and /1CLR belong at 5 V.',
        yours: {
          wires: [['c.a', 'inverter.1a']],
          ask: 'Which point of the button’s circuit is **too slow to follow** the bouncing contacts? That is what 1A should see.',
          because: 'The capacitor only follows once the contacts have come to rest.',
        },
      },
    ],
    meaning: {
      half: {
        low: 'It misses presses, or never changes over. The capacitor is too slow for ten presses a second, or /1Q does not lead back to 1D.',
        high: 'It counts more than one step for a press, so the bouncing gets through. A larger capacitor sleeps longer.',
      },
      even: {
        low: 'It is off for too long. Either presses get lost, or it never changes over. Lead /1Q back to 1D.',
        high: 'It is on for too long. Either presses get lost, or it never changes over. Lead /1Q back to 1D.',
      },
      'waking/off': {
        high: 'After power-on, a flip-flop shows whatever it likes. A capacitor at /1CLR holds it low for a moment, and a resistor to 5 V lets go of it.',
      },
    },
    again: {
      story:
        'Another button bounces for up to 5 ms. To be safe, you want 20 ms until the threshold of 1.8 V. The supply has 3.3 V, and the resistance is 47 kΩ in total. Which capacitor?',
      sum: {
        question: 'Which capacitor takes 20 ms?',
        formula: 'C = t / (R * ln(V / (V - V_T)))',
        gives: ['capacitance', 'F'],
        known: {
          t: [0.02, 's', 'the time that you want'],
          R: [47_000, 'Ω', 'on the way to the capacitor'],
          V: [3.3, 'V', 'the supply'],
          V_T: [1.8, 'V', 'the threshold'],
        },
      },
      decoys: [[0.005, 's']],
      because:
        'The bouncing only sets the lowest limit. You calculate with the time that you want.',
    },
  },
  'one-octave-down': {
    steps: [
      {
        id: 'octave',
        title: 'What is an octave?',
        why: 'Our ears hear **ratios**. Half the frequency is one octave lower, whichever note you start from. An octave has twelve half steps.',
      },
      {
        id: 'flipflop',
        title: 'Count to two',
        why: 'The flip-flop changes over at every rising edge of the tone. It takes two edges for one full wave at its output. So the frequency is halved, without any tuning.',
        take: [{ part: 'flipflop', as: 'changes over at every edge', at: { x: 22, y: 0 } }],
        act: 'The tone goes to 1CLK, and 1Q to the amplifier. /1PRE and /1CLR belong at 5 V. The output is high for half of the time, so the average is half of 5 V.',
        watch: {
          about: 'At the amplifier, on average',
          signal: voltage('input.a', 'input.b'),
          expect: 2.5,
          far: 'If nothing moves, look at /1PRE and /1CLR. When low, they hold the flip-flop still.',
        },
        yours: {
          wires: [['flipflop./1q', 'flipflop.1d']],
          ask: 'The flip-flop copies D at every rising edge. What does D have to see, so that the output **changes over** each time?',
          because: '/1Q is always the opposite of what is there now, so each edge turns it around.',
        },
      },
    ],
    meaning: {
      high: {
        low: 'It is divided too often, or it stands still. One flip-flop is enough for one octave.',
        high: 'The tone goes through undivided. Take it from 1Q, and lead /1Q back to 1D.',
      },
      low: {
        low: 'It is divided too often, or it stands still. One flip-flop is enough for one octave.',
        high: 'The tone goes through undivided. Take it from 1Q, and lead /1Q back to 1D.',
      },
      swing: {
        low: 'The output does not swing from low to high. If it does not move at all, /1PRE or /1CLR holds it.',
      },
      'deep/deep': {
        low: 'The second voice should be one quarter of the tone. Let 1Q be the clock of the second flip-flop, and take it from 2Q.',
        high: 'The second voice should be one quarter of the tone. Let 1Q be the clock of the second flip-flop, and take it from 2Q.',
      },
    },
    again: {
      story:
        'The quartz in a watch swings at 32768 Hz, and the grid in your wall at 50 Hz. The signal of the quartz goes through 15 flip-flops, one after the other. What comes out at the end?',
      sum: {
        question: 'What comes out after 15 flip-flops?',
        formula: 'f_out = f_in / 2 ^ n',
        gives: ['frequency at the end', 'Hz'],
        known: {
          f_in: [32_768, 'Hz', 'the quartz'],
          n: [15, '', 'flip-flops'],
        },
      },
      decoys: [[50, 'Hz']],
      because:
        'Once a second: that is what moves the second hand. Now you know why the quartz has this odd number.',
    },
  },
  'running-lights': {
    steps: [
      {
        id: 'counter',
        title: 'Count the beats',
        why: 'The **counter** counts in twos. QA is worth 1, QB 2 and QC 4. Each further digit doubles the number of steps.',
      },
      {
        id: 'decoder',
        title: 'One number, one light',
        why: 'The **decoder** reads the number and pulls just that one of its eight outputs low. All others stay high.',
        guess: {
          question: 'The counter shows C = 0, B = 1, A = 1. Which output is low?',
          options: ['/Y2', '/Y3', '/Y6'],
          right: 1,
          because: 'B is worth 2 and A is worth 1, so the number is 3.',
        },
      },
      {
        id: 'resistor',
        title: 'One resistor for all',
        why: 'Only one light is on at any moment, so all eight can share a resistor. The chosen output is low, and the current flows from 5 V through the light into it.',
        sum: {
          question: 'How much current do 330 Ω give?',
          formula: 'I = (V_CC - V_LED) / R',
          gives: ['through the light', 'A'],
          known: {
            V_CC: [5, 'V', 'the supply'],
            V_LED: [2, 'V', 'kept by the light'],
            R: [330, 'Ω', 'the shared resistor'],
          },
        },
        take: [
          { part: 'counter', as: 'counts the beats', at: { x: 20, y: 0 } },
          { part: 'decoder', as: 'picks the light', at: { x: 33, y: 0 } },
          { part: 'r', as: 'shared by all lights', at: { x: 44, y: -14 } },
        ],
        act: 'Every enable input has its level: high for G1, ENP, ENT, /CLR and /LOAD, low for /G2A and /G2B.',
        yours: {
          wires: [
            ['counter.qa', 'decoder.a'],
            ['counter.qb', 'decoder.b'],
            ['counter.qc', 'decoder.c'],
          ],
          ask: 'The decoder reads A as 1, B as 2 and C as 4. Which output of the counter goes to which input, so that the lights come **in order**?',
          because:
            'Each digit has the same worth on both chips. Swapped, the lights would jump back and forth.',
        },
      },
      {
        id: 'speed',
        title: 'Predict how often each light comes',
        why: 'The test uses a faster beat than your bench, 80 Hz.',
      },
    ],
    meaning: {
      each: {
        low: 'At least one light comes too seldom or never. Follow it back: light, output of the decoder, number, counter.',
        high: 'The round is too short. All three digits have to reach the decoder, QA to A, QB to B and QC to C.',
      },
      alone: {
        low: 'At least one light hardly comes on. Follow it back: light, output of the decoder, number, counter.',
        high: 'More than one light is on, or one stays too long. The lights belong between the resistor and the outputs of the decoder.',
      },
      'thrifty/current': {
        high: 'Nearly all of it goes through the light. A larger resistor makes do with less.',
      },
    },
    again: {
      story:
        'A sign has 16 lights in a circle, and its beat has 32 Hz. The one that you built had 4 Hz. How long does one round take?',
      sum: {
        question: 'How long does one round take?',
        formula: 't = N / f_beat',
        gives: ['one round', 's'],
        known: {
          N: [16, '', 'lights'],
          f_beat: [32, 'Hz', 'the beat'],
        },
      },
      decoys: [[4, 'Hz']],
      because: 'With 16 steps the counter needs its fourth digit, QD. The rest stays the same.',
    },
  },
  'a-wave-from-bits': {
    steps: [
      {
        id: 'register',
        title: 'A queue of eight places',
        why: 'At every clock, all bits of a **shift register** move on by one place. Turn the last one around and lead it back to the start. The row fills with ones, then with zeros, and so on.',
        take: [
          { part: 'register', as: 'the queue', at: { x: 20, y: 0 } },
          { part: 'inverter', as: 'turns the last bit around', at: { x: 36, y: 14 } },
        ],
        act: "The clock goes to SRCLK and RCLK, /OE to ground, and QH' to an inverter.",
        yours: {
          wires: [['inverter.1y', 'register.ser']],
          ask: 'The inverter has turned the last bit around. At which pin does it come in again, as **the first in the queue**?',
          because: 'SER is the entrance. At the next clock, this bit moves on to QA.',
        },
      },
      {
        id: 'reset',
        title: 'Begin with an empty queue',
        why: 'At power-on, the bits are random, and the ring would pass them on forever. A capacitor holds /SRCLR low for a moment, and that clears them all.',
        take: [
          {
            part: 'rr',
            as: 'from 5 V to /SRCLR',
            name: 'Rreset',
            at: { x: 28, y: 1 },
            rotation: 90,
          },
          {
            part: 'cr',
            as: 'from /SRCLR to ground',
            name: 'Creset',
            at: { x: 28, y: 9 },
            rotation: 90,
          },
        ],
        act: 'Both meet at /SRCLR.',
        watch: {
          about: 'At /SRCLR, after the start',
          signal: voltage('cr.a', 'cr.b'),
          expect: 5,
          far: 'The resistor has to fill the capacitor up to 5 V. As long as it is low, the queue stays empty.',
        },
      },
      {
        id: 'resistors',
        title: 'Add up the bits',
        why: 'Eight equal resistors meet at one point, and it settles at the average of all bits. With every further one, the voltage climbs one step. So the filling queue draws a slope.',
        take: adders,
        act: 'One resistor from each output, QA to QH, and all to the amplifier.',
        watch: {
          about: 'At the amplifier, on average',
          signal: voltage('input.a', 'input.b'),
          expect: 2.5,
          far: 'If nothing moves, look at the ring first: clock, /OE, SER and /SRCLR.',
        },
      },
    ],
    meaning: {
      tone: {
        low: "The ring turns too slowly or stands still. Follow it round: SER, the eight places, QH', the inverter, and back.",
        high: 'The ring is too short. The bit that goes back has to be the last one, turned around by an inverter.',
      },
      soft: {
        high: 'The steps are not even. All eight outputs have to take part, with equal resistors. Random bits from power-on spoil it too, so clear the register first.',
      },
      swing: {
        low: 'The wave is too small. Not all outputs take part, or the resistors are too large for the amplifier input.',
      },
      'sine/soft': {
        high: 'Equal steps make a triangle. For a sine, the steps in the middle have to be larger, so those bits get smaller resistors. A capacitor at the output rounds off the edges.',
      },
    },
    again: {
      story:
        'A shorter ring has 4 places. It shall play a C of 262 Hz in place of your A of 440 Hz. Which clock does it need?',
      sum: {
        question: 'Which clock does it need?',
        formula: 'f_clock = 2 * n * f',
        gives: ['the clock', 'Hz'],
        known: {
          n: [4, '', 'places in the ring'],
          f: [262, 'Hz', 'the note'],
        },
      },
      decoys: [[440, 'Hz']],
      because:
        'Every bit goes round twice for one wave, once as a one and once as a zero. A longer ring draws finer steps, but needs a faster clock.',
    },
  },
  'build-sequencer': {
    steps: [
      {
        id: 'steps',
        title: 'Walk through eight steps',
        why: 'This is "Running lights" again. The counter counts beats, and the decoder pulls one of eight outputs low. In place of a light, each output will have a note.',
        take: [
          { part: 'counter', as: 'counts the beats', at: { x: 18, y: 0 } },
          { part: 'decoder', as: 'picks the step', at: { x: 30, y: 0 } },
        ],
        act: 'As before, but /CLR of the counter goes to the start switch.',
      },
      {
        id: 'pitch',
        title: 'A voice',
        why: 'A **555** fills and empties a capacitor between two limits, and that makes the tone. Its control pin moves the limits. The lower they are, the shorter the way and the higher the note.',
        sum: false,
        take: [
          { part: 'timer', as: 'the voice', at: { x: 60, y: 0 } },
          {
            part: 'ra',
            as: 'from 5 V to discharge',
            name: 'RA',
            at: { x: 54, y: -9 },
            rotation: 90,
          },
          {
            part: 'rb',
            as: 'from discharge to threshold',
            name: 'RB',
            at: { x: 54, y: -4 },
            rotation: 90,
          },
          { part: 'c', as: 'from threshold to ground', at: { x: 54, y: 5 }, rotation: 90 },
        ],
        act: 'The output goes to the amplifier.',
        watch: {
          about: 'At the amplifier, on average',
          signal: voltage('input.a', 'input.b'),
          expect: 3.8,
          far: 'If it is silent, look at reset. It has to be at 5 V.',
        },
        yours: {
          wires: [['timer.trigger', 'timer.threshold']],
          ask: 'The 555 starts a new round when its **trigger** sees an empty capacitor. Where does this pin go?',
          because:
            'Threshold watches for full, and trigger for empty, both at the same capacitor. So it never stops.',
        },
      },
      {
        id: 'notes',
        title: 'Which notes?',
        why: 'All twelve half steps of an octave have the same ratio. So count them from a note that you know. The melody is A, A, C, C, E, E, E and the high A.',
      },
      {
        id: 'knobs',
        title: 'A resistor for each note',
        why: 'The chosen output is low and pulls at the control pin, through its resistor and a **diode**. The smaller the resistor, the lower the pin and the higher the note. The diodes keep the seven other outputs away from it.',
        take: knobs,
        act: 'The stripes point to the decoder. These eight values are tuned already. On a real one, you would take knobs.',
      },
    ],
    meaning: {
      step1: {
        low: 'Step 1 is too low. A smaller resistor at /Y0 pulls the control pin further down and makes it higher.',
        high: 'Step 1 is too high. A larger resistor at /Y0 makes it lower. If that is not enough, the capacitor of the 555 is too small.',
      },
      step3: {
        low: 'Step 3 is too low. A smaller resistor at /Y2 makes it higher.',
        high: 'Step 3 is too high. A larger resistor at /Y2 makes it lower.',
      },
      step5: {
        low: 'Step 5 is too low. A smaller resistor at /Y4 makes it higher.',
        high: 'Step 5 is too high. A larger resistor at /Y4 makes it lower.',
      },
      step8: {
        low: 'Step 8 is too low. A smaller resistor at /Y7 makes it higher.',
        high: 'Step 8 is too high. A larger resistor at /Y7 makes it lower.',
      },
      step9: {
        low: 'After step 8 it should begin again. Only QA, QB and QC may count, and /CLR belongs to the start switch.',
        high: 'After step 8 it should begin again. Only QA, QB and QC may count, and /CLR belongs to the start switch.',
      },
      'in-tune/step1': {
        low: 'Step 1 is a little flat. Make the resistor at /Y0 a little smaller.',
        high: 'Step 1 is a little sharp. Make the resistor at /Y0 a little larger.',
      },
      'in-tune/step3': {
        low: 'Step 3 is a little flat. Make the resistor at /Y2 a little smaller.',
        high: 'Step 3 is a little sharp. Make the resistor at /Y2 a little larger.',
      },
      'in-tune/step5': {
        low: 'Step 5 is a little flat. Make the resistor at /Y4 a little smaller.',
        high: 'Step 5 is a little sharp. Make the resistor at /Y4 a little larger.',
      },
      'in-tune/step8': {
        low: 'Step 8 is a little flat. Make the resistor at /Y7 a little smaller.',
        high: 'Step 8 is a little sharp. Make the resistor at /Y7 a little larger.',
      },
    },
    again: {
      story:
        'You want to end the melody on a D, 5 half steps above the A of 440 Hz. The tempo stays at 5 Hz. Which frequency is that?',
      sum: {
        question: 'Which frequency has the D?',
        formula: 'f = f_A * 2 ^ (n / 12)',
        gives: ['frequency of the D', 'Hz'],
        known: {
          f_A: [440, 'Hz', 'the A that you know'],
          n: [5, '', 'half steps above it'],
        },
      },
      decoys: [[5, 'Hz']],
      because:
        'The tempo only says how fast the steps follow each other. The notes depend on the ratios alone.',
    },
  },
};
