import type { TesterDiode, TesterFinding } from '@livebench/protocol';
import { formatQuantity } from '@livebench/ui';

/** What the display means, in a heading and a few sentences. `used` are the contacts with a leg. */
export function describe(
  finding: TesterFinding,
  used: readonly number[],
): { title: string; text: string } {
  switch (finding.kind) {
    case 'unknown':
      if (used.length === 0) {
        return {
          title: 'Nothing is plugged in',
          text: 'Drag a part onto the socket, so that its legs are over the holes.',
        };
      }
      if (used.length === 1) {
        return {
          title: `Only contact ${used[0]} is in use`,
          text: 'A part needs its legs on two different numbers. All holes with the same number are joined, so move the part one hole to the side.',
        };
      }
      return {
        title: 'Nothing it knows',
        text: 'The part is broken, or it is one that the tester cannot measure. It needs more than 25 pF or 10 µH, or less than 50 MΩ.',
      };
    case 'cell':
      return {
        title: 'Something with a voltage of its own',
        text: `Contact ${finding.plus} is ${formatQuantity(finding.volts, 'V')} above contact ${finding.minus} before the test has begun. A battery or another supply is connected, so the tester stops here. On the real one, that can destroy its inputs.`,
      };
    case 'resistors': {
      const [first, second] = finding.resistors;
      if (!first || !second) {
        return {
          title: 'Resistor',
          text: `${formatQuantity(first?.ohms ?? 0, 'Ω', 4)}. A resistor works the same both ways round. Compare this with its colour bands: up to 1 or 5 % beside them is normal, depending on the last band.`,
        };
      }
      const shared = first.contacts.find((contact) => second.contacts.includes(contact));
      return {
        title: 'Two resistors, or a potentiometer',
        text: `They meet at contact ${shared}, which is the wiper if this is a potentiometer. Together they have ${formatQuantity(first.ohms + second.ohms, 'Ω', 3)}, the value printed on it. Turn it and test again to see one side grow and the other shrink.`,
      };
    }
    case 'inductor':
      return {
        title: 'Inductor',
        text: `${formatQuantity(finding.henries, 'H')}, and its wire has ${formatQuantity(finding.ohms, 'Ω')}. The tester timed how slowly the current rises. The primary of a transformer or a loudspeaker shows as an inductor too.`,
      };
    case 'capacitor':
      return {
        title: 'Capacitor',
        text: [
          `${formatQuantity(finding.farads, 'F', 4)}, from the time it takes to charge.`,
          finding.esr !== null &&
            `ESR is the resistance in series with it, here ${finding.esr.toFixed(2)}\u202fΩ. In an old electrolytic capacitor it rises long before the capacitance falls, and that is how to find the bad one in an amplifier.`,
          'If it is an electrolytic one, the tester does not know which side is plus.',
        ]
          .filter(Boolean)
          .join(' '),
      };
    case 'diodes': {
      const breakdown = breakdownOf(finding.diodes);
      if (breakdown !== null) {
        return {
          title: 'Zener diode',
          text: `It conducts both ways: like any diode in one direction, and from about ${formatQuantity(breakdown, 'V', 2)} in the other. That is its Zener voltage at a few milliamperes. The tester has only 5 V, so a Zener diode for more than that looks like an ordinary one.`,
        };
      }
      const [first, ...others] = finding.diodes;
      if (!first || others.length > 0) {
        return {
          title: `${finding.diodes.length} diodes`,
          text: finding.diodes
            .map(({ anode, cathode }) => `Current flows from contact ${anode} to ${cathode}.`)
            .join(' '),
        };
      }
      return {
        title: 'Diode',
        text: `Its anode is at contact ${first.anode} and its cathode, the end with the ring, at ${first.cathode}. At a few milliamperes it drops ${formatQuantity(first.volts, 'V')}: ${kindOfDiode(first.volts)}`,
      };
    }
    case 'bipolar': {
      const { npn, emitter, base, collector, gain } = finding;
      return {
        title: npn ? 'NPN transistor' : 'PNP transistor',
        text: `Emitter at contact ${emitter}, base at ${base}, collector at ${collector}. hFE is its current gain: its collector passes about ${gain.toFixed(0)} times the current into its base. That is at a few milliamperes, and differs a lot between two of the same type.`,
      };
    }
    case 'mosfet': {
      const { nChannel, gate, drain, source, threshold, diode } = finding;
      return {
        title: nChannel ? 'N-channel MOSFET' : 'P-channel MOSFET',
        text: [
          `Gate at contact ${gate}, drain at ${drain}, source at ${source}.`,
          `It begins to conduct at about ${formatQuantity(threshold, 'V')} from gate to source, and needs a few volts more to open fully.`,
          'The capacitance is that of its gate, which has to be charged every time it switches.',
          diode !== null && 'Uf belongs to the diode between drain and source that is part of it.',
        ]
          .filter(Boolean)
          .join(' '),
      };
    }
    case 'jfet': {
      const { nChannel, gate, drain, source, amps, gateVolts } = finding;
      return {
        title: nChannel ? 'N-channel JFET' : 'P-channel JFET',
        text: `Gate at contact ${gate}, drain at ${drain}, source at ${source}. Drain and source may be the other way round, because many JFETs work the same both ways. It conducts without any voltage at the gate. Here it passes ${formatQuantity(amps, 'A')} with ${formatQuantity(gateVolts, 'V')} from gate to source.`,
      };
    }
  }
}

/** The Zener voltage, if these two diodes are the two directions of a single one. */
export function breakdownOf(diodes: readonly TesterDiode[]): number | null {
  const [first, second] = diodes;
  const isOne =
    diodes.length === 2 && first?.anode === second?.cathode && first?.cathode === second?.anode;
  return isOne && first && second ? Math.max(first.volts, second.volts) : null;
}

function kindOfDiode(volts: number): string {
  if (volts < 0.45) return 'so little is typical of a Schottky diode, or of a germanium one.';
  if (volts < 1) return 'usual for a silicon diode.';
  return 'so much is typical of an LED, and it depends on the colour.';
}
