import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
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
  await first.page.locator('.challenge').getByRole('button', { name: 'Test', exact: true }).click();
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
  await page.locator('.challenge').getByRole('button', { name: 'Test', exact: true }).click();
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
  await page.locator('.challenge').getByRole('button', { name: 'Test', exact: true }).click();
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
  await page.locator('.challenge').getByRole('button', { name: 'Test', exact: true }).click();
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

  // The panel shows the goals itself. They move onto the bench when it gives way.
  const card = page.locator('.ws-pin').filter({ hasText: 'The current through the LED is about' });
  await expect(page.getByRole('heading', { name: 'Goals' })).toBeVisible();
  await expect(card).toBeHidden();
  await page.getByText('Inspector', { exact: true }).click();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Test' }).click();
  await expect(card.getByLabel('Not met')).toHaveCount(1);

  // Taken down, it stays away.
  await page.getByText('Challenge', { exact: true }).click();
  await page.getByRole('button', { name: 'Take the goals off the bench' }).click();
  await page.getByText('Inspector', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Goals' })).toBeHidden();
  await expect(card).toBeHidden();
});

const INTRODUCTION = ['close-the-loop', 'set-the-current', 'split-the-voltage'];

/** Goes from the start screen to the bench of a challenge. */
async function openChallenge(page: Page, name: string) {
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: new RegExp(`^${name}, `) }).focus();
  await page.keyboard.press('Enter');
  await page
    .locator('.skill footer')
    .getByRole('button', { name: /Go to the bench|Continue/ })
    .click();
}

test('a challenge brings back what its lesson teaches, and leads there and back', async ({
  launch,
  folder,
}) => {
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  await writeFile(join(progress, 'x.json'), log(...INTRODUCTION));
  const { page } = await launch();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  for (const [name, link, lesson] of [
    ['Close the loop', 'Open the lesson', 'A way there and back'],
    ['Set the current', 'Open the lesson', 'The LED and its resistor'],
    ['Split the voltage', 'Open the lesson', 'Splitting a voltage'],
    ['Let the music through', 'What a capacitor does', 'What a capacitor does'],
  ] as const) {
    await page.getByRole('button', { name: new RegExp(`^${name}, `) }).focus();
    await page.keyboard.press('Enter');
    await page.locator('.skill footer').getByRole('button').first().click();
    const panel = page.locator('.challenge');
    await expect(panel.getByRole('heading', { name: /^From the lesson/ })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Show me the way' })).toHaveCount(0);
    await panel.getByRole('button', { name: link }).click();
    await expect(page.getByRole('heading', { name: lesson })).toBeVisible();
    await page.getByRole('button', { name: 'Back to the bench' }).click();
    await expect(panel.getByRole('heading', { name })).toBeVisible();
    await panel.getByRole('button', { name: 'Skill tree' }).click();
  }
});

test('a step asks for one thing at a time, and leaves the wire that matters', async ({
  launch,
  folder,
}) => {
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  await writeFile(join(progress, 'x.json'), log(...INTRODUCTION, 'let-the-music-through'));
  const first = await launch();
  let { page } = first;
  await openChallenge(page, 'Save the tweeter');
  let guide = page.getByRole('region', { name: 'Work it out' });
  await guide.getByRole('button', { name: 'Show me the way' }).click();

  // First the value. Its answer is offered after a first try.
  const value = guide.getByRole('textbox', { name: 'Your value' });
  await expect(guide.getByRole('button', { name: 'Give me the value' })).toBeHidden();
  await value.fill('10n');
  await value.press('Enter');
  await expect(guide.getByText(/10\snF does not fit yet/)).toBeVisible();
  await expect(guide.getByRole('button', { name: 'Give me the value' })).toBeVisible();
  await value.fill('18u');
  await value.press('Enter');

  // Then the part. It is dragged from the step onto the bench, with its value.
  const part = guide.getByRole('button', { name: /18\sµF capacitor/ });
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

  // It is recognized, so only the wires are missing. The one that matters is left to the learner.
  await guide.getByRole('button', { name: 'Connect it for me' }).click();
  await expect(guide.getByRole('button', { name: /for me$/ })).toBeHidden();
  await expect(guide.getByRole('heading', { name: 'Lay the last wire yourself.' })).toBeVisible();
  // A test before that says so, and does not blame a part.
  await page.locator('.challenge').getByRole('button', { name: 'Test', exact: true }).click();
  await expect(page.getByText(/A connection is still open.*Step 1 asks/)).toBeVisible();
  await page.getByRole('button', { name: 'Go to step 1' }).click();
  await guide.getByRole('button', { name: 'Tell me where' }).click();
  await expect(guide.getByRole('listitem').getByText('Tweeter')).toBeVisible();
  await page.keyboard.press('Control+s');
  const path = join(folder, FOLDER, 'Save the tweeter.livebench');
  const read = async () => JSON.parse(await readFile(path, 'utf8'));
  await expect
    .poll(async () =>
      Object.values((await read()).parts).map((part) => (part as { type: string }).type),
    )
    .toContain('capacitor');
  await first.electron.close();
  const circuit = await read();
  const capacitor = Object.values<{ id: string; type: string }>(circuit.parts).find(
    ({ type }) => type === 'capacitor',
  );
  const used = Object.values<{ from: object; to: object }>(circuit.wires)
    .flatMap(({ from, to }) => [from, to] as { part: string; terminal: string }[])
    .find(({ part }) => part === capacitor?.id);
  const free = { part: capacitor?.id, terminal: used?.terminal === 'a' ? 'b' : 'a' };
  circuit.wires.mine = {
    id: 'mine',
    from: free,
    to: { part: 'tweeter', terminal: 'plus' },
    via: [],
  };
  await writeFile(path, JSON.stringify(circuit));

  ({ page } = await launch());
  await openChallenge(page, 'Save the tweeter');
  guide = page.getByRole('region', { name: 'Work it out' });
  // The choice is offered once.
  await expect(page.getByRole('button', { name: 'I’ll do it on my own' })).toHaveCount(1);
  await guide.getByRole('button', { name: 'Show me the way' }).click();
  await expect(guide.getByText('has to come through the capacitor')).toBeVisible();
  await guide.getByRole('button', { name: 'Test my circuit' }).click();
  await expect(page.getByRole('dialog', { name: 'Passed: Save the tweeter' })).toBeVisible();
});

test('a step measures the bench and compares it with what was expected', async ({
  launch,
  folder,
}) => {
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  await writeFile(join(progress, 'x.json'), log(...INTRODUCTION, 'let-the-music-through'));
  const first = await launch();
  await openChallenge(first.page, 'One way only');
  await expect(first.page.getByRole('heading', { name: 'Goals' })).toBeVisible();
  await first.electron.close();

  const path = join(folder, FOLDER, 'One way only.livebench');
  const circuit = JSON.parse(await readFile(path, 'utf8'));
  circuit.parts.mine = {
    id: 'mine',
    type: 'diode',
    name: 'D1',
    at: { x: 10, y: -6 },
    rotation: 0,
    mirrored: false,
    preset: '1N4007',
    params: {},
  };
  const wire = (id: string, from: string[], to: string[]) => {
    const [a, b] = [from, to].map(([part, terminal]) => ({ part, terminal }));
    circuit.wires[id] = { id, from: a, to: b, via: [] };
  };
  wire('w1', ['mains', 'out'], ['mine', 'anode']);
  wire('w2', ['mine', 'cathode'], ['load', 'a']);
  await writeFile(path, JSON.stringify(circuit));

  const { page } = await launch();
  await openChallenge(page, 'One way only');
  const guide = page.getByRole('region', { name: 'Work it out' });
  await guide.getByRole('button', { name: 'Show me the way' }).click();
  await guide.getByRole('button', { name: 'Run and measure' }).click();
  await expect(guide.getByLabel('As expected')).toBeVisible();
});

test('a step points out a wire that does not belong there, and puts it right', async ({
  launch,
  folder,
}) => {
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  await writeFile(join(progress, 'x.json'), log(...INTRODUCTION, 'let-the-music-through'));
  const first = await launch();
  await openChallenge(first.page, 'Save the tweeter');
  await expect(first.page.getByRole('heading', { name: 'Goals' })).toBeVisible();
  await first.electron.close();

  // The capacitor has another value, and a wire goes around it.
  const path = join(folder, FOLDER, 'Save the tweeter.livebench');
  const circuit = JSON.parse(await readFile(path, 'utf8'));
  circuit.parts.mine = {
    id: 'mine',
    type: 'capacitor',
    name: 'C1',
    at: { x: 8, y: -6 },
    rotation: 0,
    mirrored: false,
    params: { capacitance: 1e-9 },
  };
  const wire = (id: string, from: string[], to: string[]) => {
    const [a, b] = [from, to].map(([part, terminal]) => ({ part, terminal }));
    circuit.wires[id] = { id, from: a, to: b, via: [] };
  };
  wire('w1', ['amplifier', 'out'], ['mine', 'a']);
  wire('w2', ['mine', 'b'], ['tweeter', 'plus']);
  wire('direct', ['amplifier', 'out'], ['tweeter', 'plus']);
  await writeFile(path, JSON.stringify(circuit));

  const { page } = await launch();
  await openChallenge(page, 'Save the tweeter');
  const guide = page.getByRole('region', { name: 'Work it out' });
  await guide.getByRole('button', { name: 'Show me the way' }).click();
  await guide.getByRole('textbox', { name: 'Your value' }).fill('18u');
  await guide.getByRole('button', { name: 'Check' }).click();
  await expect(guide.getByText('In this circuit, they stay apart.')).toBeVisible();
  await guide.getByRole('button', { name: 'Put it right for me' }).click();
  await expect(guide.getByText('In this circuit, they stay apart.')).toBeHidden();
  await expect(guide.getByRole('button', { name: /for me$/ })).toBeHidden();
  await page.keyboard.press('Control+s');
  await expect
    .poll(async () => JSON.parse(await readFile(path, 'utf8')).parts.mine.params.capacitance)
    .toBe(1.8e-5);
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

test('a first opening is no fresh start', async ({ launch, folder }) => {
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  const more = ['let-the-music-through', 'small-moves-big', 'which-leg-is-which'];
  await writeFile(
    join(progress, 'x.json'),
    log(...INTRODUCTION, ...more, 'clear-the-mud', 'find-the-note'),
  );
  const { page } = await launch();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'The worn print, open' }).focus();
  await page.keyboard.press('Enter');
  await page.locator('.skill footer').getByRole('button').first().click();
  const guide = page.getByRole('region', { name: 'Work it out' });
  await guide.getByRole('button', { name: 'Show me the way' }).click();
  await expect(page.getByText('starts afresh')).toHaveCount(0);
  // What the tester says is up to the learner to find out, so nothing is waited for.
  await guide.getByRole('button', { name: 'Done' }).click();
  await guide.getByRole('button', { name: 'Next step' }).last().click();
  await expect(guide.getByRole('textbox', { name: 'Your value' })).toBeVisible();
});
