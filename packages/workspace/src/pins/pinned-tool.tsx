import { type FaceDefinition, faceOf } from '@livebench/catalog';
import type { Part } from '@livebench/document';
import {
  type FaceComponent,
  type LivePicture,
  pinnedPart,
  type ToolDisplay,
  useBench,
} from '@livebench/module';
import { type CSSProperties, useEffect, useRef } from 'react';
import { useDocument, useEditor } from '../panels/hooks.ts';

interface PanelTool {
  part: Part;
  face: FaceDefinition;
  component: FaceComponent;
  display: ToolDisplay;
}
/** One that the bench draws, with a screen that a module fills. */
interface ScreenTool {
  part: Part;
  picture: LivePicture;
}
export type Tool = PanelTool | ScreenTool;

/** Whether it can also be shown together with its controls. */
export const hasPanel = (tool: Tool): tool is PanelTool => 'face' in tool;

/** The instrument that a pin shows. Null if there is none with a display. */
export function useTool(pin: string): Tool | null {
  const context = useBench();
  const { faces, displays, devices } = context;
  const { catalog } = useEditor();
  const part = useDocument()?.parts[pinnedPart(pin) ?? ''];
  const definition = part && catalog.get(part.type);
  const picture = part && devices[part.type]?.picture?.(context, part.id);
  if (picture) return { part, picture };
  const face = definition && faceOf(definition, part.model);
  const component = part && faces[part.type];
  const display = part && displays[part.type]?.(part.model);
  return part && face && component && display ? { part, face, component, display } : null;
}

const WHOLE: ToolDisplay = { x: 0, y: 0, width: 1, height: 1 };

/**
 * The instrument once more, cut out so that only its display shows. A click leads to the one on the
 * bench. With its controls it is complete, and works like that one.
 */
export function PinnedTool({ tool, whole }: { tool: Tool; whole: boolean }) {
  return hasPanel(tool) ? <PinnedPanel tool={tool} whole={whole} /> : <PinnedScreen {...tool} />;
}

function PinnedScreen({ part, picture }: ScreenTool) {
  const show = useShow(part);
  const copy = useRef<HTMLCanvasElement>(null);
  const { canvas, subscribe } = picture;
  useEffect(() => {
    const draw = () => copy.current?.getContext('2d')?.drawImage(canvas, 0, 0);
    draw();
    return subscribe(draw);
  }, [canvas, subscribe]);
  return (
    <button type="button" className="ws-pinned-tool" {...show}>
      <canvas ref={copy} width={canvas.width} height={canvas.height} />
    </button>
  );
}

function useShow(part: Part) {
  const editor = useEditor();
  return {
    'aria-label': `Show ${part.name} on the bench`,
    onClick: () => {
      editor.select([part.id]);
      editor.fit(true);
    },
  };
}

function PinnedPanel({ tool, whole }: { tool: PanelTool; whole: boolean }) {
  const { part, face, component: Face } = tool;
  const show = useShow(part);
  const cut = whole ? WHOLE : tool.display;
  const percent = (value: number) => `${100 * value}%`;
  const window: CSSProperties = { aspectRatio: (cut.width * face.aspect) / cut.height };
  const inside: CSSProperties = {
    left: percent(-cut.x / cut.width),
    top: percent(-cut.y / cut.height),
    width: percent(1 / cut.width),
  };
  const panel = (
    <div className="ws-pinned-face" style={inside} inert={!whole}>
      <Face partId={part.id} />
    </div>
  );
  return whole ? (
    <div className="ws-pinned-tool" style={window}>
      {panel}
    </div>
  ) : (
    <button type="button" className="ws-pinned-tool" style={window} {...show}>
      {panel}
    </button>
  );
}
