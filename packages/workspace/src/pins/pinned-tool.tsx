import { type FaceDefinition, faceOf } from '@livebench/catalog';
import type { Part } from '@livebench/document';
import { type FaceComponent, pinnedPart, type ToolDisplay, useBench } from '@livebench/module';
import type { CSSProperties } from 'react';
import { useDocument, useEditor } from '../panels/hooks.ts';

export interface Tool {
  part: Part;
  face: FaceDefinition;
  component: FaceComponent;
  display: ToolDisplay;
}

/** The instrument that a pin shows. Null if there is none with a display. */
export function useTool(pin: string): Tool | null {
  const { faces, displays } = useBench();
  const { catalog } = useEditor();
  const part = useDocument()?.parts[pinnedPart(pin) ?? ''];
  const definition = part && catalog.get(part.type);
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
  const editor = useEditor();
  const { part, face, component: Face } = tool;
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
    <button
      type="button"
      className="ws-pinned-tool"
      style={window}
      aria-label={`Show ${part.name} on the bench`}
      onClick={() => {
        editor.select([part.id]);
        editor.fit(true);
      }}
    >
      {panel}
    </button>
  );
}
