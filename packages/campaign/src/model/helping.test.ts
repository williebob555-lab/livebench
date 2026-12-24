import { catalog } from '@livebench/catalog';
import { addPart, addWire, type Endpoint } from '@livebench/document';
import { expect, test } from 'vitest';
import { guides } from '../content/guide/index.ts';
import { skillById } from '../content/index.ts';
import { startingCircuit } from './check.ts';
import { applyChange, helpWith } from './helping.ts';
import type { Challenge, Guide, GuideStep, Skill } from './types.ts';

function open(id: string) {
  const skill = skillById.get(id) as Skill;
  const challenge = skill.challenge as Challenge;
  const guide = guides[id] as Guide;
  const document = startingCircuit(skill, challenge, catalog);
  const step = (name: string) => guide.steps.find((each) => each.id === name) as GuideStep;
  const put = (part: string, type: string, extra: Parameters<typeof addPart>[3]) =>
    addPart(document, catalog.get(type) as never, { x: 40, y: 40 }, { id: part, ...extra });
  const pin = (name: string): Endpoint => {
    const dot = name.indexOf('.');
    return { part: name.slice(0, dot), terminal: name.slice(dot + 1) };
  };
  const join = (from: string, to: string) => addWire(document, pin(from), pin(to))?.id;
  const help = (name: string) => helpWith(document, challenge, guide, step(name), catalog);
  return { document, put, join, help };
}

test('takes out the wire that goes around the part to be put in', () => {
  const { join, help } = open('set-the-current');
  const direct = join('battery.plus', 'led.anode');
  const { assembly, bridge } = help('resistor');
  expect(assembly.parts).toHaveLength(1);
  expect(assembly.remove).toEqual([direct]);
  expect(bridge).not.toBeNull();
});

test('does not join both inputs of an op-amp that is wired the wrong way round', () => {
  const { put, join, help } = open('gain-you-can-trust');
  put('mine', 'opamp', {});
  const crossed = join('microphone.out', 'mine.in-');
  const { assembly } = help('output');
  expect(assembly.remove).toEqual([crossed]);
  // The other input is left to the learner.
  const inputs = assembly.wires.flat().filter(({ terminal }) => terminal.startsWith('in'));
  expect(inputs.map(({ terminal }) => terminal)).toEqual(['in+']);
});

test('offers the worked-out value for a part that has another one', () => {
  const { document, put, join, help } = open('set-the-current');
  put('mine', 'resistor', { params: { resistance: 100 } });
  join('battery.plus', 'mine.a');
  join('mine.b', 'led.anode');
  join('led.cathode', 'battery.minus');
  const { changes, assembly } = help('resistor');
  expect(assembly).toMatchObject({ parts: [], wires: [], remove: [] });
  for (const change of changes) applyChange(document, change);
  expect(document.parts.mine?.params.resistance).toBe(680);
  expect(help('resistor').changes).toEqual([]);
});
