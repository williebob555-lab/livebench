import type { Skill, Solution } from '../model/types.ts';
import { ground, resistor, signalSource, supply, voltage } from './bench.ts';

const load = voltage('load.a', 'load.b');

/** One or two capacitors of 470 µF behind the bridge. */
const benchSupply = (count: 1 | 2): Solution => {
  const reservoirs = ['c', 'c2'].slice(0, count);
  return {
    parts: {
      d1: { type: 'diode', preset: '1N5408' },
      d2: { type: 'diode', preset: '1N5408' },
      d3: { type: 'diode', preset: '1N5408' },
      d4: { type: 'diode', preset: '1N5408' },
      ...Object.fromEntries(
        reservoirs.map((id) => [
          id,
          { type: 'electrolytic-capacitor', params: { capacitance: 4.7e-4, max_voltage: 35 } },
        ]),
      ),
      q: { type: 'npn', preset: 'TIP41C', params: { case_to_ambient: 5 } },
      feed: { type: 'resistor', params: { resistance: 1000, power_rating: 0.5 } },
      judge: { type: 'shunt-reference', preset: 'TL431' },
      r: { type: 'resistor', params: { resistance: 620 } },
      sense: { type: 'resistor', params: { resistance: 1.2, power_rating: 1 } },
      limit: { type: 'npn', preset: '2N3904' },
    },
    wires: [
      ...reservoirs.slice(1).flatMap((id): Solution['wires'] => [
        [`${id}.plus`, 'c.plus'],
        [`${id}.minus`, 'c.minus'],
      ]),
      ['mains.out', 'd1.anode'],
      ['d1.cathode', 'c.plus'],
      ['mains.ref', 'd2.anode'],
      ['d2.cathode', 'c.plus'],
      ['c.minus', 'd3.anode'],
      ['d3.cathode', 'mains.out'],
      ['c.minus', 'd4.anode'],
      ['d4.cathode', 'mains.ref'],
      ['c.minus', 'ground.gnd'],
      ['c.plus', 'q.collector'],
      ['c.plus', 'feed.a'],
      ['feed.b', 'q.base'],
      ['judge.cathode', 'q.base'],
      ['judge.anode', 'ground.gnd'],
      ['q.emitter', 'sense.a'],
      ['sense.b', 'load.a'],
      ['limit.base', 'q.emitter'],
      ['limit.emitter', 'load.a'],
      ['limit.collector', 'q.base'],
      ['load.a', 'knob.a'],
      ['knob.wiper', 'judge.ref'],
      ['judge.ref', 'r.a'],
      ['r.b', 'ground.gnd'],
    ],
  };
};

export const power: Skill[] = [
  {
    id: 'one-way-only',
    path: 'power',
    title: 'One way only',
    summary: 'A diode lets current through in one direction.',
    after: ['let-the-music-through'],
    at: { x: -9, y: 1.6 },
    picture: [{ type: 'diode', preset: '1N4007' }],
    parts: ['diode'],
    challenge: {
      brief:
        'A transformer gives a voltage that changes direction 50 times a second, or 60 in North America. Electronics want it to stay on one side. **Let the load only ever see positive voltage.**',
      lesson:
        'A **diode** conducts from anode to cathode and blocks the other way. In line with an alternating voltage it lets the positive half of each wave through and cuts off the rest. That is **rectifying**.\n\nIt costs something: a silicon diode keeps about 0.7 V for itself while it conducts. Compare both sides on the scope.\n\nWith one diode, half of the time nothing arrives. Four of them, arranged as a **bridge**, turn the negative half around instead of throwing it away. Then two diodes conduct at any moment, and the loss is 1.4 V.',
      hints: [
        'One diode between the transformer and the load is enough for the goal.',
        'For the bonus, both ends of the load must be free to swap ends of the transformer. Remove the wire that joins them.',
        'Bridge: from each end of the transformer, one diode points to the top of the load, and one points to it from the bottom.',
      ],
      debrief: {
        shown:
          'You turned alternating current into one that only flows forward. Every wall adapter begins with this step.',
        tries: [
          'Put a 1N5819 in place of the diode. It keeps only about 0.3 V for itself.',
          'Lower the source to 1 V and look again. The diode now eats most of the wave.',
        ],
        real: 'The stripe on a diode marks the cathode, where the current comes out. For practice at home, use an adapter that gives a low alternating voltage, and never the outlet itself.\n\nTake care with the scope on a bridge: the clips of all its probes are joined to each other and to earth. Connect them to the same point only.',
      },
      given: [
        {
          id: 'mains',
          type: 'signal-source',
          role: 'Transformer output',
          at: { x: 0, y: 0 },
          rotation: 90,
          params: { frequency: 50, amplitude: 10, output_resistance: 1 },
        },
        {
          id: 'load',
          type: 'resistor',
          role: 'Load',
          at: { x: 20, y: 0 },
          rotation: 90,
          params: { resistance: 1000, power_rating: 1 },
        },
        { id: 'ground', type: 'ground', role: 'Ground', at: { x: 20, y: 4 } },
      ],
      wired: [
        ['load.b', 'ground.gnd'],
        ['mains.ref', 'load.b'],
      ],
      tests: [{ id: 'on', settle: 0.1, window: 0.1 }],
      goals: [
        {
          id: 'positive',
          text: 'The voltage at the load never goes below −0.1 V.',
          test: 'on',
          measure: {
            quantity: 'min',
            signal: { kind: 'voltage', plus: 'load.a', minus: 'load.b' },
          },
          min: -0.1,
          unit: 'V',
        },
        {
          id: 'peak',
          text: 'The peaks at the load reach at least 8 V.',
          test: 'on',
          measure: {
            quantity: 'max',
            signal: { kind: 'voltage', plus: 'load.a', minus: 'load.b' },
          },
          min: 8,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'both-halves',
          text: 'The load gets at least 4.5 V on average. That takes both halves of the wave.',
          reward: 10,
          goals: [
            {
              id: 'mean',
              test: 'on',
              measure: {
                quantity: 'mean',
                signal: { kind: 'voltage', plus: 'load.a', minus: 'load.b' },
              },
              min: 4.5,
              unit: 'V',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: {
          parts: { d: { type: 'diode', preset: '1N4007' } },
          wires: [
            ['mains.out', 'd.anode'],
            ['d.cathode', 'load.a'],
          ],
        },
        bonuses: {
          parts: {
            d1: { type: 'diode', preset: '1N4007' },
            d2: { type: 'diode', preset: '1N4007' },
            d3: { type: 'diode', preset: '1N4007' },
            d4: { type: 'diode', preset: '1N4007' },
          },
          removes: [['mains.ref', 'load.b']],
          wires: [
            ['mains.out', 'd1.anode'],
            ['d1.cathode', 'load.a'],
            ['mains.ref', 'd2.anode'],
            ['d2.cathode', 'load.a'],
            ['load.b', 'd3.anode'],
            ['d3.cathode', 'mains.out'],
            ['load.b', 'd4.anode'],
            ['d4.cathode', 'mains.ref'],
          ],
        },
      },
    },
  },
  {
    id: 'fill-the-gaps',
    path: 'power',
    title: 'Fill the gaps',
    summary: 'A large capacitor carries the load between the peaks.',
    after: ['one-way-only'],
    at: { x: -15.5, y: -0.2 },
    picture: [{ type: 'electrolytic-capacitor', params: { capacitance: 4.7e-4 } }],
    parts: ['electrolytic-capacitor', 'transformer'],
    challenge: {
      brief:
        'After the diode, the voltage still falls to zero between the waves, and an amplifier would hum loudly. **Keep the load above 12 V all the time.**',
      lesson:
        'A large capacitor after the diodes works like a water tank. Each peak fills it, and between the peaks it carries the load on its own. What remains is a small sawtooth called **ripple**.\n\nHow much it falls depends on the load, the time and the size: ΔV = I × t ÷ C. With 15 mA, 20 ms and 470 µF that is 0.6 V. With a bridge there are twice as many peaks, so the time halves, and the ripple with it.\n\nThe price is paid by the diodes. They now conduct only for a moment at each peak, and the whole charge has to pass in that moment. These short, high currents are normal, and rectifier diodes are made for them.\n\n**Electrolytic capacitors** have a plus and a minus. Connected the wrong way, they fail, sometimes with a bang.',
      hints: [
        'Start with one diode, as in "One way only".',
        'Then an electrolytic capacitor across the load, plus on top.',
        'It takes hundreds of microfarads: 470 µF does it.',
        'For the bonus, use a bridge of four diodes. Remove the wire that joins the transformer to the load.',
      ],
      debrief: {
        shown:
          'A capacitor bridged the gaps, and the ripple followed from the load, the time and the size. When old amplifiers start to hum, it is usually because these capacitors have dried out.',
        tries: [
          'Make the load 100 Ω. The ripple grows almost eight times. It is not ten times, because the voltage at the load sinks too, and the current with it.',
          'Compare a bridge and 470 µF with a single diode and 1000 µF. More capacitance or more peaks: both work.',
          'Look at the current through a diode. It comes in short, tall spikes.',
        ],
        real: 'The stripe on an electrolytic capacitor marks its minus side. Choose one rated well above the peak voltage. It stays charged after you switch off, so let the load drain it before you touch anything.',
      },
      given: [
        signalSource(
          'mains',
          'Transformer output',
          { x: 0, y: 0 },
          { frequency: 50, amplitude: 17, output_resistance: 1 },
        ),
        {
          ...resistor('load', 'Load', { x: 26, y: 0 }, { resistance: 1000, power_rating: 5 }),
          // One of the things to try next.
          adjustable: ['resistance'],
        },
        ground({ x: 26, y: 4 }),
      ],
      wired: [
        ['load.b', 'ground.gnd'],
        ['mains.ref', 'load.b'],
      ],
      tests: [{ id: 'on', settle: 0.4, window: 0.1 }],
      goals: [
        {
          id: 'floor',
          text: 'The voltage at the load never falls below 12 V.',
          test: 'on',
          measure: { quantity: 'min', signal: load },
          min: 12,
          unit: 'V',
        },
        {
          id: 'ripple',
          text: 'The ripple at the load is at most 1.5 V from peak to peak.',
          test: 'on',
          measure: { quantity: 'peak_to_peak', signal: load },
          max: 1.5,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'smooth',
          text: 'The ripple at the load is at most 0.4 V from peak to peak.',
          reward: 10,
          goals: [
            {
              id: 'ripple',
              test: 'on',
              measure: { quantity: 'peak_to_peak', signal: load },
              max: 0.4,
              unit: 'V',
            },
          ],
        },
      ],
      reward: 30,
      solutions: {
        goals: {
          parts: {
            d: { type: 'diode', preset: '1N4007' },
            c: { type: 'electrolytic-capacitor', params: { capacitance: 4.7e-4 } },
          },
          wires: [
            ['mains.out', 'd.anode'],
            ['d.cathode', 'load.a'],
            ['c.plus', 'load.a'],
            ['c.minus', 'load.b'],
          ],
        },
        bonuses: {
          parts: {
            d1: { type: 'diode', preset: '1N4007' },
            d2: { type: 'diode', preset: '1N4007' },
            d3: { type: 'diode', preset: '1N4007' },
            d4: { type: 'diode', preset: '1N4007' },
            c: { type: 'electrolytic-capacitor', params: { capacitance: 4.7e-4 } },
          },
          removes: [['mains.ref', 'load.b']],
          wires: [
            ['mains.out', 'd1.anode'],
            ['d1.cathode', 'load.a'],
            ['mains.ref', 'd2.anode'],
            ['d2.cathode', 'load.a'],
            ['load.b', 'd3.anode'],
            ['d3.cathode', 'mains.out'],
            ['load.b', 'd4.anode'],
            ['d4.cathode', 'mains.ref'],
            ['c.plus', 'load.a'],
            ['c.minus', 'load.b'],
          ],
        },
      },
    },
  },
  {
    id: 'hold-a-voltage',
    path: 'power',
    title: 'Hold a voltage',
    summary: 'A Zener diode breaks down on purpose, always at the same voltage.',
    after: ['one-way-only'],
    at: { x: -15, y: 6 },
    picture: [{ type: 'zener', preset: 'BZX55C5V1' }],
    parts: ['zener'],
    challenge: {
      brief:
        'This supply wanders between 10 and 14 V, but the circuit behind it needs 5 V. **Hold 5 V, whatever the supply does.**',
      lesson:
        'Every diode gives in when the reverse voltage gets high enough. A **Zener diode** is built to do that at an exact voltage and to survive it. Connected backwards, it holds the voltage where it is, because it takes whatever current is needed for that.\n\nThe resistor in front takes the rest of the voltage, and it has to be chosen for both extremes. At the lowest supply voltage, enough current must be left over for the Zener. At the highest, neither the resistor nor the Zener may get too hot: P = V² ÷ R.\n\nThat also shows the limits of the idea. The current flows all the time, used or not. For anything beyond a few milliamps, people use a regulator.',
      hints: [
        'A resistor from the supply to the load, and a 5.1 V Zener across the load, with its cathode on top.',
        'At 10 V, 4.9 V are left for the resistor. It has to carry the 5 mA of the load and at least 5 mA for the Zener.',
        'If the resistor burns, check its power at 14 V. Resistors take 0.25 W unless you choose a bigger one.',
        'For the bonus, the resistor needs to be about 300 Ω, and rated for 0.5 W.',
      ],
      debrief: {
        shown:
          'The Zener took whatever current was needed to keep its voltage. The same trick protects the inputs of many devices from voltages that are too high.',
        tries: [
          'Take the load away. The Zener now has to carry its current as well, and gets warmer.',
          'Make the resistor 2.2 kΩ and set the supply to 10 V. Too little is left for the Zener, and the voltage sinks.',
        ],
        real: 'The stripe marks the cathode, and in this circuit it points to plus. A Zener from an assortment is usually accurate to 5 %, so expect 4.8 to 5.4 V.',
      },
      given: [
        supply('rough', 'Unsteady supply', { x: 0, y: 0 }, { voltage: 12 }),
        resistor('load', 'Load', { x: 22, y: 0 }, { resistance: 1000 }),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['rough.minus', 'ground.gnd'],
        ['load.b', 'rough.minus'],
      ],
      tests: [
        {
          id: 'low',
          set: [
            { part: 'rough', param: 'voltage', value: 10 },
            { part: 'load', param: 'resistance', value: 1000 },
          ],
          settle: 1,
          window: 0.01,
        },
        {
          id: 'high',
          set: [
            { part: 'rough', param: 'voltage', value: 14 },
            { part: 'load', param: 'resistance', value: 1000 },
          ],
          settle: 1,
          window: 0.01,
        },
        {
          id: 'heavy',
          set: [
            { part: 'rough', param: 'voltage', value: 10 },
            { part: 'load', param: 'resistance', value: 330 },
          ],
          settle: 1,
          window: 0.01,
        },
      ],
      goals: [
        {
          id: 'low',
          text: 'When the supply gives 10 V, the load gets about 5 V (4.95 to 5.7 V).',
          test: 'low',
          measure: { quantity: 'mean', signal: load },
          min: 4.95,
          max: 5.7,
          unit: 'V',
        },
        {
          id: 'high',
          text: 'When the supply gives 14 V, the load still gets about 5 V (4.95 to 5.7 V).',
          test: 'high',
          measure: { quantity: 'mean', signal: load },
          min: 4.95,
          max: 5.7,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'heavy',
          text: 'When the load takes three times the current, it still gets at least 4.7 V from a supply of 10 V.',
          reward: 10,
          goals: [
            {
              id: 'heavy',
              test: 'heavy',
              measure: { quantity: 'mean', signal: load },
              min: 4.7,
              max: 5.7,
              unit: 'V',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: {
          parts: {
            r: { type: 'resistor', params: { resistance: 470 } },
            z: { type: 'zener', preset: 'BZX55C5V1' },
          },
          wires: [
            ['rough.plus', 'r.a'],
            ['r.b', 'load.a'],
            ['z.cathode', 'load.a'],
            ['z.anode', 'ground.gnd'],
          ],
        },
        bonuses: {
          parts: {
            r: { type: 'resistor', params: { resistance: 300, power_rating: 0.5 } },
            z: { type: 'zener', preset: 'BZX55C5V1' },
          },
          wires: [
            ['rough.plus', 'r.a'],
            ['r.b', 'load.a'],
            ['z.cathode', 'load.a'],
            ['z.anode', 'ground.gnd'],
          ],
        },
      },
    },
  },
  {
    id: 'keep-it-steady',
    path: 'power',
    title: 'Keep it steady',
    summary: 'A regulator holds its output still whatever the load does.',
    after: ['fill-the-gaps', 'hold-a-voltage'],
    at: { x: -21, y: 3 },
    picture: [{ type: 'regulator', preset: '7805' }],
    parts: ['regulator', 'electrolytic-capacitor', 'zener'],
    challenge: {
      brief:
        'A small computer needs exactly 5 V, whether it sleeps or works. The rectified supply still has 3 V of ripple. **Give it 5 V that does not move.**',
      lesson:
        'A **voltage regulator** measures its own output, compares it with a built-in reference, and corrects a transistor inside many thousand times a second. Comparing the result with the target and correcting it is called **feedback**, and here it is packed into three legs: in, common and out.\n\nIt needs headroom. A 7805 gives 5 V only while its input stays about 2 V above that, even at the bottom of the ripple.\n\nThe difference turns into heat: P = (Vin − Vout) × I. That is why a regulator often sits on a metal heat sink. If it gets too hot or the current is too high, it protects itself and lets the voltage drop.',
      hints: [
        'In to the raw supply, common to ground, out to the load.',
        'The number tells the voltage: 7805 gives 5 V, 7809 gives 9 V.',
        'The dips of the ripple leave the least room. A large electrolytic capacitor from the input to ground fills them.',
      ],
      debrief: {
        shown:
          'The regulator swallowed 3 V of ripple and a sudden load without letting its output move. One of these sits in almost everything that plugs into a wall.',
        tries: [
          'Lower the raw supply until its dips come within 2 V of the output. The ripple breaks through.',
          'Read the power that the regulator turns into heat, first asleep and then busy.',
        ],
        real: 'With the print facing you, the legs of an L7805 are in, ground and out. Put 0.33 µF at its input and 0.1 µF at its output, close to the legs, or it may oscillate. Above about 1 W it needs a heat sink.',
      },
      given: [
        signalSource(
          'raw',
          'Rectified supply',
          { x: 0, y: 0 },
          { frequency: 100, amplitude: 1.5, offset: 11, output_resistance: 20 },
        ),
        resistor('load', 'Computer', { x: 26, y: 0 }, { resistance: 50, power_rating: 2 }),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['raw.ref', 'ground.gnd'],
        ['load.b', 'raw.ref'],
      ],
      tests: [
        {
          id: 'asleep',
          set: [{ part: 'load', param: 'resistance', value: 5000 }],
          settle: 0.5,
          window: 0.1,
        },
        {
          id: 'busy',
          set: [{ part: 'load', param: 'resistance', value: 50 }],
          settle: 0.5,
          window: 0.1,
        },
        {
          id: 'sagging',
          set: [
            { part: 'load', param: 'resistance', value: 50 },
            { part: 'raw', param: 'offset', value: 9.5 },
          ],
          settle: 0.5,
          window: 0.1,
        },
      ],
      goals: [
        {
          id: 'asleep',
          text: 'When the computer sleeps and takes 1 mA, it gets 4.9 to 5.1 V.',
          test: 'asleep',
          measure: { quantity: 'mean', signal: load },
          min: 4.9,
          max: 5.1,
          unit: 'V',
        },
        {
          id: 'busy',
          text: 'When the computer works and takes 100 mA, it gets 4.9 to 5.1 V.',
          test: 'busy',
          measure: { quantity: 'mean', signal: load },
          min: 4.9,
          max: 5.1,
          unit: 'V',
        },
        {
          id: 'ripple',
          text: 'When the computer works, the ripple it sees is at most 20 mV from peak to peak.',
          test: 'busy',
          measure: { quantity: 'peak_to_peak', signal: load },
          max: 0.02,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'calm',
          text: 'When the rectified supply drops by 1.5 V, the ripple at the computer is still at most 20 mV from peak to peak.',
          reward: 10,
          goals: [
            {
              id: 'ripple',
              test: 'sagging',
              measure: { quantity: 'peak_to_peak', signal: load },
              max: 0.02,
              unit: 'V',
            },
          ],
        },
      ],
      reward: 30,
      solutions: {
        goals: {
          parts: { u: { type: 'regulator', preset: '7805' } },
          wires: [
            ['raw.out', 'u.in'],
            ['u.common', 'ground.gnd'],
            ['u.out', 'load.a'],
          ],
        },
        bonuses: {
          parts: {
            u: { type: 'regulator', preset: '7805' },
            c: { type: 'electrolytic-capacitor', params: { capacitance: 4.7e-4 } },
          },
          wires: [
            ['raw.out', 'u.in'],
            ['u.common', 'ground.gnd'],
            ['u.out', 'load.a'],
            ['c.plus', 'u.in'],
            ['c.minus', 'ground.gnd'],
          ],
        },
      },
    },
  },
  {
    id: 'build-bench-supply',
    path: 'power',
    title: 'Build: bench supply',
    summary: 'From the wall outlet to an adjustable voltage that survives a short circuit.',
    after: ['keep-it-steady'],
    at: { x: -27.5, y: 5.4 },
    picture: 'bench-supply',
    parts: ['transformer', 'fuse', 'shunt-reference', 'npn'],
    challenge: {
      brief:
        'The most useful tool on any bench, and you can build it. **A knob that sets anything from 3 to 12 V, no hum, and no damage when somebody shorts the output.**',
      lesson:
        'The first half is familiar: transformer, bridge, large capacitor. The second half is a regulator that you build yourself, from three ideas.\n\n**A precise judge.** The **TL431** looks like a Zener diode with a third leg. It lets current through as soon as that leg gets more than 2.5 V, and stops when it gets less. Give it a part of the output through two resistors, and it holds the output at 2.5 V × (1 + R1 ÷ R2). Make R1 a knob, and you can set it.\n\n**A strong hand.** The TL431 can only move a few milliamps, so it controls the base of a **power transistor**. One resistor feeds that base, and the TL431 takes away whatever is too much.\n\n**A limit.** In a short circuit, the transistor would try to hold the voltage until it burns. A small resistor in the output turns current into voltage. At about 0.65 V, a second, small transistor wakes up and takes the base current away. Your Korad does the same, with a knob for the limit.',
      hints: [
        'Bridge and a capacitor of 470 µF, rated for 35 V, first.',
        'TIP41C: collector to the capacitor, emitter towards the load. 1 kΩ, rated for ½ W, from the capacitor to its base. TL431: cathode to that base, anode to ground.',
        'The knob goes from the load to the third leg of the TL431, and 620 Ω from there to ground. At most: 2.5 V × (1 + 2500 ÷ 620) = 12.6 V.',
        'The limit: 1.2 Ω between the emitter and the load. A 2N3904 with its base at the emitter of the TIP41C, its emitter at the load and its collector at the base of the TIP41C.',
        'For the bonus, put a second 470 µF beside the first one.',
        'Shorted, the TIP41C has to get rid of about 8 W, so it needs a heat sink: lower its "Heat path, case to air" to 5 K/W, under "Show more" in the inspector.',
      ],
      debrief: {
        shown:
          'From raw alternating current to a clean voltage that you can set, and it survives a short circuit. That is a complete power supply, and everything else on your bench depends on one.',
        tries: [
          'Short the output on the bench and watch the small transistor take over.',
          'Make the 1.2 Ω resistor 0.6 Ω. The limit rises from 0.6 A to almost 1 A, and the heat in a short circuit from about 8 to 11 W.',
          'Replace everything behind the capacitor by an LM317, a regulator with a knob in a single part. It does the same inside.',
        ],
        real: 'Start from a finished adapter that gives low voltage, and leave the wiring of the outlet to a certified one. You own every part of the rest. Screw the TIP41C to a real heat sink, whose metal then carries the voltage of the capacitor. Test it with your multimeter before you connect anything that you care about.',
      },
      given: [
        signalSource(
          'mains',
          'Transformer output',
          { x: 0, y: 0 },
          { frequency: 50, amplitude: 20, output_resistance: 1 },
        ),
        {
          id: 'knob',
          type: 'potentiometer',
          role: 'Voltage',
          at: { x: 22, y: -10 },
          params: { resistance: 2500, position: 0.5, power_rating: 0.5 },
        },
        resistor('load', 'Load', { x: 34, y: 0 }, { resistance: 100, power_rating: 10 }),
        ground({ x: 34, y: 4 }),
      ],
      wired: [['load.b', 'ground.gnd']],
      tests: [
        {
          id: 'up',
          set: [
            { part: 'knob', param: 'position', value: 1 },
            { part: 'load', param: 'resistance', value: 100 },
          ],
          settle: 0.5,
          window: 0.1,
        },
        {
          id: 'down',
          set: [
            { part: 'knob', param: 'position', value: 0 },
            { part: 'load', param: 'resistance', value: 100 },
          ],
          settle: 0.5,
          window: 0.1,
        },
        {
          id: 'short',
          set: [
            { part: 'knob', param: 'position', value: 1 },
            { part: 'load', param: 'resistance', value: 0.1 },
          ],
          settle: 0.5,
          window: 0.1,
        },
      ],
      goals: [
        {
          id: 'up',
          text: 'With the knob all the way up, a load of 100 Ω gets at least 12 V.',
          test: 'up',
          measure: { quantity: 'mean', signal: load },
          min: 12,
          unit: 'V',
        },
        {
          id: 'ripple',
          text: 'With the knob all the way up, the ripple at the load is at most 20 mV from peak to peak.',
          test: 'up',
          measure: { quantity: 'peak_to_peak', signal: load },
          max: 0.02,
          unit: 'V',
        },
        {
          id: 'down',
          text: 'With the knob all the way down, the load gets 0.5 to 3 V.',
          test: 'down',
          measure: { quantity: 'mean', signal: load },
          min: 0.5,
          max: 3,
          unit: 'V',
        },
        {
          id: 'short',
          text: 'With the output shorted, at most 0.7 A flows, and no part burns, however long it lasts.',
          test: 'short',
          measure: { quantity: 'max', signal: { kind: 'current', into: 'load.a' } },
          min: 0.01,
          max: 0.7,
          unit: 'A',
        },
      ],
      bonuses: [
        {
          id: 'clean',
          text: 'With the knob all the way up, the ripple at the load is at most 2 mV from peak to peak.',
          reward: 15,
          goals: [
            {
              id: 'ripple',
              test: 'up',
              measure: { quantity: 'peak_to_peak', signal: load },
              max: 0.002,
              unit: 'V',
            },
          ],
        },
      ],
      reward: 50,
      solutions: { goals: benchSupply(1), bonuses: benchSupply(2) },
    },
  },
];
