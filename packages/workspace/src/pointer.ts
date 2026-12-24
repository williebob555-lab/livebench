import { effectiveParams, faceOf, type PartControl, type Point } from '@livebench/catalog';
import { faceSize, type Gesture, type Recipe, setParam } from '@livebench/document';
import { gestureOf, type ScreenPoint, type ValueTaker, Wheel } from '@livebench/module';
import type { Editor } from './editor.ts';
import type { GestureId } from './gestures.ts';
import { type Hit, handleValue, hitTest, turnedFrom } from './hit.ts';
import type { BenchView } from './scene/bench-view.ts';
import { isBoard } from './wiring/boards.ts';
import { isOwnWire } from './wiring/drawing.ts';
import {
  bendWire,
  moveSegment,
  nearestTerminal,
  targetAt,
  targetOnWire,
  type WireTarget,
} from './wiring/edits.ts';
import {
  type Box,
  boxesOverlap,
  nearestOnPath,
  noteBox,
  partBox,
  samePoint,
  simplifyPath,
  snap,
  wirePath,
} from './wiring/geometry.ts';
import type { Pull } from './wiring/pulling.ts';

/** Pixels the pointer may move before a press becomes a drag. */
const SLOP = 4;
/** Pixels around a terminal or wire that still count as on it. */
const REACH = 11;

/** Something that began with a press and goes on until the release. */
interface Drag {
  move(at: Point, event: PointerEvent): void;
  end(at: Point, event: PointerEvent): void;
  cancel(): void;
  /** It moves the camera itself. */
  isPan?: boolean;
}

export interface PointerInput {
  /** Has what is in the hand stay at the pointer when the bench moves below it. */
  cameraChanged(): void;
  detach(): void;
}

/**
 * Turns mouse, pen and touchpad input on the bench into editor actions.
 *
 * There are no tools to switch between: pressing a terminal starts a wire, pressing a part moves
 * it, pressing the mat selects. The modes that exist (placing, wiring) end by themselves.
 */
export function attachPointer(editor: Editor, view: BenchView, surface: HTMLElement): PointerInput {
  const { canvas, camera } = view;
  const controller = new AbortController();
  const { signal } = controller;
  let drag: Drag | null = null;
  let latest: PointerEvent | null = null;
  let pressed: { screen: Point; hit: Hit | undefined; event: PointerEvent } | null = null;

  const screenOf = (event: ScreenPoint): Point => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const does = (gesture: GestureId, event: MouseEvent) =>
    editor.context.controls.isGesture(gesture, event);
  const isPlainLeft = (event: MouseEvent): boolean =>
    gestureOf(event, 'Drag', editor.context.controls.spaceHeld) === 'LeftDrag';
  const reach = () => Math.min(0.8, Math.max(0.28, REACH / camera.scale));
  const hitAt = (at: Point): Hit | undefined => {
    const document = editor.document;
    const broken = view.brokenAt(at);
    if (broken !== undefined) return { kind: 'broken', id: broken };
    return document ? hitTest(document, editor.catalog, at, reach()) : undefined;
  };

  /** Front panels and leads lie above the canvas and know what they are. */
  const hitOf = (event: MouseEvent, at: Point): Hit | undefined => {
    const target = event.target instanceof Element ? event.target : null;
    const { part, lead } = target?.closest<HTMLElement>('[data-part]')?.dataset ?? {};
    if (part === undefined) return hitAt(at);
    return lead === undefined
      ? { kind: 'part', id: part }
      : { kind: 'lead', id: part, terminal: lead };
  };

  /** The part that a value goes into here. A small part is easier to hit by its label. */
  const takerAt = (at: Point, hit: Hit | undefined, onLabelOnly: boolean): string | undefined => {
    const isPart = hit !== undefined && hit.kind !== 'wire' && hit.kind !== 'note';
    // The labels of parts on a breadboard lie over its holes.
    if (!isPart || onBoard(hit)) return view.labelAt(at);
    if (onLabelOnly || hit.kind === 'junction') return undefined;
    return hit.kind === 'terminal' ? hit.end.part : hit.id;
  };

  const showTaker = (id: string | undefined, text: string) => {
    const fits = id !== undefined && editor.settingFor(id, text) !== undefined;
    view.setOverlay(id === undefined ? {} : { taker: { part: id, fits } });
    return fits;
  };

  const { valueInHand } = editor.context;
  /** The label under the pointer, while a value waits to be put on one. */
  const waitingLabel = (at: Point, hit: Hit | undefined): string | undefined =>
    valueInHand.copied.get() !== null && editor.mode.get().kind === 'select'
      ? takerAt(at, hit, true)
      : undefined;
  let isShowingTaker = false;
  let putAt = Number.NEGATIVE_INFINITY;

  /** A click on a label with a copied value. */
  const putValue = (id: string): Drag => ({
    move: () => {},
    end: (at, event) => {
      const text = valueInHand.copied.get();
      if (text === null || view.labelAt(at) !== id) return;
      valueInHand.copied.set(null);
      putAt = event.timeStamp;
      editor.pasteValue(id, text);
    },
    cancel: () => {},
  });

  /** For values that are dragged here from elsewhere. */
  const dropped = (point: ScreenPoint): string | undefined => {
    const target = document.elementFromPoint(point.clientX, point.clientY);
    if (!target || !surface.contains(target)) return undefined;
    const at = camera.toBench(screenOf(point));
    const part = target.closest<HTMLElement>('[data-part]')?.dataset.part;
    return part ?? takerAt(at, hitAt(at), false);
  };
  const taker: ValueTaker = {
    over: (text, point) => {
      const id = dropped(point);
      const part = id === undefined ? undefined : editor.document?.parts[id];
      const fits = showTaker(part?.id, text);
      return part ? { part: part.name, fits } : null;
    },
    drop: (text, point) => {
      const id = dropped(point);
      if (id !== undefined) editor.pasteValue(id, text);
    },
    hold: (part, withPointer) => editor.holdNew(part, withPointer),
    build: (assembly) => editor.build(assembly),
    leave: () => view.setOverlay({}),
  };
  valueInHand.taker = taker;

  /** A later click must not change a value by surprise. */
  const stopWaiting = () => valueInHand.copied.set(null);
  const stopFollowing = [
    editor.mode.subscribe(() => {
      if (editor.mode.get().kind !== 'select') stopWaiting();
    }),
    editor.context.circuit.subscribe(stopWaiting),
    valueInHand.copied.subscribe(() => {
      if (valueInHand.copied.get() !== null || !isShowingTaker) return;
      isShowingTaker = false;
      view.setOverlay({});
    }),
  ];

  /** What a wire would connect to here. */
  const wireTarget = (at: Point): WireTarget | undefined => {
    const target = targetNear(at);
    const mode = editor.mode.get();
    // The loose wire that is being drawn on is not something to end on.
    const isOwn = target && mode.kind === 'wire' && isOwnWire(editor.document, mode, target);
    return isOwn ? undefined : target;
  };

  const targetNear = (at: Point): WireTarget | undefined => {
    const document = editor.document;
    const hit = hitAt(at);
    if (!document) return undefined;
    if (!hit) return targetAt(document, editor.catalog, snap(at));
    if (hit.kind === 'terminal') return { kind: 'end', end: hit.end, at: hit.at };
    if (hit.kind === 'junction') return { kind: 'end', end: { junction: hit.id }, at: hit.at };
    if (hit.kind === 'wire') return targetOnWire(document, editor.catalog, hit.id, at);
    const exact = targetAt(document, editor.catalog, snap(at));
    if (exact || (hit.kind !== 'part' && hit.kind !== 'control')) return exact;
    // On a part, its nearest terminal is meant.
    const mode = editor.mode.get();
    const isFrom =
      mode.kind === 'wire' &&
      mode.from.kind === 'end' &&
      'part' in mode.from.end &&
      mode.from.end.part === hit.id;
    return isFrom ? undefined : nearestTerminal(document, editor.catalog, hit.id, at);
  };

  /** Whether a wire that is let go here would end under a part or an instrument. */
  const isCovered = (at: Point): boolean => {
    const hit = hitAt(at);
    const isPart = hit?.kind === 'part' || hit?.kind === 'control' || hit?.kind === 'broken';
    return isPart && !onBoard(hit);
  };

  const setHover = (hit: Hit | undefined, screen: Point) => {
    const id = hit && (hit.kind === 'terminal' ? hit.end.part : hit.id);
    const end =
      hit?.kind === 'terminal' ? hit.end : hit?.kind === 'junction' ? { junction: hit.id } : null;
    const isOnKnob = hit?.kind === 'control' && hit.control.kind === 'turn';
    view.setHover(id ?? null, end, isOnKnob);
    editor.hover.set(hit ? { hit, screen } : null);
  };

  const cursorFor = (hit: Hit | undefined): string => {
    const mode = editor.mode.get().kind;
    if (mode === 'wire' || mode === 'wire-start') return 'crosshair';
    if (mode === 'place') return 'grabbing';
    if (hit?.kind === 'terminal') return 'crosshair';
    if (hit?.kind === 'control' || hit?.kind === 'broken') return 'pointer';
    if (hit?.kind === 'wire' && !editor.selection.has(hit.id)) return 'crosshair';
    return hit ? 'move' : 'default';
  };

  const startWire = (from: WireTarget): Drag => {
    editor.beginWire(from);
    return {
      move: (at) => {
        // The ring around the terminal it began on has done its work.
        view.setHover(null, null);
        editor.previewWire(wireTarget(at) ?? snap(at));
      },
      end: (at, event) => {
        const target = wireTarget(at);
        // Released where it began: the user clicks from point to point instead of dragging.
        if (samePoint(target?.at ?? snap(at), from.at)) return;
        if (target) {
          editor.finishWire(target);
          return;
        }
        if (isCovered(at)) {
          editor.cancel();
          return;
        }
        // Released in the open: the end stays there, and the next part can go right onto it.
        const end = snap(at);
        const loose = editor.finishWireLoose(end);
        if (loose) editor.popup.set({ kind: 'add', screen: screenOf(event), at: end, loose });
      },
      cancel: () => editor.cancel(),
    };
  };

  /** Lets things be put back into the parts list, which removes them from the bench. */
  const returnable = (drag: Drag, pull?: Pull): Drag => ({
    ...drag,
    move: (at, event) => {
      if (editor.isInBay(event)) {
        editor.offerReturn(pull);
        return;
      }
      drag.move(at, event);
      editor.returning.set(null);
    },
    end: (at, event) => {
      editor.returning.set(null);
      if (!editor.isInBay(event)) {
        drag.end(at, event);
        return;
      }
      editor.clearPreview();
      editor.remove(pull);
    },
    cancel: () => {
      editor.returning.set(null);
      drag.cancel();
    },
  });

  /** Whether parts taken with this press come out of their wires. */
  const pullOf = (event: MouseEvent): Pull | undefined => {
    if (event.button !== 0) return undefined;
    if (does('workspace.pullOut', event)) return 'open';
    return does('workspace.pullOutJoin', event) ? 'join' : undefined;
  };

  const moveSelection = (start: Point, pull: Pull | undefined): Drag => {
    const document = editor.document;
    // Wires follow the parts and junctions they are attached to.
    const ids = new Set([...editor.selection].filter((id) => !(id in (document?.wires ?? {}))));
    let by: Point = { x: 0, y: 0 };
    const offset = (at: Point) => snap({ x: at.x - start.x, y: at.y - start.y });
    return {
      move: (at, event) => {
        const next = offset(at);
        const joins = !does('workspace.moveFreely', event);
        // Coming back from the parts list, the picture has to be made anew.
        if (!samePoint(next, by) || !joins || editor.returning.get()) {
          by = next;
          editor.previewMove(ids, by, joins, pull);
        }
        editor.hold(ids, { x: at.x - start.x - by.x, y: at.y - start.y - by.y });
      },
      end: (at, event) =>
        editor.commitMove(ids, offset(at), !does('workspace.moveFreely', event), pull),
      cancel: () => editor.clearPreview(),
    };
  };

  /**
   * The tip goes to the pointer wherever the handle was taken, and stands in for the cursor, so
   * that it points exactly at what it will touch.
   */
  const moveLead = (id: string, terminal: string): Drag => {
    const hold = editor.holdLead(id, terminal);
    surface.style.cursor = 'none';
    return {
      move: (at) => hold.move(at, reach()),
      end: (at) => hold.end(at, reach()),
      cancel: hold.cancel,
    };
  };

  const resizeFace = (id: string, start: Point): Drag | null => {
    const part = editor.document?.parts[id];
    const definition = part && editor.catalog.get(part.type);
    const face = definition && faceOf(definition, part.model);
    if (!part || !face) return null;
    const { width } = faceSize(part, face);
    const widthAt = (at: Point) => width + Math.max(at.x - start.x, (at.y - start.y) * face.aspect);
    return {
      move: (at) => editor.previewResize(id, widthAt(at)),
      end: (at) => editor.commitResize(id, widthAt(at)),
      cancel: () => editor.clearPreview(),
    };
  };

  const slideWire = (id: string, start: Point): Drag => {
    const document = editor.document;
    const wire = document?.wires[id];
    const path = document && wire && simplifyPath(wirePath(document, editor.catalog, wire) ?? []);
    const segment = (path && nearestOnPath(path, start)?.segment) ?? 0;
    const recipe =
      (at: Point): Recipe =>
      (draft) =>
        wire?.direct
          ? bendWire(draft, editor.catalog, id, start, snap(at))
          : moveSegment(draft, editor.catalog, id, segment, snap(at));
    return {
      move: (at) => void editor.preview(recipe(at)),
      end: (at) => {
        editor.clearPreview();
        editor.store?.edit('Move wire', recipe(at));
      },
      cancel: () => editor.clearPreview(),
    };
  };

  const slideControl = (id: string, control: PartControl, start: Point): Drag | null => {
    const part = editor.document?.parts[id];
    const definition = part && editor.catalog.get(part.type);
    if (!part || !definition || (control.kind !== 'slide' && control.kind !== 'turn')) {
      return null;
    }
    // The simulation follows while the handle moves, and undo takes it back in one step.
    const gesture = editor.store?.gesture(`Turn ${part.name}`);
    let params = part.params;
    const handleAt = turnedFrom(part, definition, start);
    const turn = (at: Point) => {
      const value = handleValue({ ...part, params }, definition, handleAt(at));
      if (value !== undefined) {
        params = { ...params, [control.param]: value };
        gesture?.update((draft) => setParam(draft, id, control.param, value));
      }
    };
    return { move: turn, end: () => gesture?.commit(), cancel: () => gesture?.cancel() };
  };

  const pushButton = (id: string, control: PartControl): Drag | null => {
    const part = editor.document?.parts[id];
    if (!part || control.kind !== 'push') return null;
    const gesture: Gesture | undefined = editor.store?.gesture(`Press ${part.name}`);
    gesture?.update((draft) => setParam(draft, id, control.param, true));
    const release = () => gesture?.cancel();
    return { move: () => {}, end: release, cancel: release };
  };

  const selectBox = (start: Point, add: boolean): Drag => {
    const before = add ? editor.selection : new Set<string>();
    const boxTo = (at: Point): Box => ({
      x: Math.min(start.x, at.x),
      y: Math.min(start.y, at.y),
      width: Math.abs(at.x - start.x),
      height: Math.abs(at.y - start.y),
    });
    return {
      move: (at) => {
        const box = boxTo(at);
        editor.select([...before, ...itemsIn(box)]);
        view.setOverlay({ box });
      },
      end: () => view.setOverlay({}),
      cancel: () => {
        editor.select(before);
        view.setOverlay({});
      },
    };
  };

  const itemsIn = (box: Box): string[] => {
    const document = editor.document;
    if (!document) return [];
    const inside = (point: Point) => boxesOverlap(box, { ...point, width: 0, height: 0 });
    return [
      ...Object.values(document.parts).flatMap((part) => {
        const definition = editor.catalog.get(part.type);
        if (!definition) return [];
        const its = partBox(part, definition);
        // A breadboard fills much of the bench, so it is only chosen as a whole.
        const caught = definition.board
          ? inside(its) && inside({ x: its.x + its.width, y: its.y + its.height })
          : boxesOverlap(its, box);
        return caught ? [part.id] : [];
      }),
      ...Object.values(document.wires).flatMap((wire) =>
        !wire.plugged && wirePath(document, editor.catalog, wire)?.every(inside) ? [wire.id] : [],
      ),
      ...Object.values(document.junctions).flatMap(({ id, at }) => (inside(at) ? [id] : [])),
      ...Object.values(document.notes).flatMap((note) =>
        boxesOverlap(noteBox(note), box) ? [note.id] : [],
      ),
    ];
  };

  const pan = (): Drag => {
    let last = pressed?.screen ?? { x: 0, y: 0 };
    surface.style.cursor = 'grabbing';
    view.stopFlight();
    return {
      isPan: true,
      move: (_, event) => {
        const screen = screenOf(event);
        camera.panBy(screen.x - last.x, screen.y - last.y);
        last = screen;
        view.cameraChanged();
      },
      end: () => {},
      cancel: () => {},
    };
  };

  /** Decides what a press turns into once the pointer moves. */
  const beginDrag = (): Drag | null => {
    if (!pressed) return null;
    const { hit } = pressed;
    const start = camera.toBench(pressed.screen);
    // A plain left drag still moves the parts it begins on, whatever else it does.
    const onItem = hit !== undefined && isPlainLeft(pressed.event);
    if (!onItem && does('workspace.pan', pressed.event)) return pan();
    if (pressed.event.button !== 0) return null;
    if (editor.mode.get().kind !== 'select') return null;
    if (!hit) {
      const add = does('workspace.selectMore', pressed.event);
      return does('workspace.selectBox', pressed.event) ? selectBox(start, add) : null;
    }
    if (hit.kind === 'terminal') return null;
    if (pressed.event.target instanceof Element && pressed.event.target.closest('[data-resize]')) {
      return resizeFace(hit.id, start);
    }
    if (hit.kind === 'lead') {
      return moveLead(hit.id, hit.terminal);
    }
    const pull = pullOf(pressed.event);
    if (hit.kind === 'control' && !pull) {
      const sliding = slideControl(hit.id, hit.control, start);
      if (sliding) return sliding;
    }
    if (hit.kind === 'wire' && !editor.selection.has(hit.id)) {
      // As in a patch bay: pulling on a wire takes a branch out of it. A selected wire slides.
      const document = editor.document;
      const from = document && targetOnWire(document, editor.catalog, hit.id, start);
      return from ? startWire(from) : null;
    }
    if (!editor.selection.has(hit.id)) editor.select([hit.id]);
    return hit.kind === 'wire' && editor.selection.size === 1
      ? returnable(slideWire(hit.id, start))
      : returnable(moveSelection(start, pull), pull);
  };

  const click = (hit: Hit | undefined, at: Point, event: PointerEvent) => {
    const mode = editor.mode.get();
    if (mode.kind === 'wire') {
      const target = wireTarget(at);
      if (target && samePoint(target.at, mode.from.at)) editor.cancel();
      else if (target) editor.finishWire(target);
      else if (!isCovered(at)) {
        editor.addCorner(snap(at));
        editor.previewWire(snap(at));
      }
      return;
    }
    if (mode.kind === 'wire-start') {
      const from = wireTarget(at);
      if (from) editor.beginWire(from);
      else editor.context.notify(startHint);
      return;
    }
    const id = hit && (hit.kind === 'terminal' ? hit.end.part : hit.id);
    if (id === undefined) {
      stopWaiting();
      // A formula that is being written stays, because it can be seen and closed.
      if (!editor.formula.get()) editor.context.references.place.set(null);
      if (!does('workspace.selectMore', event)) editor.select([]);
      return;
    }
    if (hit?.kind === 'broken') {
      editor.repair(id);
      return;
    }
    if (does('workspace.selectMore', event)) {
      editor.toggleSelected(id);
      return;
    }
    editor.select([id]);
    if (hit?.kind !== 'control') editor.offerValues(id);
    const part = editor.document?.parts[id];
    const definition = part && editor.catalog.get(part.type);
    if (hit?.kind !== 'control' || !definition) return;
    if (hit.control.kind === 'press') {
      editor.context.devices[definition.type]?.press?.(editor.context, id);
      return;
    }
    const { kind, param } = hit.control;
    // The file may leave out what is at its default.
    const now = effectiveParams(definition, part)[param];
    if (kind === 'toggle') editor.setPartParam(id, param, !now);
    if (kind === 'pulse') editor.setPartParam(id, param, Number(now ?? 0) + 1);
  };

  const openMenu = (hit: Hit | undefined, screen: Point, at: Point) => {
    if (editor.mode.get().kind !== 'select') {
      editor.cancel();
      return;
    }
    const id = hit && (hit.kind === 'terminal' ? hit.end.part : hit.id);
    if (id === undefined) editor.select([]);
    else if (!editor.selection.has(id)) editor.select([id]);
    editor.popup.set({ kind: 'menu', screen, at });
  };

  /** Controls on a front panel do their own thing. */
  const isForControl = (event: Event) =>
    event.defaultPrevented ||
    (event.target instanceof Element &&
      event.target.closest('button, input, select, textarea, a, [role="slider"]') !== null);

  const down = (event: PointerEvent) => {
    if (isForControl(event)) return;
    canvas.focus({ preventScroll: true });
    if (editor.popup.get()) editor.popup.set(null);
    if (drag) return;
    surface.setPointerCapture(event.pointerId);
    const screen = screenOf(event);
    const at = camera.toBench(screen);
    const hit = hitOf(event, at);
    pressed = { screen, hit, event };
    if (event.button !== 0 || editor.mode.get().kind !== 'select') return;
    if (!isPlainLeft(event) && does('workspace.pan', event)) return;
    const label = waitingLabel(at, hit);
    if (label !== undefined) {
      drag = putValue(label);
      return;
    }
    if (hit?.kind === 'terminal') {
      drag = startWire({ kind: 'end', end: hit.end, at: hit.at });
    } else if (hit?.kind === 'control' && !pullOf(event)) {
      drag = pushButton(hit.id, hit.control);
    }
  };

  const move = (event: PointerEvent) => {
    latest = event;
    // The button was let go where the app could not see it, such as in another window.
    if ((drag || pressed) && event.buttons === 0) abandon();
    const screen = screenOf(event);
    const at = camera.toBench(screen);
    editor.pointer = at;
    if (pressed && !drag) {
      const far = Math.hypot(screen.x - pressed.screen.x, screen.y - pressed.screen.y) > SLOP;
      if (far) drag = beginDrag();
    }
    if (drag) {
      drag.move(at, event);
      editor.hover.set(null);
      return;
    }
    const mode = editor.mode.get();
    if (mode.kind === 'place') editor.previewPlacing(at);
    if (mode.kind === 'wire') editor.previewWire(wireTarget(at) ?? snap(at));
    const hit = mode.kind === 'place' ? undefined : hitOf(event, at);
    const label = waitingLabel(at, hit);
    if (label !== undefined || isShowingTaker) {
      showTaker(label, valueInHand.copied.get() ?? '');
      isShowingTaker = label !== undefined;
    }
    setHover(label === undefined ? hit : undefined, screen);
    surface.style.cursor = label === undefined ? cursorFor(hit) : 'copy';
  };

  const up = (event: PointerEvent) => {
    const at = camera.toBench(screenOf(event));
    const press = pressed;
    pressed = null;
    if (drag) {
      const finished = drag;
      drag = null;
      finished.end(at, event);
      surface.style.cursor = cursorFor(hitAt(at));
      return;
    }
    if (press && does('workspace.menu', press.event)) {
      openMenu(press?.hit, screenOf(event), at);
      return;
    }
    if (event.button !== 0) return;
    // A part dragged here from the parts panel is released without having been pressed here.
    if (editor.mode.get().kind === 'place') editor.place(at, does('workspace.keepPlacing', event));
    else if (press) click(press.hit, at, event);
  };

  const abandon = () => {
    if (drag) surface.style.cursor = 'default';
    drag?.cancel();
    drag = null;
    pressed = null;
  };

  /** On a hole of a breadboard, as opposed to a pin or its case. */
  const onBoard = (hit: Hit) => {
    const id = hit.kind === 'terminal' ? hit.end.part : hit.kind === 'part' ? hit.id : '';
    return isBoard(editor.catalog, editor.document?.parts[id]);
  };

  const doubleClick = (event: MouseEvent) => {
    // The second click of a hurried hand that has just put a value down.
    if (event.timeStamp - putAt < 600) return;
    const screen = screenOf(event);
    const at = camera.toBench(screen);
    const mode = editor.mode.get();
    if (mode.kind === 'wire') {
      editor.finishWireLoose(snap(at));
      return;
    }
    if (mode.kind !== 'select') return;
    if (isForControl(event)) return;
    const hit = hitOf(event, at);
    if (hit?.kind === 'lead') {
      editor.parkLead(hit.id, hit.terminal);
    } else if (!hit || onBoard(hit)) {
      editor.popup.set({ kind: 'add', screen, at });
    } else if (hit.kind === 'note') {
      const note = editor.document?.notes[hit.id];
      if (note) editor.popup.set({ kind: 'note', screen, at: note.at, note: note.id });
    } else if (hit.kind === 'part') {
      const part = editor.document?.parts[hit.id];
      const definition = part && editor.catalog.get(part.type);
      editor.select([hit.id]);
      if (definition?.params.length && !definition.face) {
        editor.popup.set({ kind: 'value', screen, part: hit.id });
      }
    }
  };

  const wheel = new Wheel((gesture, event) => does(`workspace.${gesture}`, event));
  const turnWheel = (event: WheelEvent) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    view.stopFlight();
    const step = wheel.turn(event);
    if (step.kind === 'nothing') return;
    if (step.kind === 'zoom') view.zoomTowards(step.factor, screenOf(event));
    else {
      camera.panBy(step.x, step.y);
      view.cameraChanged();
    }
    editor.hover.set(null);
  };

  surface.addEventListener('pointerdown', down, { signal });
  surface.addEventListener('pointermove', move, { signal });
  surface.addEventListener('pointerup', up, { signal });
  surface.addEventListener('pointercancel', abandon, { signal });
  // After a release there is nothing left to abandon.
  surface.addEventListener('lostpointercapture', abandon, { signal });
  surface.addEventListener('dblclick', doubleClick, { signal });
  surface.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
  surface.addEventListener('wheel', turnWheel, { signal, passive: false });
  surface.addEventListener(
    'pointerleave',
    () => {
      if (drag) return;
      setHover(undefined, { x: 0, y: 0 });
      editor.pointer = null;
      if (editor.mode.get().kind === 'place') editor.clearPreview();
    },
    { signal },
  );
  // Escape has to stop a drag too, before the command system sees it.
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return;
      stopWaiting();
      if (!drag) return;
      abandon();
      event.stopPropagation();
    },
    { signal, capture: true },
  );
  // Pasted into a field, it has arrived.
  window.addEventListener('paste', stopWaiting, { signal, capture: true });
  return {
    cameraChanged() {
      if (latest && drag && !drag.isPan) drag.move(camera.toBench(screenOf(latest)), latest);
    },
    detach() {
      abandon();
      controller.abort();
      for (const stop of stopFollowing) stop();
      if (valueInHand.taker === taker) valueInHand.taker = null;
    },
  };
}

const startHint = {
  tone: 'info',
  title: 'Start on a terminal or a wire',
  detail: 'Click one of the small rings at the end of a part, or a point on a wire.',
} as const;
