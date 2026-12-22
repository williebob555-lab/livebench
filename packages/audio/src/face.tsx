import { catalog, type NumberParam } from '@livebench/catalog';
import { NumberField, Tooltip } from '@livebench/ui';
import type { ReactNode } from 'react';
import type { PartControls } from './use-part.ts';

interface FaceProps {
  controls: PartControls;
  title: string;
  subtitle?: string;
  /** Buttons at the end of the title. */
  actions?: ReactNode;
  children: ReactNode;
}

/** The case that every audio device on the bench shares. */
export function Face({ controls: { part }, title, subtitle, actions, children }: FaceProps) {
  return (
    <div className="audio-device-frame">
      <article className="audio-face" aria-label={part.name}>
        <header>
          <strong>{title}</strong>
          <span title={subtitle}>{subtitle}</span>
          {actions}
        </header>
        {children}
        <Sockets type={part.type} />
      </article>
    </div>
  );
}

/** Drawn where the catalog says that the bench attaches the cables. */
function Sockets({ type }: { type: string }) {
  const definition = catalog.get(type);
  return definition?.terminals.map(({ id, label }) => {
    const socket = definition.face?.sockets[id];
    if (!socket) return null;
    const { at, color } = socket;
    return (
      <span
        key={id}
        className="audio-socket"
        style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, borderColor: color }}
      >
        <span>{label}</span>
      </span>
    );
  });
}

/** The voltage that stands for the loudest possible sound: what ties sound to the circuit. */
export function FullScaleField({ controls }: { controls: PartControls }) {
  const { part, values, set } = controls;
  const param = catalog
    .get(part.type)
    ?.params.find((param): param is NumberParam => param.id === 'full_scale');
  if (!param) return null;
  return (
    <div className="audio-field">
      <Tooltip title={param.label} description={param.help} side="top">
        <span>{param.label}</span>
      </Tooltip>
      <NumberField
        label={`${param.label}, ${part.name}`}
        value={Number(values.full_scale)}
        unit={param.unit}
        min={param.min}
        max={param.max}
        scale={param.scale}
        onChange={(value) => set('level', param.id, value)}
      />
    </div>
  );
}
