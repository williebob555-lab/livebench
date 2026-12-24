import {
  effectiveParams,
  type FileParam,
  isLimited,
  limitsOf,
  type NumberParam,
  nearestStandard,
  type ParamDefinition,
  type PartDefinition,
  readWave,
  standardValues,
} from '@livebench/catalog';
import {
  formulaOf,
  linkProblem,
  type Part,
  setParam,
  settingsOf,
  unlink,
} from '@livebench/document';
import { useBench } from '@livebench/module';
import { Button, formatQuantity, NumberField, Switch, Tooltip, useObservable } from '@livebench/ui';
import { Equal, Link, Lock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { beginsFormula, isFormula } from '../editor.ts';
import { inSentence } from '../labels.ts';
import { FormulaField } from './formula-field.tsx';
import { useDocument, useEditor } from './hooks.ts';
import { Reference } from './reference.tsx';

/** Editors for a part's parameters, made from its definition. */
export function ParamForm({
  part,
  definition,
  params,
}: {
  part: Part;
  definition: PartDefinition;
  params: ParamDefinition[];
}) {
  const editor = useEditor();
  const models = editor.modelsFor(part.type);
  const model = isLimited(part.type) ? limitsOf(part.type, part.model).model : undefined;
  const access = useObservable(useBench().access);
  const fixedType = access.fixed(part.id);
  const reason = params.map((param) => access.fixed(part.id, param.id)).find(Boolean);
  return (
    <div className="ws-params">
      {reason && (
        <p className="ws-fixed-note">
          <Lock aria-hidden="true" /> {reason}
        </p>
      )}
      {model !== undefined && models.length > 1 && (
        <div className="ws-param">
          <Tooltip
            title="Model"
            description="Simpler models have fewer controls and measure less precisely."
            side="left"
          >
            <span>Model</span>
          </Tooltip>
          <select
            aria-label="Model"
            disabled={fixedType !== null}
            value={model}
            onChange={(event) => editor.setModel(part.id, event.target.value)}
          >
            {models.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}
      {definition.presets && (
        <div className="ws-param">
          <Tooltip
            title="Type"
            description="A real part. Its measured values are used for the simulation."
            side="left"
          >
            <span>Type</span>
          </Tooltip>
          <select
            aria-label="Type"
            disabled={fixedType !== null}
            value={part.preset ?? ''}
            onChange={(event) => editor.setPreset(part.id, event.target.value || undefined)}
          >
            <option value="">Generic</option>
            {definition.presets.map(({ id, description }) => (
              <option key={id} value={id} title={description}>
                {id}
              </option>
            ))}
          </select>
        </div>
      )}
      {params.map((param) => (
        <div className="ws-param" key={param.id}>
          <ParamName part={part} param={param} />
          {part.preset !== undefined && !access.fixed(part.id, param.id) && (
            <button
              type="button"
              className="ws-reset"
              // Its place is kept free, so that nothing moves when a value is changed.
              hidden={!(param.id in part.params)}
              title={`Back to the value of the ${part.preset}`}
              onClick={() =>
                editor.store?.edit(`Reset ${part.name} ${inSentence(param.label)}`, (draft) => {
                  delete draft.parts[part.id]?.params[param.id];
                })
              }
            >
              Reset
            </button>
          )}
          {access.fixed(part.id, param.id) ? (
            <output className="ws-fixed">{fixedValue(part, definition, param)}</output>
          ) : (
            <ParamEditor part={part} definition={definition} param={param} />
          )}
        </div>
      ))}
    </div>
  );
}

/** What a setting is called. A number can be taken from here into the notepad or another part. */
function ParamName({ part, param }: { part: Part; param: ParamDefinition }) {
  const name = settingsOf(part).find((setting) => setting.param.id === param.id)?.name;
  if (name === undefined) {
    return (
      <Tooltip title={param.label} description={param.help} side="left">
        <span>{param.label}</span>
      </Tooltip>
    );
  }
  return (
    <span>
      <Reference name={name} help={param.help}>
        {param.label}
      </Reference>
    </span>
  );
}

/** What a setting follows, with a way to end that. */
function LinkNote({ part, param }: { part: Part; param: NumberParam }) {
  const editor = useEditor();
  const document = useDocument();
  const formula = document ? formulaOf(document, part.id, param.id) : undefined;
  if (!document || formula === undefined) return null;
  const problem = linkProblem(document, part.id, param.id);
  return (
    <span className="ws-link" data-problem={problem ? '' : undefined}>
      <Link aria-hidden="true" />
      <span title={problem}>
        Follows {formula}
        {problem && `. ${problem}`}
      </span>
      <button
        type="button"
        title="Keep this value and stop following"
        onClick={() =>
          editor.store?.edit(`Unlink ${part.name} ${inSentence(param.label)}`, (draft) => {
            const target = draft.parts[part.id];
            if (target) unlink(target, param.id);
          })
        }
      >
        Unlink
      </button>
    </span>
  );
}

/** A setting that can only be read. */
function fixedValue(part: Part, definition: PartDefinition, param: ParamDefinition): string {
  const value = effectiveParams(definition, part)[param.id] ?? param.default;
  if (param.kind === 'number') return formatQuantity(Number(value), param.unit);
  if (param.kind === 'switch') return Number(value) ? 'On' : 'Off';
  if (param.kind === 'choice') {
    return param.options.find((option) => option.value === value)?.label ?? String(value);
  }
  return param.kind === 'file' ? String(value).split(/[\\/]/).at(-1) || 'None' : 'Set';
}

function ParamEditor({
  part,
  definition,
  param,
}: {
  part: Part;
  definition: PartDefinition;
  param: ParamDefinition;
}) {
  const editor = useEditor();
  const value = effectiveParams(definition, part)[param.id] ?? param.default;
  const set = (next: number | string | boolean) => editor.setPartParam(part.id, param.id, next);
  if (param.kind === 'switch') {
    return <Switch label={param.label} checked={value === true || value === 1} onChange={set} />;
  }
  if (param.kind === 'choice') {
    return (
      <select
        aria-label={param.label}
        value={String(value)}
        onChange={(event) => {
          const chosen = param.options.find(
            (option) => String(option.value) === event.target.value,
          );
          if (chosen) set(chosen.value);
        }}
      >
        {param.options.map((option) => (
          <option key={option.value} value={String(option.value)}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }
  if (param.kind === 'wave') {
    const points = readWave(String(value)).map((y, x) => `${x} ${20 - 18 * y}`);
    return (
      <svg className="ws-wave" viewBox="0 0 128 40" role="img" aria-label={param.label}>
        <path d={`M${points.join('L')}`} />
      </svg>
    );
  }
  if (param.kind === 'file') {
    return <FileEditor part={part} param={param} path={String(value)} onChoose={set} />;
  }
  const slider = param.range ?? (param.advanced ? undefined : ([param.min, param.max] as const));
  return <NumberEditor part={part} param={param} value={Number(value)} slider={slider} />;
}

function FileEditor({
  part,
  param,
  path,
  onChoose,
}: {
  part: Part;
  param: FileParam;
  path: string;
  onChoose(path: string): void;
}) {
  const { chooseFile } = useBench();
  const choose = async () => {
    const { fileType, extensions } = param;
    const chosen = await chooseFile({
      title: `${param.label} for ${part.name}`,
      fileType,
      extensions,
    });
    if (chosen) onChoose(chosen);
  };
  return (
    <Button onClick={choose} title={path}>
      {path.split(/[\\/]/).at(-1) || 'Choose'}
    </Button>
  );
}

function NumberEditor({
  part,
  param,
  value,
  slider,
}: {
  part: Part;
  param: NumberParam;
  value: number;
  /** The span of the slider. A value outside of it can still be typed. */
  slider: readonly [number, number] | undefined;
}) {
  const editor = useEditor();
  const document = useDocument();
  const gesture = useRef<ReturnType<NonNullable<typeof editor.store>['gesture']> | null>(null);
  const written = useObservable(editor.formula);
  // The setting can be on screen twice. The formula stays in the field where it was begun.
  const [isHere, setHere] = useState(false);
  const isWriting =
    isHere &&
    written?.inPlace === true &&
    written.part === part.id &&
    written.param.id === param.id;
  const followed = document ? formulaOf(document, part.id, param.id) : undefined;
  const begin = (text: string, cursor?: number) => {
    setHere(true);
    editor.beginFormula(part.id, param, text, cursor);
  };
  const leave = useRef(() => {});
  leave.current = () => {
    const draft = editor.formula.get();
    if (isWriting && draft) editor.formula.set({ ...draft, inPlace: false });
  };
  // Another part was selected to pick a value from it.
  useEffect(() => () => leave.current(), []);
  const [low, high] = slider ?? [param.min, param.max];
  const isLog = param.scale === 'log' && low > 0;
  const toSlider = (v: number) =>
    isLog ? Math.log(Math.max(v, low) / low) / Math.log(high / low) : (v - low) / (high - low);
  const fromSlider = (t: number) => {
    const raw = isLog ? low * (high / low) ** t : low + (high - low) * t;
    const steps = param.series ? standardValues(param.series) : null;
    return steps ? nearestStandard(raw, steps) : Number(raw.toPrecision(2));
  };
  const finish = () => {
    gesture.current?.commit();
    gesture.current = null;
  };
  return (
    <span className="ws-number">
      {slider && (
        <input
          type="range"
          aria-label={`${param.label} slider`}
          aria-valuetext={formatQuantity(value, param.unit)}
          min={0}
          max={1}
          step={0.002}
          value={toSlider(value)}
          onChange={(event) => {
            const next = Math.min(high, Math.max(low, fromSlider(+event.target.value)));
            // The simulation follows while the slider moves, and undo takes it back in one step.
            gesture.current ??= editor.store?.gesture(`Change ${part.name}`) ?? null;
            gesture.current?.update((draft) => setParam(draft, part.id, param.id, next));
          }}
          onPointerUp={finish}
          onKeyUp={finish}
          onBlur={finish}
        />
      )}
      {isWriting ? (
        <FormulaField label={param.label} />
      ) : (
        <NumberField
          label={param.label}
          value={value}
          unit={param.unit}
          min={param.min}
          max={param.max}
          scale={param.scale}
          onChange={(next) => {
            // The same number typed over a formula has to end it too.
            if (next !== value) editor.setPartParam(part.id, param.id, next);
            else {
              editor.store?.edit(`Change ${part.name}`, (draft) => {
                const target = draft.parts[part.id];
                if (target) unlink(target, param.id);
              });
            }
          }}
          formula={{
            text: followed,
            isFormula,
            begin: (text, cursor) => {
              if (beginsFormula(text)) begin(text, cursor);
              return beginsFormula(text);
            },
            accepts: (text) => 'value' in editor.readFormula(part.id, param, text),
            onChange: (text) => editor.setFormula(part.id, param, text),
          }}
        />
      )}
      {!isWriting && (
        <Tooltip
          title="Use the value of another part"
          description="Then click the part, and the value to use."
          side="left"
        >
          <button
            type="button"
            className="ws-use"
            aria-label={`Use the value of another part as ${inSentence(param.label)}`}
            onClick={() => begin(`= ${followed ?? ''}`)}
          >
            <Equal aria-hidden="true" />
          </button>
        </Tooltip>
      )}
      <LinkNote part={part} param={param} />
    </span>
  );
}
