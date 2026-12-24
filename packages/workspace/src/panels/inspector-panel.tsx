import { type PartDefinition, partKey } from '@livebench/catalog';
import { compileNetlist, type Part, type Problem, type Wire } from '@livebench/document';
import { handleOf } from '@livebench/formula';
import { useBench, useSetting, useShortcut } from '@livebench/module';
import { Button, formatQuantity, Segmented, useObservable } from '@livebench/ui';
import { BookOpenText, ChevronRight, TriangleAlert } from 'lucide-react';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { partOfDevice } from '../editor.ts';
import { terminalReference } from '../live/references.ts';
import type { SteadyReading, SteadyReadings } from '../live/steady.ts';
import { ownedParts } from '../settings.ts';
import { bridgedParts } from '../wiring/boards.ts';
import { PickingBar } from './formula-field.tsx';
import { useDocument, useEditor, useLive, useSteady } from './hooks.ts';
import { voltageAcross } from './hover-card.tsx';
import { ParamForm } from './param-form.tsx';
import { PartPicture } from './part-symbol.tsx';
import { RealValues } from './real-values.tsx';
import { Reference } from './reference.tsx';
import { TruthTableSection } from './truth-table.tsx';

/** Everything about what is selected: readings now, settings, and how it works. */
export function InspectorPanel() {
  const editor = useEditor();
  const document = useDocument();
  const selection = useObservable(useBench().selection);
  if (!document) return null;
  const parts = [...selection].flatMap((id) => document.parts[id] ?? []);
  const wires = [...selection].flatMap((id) => document.wires[id] ?? []);
  const [part] = parts;
  const [wire] = wires;
  const definition = part && editor.catalog.get(part.type);
  return (
    <div className="ws-inspector lb-paper">
      <PickingBar />
      {parts.length === 1 && part && definition ? (
        <PartDetails key={part.id} part={part} definition={definition} />
      ) : parts.length === 0 && wires.length === 1 && wire ? (
        <WireDetails key={wire.id} wire={wire} />
      ) : selection.size > 0 ? (
        <SelectionDetails count={parts.length} total={selection.size} />
      ) : (
        <CircuitDetails />
      )}
    </div>
  );
}

function PartDetails({ part, definition }: { part: Part; definition: PartDefinition }) {
  const editor = useEditor();
  const [showAll, setShowAll] = useState(false);
  const bench = useBench();
  const sheetKey = useShortcut('datasheets.open');
  const Insight = bench.insights[definition.type];
  const basic = definition.params.filter((param) => !param.advanced);
  const advanced = definition.params.filter((param) => param.advanced);
  return (
    <>
      <header className="ws-heading">
        <PartPicture definition={definition} params={part.params} preset={part.preset} />
        <div>
          <NameField part={part} />
          <small>{editor.nameOf(part) ?? definition.name}</small>
          <Ownership part={part} definition={definition} />
        </div>
      </header>
      {bench.dataSheets.has(part.type, part.preset ?? definition.defaultPreset) && (
        <Button
          title={sheetKey ? `Key: ${sheetKey}` : undefined}
          onClick={() => bench.runCommand('datasheets.open')}
        >
          <BookOpenText aria-hidden="true" /> Data sheet
        </Button>
      )}
      <p className="ws-summary">{definition.explanation.summary}</p>
      <PartFailure part={part} />
      {definition.truth && (
        <TruthTableSection part={part} definition={definition} truth={definition.truth} />
      )}
      <PartReadings part={part} definition={definition} />
      {Insight && <Insight partId={part.id} />}
      {(basic.length > 0 || definition.presets || editor.modelsFor(part.type).length > 1) && (
        <section>
          <h3 className="lb-section-title">Settings</h3>
          <ParamForm
            part={part}
            definition={definition}
            params={showAll ? [...basic, ...advanced] : basic}
          />
          {advanced.length > 0 && (
            <Button variant="quiet" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show fewer settings' : `Show ${advanced.length} more`}
            </Button>
          )}
        </section>
      )}
      {definition.simulation.kind === 'model' && <RealValues part={part} definition={definition} />}
      <section className="ws-explain">
        <Explanation title="How it works" text={definition.explanation.howItWorks} open />
        <Explanation title="In depth" text={definition.explanation.inDepth} />
      </section>
    </>
  );
}

/** Whether the user has this part at home, for the list of their own parts. */
function Ownership({ part, definition }: { part: Part; definition: PartDefinition }) {
  const [owned, setOwned] = useSetting(useBench().settings, ownedParts);
  if (definition.simulation.kind === 'ground') return null;
  const key = partKey(definition.type, definition.presets && part.preset);
  // Without a real part chosen there is nothing to have.
  if (definition.presets && part.preset === undefined) return null;
  const has = owned.includes(key);
  return (
    <label className="ws-own">
      <input
        type="checkbox"
        checked={has}
        onChange={() => setOwned(has ? owned.filter((other) => other !== key) : [...owned, key])}
      />
      I have this part
    </label>
  );
}

function Explanation({ title, text, open }: { title: string; text: string; open?: boolean }) {
  return (
    <details open={open}>
      <summary>
        <ChevronRight aria-hidden="true" />
        {title}
      </summary>
      {text.split('\n\n').map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
    </details>
  );
}

function NameField({ part }: { part: Part }) {
  const editor = useEditor();
  const [draft, setDraft] = useState(part.name);
  useEffect(() => setDraft(part.name), [part.name]);
  const taken = Object.values(editor.document?.parts ?? {}).some(
    (other) => other.id !== part.id && other.name === draft.trim(),
  );
  const commit = () => {
    const name = draft.trim();
    if (!name || taken) {
      setDraft(part.name);
      return;
    }
    if (name === part.name) return;
    editor.store?.edit(`Rename ${part.name} to ${name}`, (document) => {
      const target = document.parts[part.id];
      if (target) target.name = name;
    });
  };
  return (
    <input
      className="ws-name"
      aria-label="Name"
      aria-invalid={taken}
      title={taken ? 'Another part has this name' : 'Click to rename'}
      spellCheck={false}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') setDraft(part.name);
      }}
    />
  );
}

/** Why a part broke, and the two ways out: a fresh part, or going back in time. */
function PartFailure({ part }: { part: Part }) {
  const editor = useEditor();
  const status = useObservable(useBench().status);
  const failure = status?.failures.find(({ device }) => partOfDevice(device) === part.id);
  if (!failure) return null;
  const { what, why, remedy } = failure.explanation;
  return (
    <section className="ws-failure" role="alert">
      <h3>
        <TriangleAlert aria-hidden="true" />
        {what.replaceAll(failure.device, part.name)}
      </h3>
      <p>{why.replaceAll(failure.device, part.name)}</p>
      <p>{remedy.replaceAll(failure.device, part.name)}</p>
      <Button onClick={() => editor.repair(part.id)}>Put in a fresh one</Button>
      <small>Or run time backwards to the moment before it failed.</small>
    </section>
  );
}

/** A mean, and below it the alternating part if there is one. */
function ReadingCell({ reading, name }: { reading: SteadyReading | undefined; name: string }) {
  if (!reading) return <td>–</td>;
  return (
    <td>
      <Reference name={name}>{reading.mean}</Reference>
      {reading.swing !== undefined && (
        <small title="How strongly it swings around that, as an RMS value">{reading.swing}</small>
      )}
    </td>
  );
}

function PartReadings({ part, definition }: { part: Part; definition: PartDefinition }) {
  const editor = useEditor();
  const live = useLive();
  const steady = useSteady();
  if (!live || definition.board || definition.simulation.kind === 'none') return null;
  const { readings, frame } = live;
  if (!(part.id in readings.circuit.document.parts)) return null;
  const power = readings.part(frame, part.id, 'power');
  const temperature = readings.part(frame, part.id, 'temperature');
  const across = voltageAcross(editor, part.id, live);
  const handle = handleOf(part.name);
  return (
    <section>
      <h3 className="lb-section-title">Right now</h3>
      <table className="ws-readings">
        <thead>
          <tr>
            <th scope="col">Terminal</th>
            <th scope="col">Voltage</th>
            <th scope="col">Current in</th>
          </tr>
        </thead>
        <tbody>
          {definition.terminals.map((terminal) => {
            const net = readings.terminalNet(part.id, terminal.id);
            const voltage = readings.voltage(frame, net);
            const current = readings.terminalCurrent(frame, part.id, terminal.id);
            return (
              <tr key={terminal.id}>
                <th scope="row" title={terminal.help}>
                  {terminal.label}
                </th>
                <ReadingCell
                  name={terminalReference(part, terminal.id, 'V')}
                  reading={voltage && steady.reading(`${terminal.id} V`, voltage, 'V')}
                />
                <ReadingCell
                  name={terminalReference(part, terminal.id, 'I')}
                  reading={current && steady.reading(`${terminal.id} A`, current, 'A')}
                />
              </tr>
            );
          })}
        </tbody>
      </table>
      <dl className="ws-facts">
        {across !== null && (
          <>
            <dt>Voltage across</dt>
            <dd>
              <Reference name={`${handle}.V`}>{steady.number('across', across, 'V')}</Reference>
            </dd>
          </>
        )}
        {definition.terminals.length === 2 && <RmsFacts handle={handle} steady={steady} />}
        {power && (
          <>
            <dt>Power</dt>
            <dd>
              <Reference name={`${handle}.P`}>{steady.number('power', power.mean, 'W')}</Reference>
            </dd>
          </>
        )}
        {temperature && (
          <>
            <dt>Temperature</dt>
            <dd>{steady.number('temperature', temperature.now, '°C')}</dd>
          </>
        )}
      </dl>
    </section>
  );
}

/** The RMS values between two ends, once they have differed from the averages for a while. */
function RmsFacts({ handle, steady }: { handle: string; steady: SteadyReadings }) {
  const { references } = useBench();
  return ['V', 'I'].map((letter) => {
    const [mean, rms] = [`${handle}.${letter}`, `${handle}.${letter}rms`].map((name) =>
      references.read(name),
    );
    if (!mean || !rms || 'problem' in mean || 'problem' in rms) return null;
    if (!steady.keepsSwinging(rms.name, rms.value > mean.value * 1.02)) return null;
    return (
      <Fragment key={letter}>
        <dt>{rms.label}</dt>
        <dd>
          <Reference name={rms.name}>{formatQuantity(rms.value, rms.unit)}</Reference>
        </dd>
      </Fragment>
    );
  });
}

function WireDetails({ wire }: { wire: Wire }) {
  const editor = useEditor();
  const live = useLive();
  const steady = useSteady();
  const document = useDocument();
  const net = live?.readings.wireNet(wire.id);
  const voltage = live?.readings.voltage(live.frame, net);
  const current = live?.readings.wireCurrent(live.frame, wire.id);
  const ends = useMemo(() => {
    if (!document) return [];
    const { terminalNets, wireNets } = compileNetlist(document, editor.catalog);
    const own = wireNets.get(wire.id);
    return Object.values(document.parts).flatMap((part) =>
      (editor.catalog.get(part.type)?.board
        ? []
        : (editor.catalog.get(part.type)?.terminals ?? [])
      ).flatMap((terminal) =>
        terminalNets.get(`${part.id}/${terminal.id}`) === own
          ? [{ id: part.id, name: part.name, label: terminal.label }]
          : [],
      ),
    );
  }, [document, editor, wire.id]);
  return (
    <>
      <header className="ws-heading">
        <h2>Wire</h2>
      </header>
      <p className="ws-summary">
        Everything a wire touches is at the same voltage. The current can differ from one piece to
        the next, because it splits where wires meet.
      </p>
      <Segmented
        label="Path"
        value={wire.direct ? 'direct' : 'square'}
        options={[
          { value: 'square', label: 'Right angles' },
          { value: 'direct', label: 'Straight' },
        ]}
        onChange={(path) => editor.setDirect(new Set([wire.id]), path === 'direct')}
      />
      <dl className="ws-facts">
        <dt>Voltage</dt>
        <dd>{voltage ? steady.line('voltage', voltage, 'V') : '–'}</dd>
        <dt>Current here</dt>
        <dd>
          {current
            ? steady.line('current', { ...current, mean: Math.abs(current.mean) }, 'A')
            : '–'}
        </dd>
      </dl>
      <section>
        <h3 className="lb-section-title">Connects</h3>
        <ul className="ws-links">
          {ends.map((end) => (
            <li key={`${end.id}/${end.label}`}>
              <button type="button" onClick={() => editor.select([end.id])}>
                {end.name} <small>{end.label}</small>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function SelectionDetails({ count, total }: { count: number; total: number }) {
  const { runCommand } = useBench();
  return (
    <>
      <header className="ws-heading">
        <h2>{count > 0 ? `${count} parts selected` : `${total} items selected`}</h2>
      </header>
      <div className="ws-actions">
        <Button onClick={() => runCommand('workspace.rotate')}>Rotate</Button>
        <Button onClick={() => runCommand('workspace.mirror')}>Mirror</Button>
        <Button onClick={() => runCommand('workspace.duplicate')}>Duplicate</Button>
        <Button onClick={() => runCommand('workspace.tidy')}>Tidy wires</Button>
      </div>
    </>
  );
}

/** With nothing selected: what is still missing before the circuit can work. */
function CircuitDetails() {
  const editor = useEditor();
  const document = useDocument();
  const error = useObservable(useBench().circuitError);
  const problems = useMemo(
    () => (document ? compileNetlist(document, editor.catalog).problems : []),
    [document, editor],
  );
  const bridged = useMemo(
    () => (document ? bridgedParts(document, editor.catalog) : []),
    [document, editor],
  );
  const count = Object.keys(document?.parts ?? {}).length;
  const show = (ids: string[]) => {
    editor.select(ids);
    editor.fit(true);
  };
  if (count === 0) {
    return (
      <>
        <header className="ws-heading">
          <h2>Empty bench</h2>
        </header>
        <p className="ws-summary">
          Drag a part from the list, or double-click the bench and type what you need. Select a part
          to see its readings, its settings and how it works.
        </p>
      </>
    );
  }
  return (
    <>
      <header className="ws-heading">
        <h2>{count === 1 ? '1 part' : `${count} parts`} on the bench</h2>
      </header>
      {error && (
        <button
          type="button"
          className="ws-problem"
          disabled={error.devices.length === 0}
          onClick={() => show(error.devices.map(partOfDevice))}
        >
          <TriangleAlert aria-hidden="true" />
          {error.message}
        </button>
      )}
      {problems.length + bridged.length > 0 && (
        <section>
          <h3 className="lb-section-title">To check</h3>
          <ul className="ws-links">
            {problems.map((problem) => (
              <li key={problem.message}>
                <ProblemLine problem={problem} onShow={show} />
              </li>
            ))}
            {bridged.map((part) => (
              <li key={part.id}>
                <button type="button" onClick={() => show([part.id])}>
                  {part.name} has two pins in one strip, so the breadboard joins them.
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {problems.length + bridged.length === 0 && !error && (
        <p className="ws-summary">
          Everything is connected. Select a part or a wire to see what happens in it.
        </p>
      )}
    </>
  );
}

function ProblemLine({ problem, onShow }: { problem: Problem; onShow(ids: string[]): void }) {
  const editor = useEditor();
  if ('part' in problem) {
    return (
      <button type="button" onClick={() => onShow([problem.part])}>
        {problem.message}
      </button>
    );
  }
  const ground = editor.catalog.get('ground');
  return (
    <span className="ws-fix">
      {problem.message}
      {ground && (
        <Button
          onClick={() =>
            editor.beginPlacing({
              kind: 'part',
              definition: ground,
              rotation: 0,
              mirrored: false,
            })
          }
        >
          Place a ground
        </Button>
      )}
    </span>
  );
}
