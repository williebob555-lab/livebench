import { useObservable } from '@livebench/ui';
import { Check, Lock } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { paths, skillById, skills } from '../content/index.ts';
import { skillState } from '../model/progress.ts';
import { useCampaign } from './context.ts';
import { introductionLabel, pathLabel, position, trace, treeSize } from './layout.ts';

const MIN_SCALE = 0.72;
const MAX_SCALE = 1.35;

const traces = skills.flatMap((to) =>
  to.after.flatMap((id) => {
    const from = skillById.get(id);
    return from ? [{ key: `${id} ${to.id}`, from, to, d: trace(from, to) }] : [];
  }),
);

/**
 * The tree is drawn as a circuit that comes alive: current flows from everything that has been
 * learned into what it opens.
 */
export function SkillTree() {
  const campaign = useCampaign();
  const progress = useObservable(campaign.progress);
  const selected = useObservable(campaign.selected) ?? campaign.next().id;
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const fit = () => {
      const { clientWidth, clientHeight } = element;
      const fitting = Math.min(clientWidth / treeSize.width, clientHeight / treeSize.height);
      setScale(Math.min(MAX_SCALE, Math.max(MIN_SCALE, fitting)));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="tree-frame" ref={frame}>
      <div
        className="tree-area"
        style={{ width: treeSize.width * scale, height: treeSize.height * scale }}
      >
        <div className="tree" style={{ ...treeSize, scale: String(scale) }}>
          <svg aria-hidden="true" width={treeSize.width} height={treeSize.height}>
            {traces.map(({ key, d }) => (
              <path key={key} className="tree-trace" d={d} />
            ))}
            {traces
              .filter(({ from }) => progress.passed.has(from.id))
              .map(({ key, d }) => (
                <g key={key}>
                  <path className="tree-trace" data-live d={d} />
                  <path className="tree-current" d={d} />
                </g>
              ))}
          </svg>
          <h2
            className="tree-label"
            style={{ left: introductionLabel.x, top: introductionLabel.y }}
          >
            Introduction
          </h2>
          {paths.map((path) => {
            const { x, y } = pathLabel(path.id);
            return (
              <h2 key={path.id} className="tree-label" style={{ left: x, top: y }}>
                {path.title}
              </h2>
            );
          })}
          {skills.map((skill) => {
            const { x, y } = position(skill);
            const state = skillState(skill, progress);
            return (
              <button
                key={skill.id}
                type="button"
                className="tree-node"
                data-state={state}
                data-build={skill.id.startsWith('build-') || undefined}
                aria-pressed={skill.id === selected}
                aria-label={`${skill.title}, ${stateNames[state]}`}
                style={{ left: x, top: y }}
                onClick={() => campaign.selected.set(skill.id)}
                onDoubleClick={() => campaign.open(skill)}
              >
                <span className="tree-chip">
                  <svg aria-hidden="true" viewBox="0 0 24 24">
                    <path d={skill.glyph} />
                  </svg>
                  {state === 'passed' && <Check className="tree-badge" aria-hidden />}
                  {state === 'locked' && <Lock className="tree-badge" aria-hidden />}
                </span>
                <span className="tree-title">{skill.title}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const stateNames = { locked: 'locked', open: 'open', passed: 'passed' };
