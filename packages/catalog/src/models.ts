import source from './models.json' with { type: 'json' };
import type {
  NumberParam,
  ParamDefinition,
  PartDefinition,
  PartPreset,
  TerminalRole,
} from './types.ts';

/**
 * What the simulation engine says about its own models. `models.json` is printed by the engine:
 * `cargo run -p bench-engine --example models_json`. Definitions take ranges, defaults, presets and
 * help from here, so a part can never offer something the engine does not know.
 */
export interface EngineModel {
  name: string;
  about: string;
  terminals: {
    name: string;
    about: string;
    /** The number of the leg of a real chip. */
    leg?: number;
    role?: TerminalRole;
  }[];
  params: EngineParam[];
  states: { name: string; unit: string; about: string }[];
  presets: { name: string; about: string; params: [string, number][] }[];
}

interface EngineParam {
  name: string;
  about: string;
  unit: string;
  default: number;
  min: number;
  max: number;
}

export const commonStates: string[] = source.common_states.map((state) => state.name);

const models = new Map(
  (source.models as unknown as EngineModel[]).map((model) => [model.name, model]),
);

export function engineModel(name: string): EngineModel {
  const model = models.get(name);
  if (!model) throw new Error(`The engine has no model '${name}'`);
  return model;
}

/** How a parameter that matters to everyone is presented. The rest is listed as advanced. */
type Main =
  | (Partial<Pick<NumberParam, 'help' | 'scale' | 'series' | 'default'>> & {
      label: string;
      range: [number, number];
    })
  | { label: string; help: string; kind: 'switch' }
  | { label: string; help: string; kind: 'choice'; options: string[] };

interface Options {
  /** Only these presets, for models that serve as more than one part. */
  presets?: string[];
  /** What a new part is. The first preset if left out. */
  usual?: string;
  /** Parameters that mean nothing for this part. */
  hide?: string[];
}

/** The parts of a definition that follow from the engine's model. */
export function fromModel(
  name: string,
  main: Record<string, Main>,
  { presets: chosen, usual, hide = [] }: Options = {},
): Pick<PartDefinition, 'params' | 'presets' | 'defaultPreset' | 'simulation'> {
  const model = engineModel(name);
  const known = new Map(model.params.map((param) => [param.name, param]));
  const params: ParamDefinition[] = Object.entries(main).map(([id, shown]) => {
    const param = known.get(id);
    if (!param) throw new Error(`Model '${name}' has no parameter '${id}'`);
    return mainParam(param, shown);
  });
  for (const param of model.params) {
    if (!(param.name in main) && !hide.includes(param.name)) params.push(advancedParam(param));
  }
  const presets = (chosen ?? model.presets.map((preset) => preset.name)).map((id): PartPreset => {
    const preset = model.presets.find((candidate) => candidate.name === id);
    if (!preset) throw new Error(`Model '${name}' has no preset '${id}'`);
    return { id, description: preset.about, params: Object.fromEntries(preset.params) };
  });
  return {
    params,
    simulation: { kind: 'model', model: name },
    ...(presets[0] && { presets, defaultPreset: usual ?? presets[0].id }),
  };
}

function mainParam(param: EngineParam, main: Main): ParamDefinition {
  const id = param.name;
  if ('kind' in main) {
    const { label, help } = main;
    if (main.kind === 'switch') {
      return { kind: 'switch', id, label, help, default: param.default !== 0 };
    }
    const options = main.options.map((option, value) => ({ value, label: option }));
    return { kind: 'choice', id, label, help, default: param.default, options };
  }
  const [low, high] = main.range;
  return {
    kind: 'number',
    id,
    help: param.about,
    unit: param.unit,
    default: param.default,
    min: param.min,
    max: param.max,
    scale: low > 0 && high / low > 50 ? 'log' : 'linear',
    ...main,
  };
}

function advancedParam(param: EngineParam): ParamDefinition {
  return {
    kind: 'number',
    id: param.name,
    label: labels[param.name] ?? sentence(param.name.replaceAll('_', ' ')),
    help: param.about,
    unit: param.unit,
    default: param.default,
    min: param.min,
    max: param.max,
    scale: param.default > 0 && param.min >= 0 ? 'log' : 'linear',
    advanced: true,
  };
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Names for parameters whose engine name is a symbol from a data sheet or a SPICE model. */
const labels: Record<string, string> = {
  esr: 'Series resistance (ESR)',
  is: 'Saturation current (Is)',
  n: 'Emission coefficient (n)',
  rs: 'Series resistance (Rs)',
  bv: 'Breakdown voltage (BV)',
  cj: 'Junction capacitance (Cj)',
  vj: 'Junction potential (Vj)',
  m: 'Grading coefficient (M)',
  tt: 'Transit time (TT)',
  eg: 'Band gap (Eg)',
  xti: 'Temperature exponent of Is',
  xtb: 'Temperature exponent of gain',
  nf: 'Forward emission (Nf)',
  vaf: 'Early voltage (Vaf)',
  ikf: 'High-current corner (Ikf)',
  ise: 'Base leakage (Ise)',
  ne: 'Base leakage emission (Ne)',
  br: 'Reverse gain (Br)',
  var: 'Reverse Early voltage (Var)',
  ikr: 'Reverse corner (Ikr)',
  isc: 'Collector leakage (Isc)',
  nc: 'Collector leakage emission (Nc)',
  rb: 'Base resistance (Rb)',
  re: 'Emitter resistance (Re)',
  rc: 'Collector resistance (Rc)',
  cje: 'Base-emitter capacitance (Cje)',
  vje: 'Base-emitter potential (Vje)',
  mje: 'Base-emitter grading (Mje)',
  cjc: 'Base-collector capacitance (Cjc)',
  vjc: 'Base-collector potential (Vjc)',
  mjc: 'Base-collector grading (Mjc)',
  tf: 'Forward transit time (Tf)',
  tr: 'Reverse transit time (Tr)',
  max_vce: 'Max collector-emitter voltage',
  max_vbe_reverse: 'Max reverse base voltage',
  max_vds: 'Max drain-source voltage',
  max_vgs: 'Max gate voltage',
  junction_to_case: 'Heat path, chip to case',
  case_to_ambient: 'Heat path, case to air',
  thermal_resistance: 'Heat path, chip to air',
  lambda: 'Channel modulation (λ)',
  cgs: 'Gate-source capacitance (Cgs)',
  cgd: 'Gate-drain capacitance (Cgd)',
  pb: 'Gate potential (Pb)',
  rd: 'Drain resistance (Rd)',
  rg: 'Gate resistance (Rg)',
  ksub: 'Subthreshold softness',
  cgd_max: 'Gate-drain capacitance, on',
  cgd_min: 'Gate-drain capacitance, off',
  body_is: 'Body diode current (Is)',
  body_cj: 'Body diode capacitance (Cj)',
  body_rs: 'Body diode resistance (Rs)',
  ex: 'Exponent (Ex)',
  kg1: 'Plate scale (Kg1)',
  kg2: 'Screen scale (Kg2)',
  kp: 'Cutoff shape (Kp)',
  kvb: 'Knee shape (Kvb)',
  cgk: 'Grid-cathode capacitance (Cgk)',
  cgp: 'Grid-plate capacitance (Cgp)',
  cpk: 'Plate-cathode capacitance (Cpk)',
  le: 'Coil inductance (Le)',
  bl: 'Force factor (Bl)',
  mms: 'Moving mass (Mms)',
  qms: 'Mechanical damping (Qms)',
  sd: 'Cone area (Sd)',
  xmax: 'Cone travel (Xmax)',
};
