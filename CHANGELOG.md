# Changelog

## 0.10.1

- Values of parts are picked from the part itself, and the long list in the notepad is gone. While a calculation waits for a value, as in `(9V - `, click a part: the inspector opens, all values that you can use have a frame, and one click writes the value into the notepad. Then the challenge is back in view.
- A setting picks its value the same way. Type `=` or click the small = beside the setting, click the other part, then the value to follow.
- The inspector shows the RMS voltage and current of parts with two terminals when they differ from the average.
- The LiveBench folder that you choose is remembered even if you close the app right after choosing it.
- In a small window, the notepad opens smaller, so that the circuit stays in view, and hints on the bench no longer lie under the voltage scale.

## 0.10.0

- Six new lessons complete the introduction: "A way there and back", "A voltage that moves", "How pure is a wave", "What a capacitor does", "Where a filter begins" and "Power and heat". They are on the skill tree and in the list of lessons.
- Lessons have new pictures: waves that move as the voltage does, the pure waves inside a bent one, a capacitor that fills like a tank, power as the area of a block, and how much of each note a filter leaves.
- The start screen shows the next three lessons that you have not finished, and a button for all of them.
- "Close the loop" and "Let the music through" now only recall their lessons and say what to build, as the other two introduction challenges do.
- Use the values of parts by name in the notepad: `(9V - LED1.V) / 10mA` calculates with the voltage that is really across LED1. Type the name of a part and the notepad offers all that you can use of it.
- In the inspector, click a reading or the name of a setting to write it into the notepad, or drag it there.
- What is measured follows the moment that the bench shows, also when you go back in time. A small wave marks such a line. Click it to keep the number of this moment.
- A setting can follow other parts. Type `=2*R1` as the resistance of R2, or drag the setting of one part onto another. It follows until you type a value or click "Unlink", and one undo takes the change of both back.
- A measured value in a setting is taken once, as a number. The part does not follow it, because it would change what it is set by.
- The inspector shows the voltage across parts with two terminals.

## 0.9.3

- Click a value in a lesson, in the picture or in the text, to copy it. The next click in the notepad puts it at the cursor.

## 0.9.2

- The lessons are on the skill tree, as paper tags tied to the challenge that uses their idea first. They are open at any time. A ring on the tag fills with the steps you have done, and a tick shows a finished lesson.
- Beside the tree, a lesson shows which challenges it helps with, and a challenge shows its lessons.
- A lesson opened from the skill tree leads back to it.
- The notepad has a button at the top right of every page: the bench, challenges, lessons and the main menu.
- In a lesson, the notepad opens beside the page and covers nothing. Drag a result to your answer, or click the result and then the answer field.

## 0.9.1

- The challenge window is new. The goals are at the top, and below them is the one thing to do now. Everything else is folded away.
- Every goal is a full sentence that says what is measured, where, and the range.
- "Set the current" and "Split the voltage" say what to build and recall their lesson in a few words. "Open the lesson" takes you there, and "Back to the bench" brings you back.
- The other challenges keep their optional steps until their lessons are written. A part is called by its name only once it is on the bench.
- When nothing has been added yet, the test says so. Reasons for a missed goal are shorter in the first challenges.
- The pinned goals show in their corner of the bench whenever another panel covers the challenge.

## 0.9.0

- Lessons are new: pages over the whole window that explain one idea each, apart from any challenge. The first three are "Volts, amps and ohms", "The LED and its resistor" and "Splitting a voltage". They are on the start screen and in the Help menu.
- In a lesson, you answer first. Then the circuit shows the reason, and a wrong answer shows you what it would mean in the circuit.
- The circuits in the lessons are drawn to scale, so that the height of a wire is its voltage.
- A formula comes last, as the short form of what you have just worked out with numbers.

## 0.8.2

- "Set the current" lets you compare two resistors first, so you see that the LED takes its share of the voltage and the resistor gets the rest.
- When the current is off, the challenge shows who has how much of the 9 V in your circuit, and why your resistor gives that current.
- After passing, "Next challenge" leads straight on. Where a path splits or ends, you choose on the skill tree.
- In a narrow notepad, a long result keeps its unit: 19.14… mA and not 19.1489….

## 0.8.1

- Several texts in the challenges promised something that the bench does not do, such as a dim lamp in "Small moves big" with 100 kΩ. They now match what you will see.

## 0.8.0

- Every challenge now leads you through it in short steps beside the bench. You put the numbers of the circuit into the formula, the app does the arithmetic, and the part is ready with its value.
- One click puts the parts of a step in and lays the other wires. It keeps what you have built yourself, and takes out a wire that does not belong there.
- One connection in every challenge is left to you: the one that carries the idea. The step says what it has to achieve, and tells you where it goes if you ask.
- The bench shows what you measure beside what you worked out. When a goal is missed, it says what the measured value means.
- After passing, the same idea comes back with other numbers, for $5.
- What the component tester shows is typed in by you, and the transistor in "Made to measure" has its legs in another order. If you had begun this one, test its transistor again.
- Several goals now have to hold for a second load or another transistor, so a lucky guess rarely passes.
- "On my own" turns the steps off, and the hints are there as before.
- The test of a challenge names a shorted battery at once.

## 0.7.1

- Deleting a part no longer takes away the wire it sat on.
- A battery or ideal voltage source whose ends are wired together is named at once, instead of "Circuit complete".
- A new part that finds its own place keeps its legs off wires.

## 0.7.0

- Three challenges with the component tester: find the legs of a transistor without print, measure a capacitor whose value has worn off, and set up an amplifier by the gain that you measured.
- A result copied from the notepad stops waiting when you click the bare bench, however quickly you do.

## 0.6.1

- The test of a challenge and your bench now always measure the same circuit. Before, you could change the parts that a challenge gives you, such as the "Device" in "Split the voltage", while the test kept using the original ones, so its readings did not match your wires.
- The settings of given parts are locked, except knobs, the notes of sources, and what a challenge is about. If a test uses another setting than your bench, such as another frequency, the reading says so.
- "Restart this challenge" is beside the title of every challenge.
- A challenge that you have begun or passed offers a choice: continue your circuit, or restart with only the starting parts. Your earlier circuit is kept in "Older versions".
- You can reset your campaign progress, at the top right of the skill tree. Your own circuits stay, and the circuits of challenges move to "Older versions". On a second computer that syncs the folder, install this version before you reset.
- The notepad can no longer be dragged under the timeline or partly off the screen.

## 0.6.0

- The notepad solves equations: 5=I(10) gives I = 500 mA, and "V=IR for I" gives I = V / R. For a formula with several unknowns, click the one you want.
- A formula in the notepad can stand above the values it uses. Lines without an empty one in between belong together, so several problems can use the same letters.
- Fractions in the notepad stay exact: type 1/3, 1 1/2 or ½, and the result shows as a fraction and as a decimal.
- Click below the last line of the notepad to start a new one.
- Drag a result from the notepad onto a part or its label to change its value, or click the result and then the label.

## 0.5.2

- Pull a part out of its wires: hold Alt while you drag it, and the wires it was between become one.
  Hold Ctrl, and they stay behind with open ends. A part between more than two connections leaves
  its wires open either way.
- "Move without connecting" is on Shift now. All three keys can be changed under "Keys and mouse".

## 0.5.1

- With mains in a circuit, the colors of the low-voltage wires stay readable. The legend says "or
  more" when a voltage is far above its scale.
- Pictures in the parts list and the inspector stay once they are painted. The first time, the
  part's symbol stands in for a moment.
- Names of large parts move out of the way of wires.
- If you pick another place for your LiveBench folder while a challenge is open, the challenge is
  saved first and goes on in the new place. Before, the last change could stay behind in the old one.
- A burnt transistor no longer heats up without limit: its short melts open, as in a real one.

## 0.5.0

- A new main menu: a banner, a different running circuit each time you open the app, with switches you can flip, and challenges and ready-made circuits at the top.
- Music for the start screen, the workspace and the campaign: put your recordings into Music in your LiveBench folder. It fades out while a circuit uses your speakers or microphone.
- The sounds of the bench are softer. The other versions are in Settings.
- Connecting a wire while time runs no longer burns parts for no reason, and a repaired circuit stays repaired when you go back in time.
- Every challenge can be worked out step by step: what each part is for, the formula behind it, and a calculation with the values of the challenge. Try it yourself or let LiveBench show you, change the values to see what they do, and copy the result into a part. All of it is optional.
- More boards: a full-size and a mini breadboard, and perfboards in four sizes.
- Wires go around the names of parts, and wires in a breadboard no longer vanish or join when parts share a hole.
- Crystals from 32.768 kHz to 48 MHz are in the parts list, with their data sheets.
- Part values follow the data sheets of their makers more closely.
- A voltage regulator without power goes to 0 V.
- The timeline can be zoomed and moved while time is stopped.
- Notices appear in the corner and no longer cover the circuit.
- The name LiveBench at the top left leads back to the main menu.
- Challenges save themselves while you work, and stay out of the lists of recent and unsaved circuits.
- A speaker output shows the right level when the circuit also has a loudspeaker driver, and the two-way crossover plays the woofer on the left and the tweeter on the right.
- The LiveBench folder can be moved: LiveBench looks for it and goes on with your circuits and your campaign, also in the middle of a challenge. If it cannot be found, LiveBench asks where it is instead of starting an empty one.
- Changing the folder in the settings brings all circuits along.
- Zooming over the bench is smooth and keeps everything in place, and over the skill tree and the timeline the wheel does the same as over the bench.
- A wire between two empty holes no longer freezes the readings.
- Knobs turn wherever you take them, and boards have a grip to move them by.
- The multimeter measures resistance and finds connections with a beep, and tells you when the circuit is still powered. Auto Set finds slow signals.
- The steps of a challenge no longer give their answer away, and every result can be copied, also with values of your own.
- If a small transistor burns, the challenge says to choose a power transistor.
- Challenges name every chip without a connected supply pin, "Running lights" tests all eight lights, and the bench supply has to deliver 120 mA and limit its own current.
- When the timeline is let go, the time no longer jumps back for a moment.
- "Connect my speakers" puts the speakers close to the circuit.
- Flipping a switch or moving parts no longer makes the last test out of date.

## 0.4.0

- The challenges are reworked: tips from the bench, what you learned, notes for building it for real, and goals that stay in a corner beside the inspector.
- Twelve ready-made circuits on the start screen, to run, change and take apart.
- Wires of one connection join at the nearest point instead of running side by side.
- Drag a part into the parts list to delete it. Replace a burnt part from its red mark.
- LiveBench rests when nothing changes, which saves a lot of battery.
- A data sheet opens beside the inspector when there is little room, and closing it gives the bench its room back.
- A circuit takes the name you save it under at once.
- Questions such as "Save changes?" are no longer covered by notices.
- Outside the campaign, the inspector is in front, and the empty Challenge panel is gone.
- Start over: the first key beside the timeline, or Ctrl+Home, brings time back to 0 s with everything discharged, cool and whole. Home only goes back to the oldest recorded moment.
- A new timeline. It keeps its scale while time runs, zooms finely around the pointer, and shows failures and changes as marks that you can click. Click the time to type one.
- Dragging the timeline holds time, and lets it go on afterwards.
- One press of Escape closes the settings.
- If two devices changed the same challenge circuit, both versions are listed under your LiveBench folder.
- Data sheets for every part of the kit: legs, limits, curves and how to test a real one, with your part's readings next to the maker's limits.
- Comparators, TL431, small 5 V and 9 V regulators, ULN2003, PC817, UC3842, CD4047 and trimmers are in the parts list. Turn a knob by dragging its pointer around.
- Screw terminals, a pin header, and LEDs in 3 mm as well as 5 mm.
- A component tester that tells you which part you put in it.
- Wires no longer loop back over themselves while you draw them. Voltage colors on wires are clearer, and labels stay out of shadows and off other parts.
- The numbers in the inspector hold still, and it no longer flashes while you move a slider.
- The mouse wheel over the bench now only zooms. With a touchpad, map the plain wheel to moving the view under Keys and mouse.
- The bench no longer goes dark for a moment when a value changes.
- Probes and clips point exactly at the cursor while you move them, and their cables swing less.
- Pin the display of an instrument to a corner of the bench.
- Press the knobs of the Korad to choose the digit they change. Instruments no longer have a name floating above them.
- A notepad that calculates with values such as 4.7 kΩ. Copy a result and paste it into a part.
- The bench has sounds of its own, for placing, wiring, switching and destroyed parts. Choose a version of each, or turn them off, under Bench sounds in Settings.
- Challenge circuits save without asking, and the skill tree zooms smoothly.
- The logic analyzer is in the shop.
- Wires in a breadboard have stripped metal ends, and nothing on a breadboard is soldered.
- The inspector shows what a part with real tolerances really measures.
- Safer files: a circuit from a newer version, a crash or two quick saves can no longer cost you work, and a circuit with a broken wire still opens.
- Side panels keep their width, and notices no longer cover buttons.
- New installations start with the Laboratory theme.

## 0.3.0

- LiveBench now reliably stops the howl when your microphone hears your speakers. Earlier versions missed many of them.
- Digital parts: the 74HC kit, single gates, DIP switches, a clock, LED bars and seven-segment displays.
- Campaign: a sixth path, digital logic, with seven challenges from a single gate to an 8-step sequencer.
- A logic analyzer with eight inputs.
- On the Hantek: draw your own generator waveforms or copy one from a trace, save the screen to a file, test traces against limits, and trigger on video signals.

## 0.2.0

- Parts lift, follow the pointer and settle, and their wires move with them.
- Type a value right after placing a part. Common parts have a key of their own.
- Change what the mouse does on the bench, under "Keys and mouse".
- Turn or mirror a part while you are moving it.
- Wires never run on top of each other, and labels keep clear of their neighbours.
- Choose the look of the workbench in Settings: four themes, or your own mix of frame, mat, pages and highlight.
- Breadboards have a real surface.
- The display layers moved from 1 to 5 to Alt 1 to Alt 5, because digits now type a value.

## 0.1.0

The first version to try.

- Build circuits on a bench with parts, wires, and working models of a Hantek DSO2D15 oscilloscope, a Korad U202 power supply and a multimeter.
- Watch voltage and current move through the wires.
- Run time forwards, backwards, step by step, or up to a billion times slower.
- Send your microphone or a recording through a circuit and listen to the result.
- Plug parts into a breadboard, or wire them freely.
- Build with parts that stray from their printed values, as real ones do.
- Learn in the campaign: solve challenges to unlock parts and better equipment, along the paths that you choose.
- Keep everything in one folder that you can sync between devices. If two devices change a circuit, both versions are kept.
- Change every key and mouse action to what you are used to.
- See why a part failed, and what to do about it.
