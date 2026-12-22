import type { NumberParam, ParamDefinition, PartDefinition } from '@livebench/catalog';
import { type Part, setParam } from '@livebench/document';
import { formatQuantity, NumberField, Switch, Tooltip } from '@livebench/ui';
import { useRef } from 'react';
import { useEditor } from './hooks.ts';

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
  return (
    <div className="ws-params">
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
            value={part.preset ?? ''}
            onChange={(event) => {
              const preset = event.target.value;
              editor.store?.edit(`Change ${part.name} type`, (draft) => {
                const target = draft.parts[part.id];
                if (!target) return;
                // A real part brings its own values, so the old ones must not stay on top.
                target.params = {};
                if (preset) target.preset = preset;
                else delete target.preset;
              });
            }}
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
          <Tooltip title={param.label} description={param.help} side="left">
            <span>{param.label}</span>
          </Tooltip>
          <ParamEditor part={part} param={param} />
        </div>
      ))}
    </div>
  );
}

function ParamEditor({ part, param }: { part: Part; param: ParamDefinition }) {
  const editor = useEditor();
  const value = part.params[param.id];
  const set = (next: number | string | boolean) => editor.setPartParam(part.id, param.id, next);
  if (value === undefined && part.preset) {
    return (
      <button
        type="button"
        className="ws-inherited"
        title="Click to use a value of your own"
        onClick={() => set(param.default)}
      >
        from {part.preset}
      </button>
    );
  }
  if (param.kind === 'switch') {
    return <Switch label={param.label} checked={value === true} onChange={set} />;
  }
  if (param.kind === 'choice') {
    return (
      <select
        aria-label={param.label}
        value={String(value ?? param.default)}
        onChange={(event) => set(event.target.value)}
      >
        {param.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }
  return <NumberEditor part={part} param={param} value={Number(value ?? param.default)} />;
}

function NumberEditor({ part, param, value }: { part: Part; param: NumberParam; value: number }) {
  const editor = useEditor();
  const gesture = useRef<ReturnType<NonNullable<typeof editor.store>['gesture']> | null>(null);
  const isLog = param.scale === 'log';
  const toSlider = (v: number) =>
    isLog
      ? Math.log(Math.max(v, param.min) / param.min) / Math.log(param.max / param.min)
      : (v - param.min) / (param.max - param.min);
  const fromSlider = (t: number) => {
    const raw = isLog
      ? param.min * (param.max / param.min) ** t
      : param.min + (param.max - param.min) * t;
    const steps = param.series ? standardValues(param.series) : null;
    return steps ? nearestStandard(raw, steps) : Number(raw.toPrecision(2));
  };
  const finish = () => {
    gesture.current?.commit();
    gesture.current = null;
  };
  return (
    <span className="ws-number">
      <input
        type="range"
        aria-label={`${param.label} slider`}
        aria-valuetext={formatQuantity(value, param.unit)}
        min={0}
        max={1}
        step={0.002}
        value={toSlider(value)}
        onChange={(event) => {
          const next = Math.min(param.max, Math.max(param.min, fromSlider(+event.target.value)));
          // The simulation follows while the slider moves, and undo takes it back in one step.
          gesture.current ??= editor.store?.gesture(`Change ${part.name}`) ?? null;
          gesture.current?.update((draft) => setParam(draft, part.id, param.id, next));
        }}
        onPointerUp={finish}
        onKeyUp={finish}
        onBlur={finish}
      />
      <NumberField
        label={param.label}
        value={value}
        unit={param.unit}
        min={param.min}
        max={param.max}
        scale={param.scale}
        onChange={(next) => editor.setPartParam(part.id, param.id, next)}
      />
    </span>
  );
}

const E24 = [
  1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8,
  7.5, 8.2, 9.1,
];

/** The values in one decade that are sold. E12 is every other value of E24. */
export function standardValues(series: NonNullable<NumberParam['series']>): number[] {
  if (series === 'E24') return E24;
  if (series === 'E12') return E24.filter((_, index) => index % 2 === 0);
  return Array.from({ length: 96 }, (_, index) => Number((10 ** (index / 96)).toFixed(2)));
}

export function nearestStandard(value: number, steps: number[]): number {
  const power = 10 ** Math.floor(Math.log10(value));
  let best = 10 * power;
  for (const step of steps) {
    if (Math.abs(Math.log(value / (step * power))) < Math.abs(Math.log(value / best))) {
      best = step * power;
    }
  }
  return Number(best.toPrecision(3));
}
