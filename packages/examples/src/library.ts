import { type CircuitDocument, parseDocument } from '@livebench/document';
import blinker from './circuits/blinker.json?raw';
import crossover from './circuits/crossover.json?raw';
import dimmer from './circuits/dimmer.json?raw';
import drone from './circuits/drone.json?raw';
import lm386 from './circuits/lm386.json?raw';
import overdrive from './circuits/overdrive.json?raw';
import powerStage from './circuits/power-stage.json?raw';
import preamp from './circuits/preamp.json?raw';
import punk from './circuits/punk.json?raw';
import supply from './circuits/supply.json?raw';
import theremin from './circuits/theremin.json?raw';
import tone from './circuits/tone.json?raw';

export interface Example {
  id: string;
  title: string;
  /** What it does and what to play with, in one or two sentences. */
  summary: string;
  document: CircuitDocument;
}

export interface Shelf {
  title: string;
  examples: Example[];
}

/** The files are ordinary circuits. To change one, open it in the app and save it over the old one. */
const example = (id: string, summary: string, text: string): Example => {
  const document = parseDocument(text);
  return { id, title: document.title, summary, document };
};

export const shelves: Shelf[] = [
  {
    title: 'Pedals and amplifiers',
    examples: [
      example(
        'overdrive',
        'A complete pedal on one battery. Turn up Drive and hear a clean note turn rough.',
        overdrive,
      ),
      example(
        'preamp',
        'A single 2N3904 makes a guitar pickup twenty times louder. See how it holds itself halfway open.',
        preamp,
      ),
      example(
        'lm386',
        'One chip, a battery and a small speaker. Flip the switch for ten times the gain.',
        lm386,
      ),
      example(
        'power-stage',
        'Two power transistors take turns to move a real speaker. Hear what the diodes are for.',
        powerStage,
      ),
    ],
  },
  {
    title: 'Sound makers',
    examples: [
      example(
        'punk',
        'Two 555 timers and two knobs, and more noises than you would expect. A classic first synthesizer.',
        punk,
      ),
      example('theremin', 'A 555 whose note follows the light on a photoresistor.', theremin),
      example(
        'drone',
        'Three voices from one 74HC14. Tune two of them close together, and they start to beat.',
        drone,
      ),
    ],
  },
  {
    title: 'Tone and speakers',
    examples: [
      example(
        'tone',
        'Two knobs shape a note that glides through the whole range. Hear where each of them works.',
        tone,
      ),
      example(
        'crossover',
        'Splits the sound between a woofer and a tweeter. With headphones you hear it change sides.',
        crossover,
      ),
    ],
  },
  {
    title: 'Light and power',
    examples: [
      example('dimmer', 'A battery, a knob and an LED. A good place to start.', dimmer),
      example(
        'blinker',
        'Two transistors switch each other off, forever. Slow time down to see how.',
        blinker,
      ),
      example(
        'supply',
        'From the outlet to a steady 5 V, step by step. Follow the wave through every part.',
        supply,
      ),
    ],
  },
];

export const examples: Example[] = shelves.flatMap((shelf) => shelf.examples);
