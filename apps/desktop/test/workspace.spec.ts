import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './app.ts';

/** Pixels per grid unit at 100 %. */
const UNIT = 24;

/** Opens an empty circuit and works on its bench in grid units, measured from the middle. */
async function openBench(page: Page, { withParts = true } = {}) {
  await page.getByRole('button', { name: 'New circuit' }).click();
  if (!withParts) await page.getByRole('tab', { name: 'Parts' }).getByRole('button').click();
  const canvas = page.locator('.ws-canvas canvas');
  await expect(canvas).toBeVisible();
  // The bench grows when a panel closes.
  const box = withParts ? await canvas.boundingBox() : await resting(canvas);
  if (!box) throw new Error('The bench has no size');
  const centre = { x: Math.floor(box.width / 2), y: Math.floor(box.height / 2) };
  const at = (x: number, y: number) =>
    [box.x + centre.x + x * UNIT, box.y + centre.y + y * UNIT] as const;
  return {
    async add(name: string, x: number, y: number) {
      await page.mouse.dblclick(...at(x, y));
      // Keys that come before the list is open are shortcuts of the bench.
      await expect(page.locator('.ws-popup input')).toBeFocused();
      await page.keyboard.type(name);
      await page.keyboard.press('Enter');
    },
    async drag(from: [number, number], to: [number, number]) {
      await page.mouse.move(...at(...from));
      await page.mouse.down();
      await page.mouse.move(...at((from[0] + to[0]) / 2, (from[1] + to[1]) / 2), { steps: 3 });
      await page.mouse.move(...at(...to), { steps: 3 });
      await page.mouse.up();
    },
    move: (x: number, y: number) => page.mouse.move(...at(x, y), { steps: 3 }),
    click: (x: number, y: number) => page.mouse.click(...at(x, y)),
  };
}

test('a circuit is built with the mouse and taken back with undo', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');

  await bench.add('resistor', -3, -3);
  await expect(inspector.getByRole('textbox', { name: 'Name' })).toHaveValue('R1');
  await bench.add('2n3904', 5, -3);
  await expect(inspector.getByRole('combobox', { name: 'Type' })).toHaveValue('2N3904');

  // From the resistor's right end to the transistor's base.
  await bench.drag([-1, -3], [3, -3]);
  await page.keyboard.press('Escape');
  await expect(inspector).toContainText('2 parts on the bench');
  await expect(inspector).toContainText('R1: A is not connected');
  await expect(inspector).not.toContainText('R1: B is not connected');
  await expect(inspector).not.toContainText('Q1: Base is not connected');

  // Deleting the wire and undoing that brings the connection back.
  await bench.click(1, -3);
  await expect(inspector.getByRole('heading', { name: 'Wire' })).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(inspector).toContainText('R1: B is not connected');
  await page.keyboard.press('Control+z');
  await expect(inspector).not.toContainText('R1: B is not connected');
});

test('a wire dropped in the open offers a part, which it runs into', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');
  await bench.add('resistor', -4, -3);
  await bench.drag([-2, -3], [2, -3]);
  await expect(page.locator('.ws-popup input')).toBeFocused();
  await page.keyboard.type('capacitor');
  await page.keyboard.press('Enter');
  await expect(inspector.getByRole('textbox', { name: 'Name' })).toHaveValue('C1');
  await page.keyboard.press('Escape');
  await expect(inspector).toContainText('C1: B is not connected');
  await expect(inspector).not.toContainText('C1: A is not connected');
});

test('text fields keep their own editing keys', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  await bench.add('resistor', 0, -3);
  const search = page.getByPlaceholder('Find a part');
  await search.fill('diode');
  await search.press('Control+a');
  await search.press('Delete');
  await expect(search).toHaveValue('');
  await expect(page.locator('.ws-inspector')).toContainText('Resistor');
});

test('parts plugged into one column of a breadboard are connected', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');
  await bench.add('breadboard', 0, 0);
  await bench.add('resistor', 0, 4);
  await bench.add('led', 4, 5);
  await page.keyboard.press('Escape');
  await expect(inspector).toContainText('3 parts on the bench');
  await expect(inspector).not.toContainText('not connected');

  // Standing upright in one column, the strip joins both of its ends.
  await bench.click(0, 4);
  await page.keyboard.press('r');
  await page.keyboard.press('Escape');
  await expect(inspector).toContainText('R1 has two pins in one strip');
});

test('the component tester names the pins of what is plugged into it', async ({ launch }) => {
  const { page } = await launch();
  // The tester is wider than the bench of a small window.
  const bench = await openBench(page, { withParts: false });
  const inspector = page.locator('.ws-inspector');
  await bench.add('LCR-T4', 0, 0);
  await bench.add('2N3904', -9, 7);
  await page.keyboard.press('Escape');
  // Its button.
  await bench.click(11, 8);
  await expect(inspector).toContainText('NPN transistor');
  await expect(inspector).toContainText('Emitter at contact 1, base at 2, collector at 3');
});

test('tabs along the parts list lead to each kind of part', async ({ launch }) => {
  const { page } = await launch();
  await openBench(page);
  const tab = page.getByRole('navigation', { name: 'Kinds of parts' }).getByRole('button', {
    name: 'Audio',
  });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('button', { name: 'Guitar pickup' })).toBeInViewport();
});

test('a circuit is built with keys', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');

  // A resistor, turned while it is still in hand, with its value typed right after.
  await bench.move(0, -3);
  await page.keyboard.press('o');
  await page.keyboard.press('r');
  await bench.click(0, -3);
  await page.keyboard.type('4k7');
  await page.keyboard.press('Enter');
  await expect(inspector.getByRole('textbox', { name: 'Resistance' })).toHaveValue('4.7\u202fkΩ');

  // It stands upright, so a ground right below it connects.
  await page.keyboard.press('g');
  await bench.click(0, -1);
  await expect(inspector.getByRole('textbox', { name: 'Name' })).toHaveValue('GND1');
  await page.keyboard.press('Escape');
  await expect(inspector).toContainText('2 parts on the bench');
  await expect(inspector).toContainText('R1: A is not connected');
  await expect(inspector).not.toContainText('R1: B is not connected');

  // Enter opens the value as well, and stays open when it is released.
  await bench.click(0, -3);
  await page.keyboard.press('Enter');
  const value = page.locator('.ws-popup').getByRole('textbox', { name: 'Resistance' });
  await expect(value).toBeFocused();
  await page.keyboard.type('220');
  await page.keyboard.press('Enter');
  await expect(value).toBeHidden();
  await expect(inspector.getByRole('textbox', { name: 'Resistance' })).toHaveValue('220\u202fΩ');
});

test('a part can be turned while it is dragged', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');
  await bench.add('ground', 4, 2);
  await bench.add('resistor', -4, 0);
  await bench.move(-4, 0);
  await page.mouse.down();
  await bench.move(0, 0);
  await page.keyboard.press('r');
  await bench.move(4, 0);
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await expect(inspector).toContainText('R1: A is not connected');
  await expect(inspector).not.toContainText('R1: B is not connected');
  // Moving and turning are one step.
  await page.keyboard.press('Control+z');
  await expect(inspector).toContainText('R1: B is not connected');
});

test('a part is pulled out of its wires, which stay open or join', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');
  for (const x of [-7, 0, 7]) await bench.add('resistor', x, -3);
  await bench.drag([-5, -3], [-2, -3]);
  await bench.drag([2, -3], [5, -3]);
  await page.keyboard.press('Escape');
  const isOpen = (end: string) =>
    expect(inspector, `${end} is open`).toContainText(`${end} is not connected`);
  const isConnected = (end: string) =>
    expect(inspector, `${end} is connected`).not.toContainText(`${end} is not connected`);
  await isConnected('R2: A');

  await page.keyboard.down('Alt');
  await bench.drag([0, -3], [0, 3]);
  await page.keyboard.up('Alt');
  await page.keyboard.press('Escape');
  await isOpen('R2: A');
  await isOpen('R2: B');
  // A wire runs where the part was.
  await bench.click(0, -3);
  await expect(inspector.getByRole('heading', { name: 'Wire' })).toBeVisible();

  // One step back, and everything is as it was.
  await page.keyboard.press('Control+z');
  await isConnected('R2: A');
  await isConnected('R2: B');

  await page.keyboard.down('Control');
  await bench.drag([0, -3], [0, 3]);
  await page.keyboard.up('Control');
  await page.keyboard.press('Escape');
  await isOpen('R2: A');
  await bench.click(0, -3);
  await expect(inspector).toContainText('3 parts on the bench');
  await page.keyboard.press('Control+z');
  await isConnected('R2: A');
});

test('the drag that moves the view can be changed', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');
  await bench.add('resistor', 0, 0);
  await page.keyboard.press('Escape');

  await page.keyboard.press('Control+/');
  const dialog = page.getByRole('dialog', { name: 'Keys and mouse' });
  await dialog.getByRole('searchbox').fill('move the view');
  const row = dialog.getByRole('listitem', { name: 'Move the view', exact: true });
  await row.getByRole('button', { name: /^Add/ }).click();
  const field = await row.getByRole('button').last().boundingBox();
  if (!field) throw new Error('The row has no size');
  await page.keyboard.down('Alt');
  await page.mouse.move(field.x + 10, field.y + 8);
  await page.mouse.down();
  await page.mouse.move(field.x + 60, field.y + 9, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await dialog.getByRole('button', { name: 'Close' }).click();

  await page.keyboard.down('Alt');
  await bench.drag([-3, 3], [2, 5]);
  await page.keyboard.up('Alt');
  await bench.click(5, 2);
  await expect(inspector.getByRole('textbox', { name: 'Name' })).toHaveValue('R1');
});

test('the wheel zooms around the pointer and moves nothing', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  await bench.add('resistor', 0, 0);
  await page.keyboard.press('Escape');
  await bench.move(0, 0);
  // Steps of every size, as smooth wheels send them.
  for (const step of [-6, -30, -100, -45, -12, -3]) await page.mouse.wheel(0, step);
  await expect(page.locator('.ws-zoom')).toHaveText('127%');
  // The resistor is still under the pointer.
  await bench.click(0, 0);
  await expect(page.locator('.ws-inspector').getByRole('textbox', { name: 'Name' })).toHaveValue(
    'R1',
  );
});

test('instruments keep their size beside the parts while zooming', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  await bench.add('korad', 0, 0);
  await page.keyboard.press('Escape');
  const face = page.locator('.ws-face');
  const seen = () =>
    face.evaluate((element: HTMLElement) => ({
      shown: element.getBoundingClientRect().width,
      laidOut: element.offsetWidth,
    }));
  const before = await seen();
  await bench.move(0, 0);
  for (const step of [-100, -100, -100]) await page.mouse.wheel(0, step);
  // Scaled as a picture at first, and laid out at its new size once the zoom rests.
  await expect.poll(async () => (await seen()).shown / before.shown).toBeCloseTo(Math.exp(0.36), 2);
  await expect
    .poll(async () => (await seen()).laidOut / before.shown)
    .toBeCloseTo(Math.exp(0.36), 1);
  expect((await seen()).shown / before.shown).toBeCloseTo(Math.exp(0.36), 2);
});

test('a knob turns wherever it is taken', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');
  await bench.add('potentiometer', 0, 0);
  const position = inspector.getByRole('slider', { name: 'Position slider' });
  await expect(position).toHaveValue('0.5');
  // Its pointer is up, and it is taken at the bottom.
  await bench.drag([0.1, 0.25], [-0.6, -0.3]);
  await expect.poll(async () => Number(await position.inputValue())).toBeGreaterThan(0.6);
  // Undo takes all of the turn back in one step, and the part has not been moved.
  await page.keyboard.press('Control+z');
  await expect(position).toHaveValue('0.5');
  await bench.click(0, 0);
  await expect(inspector.getByRole('textbox', { name: 'Name' })).toHaveValue('RV1');
});

test('with real tolerances a resistor shows what it really is', async ({ launch }) => {
  const { page, command } = await launch();
  const bench = await openBench(page);
  await bench.add('resistor', 0, 0);
  const inspector = page.locator('.ws-inspector');
  await expect(inspector.getByRole('textbox', { name: 'Name' })).toHaveValue('R1');
  await expect(inspector).not.toContainText('This very part');
  await command('tolerance');
  await expect(inspector.getByRole('heading', { name: 'This very part' })).toBeVisible();
  await expect(inspector.getByRole('row', { name: /^Resistance .*[+−].*%$/ })).toBeVisible();
});

test('switches on the bench drive a gate, whose truth table follows', async ({ launch }) => {
  const { page } = await launch();
  // The circuit is wider than the bench of a small window.
  const bench = await openBench(page, { withParts: false });
  await bench.add('AND gate', 4, 0);
  await bench.add('logic switch', -6, -5);
  await bench.add('logic switch', -6, 2);
  await bench.add('ideal voltage source', 9, -7);
  await bench.add('ground', 3, 8);
  await page.keyboard.press('Escape');
  await bench.drag([-3, -5], [1, -1]);
  await bench.drag([-3, 2], [1, 1]);
  await bench.drag([7, -7], [3, -3]);
  await bench.drag([11, -7], [3, 8]);
  await bench.drag([3, 3], [3, 8]);
  await bench.drag([-6, -2], [3, 8]);
  await bench.drag([-6, 5], [3, 8]);
  await page.getByRole('button', { name: 'Run', exact: true }).click();

  const now = page.locator('.ws-truth tr[aria-current]');
  await bench.click(4.3, 0);
  await expect(now).toHaveText('LLL');
  await bench.click(-6, -5);
  await bench.click(4.3, 0);
  await expect(now).toHaveText('HLL');
  await bench.click(-6, 2);
  await bench.click(4.3, 0);
  await expect(now).toHaveText('HHH');
});

test('the inspector holds still while a slider moves', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  await bench.add('battery', 2, 2);
  await bench.add('ground', 4, 5);
  await bench.add('resistor', 2, -4);
  await page.keyboard.press('Escape');
  await bench.drag([0, 2], [0, -4]);
  await bench.drag([4, 2], [4, 5]);
  await bench.drag([4, -4], [4, 2]);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await bench.click(2, -4);

  const inspector = page.locator('.ws-inspector');
  const slider = inspector.getByRole('slider', { name: 'Resistance slider' });
  const box = await slider.boundingBox();
  if (!box) throw new Error('No slider');
  await expect(inspector.locator('.ws-readings')).toContainText('mA');
  // Looks at every frame: where the sections are, and whether a reading is missing.
  await page.evaluate(() => {
    const panel = document.querySelector('.ws-inspector');
    const seen = new Set<string>();
    Object.assign(window, { seen });
    const look = () => {
      const sections = [...(panel?.querySelectorAll('section') ?? [])];
      const cells = [...(panel?.querySelectorAll('.ws-readings td') ?? [])];
      const places = sections.map((section) => Math.round(section.getBoundingClientRect().top));
      const isMissing = cells.length === 0 || cells.some((cell) => cell.textContent === '–');
      seen.add(`${places.join(' ')} ${isMissing ? 'missing' : 'there'}`);
      requestAnimationFrame(look);
    };
    look();
  });
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.5, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, y, { steps: 15 });
  await page.mouse.move(box.x + box.width * 0.45, y, { steps: 15 });
  await page.mouse.up();
  const seen = await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen]);
  expect(seen).toEqual([expect.stringMatching(/there$/)]);
});

test('a part dragged back into the parts list is deleted', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');
  await bench.add('resistor', -4, -3);
  await bench.add('capacitor', 4, -3);
  await page.keyboard.press('Escape');
  const list = await page.locator('.ws-parts').boundingBox();
  if (!list) throw new Error('No parts list');
  const over = [list.x + list.width / 2, list.y + list.height / 2] as const;

  // Out over the list and back again changes nothing. Tried again if needed, because the machine's
  // own pointer comes into play when the window of another test closes.
  await expect(async () => {
    await bench.move(-4, -3);
    await page.mouse.up();
    await page.mouse.down();
    await page.mouse.move(...over, { steps: 6 });
    await expect(page.getByText('Let go to delete R1')).toBeVisible({ timeout: 500 });
  }).toPass();
  await bench.move(-4, -3);
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await expect(inspector).toContainText('2 parts on the bench');

  await bench.move(-4, -3);
  await page.mouse.down();
  await page.mouse.move(...over, { steps: 6 });
  await page.mouse.up();
  await expect(inspector).toContainText('1 part on the bench');
  await page.keyboard.press('Control+z');
  await expect(inspector).toContainText('2 parts on the bench');

  // A new part that is carried back is not placed.
  await page.getByRole('button', { name: 'Resistor', exact: true }).first().hover();
  await page.mouse.down();
  await bench.move(0, 3);
  await page.mouse.move(...over, { steps: 6 });
  await page.mouse.up();
  await bench.click(0, 3);
  await expect(inspector).toContainText('2 parts on the bench');
});

test('a wire is taken back by going back along it', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');
  await bench.add('resistor', -4, -3);
  await page.keyboard.press('Escape');
  await bench.click(-2, -3);
  await bench.move(6, -3);
  await bench.click(6, -3);
  await bench.move(-2, -3);
  await bench.click(-2, -3);
  // Back where it began, so there is no wire.
  await bench.click(2, -3);
  await expect(inspector).toContainText('1 part on the bench');
  await expect(inspector).toContainText('R1: B is not connected');
});

/** Where something is once it has stopped moving. */
async function resting(locator: Locator) {
  for (let before = ''; ; ) {
    const box = await locator.boundingBox();
    if (!box) throw new Error('It is not on screen');
    if (JSON.stringify(box) === before) return box;
    before = JSON.stringify(box);
    await locator.page().waitForTimeout(400);
  }
}

for (const scale of [1, 1.25, 1.5]) {
  test(`a probe points at the cursor on a display scaled to ${100 * scale} %`, async ({
    launch,
  }) => {
    const circuit = join(import.meta.dirname, 'circuits', 'Low-pass filter.livebench');
    const { page } = await launch([`--force-device-scale-factor=${scale}`, circuit]);
    const tips = page.locator('.ws-tip');
    const held = page.locator('.ws-tip[data-held]');
    await expect(tips.first()).toBeVisible();
    expect(await page.evaluate(() => window.devicePixelRatio)).toBeCloseTo(scale);

    // The cables of the oscilloscope end in probes and in clips.
    for (const lead of ['ch1', 'ch1Ground']) {
      for (const zoom of [-3, 0, 4]) {
        const canvas = await page.locator('.ws-canvas canvas').first().boundingBox();
        if (!canvas) throw new Error('The bench has no size');
        const middle = { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 };
        await page.mouse.move(middle.x, middle.y);
        await page.keyboard.press('Home');
        const handle = page.locator(`.ws-tip[data-lead="${lead}"] .ws-tip-area`);
        // The view glides there.
        const area = await resting(handle);
        // Taken by its handle, well away from the tip.
        await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
        await page.mouse.down();
        await page.mouse.move(middle.x, middle.y, { steps: 5 });
        for (let step = 0; step < Math.abs(zoom); step += 1) {
          await page.mouse.wheel(0, zoom > 0 ? -100 : 100);
        }
        for (const [dx, dy] of [
          [37, -61],
          [-83, 20],
        ] as const) {
          const cursor = { x: middle.x + dx, y: middle.y + dy };
          await page.mouse.move(cursor.x, cursor.y, { steps: 4 });
          await expect
            .poll(() =>
              held.evaluate((tip: SVGGElement, at) => {
                const place = tip.getScreenCTM();
                return place ? Math.hypot(place.e - at.x, place.f - at.y) : Number.NaN;
              }, cursor),
            )
            .toBeLessThan(0.6);
        }
        await page.keyboard.press('Escape');
        await page.mouse.up();
      }
    }
  });
}
