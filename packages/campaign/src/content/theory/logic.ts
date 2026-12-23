import type { TheoryStep } from '../../model/types.ts';

export const logic: Record<string, TheoryStep[]> = {
  'a-gate-decides': [
    {
      id: 'gate',
      title: 'The NAND gate has one rule',
      purpose:
        'A gate reads high as 1 and low as 0 and answers by a fixed rule. A list of all cases is called a **truth table**, and it says everything there is to say about a gate.\n\nThe rule can also be calculated. For numbers that are only 0 or 1, a product is 1 only if both are 1, so NAND is one minus the product.',
      law: { name: 'NAND', formula: 'Y = 1 - A * B' },
      table: {
        head: ['Cable, A', 'Switch, B', 'Output Y'],
        rows: [
          ['0', '0', '1'],
          ['0', '1', '1'],
          ['1', '0', '1'],
          ['1', '1', '0'],
        ],
      },
      use: 'Both switches to 1A and 1B. Compare the column of Y with what you need: it is exactly the wrong way round.',
    },
    {
      id: 'inverter',
      title: 'A second NAND turns it around',
      purpose:
        'Join both inputs of a NAND, and only the first and the last line of its table are left: 0 gives 1, and 1 gives 0. That is an **inverter**. Behind the first gate it undoes the N in NAND.',
      law: { name: 'AND from two NANDs', formula: 'Y = 1 - (1 - A * B)' },
      sum: {
        question: 'Cable in, switch on: what comes out of the second gate?',
        gives: ['output, 0 or 1', ''],
        known: {
          A: [1, '', 'the cable'],
          B: [1, '', 'the switch'],
        },
      },
      use: '1Y to both 2A and 2B, and 2Y to the light. Set A or B to 0 above to check the other cases.',
    },
    {
      id: 'resistor',
      title: 'The light still needs its resistor',
      purpose:
        'A high output is close to 5 V, and the LED keeps its 2.1 V. A resistor has to take the rest, or gate and LED would both suffer. An output of the 74HC family gives a few milliamps without trouble.',
      law: { name: "Ohm's law for an LED", formula: 'I = (V_CC - V_LED) / R' },
      sum: {
        question: 'Which resistor gives about 9 mA?',
        formula: 'R = (V_CC - V_LED) / I',
        gives: ['resistance', 'Ω'],
        known: {
          V_CC: [5, 'V', 'a high output'],
          V_LED: [2.1, 'V', 'a green LED'],
          I: [0.009, 'A', 'the current that you want'],
        },
        choose: 330,
      },
      use: 'From 2Y to the LED. The real current is a little smaller, because the output itself also has some resistance.',
    },
    {
      id: 'open',
      title: 'No input may stay open',
      purpose:
        'The input of a 74HC gate takes practically no current. That is a virtue, but it also means that nothing decides where an open input stands. It collects charge from its surroundings, hovers between 0 and 1, and both transistors of the input stage conduct at once.',
      use: 'For the bonus, tie the inputs of the two unused gates to ground: 3A, 3B, 4A and 4B. Leave their outputs open. An output that nobody uses does no harm.',
    },
  ],
  'a-clock-you-can-hear': [
    {
      id: 'inverter',
      title: 'The inverter has two thresholds',
      purpose:
        'An ordinary gate changes its mind at one voltage. The 74HC14 has two: rising, the input has to pass 2.7 V, and falling, it has to go below 1.6 V. This **hysteresis** gives the capacitor a distance to travel. Without it, the circuit would stop halfway.',
      table: {
        head: ['Input', 'Output', 'The capacitor'],
        rows: [
          ['rises to 2.7 V', 'turns low', 'begins to empty'],
          ['falls to 1.6 V', 'turns high', 'begins to fill'],
        ],
      },
      use: 'Capacitor from 1A to ground, resistor from 1Y back to 1A. Tie the inputs of the other five inverters to ground.',
    },
    {
      id: 'charge',
      title: 'How long the capacitor takes',
      purpose:
        'Through a resistor, a capacitor fills quickly at first and ever more slowly the closer it gets to its goal. R × C is the **time constant**. How many of them pass depends on where the trip begins and ends.',
      law: {
        name: 'Charging from one voltage to another',
        formula: 't = R * C * ln((V - V_1) / (V - V_2))',
      },
      sum: {
        question: 'How long does the trip up take with 27 kΩ and 100 nF?',
        gives: ['time to fill', 's'],
        known: {
          R: [27_000, 'Ω', 'from the output to the input'],
          C: [1e-7, 'F', 'from the input to ground'],
          V: [5, 'V', 'where it wants to go'],
          V_1: [1.6, 'V', 'where it starts'],
          V_2: [2.7, 'V', 'where the inverter stops it'],
        },
      },
      use: 'For the trip down, put in 0 V as the goal, 2.7 V as the start and 1.6 V as the end. It takes a bit longer, so the wave is not quite even.',
    },
    {
      id: 'tone',
      title: 'Both trips make one wave',
      purpose:
        'Added up, the two logarithms are about 0.9. So one wave takes 0.9 × R × C, and the frequency is one divided by that.',
      law: { name: 'Frequency of this oscillator', formula: 'f = 1 / (0.9 * R * C)' },
      sum: {
        question: 'Which resistor plays 440 Hz with 100 nF?',
        formula: 'R = 1 / (0.9 * f * C)',
        gives: ['resistance', 'Ω'],
        known: {
          f: [440, 'Hz', 'the A'],
          C: [1e-7, 'F', 'the capacitor'],
        },
      },
      use: '27 kΩ is the nearest value in many kits and lands inside the goal. For the bonus, build 25 kΩ from 22 kΩ and 2.7 kΩ in a row, and tune by ear or with the scope.',
    },
    {
      id: 'check',
      title: 'Which note is it really?',
      purpose:
        'Go back from the resistor to the note. Twice the resistance is half the frequency, and that is an octave lower. All of this holds for the capacitor too.',
      law: { name: 'Frequency of this oscillator', formula: 'f = 1 / (0.9 * R * C)' },
      sum: {
        question: 'What does 27 kΩ play?',
        gives: ['frequency', 'Hz'],
        known: {
          R: [27_000, 'Ω', 'your resistor'],
          C: [1e-7, 'F', 'the capacitor'],
        },
        measuredBy: { goal: 'tone', within: 0.05 },
      },
      use: 'Compare it with the test. The 0.9 depends on the two thresholds, and these differ from chip to chip.',
    },
  ],
  'one-press-one-step': [
    {
      id: 'flipflop',
      title: 'The flip-flop remembers',
      purpose:
        'At the moment when its clock rises, the 74HC74 copies D to Q and keeps it. /Q is always the opposite. Join /Q to D, and at every clock it copies the opposite of itself: it changes over.\n\nTwo changes make one full round. So the output has half the frequency of the clock.',
      law: { name: 'A flip-flop that changes over', formula: 'f_out = f_in / 2' },
      sum: {
        question: 'Pressed ten times a second, how often does the effect switch on?',
        gives: ['times a second', 'Hz'],
        known: { f_in: [10, 'Hz', 'the foot switch'] },
        measuredBy: { goal: 'half', within: 0.02 },
      },
      use: '/1Q to 1D, the clock to 1CLK, the effect from 1Q. /1PRE and /1CLR act when low, so tie them to 5 V.',
    },
    {
      id: 'pullup',
      title: 'A resistor for when nobody presses',
      purpose:
        'Pressed, the button connects to ground: that is a clear low. Released, it connects to nothing. The **pull-up resistor** makes a clear high of that. It must be large enough that only a little current flows while the button is pressed.',
      law: { name: "Ohm's law", formula: 'I = V / R' },
      sum: {
        question: 'How much current flows through 10 kΩ while the button is pressed?',
        gives: ['current while pressed', 'A'],
        known: {
          V: [5, 'V', 'the supply'],
          R: [10_000, 'Ω', 'the pull-up resistor'],
        },
      },
      use: 'From 5 V to the free side of the button.',
    },
    {
      id: 'debounce',
      title: 'The capacitor sleeps through the bouncing',
      purpose:
        'The contacts bounce for a few milliseconds. A capacitor behind a resistor cannot follow that fast. What counts is that it needs longer to reach the threshold than the bouncing lasts.\n\nWhen the button opens, it fills through both resistors, 10 kΩ and 1 kΩ.',
      law: { name: 'Time to a threshold', formula: 't = R * C * ln(V / (V - V_T))' },
      sum: {
        question: 'Which capacitor takes 8.5 ms to reach the threshold?',
        formula: 'C = t / (R * ln(V / (V - V_T)))',
        gives: ['capacitance', 'F'],
        known: {
          t: [0.0085, 's', 'longer than the bouncing'],
          R: [11_000, 'Ω', '10 kΩ and 1 kΩ in a row'],
          V: [5, 'V', 'where it wants to go'],
          V_T: [2.7, 'V', 'rising threshold of the 74HC14'],
        },
        choose: 1e-6,
      },
      use: 'From the button through 1 kΩ to the capacitor, and from there to 1A of the 74HC14. The 1 kΩ also spares the button: without it, the capacitor would empty through the contacts in one hard spark.',
    },
    {
      id: 'inverter',
      title: 'The inverter makes a clean edge',
      purpose:
        'The slope at the capacitor takes milliseconds, and a flip-flop wants its clock to rise within a fraction of a microsecond. On a slow slope, a little noise at the threshold counts as several clocks. The two thresholds of the 74HC14 rule that out: once it has changed, small wobbles no longer reach the other one.',
      law: { name: 'Hysteresis', formula: 'V_H = V_rising - V_falling' },
      sum: {
        question: 'How large may a disturbance be without a second click?',
        gives: ['hysteresis', 'V'],
        known: {
          V_rising: [2.7, 'V', 'rising threshold'],
          V_falling: [1.6, 'V', 'falling threshold'],
        },
      },
      use: '1Y of the 74HC14 to 1CLK of the 74HC74. Tie the inputs that you do not use to ground.',
    },
    {
      id: 'reset',
      title: 'A resistor and a capacitor say good morning',
      purpose:
        'After power-on, a flip-flop shows whatever it likes. A capacitor at /CLR is empty at first and holds it low, so Q becomes 0. Then the resistor fills it, and the flip-flop is free.',
      law: { name: 'Time constant', formula: 't = R * C' },
      sum: {
        question: 'About how long do 100 kΩ and 100 nF hold it?',
        gives: ['time constant', 's'],
        known: {
          R: [100_000, 'Ω', 'from 5 V to /1CLR'],
          C: [1e-7, 'F', 'from /1CLR to ground'],
        },
      },
      use: 'For the bonus. That is long enough for the supply to settle and too short for anyone to notice.',
    },
  ],
  'one-octave-down': [
    {
      id: 'flipflop',
      title: 'Halving a frequency by counting',
      purpose:
        'The flip-flop changes over at every rising edge of the tone. It takes two of those for one full wave at the output. No tuning, no filter: it holds for every note.',
      law: { name: 'Division by two', formula: 'f_out = f_in / 2' },
      sum: {
        question: 'What becomes of 880 Hz?',
        gives: ['output', 'Hz'],
        known: { f_in: [880, 'Hz', 'the tone'] },
        measuredBy: { goal: 'high', within: 0.005 },
      },
      use: 'Tone to 1CLK, /1Q to 1D, /1PRE and /1CLR to 5 V, and the output from 1Q.',
    },
    {
      id: 'octave',
      title: 'Why half the frequency is an octave',
      purpose:
        'Our hearing works in **ratios**. From 220 to 440 Hz sounds like the same step as from 440 to 880 Hz, although the second one is twice as wide in hertz. An octave is the ratio 2, divided into twelve half steps. To count steps from ratios, take the logarithm.',
      law: { name: 'Half steps between two notes', formula: 'n = 12 * log(f_2 / f_1) / log(2)' },
      sum: {
        question: 'How many half steps are there from 880 Hz to 440 Hz?',
        gives: ['half steps, negative for down', ''],
        known: {
          f_2: [440, 'Hz', 'the new note'],
          f_1: [880, 'Hz', 'the old note'],
        },
      },
      use: 'Try 660 Hz against 440 Hz: about 7, the fifth, the interval of a power chord.',
    },
    {
      id: 'chain',
      title: 'A chain goes on halving',
      purpose:
        'Let each flip-flop be the clock of the next, and each one halves again. After n of them, the frequency is divided by 2 multiplied by itself n times. The same chain, read as a number, is a **binary counter**.',
      law: { name: 'A chain of n flip-flops', formula: 'f_out = f_in / 2 ^ n' },
      sum: {
        question: 'What do two flip-flops make of 880 Hz?',
        gives: ['second voice', 'Hz'],
        known: {
          f_in: [880, 'Hz', 'the tone'],
          n: [2, '', 'number of flip-flops'],
        },
        measuredBy: { goal: 'deep', bonus: 'deep', within: 0.005 },
      },
      use: 'For the bonus: 1Q to 2CLK, /2Q to 2D, the output from 2Q. Now put in 32 768 Hz and 15 flip-flops. That is a quartz watch.',
    },
  ],
  'running-lights': [
    {
      id: 'counter',
      title: 'The counter counts in twos',
      purpose:
        'The four outputs of the 74HC163 are the digits of a binary number. QA is worth 1, QB 2, QC 4 and QD 8. With n digits there are 2 multiplied by itself n times different numbers.',
      law: { name: 'Numbers with n digits', formula: 'N = 2 ^ n' },
      sum: {
        question: 'How many steps do three digits give?',
        gives: ['steps', ''],
        known: { n: [3, '', 'QA, QB and QC'] },
      },
      use: 'One for each light. Connect QA, QB and QC, and leave QD open. /CLR, /LOAD, ENP and ENT belong at 5 V, or the counter stands still.',
    },
    {
      id: 'decoder',
      title: 'The decoder picks one of eight',
      purpose:
        'The 74HC138 reads the number at A, B and C and pulls the output with that number low. All others stay high. These are the first lines of its truth table, and it goes on in the same way.',
      table: {
        head: ['C', 'B', 'A', 'Low output', 'Light'],
        rows: [
          ['0', '0', '0', '/Y0', '1'],
          ['0', '0', '1', '/Y1', '2'],
          ['0', '1', '0', '/Y2', '3'],
          ['0', '1', '1', '/Y3', '4'],
          ['1', '0', '0', '/Y4', '5'],
        ],
      },
      use: 'QA to A, QB to B, QC to C. G1 to 5 V, /G2A and /G2B to ground.',
    },
    {
      id: 'speed',
      title: 'How often each light comes',
      purpose:
        'Every beat moves the light by one. After N beats it is back where it was, so each light comes N times less often than the beat, and it is on for 1 ÷ N of the time.',
      law: { name: 'Repetition', formula: 'f_light = f_beat / N' },
      sum: {
        question: 'How often does light 1 come with a beat of 80 Hz?',
        gives: ['times a second', 'Hz'],
        known: {
          f_beat: [80, 'Hz', 'the beat in the test'],
          N: [8, '', 'number of steps'],
        },
        measuredBy: { goal: 'light1', within: 0.01 },
      },
      use: 'On your bench the beat is 4 Hz, so one round takes two seconds, slow enough to follow.',
    },
    {
      id: 'resistor',
      title: 'One resistor for eight lights',
      purpose:
        'Only one LED is lit at any moment, so all of them can share one resistor. It sits between 5 V and all the plus sides. The chosen output of the decoder is low and lets the current flow to ground.',
      law: { name: "Ohm's law for an LED", formula: 'I = (V_CC - V_LED) / R' },
      sum: {
        question: 'Which resistor makes do with 2 mA?',
        formula: 'R = (V_CC - V_LED) / I',
        gives: ['resistance', 'Ω'],
        known: {
          V_CC: [5, 'V', 'the supply'],
          V_LED: [2, 'V', 'one LED'],
          I: [0.002, 'A', 'a thrifty light'],
        },
        choose: 1500,
      },
      use: 'That is right for the bonus. For more light, 330 Ω give about 9 mA.',
    },
  ],
  'a-wave-from-bits': [
    {
      id: 'register',
      title: 'The shift register is a queue',
      purpose:
        'With every clock, all bits of the 74HC595 move on by one place, and a new one enters at SER. Turn the last bit around and feed it back, and the row first fills with ones and then with zeros. One round takes twice as many beats as there are places.',
      law: { name: 'Frequency of the ring', formula: 'f = f_clock / (2 * n)' },
      sum: {
        question: 'Which note does a clock of 7040 Hz give with eight places?',
        gives: ['frequency of the wave', 'Hz'],
        known: {
          f_clock: [7040, 'Hz', 'the clock'],
          n: [8, '', 'places in the register'],
        },
        measuredBy: { goal: 'tone', within: 0.005 },
      },
      use: "Clock to SRCLK and RCLK, /OE to ground, and QH' through an inverter of the 74HC14 to SER.",
    },
    {
      id: 'resistors',
      title: 'The resistors add up the bits',
      purpose:
        'Each output pulls the common point toward 5 V or toward ground through its resistor. If all resistors are equal, the point settles at the average of all eight outputs. With every bit that turns high, the voltage climbs one step.',
      law: { name: 'Equal resistors', formula: 'V_out = V_CC * k / n' },
      sum: {
        question: 'How high is the wave when all eight bits are high?',
        gives: ['highest voltage', 'V'],
        known: {
          V_CC: [5, 'V', 'a high output'],
          k: [8, '', 'bits that are high'],
          n: [8, '', 'bits in all'],
        },
        measuredBy: { goal: 'swing', within: 0.04 },
      },
      use: 'Eight times 10 kΩ, from QA to QH to the amplifier input. Put in 0 to 8 for k and you have every step of the triangle.',
    },
    {
      id: 'sine',
      title: 'Unequal resistors bend the triangle',
      purpose:
        'A sine is steep in the middle and flat at the top. So the bits that change in the middle need large steps and those at the ends small ones. A step is proportional to 1 ÷ R. The sizes follow the sine itself: with eight steps, step k needs a weight of sin(π × (k − ½) ÷ 8).',
      law: { name: 'Resistor for step k', formula: 'R_k = R_0 / sin(π * (k - 0.5) / 8)' },
      sum: {
        question: 'Which resistor belongs to the first step?',
        gives: ['resistor at QA', 'Ω'],
        known: {
          R_0: [9800, 'Ω', 'so that the largest steps get 10 kΩ'],
          k: [1, '', 'number of the step, 1 to 8'],
        },
        choose: 47_000,
      },
      use: 'For the bonus. Put in 2, 3 and 4 as well: 18, 12 and 10 kΩ. From 5 on, the same values come back in reverse.',
    },
    {
      id: 'filter',
      title: 'A capacitor rounds off the edges',
      purpose:
        'The sixteen little steps are fast, and the wave itself is slow. A capacitor from the output to ground makes a low-pass filter with the eight resistors, which act side by side for it: 1.9 kΩ in total.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'Where does 100 nF put the corner?',
        gives: ['corner', 'Hz'],
        known: {
          R: [1900, 'Ω', 'all resistors side by side'],
          C: [1e-7, 'F', 'from the output to ground'],
        },
      },
      use: 'For the bonus. It lies above the tone of 440 Hz and far below the edges at 7040 Hz. The same trick is at the output of every sound card.',
    },
    {
      id: 'reset',
      title: 'Clear it once at power-on',
      purpose:
        'The register wakes up with random bits. The ring would pass them on forever, turned around at every pass, and the tone would be a mess. /SRCLR clears all places while it is low, so a capacitor holds it low for a moment.',
      law: { name: 'Time constant', formula: 't = R * C' },
      sum: {
        question: 'About how long do 100 kΩ and 100 nF hold it?',
        gives: ['time constant', 's'],
        known: {
          R: [100_000, 'Ω', 'from 5 V to /SRCLR'],
          C: [1e-7, 'F', 'from /SRCLR to ground'],
        },
      },
      use: 'That is about seventy beats of the clock, more than enough to clear eight places.',
    },
  ],
  'build-sequencer': [
    {
      id: 'steps',
      title: 'Counter and decoder walk through the steps',
      purpose:
        'This is "Running lights" again: the counter counts beats, and the decoder pulls one of eight outputs low. In place of a light, each output now has a knob.',
      law: { name: 'Length of the melody', formula: 't = N / f_beat' },
      sum: {
        question: 'How long is one round at a tempo of 5 Hz?',
        gives: ['one round', 's'],
        known: {
          N: [8, '', 'steps'],
          f_beat: [5, 'Hz', 'the tempo'],
        },
      },
      use: 'As before, but /CLR of the counter goes to the start switch.',
    },
    {
      id: 'notes',
      title: 'Which frequencies the notes have',
      purpose:
        'An octave is the ratio 2, and it has twelve half steps, all with the same ratio. So one half step is the twelfth root of 2. Count the half steps from a note that you know, and you have any other.',
      law: { name: 'Equal temperament', formula: 'f = f_A * 2 ^ (n / 12)' },
      sum: {
        question: 'The C is three half steps above the A. What is its frequency?',
        gives: ['frequency', 'Hz'],
        known: {
          f_A: [220, 'Hz', 'the A of step 1'],
          n: [3, '', 'half steps above it'],
        },
        measuredBy: { goal: 'step3', within: 0.03 },
      },
      use: 'The E is 7 half steps up, and the high A is 12. Put them in and note all four frequencies.',
    },
    {
      id: 'voice',
      title: 'The 555 turns a voltage into a time',
      purpose:
        'The capacitor of the 555 fills through both resistors until it reaches the voltage at the control pin, **V_C**, and starts from half of that. The lower V_C is, the shorter the way.\n\nIt is the charging formula from "A clock you can hear", with these two limits.',
      law: {
        name: 'Time to fill',
        formula: 't_up = (R_A + R_B) * C * ln((V - V_C / 2) / (V - V_C))',
      },
      sum: {
        question: 'How long does the capacitor fill with 3.05 V at the control pin?',
        gives: ['time to fill', 's'],
        known: {
          V_C: [3.05, 'V', 'at the control pin'],
          V: [5, 'V', 'the supply'],
          R_A: [68_000, 'Ω', 'from 5 V to discharge'],
          R_B: [4700, 'Ω', 'from there to threshold and trigger'],
          C: [1e-7, 'F', 'the capacitor'],
        },
      },
      use: 'Try 1.9 V too. The time falls to less than half, and that is how the high A comes about.',
    },
    {
      id: 'pitch',
      title: 'And the time into a pitch',
      purpose:
        'The capacitor empties through the lower resistor alone, always down to half. That takes 0.69 × R_B × C, whatever the voltage is. Filling and emptying together make one wave, and the frequency is one divided by its length.',
      law: { name: 'Frequency of the 555', formula: 'f = 1 / (t_up + 0.69 * R_B * C)' },
      sum: {
        question: 'Which note is that?',
        gives: ['frequency', 'Hz'],
        known: {
          t_up: [0.0042, 's', 'time to fill, from the last step'],
          R_B: [4700, 'Ω', 'from discharge to threshold'],
          C: [1e-7, 'F', 'the capacitor'],
        },
        measuredBy: { goal: 'step1', within: 0.03 },
      },
      use: 'Go back and forth between these two steps until you hit each of your notes, and write down the control voltages. The high A needs about 1.9 V.',
    },
    {
      id: 'knobs',
      title: 'Each knob makes one of these voltages',
      purpose:
        'Inside the 555, a divider holds the control pin at 3.33 V, and seen from outside it has 3.33 kΩ. Your knob pulls against that, through a diode and the low output of the decoder. So knob and inner resistance form a divider between 3.33 V and the 0.6 V of the diode.',
      law: {
        name: 'Knob for a control voltage',
        formula: 'R = R_i * (V_C - V_D) / (V_i - V_C)',
      },
      sum: {
        question: 'Which resistance gives 3.05 V for the low A?',
        gives: ['the knob', 'Ω'],
        known: {
          R_i: [3330, 'Ω', 'inside the 555'],
          V_C: [3.05, 'V', 'the voltage that you need'],
          V_D: [0.6, 'V', 'kept by the diode'],
          V_i: [3.33, 'V', 'the pin when nobody pulls'],
        },
      },
      use: 'Then put in 1.9 V for the high A: about 3 kΩ. Set the knobs near these values and tune the rest on the scope, because near 3.33 V small errors count a lot.',
    },
    {
      id: 'diodes',
      title: 'Eight diodes let only one step speak',
      purpose:
        'Seven outputs of the decoder are high at any time. Without diodes they would pull the control pin up through their knobs, and every knob would change every note. A diode only lets current flow **out of** the pin, into the one output that is low.',
      table: {
        head: ['Output', 'Diode', 'The knob'],
        rows: [
          ['low, the chosen step', 'conducts', 'sets the note'],
          ['high, the other seven', 'blocks', 'does nothing'],
        ],
      },
      use: 'Plus side of each diode to its knob, minus side to the decoder.',
    },
  ],
};
