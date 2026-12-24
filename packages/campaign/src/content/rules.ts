/** Decisions about the game that are easy to change in one place. */
export const rules = {
  startingMoney: 0,
  /** For using the idea of a challenge once more, with other numbers. */
  again: 5,
  /**
   * What a destroyed part costs. Experiments on the bench are always free. With 'when-checked', a
   * part that is destroyed while a circuit is being checked has to be paid for.
   */
  destroyedParts: 'when-checked' as 'free' | 'when-checked',
};

/** Prices of parts in dollars, close to what single parts cost in a shop. */
const partPrices: Record<string, number> = {
  resistor: 0.1,
  potentiometer: 1.5,
  capacitor: 0.3,
  'electrolytic-capacitor': 0.4,
  inductor: 1.5,
  transformer: 14,
  switch: 1,
  relay: 3,
  fuse: 0.5,
  lamp: 1.5,
  battery: 3,
  diode: 0.1,
  zener: 0.2,
  led: 0.2,
  npn: 0.3,
  pnp: 0.3,
  njfet: 1,
  nmos: 1.2,
  pmos: 1.5,
  opamp: 1.2,
  regulator: 1,
  triode: 15,
  loudspeaker: 12,
  'push-button': 0.3,
  'led-bar': 1.5,
  '74HC00': 0.6,
  '74HC14': 0.6,
  '74HC74': 0.6,
  '74HC138': 0.7,
  '74HC163': 0.9,
  '74HC595': 0.7,
};

export const partPrice = (type: string): number => partPrices[type] ?? 1;
