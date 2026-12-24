import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from './app.ts';

const FOLDER = 'data/bench/Campaign';

const log = (...skills: string[]) =>
  JSON.stringify({
    format: 'livebench-campaign',
    version: 1,
    events: skills.map((skill, at) => ({ id: skill, at, kind: 'passed', skill, reward: 15 })),
  });

test('a solved challenge pays, unlocks the next one and is remembered', async ({
  launch,
  folder,
}) => {
  const first = await launch();
  await first.page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(first.page.getByRole('button', { name: 'Set the current, locked' })).toBeVisible();
  await first.page.getByRole('button', { name: 'Go to the bench' }).click();
  await expect(first.page.getByRole('heading', { name: 'Goals' })).toBeVisible();

  // Nothing is connected yet, so the lamp stays dark.
  await first.page.getByRole('button', { name: 'Test my circuit' }).click();
  await expect(first.page.locator('.challenge').getByLabel('Not met')).toHaveCount(1);
  await first.electron.close();

  // Wire it up as the bench would save it.
  const path = join(folder, FOLDER, 'Close the loop.livebench');
  const circuit = JSON.parse(await readFile(path, 'utf8'));
  const wire = (id: string, from: string[], to: string[]) => {
    const [a, b] = [from, to].map(([part, terminal]) => ({ part, terminal }));
    circuit.wires[id] = { id, from: a, to: b, via: [] };
  };
  wire('w1', ['battery', 'plus'], ['switch', 'a']);
  wire('w2', ['switch', 'b'], ['lamp', 'a']);
  wire('w3', ['lamp', 'b'], ['battery', 'minus']);
  await writeFile(path, JSON.stringify(circuit));

  const { page } = await launch();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.locator('.skill').getByRole('button', { name: 'Continue' }).click();
  // The bench runs the same circuit live.
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByLabel('Time in the circuit')).toHaveText(/^[1-9].*\ss$/);
  await page.getByRole('button', { name: 'Test my circuit' }).click();
  await expect(page.getByRole('dialog', { name: 'Passed: Close the loop' })).toBeVisible();
  // One way leads on from here.
  await page.getByRole('dialog').getByRole('button', { name: 'Next challenge' }).click();
  await expect(page.getByRole('heading', { name: 'Set the current', level: 2 })).toBeVisible();
  await page.locator('.challenge').getByRole('button', { name: 'Skill tree' }).click();
  await expect(page.getByRole('button', { name: 'Set the current, open' })).toBeVisible();
  await expect(page.getByText('$15', { exact: true }).first()).toBeVisible();
  const [name = ''] = await readdir(join(folder, FOLDER, 'Progress'));
  expect(await readFile(join(folder, FOLDER, 'Progress', name), 'utf8')).toContain(
    'close-the-loop',
  );
});

test('progress made on another device appears by itself', async ({ launch, folder }) => {
  const progress = join(folder, FOLDER, 'Progress');
  const { page } = await launch();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await mkdir(progress, { recursive: true });
  await writeFile(
    join(progress, 'laptop.json'),
    log('close-the-loop', 'set-the-current', 'split-the-voltage', 'let-the-music-through'),
  );
  // All five paths are open at once.
  for (const name of [
    'One way only',
    'Take the edge off',
    'Small moves big',
    'Clip the tops',
    'Save the tweeter',
  ]) {
    await expect(page.getByRole('button', { name: `${name}, open` })).toBeVisible();
  }
  await page.getByRole('radio', { name: 'Shop' }).click();
  await page
    .getByRole('article')
    .filter({ hasText: 'Handheld meter' })
    .getByRole('button', { name: 'Buy' })
    .click();
  await expect(page.getByText('$0', { exact: true })).toBeVisible();
});

test('a burnt part is replaced by passing, and the circuit is saved without asking', async ({
  launch,
  folder,
}) => {
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  await writeFile(join(progress, 'laptop.json'), log('close-the-loop'));
  const first = await launch();
  await first.page.getByRole('button', { name: 'Continue', exact: true }).click();
  await first.page.getByRole('button', { name: 'Go to the bench' }).click();
  await expect(first.page.getByRole('heading', { name: 'Goals' })).toBeVisible();
  await first.electron.close();

  // Far too little resistance, in the middle of the circuit and therefore of the view.
  const path = join(folder, FOLDER, 'Set the current.livebench');
  const circuit = JSON.parse(await readFile(path, 'utf8'));
  circuit.parts.r = {
    id: 'r',
    type: 'resistor',
    name: 'R1',
    at: { x: 8, y: 1 },
    rotation: 0,
    mirrored: false,
    params: { resistance: 10 },
  };
  const wire = (id: string, from: string[], to: string[]) => {
    const [a, b] = [from, to].map(([part, terminal]) => ({ part, terminal }));
    circuit.wires[id] = { id, from: a, to: b, via: [] };
  };
  wire('w1', ['battery', 'plus'], ['r', 'a']);
  wire('w2', ['r', 'b'], ['led', 'anode']);
  await writeFile(path, JSON.stringify(circuit));

  const { page } = await launch();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('.skill').getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByText('LED burned out.')).toBeVisible();
  await page.getByRole('button', { name: 'Test my circuit' }).click();
  await expect(page.getByLabel('Not met').first()).toBeVisible();

  // The circuit makes way for the goals, so look for the resistor under the middle of the view.
  await page.getByText('Inspector', { exact: true }).click();
  const resistance = page.getByRole('textbox', { name: 'Resistance' });
  const bench = await page.locator('.ws-canvas canvas').boundingBox();
  if (!bench) throw new Error('There is no bench');
  await expect(async () => {
    for (let y = 0.3; y < 0.85 && !(await resistance.isVisible()); y += 0.025) {
      await page.mouse.click(bench.x + bench.width / 2, bench.y + bench.height * y);
    }
    await expect(resistance).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 10_000 });
  await resistance.fill('680');
  await resistance.press('Enter');
  await page.getByText('Challenge', { exact: true }).click();
  await page.getByRole('button', { name: 'Test my circuit' }).click();
  const passed = page.getByRole('dialog', { name: 'Passed: Set the current' });
  await expect(passed).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('have been replaced')).toBeVisible();

  // The next challenge opens at once, and the changed circuit is in its file.
  await page.getByRole('button', { name: 'Skill tree' }).click();
  await page.getByRole('button', { name: 'Split the voltage, open' }).click();
  await page.getByRole('button', { name: 'Go to the bench' }).click();
  // The title bar names the circuit the same, as a heading of level 1.
  await expect(page.getByRole('heading', { name: 'Split the voltage', level: 2 })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect
    .poll(async () => JSON.parse(await readFile(path, 'utf8')).parts.r.params.resistance)
    .toBe(680);
});

test('the wheel zooms the skill tree around the pointer and moves nothing', async ({
  launch,
  folder,
}) => {
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  await writeFile(join(progress, 'laptop.json'), log('close-the-loop'));
  const { electron, page } = await launch();
  await electron.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]?.setSize(1000, 640),
  );
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const middle = async (name: RegExp) => {
    const box = await page.getByRole('button', { name }).boundingBox();
    if (!box) throw new Error(`${name} is not on the map`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const [here, there] = [/^Split the voltage,/, /^Let the music through,/] as const;
  const distance = async () => {
    const [a, b] = [await middle(here), await middle(there)];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  // The map glides to its place when it opens.
  let last = Number.NaN;
  await expect
    .poll(async () => {
      const before = last;
      last = (await middle(here)).x;
      return Math.abs(last - before);
    })
    .toBeLessThan(0.01);
  const start = await middle(here);
  const apart = await distance();
  await page.mouse.move(start.x, start.y);
  // Steps of every size, as smooth wheels send them.
  const turn = async (direction: number) => {
    for (const step of [6, 30, 100, 45, 12, 3]) await page.mouse.wheel(0, direction * step);
  };
  const expectStill = async () => {
    const now = await middle(here);
    expect(Math.hypot(now.x - start.x, now.y - start.y)).toBeLessThan(1.5);
  };
  await turn(-1);
  await expect.poll(distance).toBeGreaterThan(apart * 1.2);
  await expectStill();
  await turn(1);
  await expect.poll(distance).toBeLessThan(apart * 1.01);
  await expectStill();
  // The page around the map has not moved either.
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll('*')].every((element) => element.scrollTop === 0),
    ),
  ).toBe(true);
});

test('the skill tree works with the keyboard, and the goals stay in view with the inspector', async ({
  launch,
  folder,
}) => {
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  await writeFile(join(progress, 'laptop.json'), log('close-the-loop'));
  const { page } = await launch();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const passed = page.getByRole('button', { name: 'Close the loop, passed' });
  await passed.focus();
  await page.keyboard.press('Enter');
  await expect(passed).toHaveAttribute('aria-pressed', 'true');
  const next = page.getByRole('button', { name: 'Set the current, open' });
  await next.focus();
  await page.keyboard.press('Space');
  await expect(next).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Go to the bench' }).click();

  // The card is there without being asked for, and stays when the panel gives way.
  const card = page.locator('.ws-pin').filter({ hasText: 'Between 9 and 11 mA' });
  await expect(card).toBeVisible();
  await page.getByText('Inspector', { exact: true }).click();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Test' }).click();
  await expect(card.getByLabel('Not met')).toHaveCount(2);

  // Taken down, it stays away.
  await page.getByText('Challenge', { exact: true }).click();
  await page.getByRole('button', { name: 'Take the goals off the bench' }).click();
  await expect(card).toBeHidden();
  await page.getByRole('button', { name: 'Skill tree' }).last().click();
  await page.locator('.skill').getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Pin the goals to the bench' })).toBeVisible();
  await expect(card).toBeHidden();
});

test('a value is worked out from the numbers of the circuit, and goes onto the bench', async ({
  launch,
  folder,
}) => {
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  await writeFile(join(progress, 'laptop-1234.json'), log('close-the-loop'));
  const first = await launch();
  let { page } = first;
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Go to the bench' }).click();
  let guide = page.getByRole('region', { name: 'Work it out' });

  // The part is dragged from the step onto the bench, with its value.
  const part = guide.getByRole('button', { name: /2\.2\skΩ resistor/ });
  await part.scrollIntoViewIfNeeded();
  const [from, bench] = await Promise.all([
    part.boundingBox(),
    page.locator('.ws-canvas canvas').boundingBox(),
  ]);
  if (!from || !bench) throw new Error('Nothing to drag');
  await page.mouse.move(from.x + 30, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(bench.x + bench.width / 2, bench.y + bench.height * 0.8, { steps: 8 });
  await page.mouse.up();
  await expect(part.getByLabel('On the bench')).toBeVisible();

  // It is recognized, so only the wires are missing. The one that matters is left to the learner.
  await guide.getByRole('button', { name: 'Connect it for me' }).click();
  await expect(guide.getByRole('button', { name: /for me$/ })).toBeHidden();
  await expect(guide.getByRole('heading', { name: 'This wire is yours' })).toBeVisible();
  // A test before that says so, and does not blame a part.
  await page.getByRole('button', { name: 'Test my circuit' }).click();
  await expect(page.getByText(/A connection is still open.*Step 1 asks/)).toBeVisible();
  await guide.getByRole('button', { name: 'Tell me where' }).click();
  await expect(guide.getByText('LED (Anode)')).toBeVisible();
  await page.keyboard.press('Control+s');
  const path = join(folder, FOLDER, 'Set the current.livebench');
  const read = async () => JSON.parse(await readFile(path, 'utf8'));
  await expect.poll(async () => Object.keys((await read()).wires).length).toBe(3);
  await first.electron.close();
  const circuit = await read();
  const resistor = Object.values<{ id: string; type: string }>(circuit.parts).find(
    ({ type }) => type === 'resistor',
  );
  const used = Object.values<{ from: object; to: object }>(circuit.wires)
    .flatMap(({ from, to }) => [from, to] as { part: string; terminal: string }[])
    .find(({ part }) => part === resistor?.id);
  const free = { part: resistor?.id, terminal: used?.terminal === 'a' ? 'b' : 'a' };
  circuit.wires.mine = { id: 'mine', from: free, to: { part: 'led', terminal: 'anode' }, via: [] };
  await writeFile(path, JSON.stringify(circuit));
  ({ page } = await launch());
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('.skill').getByRole('button', { name: 'Continue' }).click();
  guide = page.getByRole('region', { name: 'Work it out' });
  await guide.getByRole('button', { name: /^Step 1/ }).click();
  await expect(guide.getByText('There is one path now')).toBeVisible();

  // With another resistor, the LED keeps its share, and the resistor has the rest.
  const shares = guide.getByRole('figure');
  await guide.getByRole('button', { name: 'Run and measure' }).click();
  await expect(shares).toContainText(/LED 1\.7\sV.*Resistor 7\.3\sV/);
  await guide.getByRole('button', { name: 'Next: Who takes the rest?' }).click();
  await guide.getByRole('button', { name: 'More than twice as much' }).click();
  await guide.getByRole('button', { name: 'Change it for me' }).click();
  await expect(guide.getByLabel('As expected')).toBeVisible();
  await expect(shares).toContainText(/LED 1\.7\sV.*Resistor 7\.3\sV/);
  await guide.getByRole('button', { name: 'Next: What is left for the resistor?' }).click();

  // A number of the right kind in the wrong place gives a result, and a reason to look again.
  await expect(
    guide.getByRole('heading', { name: 'What is left for the resistor?' }),
  ).toBeVisible();
  await guide.getByRole('button', { name: '2 V', exact: true }).click();
  await expect(guide.getByText('That would give −7 V.')).toBeVisible();
  await guide.getByRole('button', { name: '9 V', exact: true }).last().click();
  await expect(guide.getByRole('math')).toHaveAccessibleName('V_R = 7\u202fV');
  await guide.getByRole('button', { name: 'Next: Let the resistor set the current' }).click();

  // One of another kind does not go there at all.
  await guide.getByRole('button', { name: '10 mA', exact: true }).click();
  await expect(guide.getByText(/is a voltage, and 10\smA is a current/)).toBeVisible();
  await guide.getByRole('button', { name: '7 V', exact: true }).click();
  await expect(guide.getByText('The nearest that you can buy')).toBeVisible();
  await guide.getByRole('button', { name: 'Change it for me' }).click();

  // The bench shows what was worked out.
  await guide.getByRole('button', { name: 'Next: Predict it, then look' }).click();
  await guide.getByRole('button', { name: '9 V', exact: true }).click();
  await expect(guide.getByLabel('As expected')).toBeVisible();

  // What is worked out stays so, and the way can be left.
  await guide.getByRole('button', { name: /^Step 4/ }).click();
  await expect(guide.getByRole('button', { name: /^Next/ })).toBeVisible();
  await guide.getByRole('button', { name: /^Step 5/ }).click();
  await guide.getByRole('button', { name: 'Test it' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Try other numbers' }).click();
  await guide.getByRole('button', { name: 'On my own' }).click();
  await expect(guide).toBeHidden();
  await expect(page.getByRole('button', { name: /^Give me a hint/ })).toBeVisible();
});

test('a step points out a wire that does not belong there, and puts it right', async ({
  launch,
  folder,
}) => {
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  await writeFile(join(progress, 'x.json'), log('close-the-loop'));
  const first = await launch();
  await first.page.getByRole('button', { name: 'Continue', exact: true }).click();
  await first.page.getByRole('button', { name: 'Go to the bench' }).click();
  await expect(first.page.getByRole('heading', { name: 'Goals' })).toBeVisible();
  await first.electron.close();

  // The resistor has another value, and a wire goes around it.
  const path = join(folder, FOLDER, 'Set the current.livebench');
  const circuit = JSON.parse(await readFile(path, 'utf8'));
  circuit.parts.mine = {
    id: 'mine',
    type: 'resistor',
    name: 'R1',
    at: { x: 8, y: -6 },
    rotation: 0,
    mirrored: false,
    params: { resistance: 100 },
  };
  const wire = (id: string, from: string[], to: string[]) => {
    const [a, b] = [from, to].map(([part, terminal]) => ({ part, terminal }));
    circuit.wires[id] = { id, from: a, to: b, via: [] };
  };
  wire('w1', ['battery', 'plus'], ['mine', 'a']);
  wire('w2', ['mine', 'b'], ['led', 'anode']);
  wire('direct', ['battery', 'plus'], ['led', 'anode']);
  await writeFile(path, JSON.stringify(circuit));

  const { page } = await launch();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('.skill').getByRole('button', { name: 'Continue' }).click();
  const guide = page.getByRole('region', { name: 'Work it out' });
  await guide.getByRole('button', { name: /^Step 4/ }).click();
  // The answer is offered after a first try.
  await expect(guide.getByRole('button', { name: 'Fill it in for me' })).toBeHidden();
  await guide.getByRole('button', { name: '10 mA', exact: true }).click();
  await guide.getByRole('button', { name: 'Fill it in for me' }).click();
  await expect(guide.getByText('In this circuit, they stay apart.')).toBeVisible();
  await guide.getByRole('button', { name: 'Put it right for me' }).click();
  await expect(guide.getByText('In this circuit, they stay apart.')).toBeHidden();
  await expect(guide.getByRole('button', { name: /for me$/ })).toBeHidden();
  await page.keyboard.press('Control+s');
  await expect
    .poll(async () => JSON.parse(await readFile(path, 'utf8')).parts.mine.params.resistance)
    .toBe(680);
  expect(JSON.parse(await readFile(path, 'utf8')).wires.direct).toBeUndefined();
});

test('the bench of a challenge has the settings that it is tested with', async ({
  launch,
  folder,
}) => {
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  await writeFile(join(progress, 'x.json'), log('close-the-loop', 'set-the-current'));
  const first = await launch();
  await first.page.getByRole('button', { name: 'Continue', exact: true }).click();
  await first.page.getByRole('button', { name: 'Go to the bench' }).click();
  await expect(first.page.getByRole('heading', { name: 'Goals' })).toBeVisible();
  await first.electron.close();

  // As an older version left it, where every setting could be changed.
  const path = join(folder, FOLDER, 'Split the voltage.livebench');
  const circuit = JSON.parse(await readFile(path, 'utf8'));
  circuit.parts.load.params.resistance = 470;
  await writeFile(path, JSON.stringify(circuit));

  const { page } = await launch();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('.skill').getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Device has its own values again')).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect
    .poll(async () => JSON.parse(await readFile(path, 'utf8')).parts.load.params.resistance)
    .toBe(10_000);
  await page.getByText('Inspector', { exact: true }).click();
  const bench = page.locator('.ws-canvas canvas');
  const box = await bench.boundingBox();
  if (!box) throw new Error('There is no bench');
  // The device stands on the right. Its exact place depends on the size of the window.
  const note = page.getByText('The test uses the same Device');
  for (let y = 0.3; y < 0.75 && !(await note.isVisible()); y += 0.04) {
    for (let x = 0.6; x < 0.95 && !(await note.isVisible()); x += 0.02) {
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
    }
  }
  await expect(note).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Resistance slider' })).toHaveCount(0);
});

test('a value is read off the tester, and a first opening is no fresh start', async ({
  launch,
  folder,
}) => {
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  const passed = [
    'close-the-loop',
    'set-the-current',
    'split-the-voltage',
    'let-the-music-through',
  ];
  const more = ['small-moves-big', 'which-leg-is-which', 'clear-the-mud', 'find-the-note'];
  await writeFile(join(progress, 'x.json'), log(...passed, ...more));
  const { page } = await launch();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'The worn print, open' }).focus();
  await page.keyboard.press('Enter');
  await page.locator('.skill footer').getByRole('button').first().click();
  const guide = page.getByRole('region', { name: 'Work it out' });
  await guide.getByRole('button', { name: 'Next: The resistor that fits' }).click();
  await expect(page.getByText('starts afresh')).toHaveCount(0);

  const reading = guide.getByRole('textbox', { name: 'C, as the tester shows it' });
  await reading.fill('47n');
  await reading.press('Enter');
  await expect(guide.getByText('It shows another number.')).toBeVisible();
  await reading.fill('82 nF');
  await reading.press('Enter');
  await expect(guide.getByRole('button', { name: /^2\skΩ resistor/ })).toBeVisible();
});
