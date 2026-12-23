/**
 * The parts of a well-stocked hobby kit, by part type: all of them, or only certain real parts.
 * This is what someone has at first. They can change it part by part.
 */
const KIT: Record<string, true | string[]> = {
  resistor: true,
  capacitor: true,
  'electrolytic-capacitor': true,
  inductor: true,
  photoresistor: true,
  potentiometer: true,
  diode: ['1N4148', '1N4007', '1N5399', '1N5408', 'FR107', 'FR207'],
  schottky: ['1N5819', '1N5822'],
  zener: [
    'BZX55C2V7',
    'BZX55C3V0',
    'BZX55C3V3',
    'BZX55C3V6',
    'BZX55C3V9',
    'BZX55C4V3',
    'BZX55C4V7',
    'BZX55C5V1',
    'BZX55C5V6',
    'BZX55C6V2',
    'BZX55C6V8',
    'BZX55C7V5',
    'BZX55C8V2',
    'BZX55C9V1',
    'BZX55C10',
    'BZX55C11',
    'BZX55C12',
    'BZX55C13',
    'BZX55C15',
    'BZX55C16',
    'BZX55C18',
    'BZX55C20',
    'BZX55C22',
    'BZX55C24',
    'BZX55C27',
    'BZX55C30',
    'BZX55C33',
  ],
  led: ['red', 'yellow', 'green', 'blue', 'white'],
  npn: ['2N3904', '2N5551', 'S9014', 'S9018', 'S8050', 'C945', 'C1815', 'TIP31C', 'TIP41C', 'D882'],
  pnp: ['2N3906', '2N5401', '2N5087', 'S9015', 'S8550', 'TIP42C', 'B772'],
  nmos: ['IRF540N'],
  'opamp-dual': ['LM358', 'JRC4558'],
  'opamp-quad': ['LM324'],
  opamp: ['TDA2030'],
  regulator: ['7805', '7809'],
  'timer-555': true,
  lm386: true,
  switch: true,
  'changeover-switch': true,
  'push-button': true,
  breadboard: true,
  'hantek-dso2d15': true,
  'korad-u202': true,
  multimeter: true,
};

/** Written the same way everywhere: 'npn/2N3904', or 'resistor' for a part without real parts. */
export const partKey = (type: string, preset?: string): string =>
  preset === undefined ? type : `${type}/${preset}`;

export const kitParts: readonly string[] = Object.entries(KIT).flatMap(([type, presets]) =>
  presets === true ? [type] : presets.map((preset) => partKey(type, preset)),
);
