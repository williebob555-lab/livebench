import {
  type Catalog,
  catalog,
  faceOf,
  type InstrumentModel,
  isLimited,
  modelsOf,
  type NumberParam,
  type ParamValue,
  type PartDefinition,
  type Point,
} from '@livebench/catalog';
import {
  addPart,
  addWire,
  type CircuitDocument,
  type DocumentStore,
  type Endpoint,
  faceSize,
  fitting,
  newId,
  type Part,
  previewEdit,
  type Recipe,
  type Rotation,
  readLink,
  readSetting,
  rotatePoint,
  tidyJunctions,
} from '@livebench/document';
import {
  CalculationError,
  evaluateFormula,
  hasRoomForValue,
  placeName,
  type Quantity,
  quantityOf,
  referencesIn,
} from '@livebench/formula';
import type { Assembly, BenchContext, PartInHand, ReferencePlace } from '@livebench/module';
import { formatQuantity, Observable, parseQuantity } from '@livebench/ui';
import type { Hit } from './hit.ts';
import { inSentence } from './labels.ts';
import type { Scales } from './live/flow.ts';
import type { BenchView, Overlay } from './scene/bench-view.ts';
import { CableLayer } from './scene/cable-layer.ts';
import { DEFAULT_SCALE } from './scene/camera.ts';
import { rightAngles } from './settings.ts';
import { plugIn, riders, stripsOf, towardsHoles } from './wiring/boards.ts';
import { buildAssembly, nameIfFree } from './wiring/building.ts';
import {
  areOnOneWire,
  drawWire,
  dropWire,
  finishDrawing,
  lastPoint,
  takeWire,
  type WireInHand,
  withHeading,
} from './wiring/drawing.ts';
import {
  addJunction,
  boxCentre,
  connectLandings,
  copyItems,
  type Fragment,
  findLandings,
  fragmentBox,
  freeSpot,
  mirrorItems,
  moveItems,
  pasteFragment,
  removeAndSettle,
  rotateItems,
  setDirect,
  settleWires,
  type WireTarget,
} from './wiring/edits.ts';
import { type Box, documentBox, LEAVES, partBox, samePoint, snap } from './wiring/geometry.ts';
import { labelBoxes } from './wiring/label-places.ts';
import { contactAt, parkLead, putLead } from './wiring/leads.ts';
import { type Pull, pullOut } from './wiring/pulling.ts';
import { Router } from './wiring/routing.ts';

/** What is about to be put on the bench: a new part, or a copied piece of a circuit. */
export type Cargo =
  | {
      kind: 'part';
      definition: PartDefinition;
      rotation: Rotation;
      mirrored: boolean;
      preset?: string;
      params?: Record<string, ParamValue>;
      name?: string;
    }
  | { kind: 'fragment'; fragment: Fragment; turns?: readonly Turn[] };

/** Milliseconds without another key after which a part counts as put down. */
const REST = 600;

/** A quarter turn to the right or left, or a flip. */
type Turn = 1 | -1 | 'mirror';

/** Parts on their way to another place. */
interface Move {
  ids: ReadonlySet<string>;
  by: Point;
  joins: boolean;
  /** How they were turned on the way. */
  turns: Turn[];
  /** They were pulled out of their wires, and this is what becomes of those. */
  pull: Pull | undefined;
}

export type Mode =
  | { kind: 'select' }
  /** Waiting for the click where a wire begins. */
  | { kind: 'wire-start' }
  | ({ kind: 'wire' } & WireInHand)
  | { kind: 'place'; cargo: Cargo };

export interface HeldLead {
  part: string;
  terminal: string;
  at: Point;
}

export type HoverInfo = { hit: Hit; screen: Point } | null;

/** A small editor that opens on the bench itself. */
export type Popup =
  /** With `loose`, the new part is connected to that open wire end. */
  | { kind: 'add'; screen: Point; at: Point; loose?: { junction: string; heading: Point } }
  | { kind: 'menu'; screen: Point; at: Point }
  | { kind: 'value'; screen: Point; part: string }
  | { kind: 'note'; screen: Point; at: Point; note: string | null }
  | null;

/** A formula for a setting while it is written. Other parts can be selected meanwhile. */
export interface FormulaDraft {
  part: string;
  param: NumberParam;
  text: string;
  /** Where the next value goes. */
  cursor: number;
  /** It is written in the field of the setting itself, and not at the top of the inspector. */
  inPlace: boolean;
}

/**
 * The state of the workspace and every action a user can take in it. Pointer handling, commands and
 * panels all go through here, so they always agree.
 */
export class Editor {
  readonly context: BenchContext;
  readonly catalog: Catalog = catalog;
  readonly mode = new Observable<Mode>({ kind: 'select' });
  readonly hover = new Observable<HoverInfo>(null);
  readonly popup = new Observable<Popup>(null);
  readonly formula = new Observable<FormulaDraft | null>(null);
  readonly scales = new Observable<Scales>({ voltage: 1, current: 1e-3 });
  readonly zoom = new Observable(1);
  /** Counts up a few times a second while readings change, for text that shows them. */
  readonly pulse = new Observable(0);
  readonly canPaste = new Observable(false);
  /** The circuit as it is drawn: the document, or what an edit in progress would make of it. */
  readonly shown = new Observable<CircuitDocument | null>(null);
  /** The leads of the instruments, as they lie on the bench. */
  readonly cables = new CableLayer();
  /** The probe or clip that is being moved. */
  readonly heldLead = new Observable<HeldLead | null>(null);

  /** What is held over the parts list at the moment, and would be put back there. */
  readonly returning = new Observable<ReadonlySet<string> | null>(null);
  /** The parts list on screen. */
  bay: HTMLElement | null = null;

  view: BenchView | null = null;
  /** Last pointer position on the bench, for actions that need a place. */
  pointer: Point | null = null;
  #clipboard: Fragment | null = null;
  /** What the system's clipboard holds since the last copy, to tell if something came after it. */
  #clipboardText: string | null = null;
  /** Ids for what is being placed. */
  readonly #fresh = new Map<string, string>();
  #preview: CircuitDocument | null = null;
  #move: Move | null = null;
  #joining: ReturnType<typeof setTimeout> | undefined;
  /** Finds the way for the wire in the hand. Kept while the circuit stays the same. */
  #router: { document: CircuitDocument; replaces: string | undefined; router: Router } | null =
    null;

  /** Puts back the panel that the inspector has covered for a moment. */
  #unpeek: (() => void) | null = null;

  constructor(context: BenchContext) {
    this.context = context;
    const { place } = context.references;
    const own: ReferencePlace = { label: 'the formula', insert: (name) => this.#pick(name) };
    this.formula.subscribe(() => {
      if (this.formula.get()) place.set(own);
      else if (place.get() === own) place.set(null);
    });
    place.subscribe(() => {
      if (place.get()) return;
      this.#unpeek?.();
      this.#unpeek = null;
    });
  }

  get store(): DocumentStore | null {
    return this.context.circuit.get();
  }

  get document(): CircuitDocument | null {
    return this.store?.get() ?? null;
  }

  get selection(): ReadonlySet<string> {
    return this.context.selection.get();
  }

  select(ids: Iterable<string>): void {
    this.context.selection.set(new Set(ids));
  }

  toggleSelected(id: string): void {
    const next = new Set(this.selection);
    if (!next.delete(id)) next.add(id);
    this.select(next);
  }

  /** Forgets selected items that no longer exist, for example after undo. */
  pruneSelection(): void {
    const document = this.document;
    const exists = (id: string) =>
      document &&
      (id in document.parts ||
        id in document.wires ||
        id in document.junctions ||
        id in document.notes);
    const written = this.formula.get();
    if (written && !document?.parts[written.part]) this.formula.set(null);
    const kept = [...this.selection].filter(exists);
    if (kept.length !== this.selection.size) this.select(kept);
  }

  selectAll(): void {
    const document = this.document;
    if (!document) return;
    this.select([
      ...Object.keys(document.parts),
      ...Object.keys(document.junctions),
      ...Object.keys(document.wires),
      ...Object.keys(document.notes),
    ]);
  }

  // Showing an edit before it is made

  /** Shows what an edit would do. The document and the simulation do not change yet. */
  preview(recipe: Recipe, overlay: Overlay = {}): CircuitDocument | null {
    const document = this.document;
    if (!document) return null;
    this.#preview = previewEdit(document, recipe);
    this.view?.setDocument(this.#preview);
    this.shown.set(this.#preview);
    this.view?.setOverlay(overlay);
    return this.#preview;
  }

  clearPreview(): void {
    this.#move = null;
    this.#preview = null;
    this.view?.hold(null);
    if (this.document) this.view?.setDocument(this.document);
    this.shown.set(this.document);
    this.view?.setOverlay({});
  }

  // Moving

  /** Lifts these items in the picture. `by` is how far the hand is from where they would land. */
  hold(ids: ReadonlySet<string>, by: Point): void {
    const document = this.#preview ?? this.document;
    if (!document) return;
    this.view?.hold(new Set([...ids, ...riders(document, this.catalog, ids)]), by);
  }

  previewMove(ids: ReadonlySet<string>, by: Point, joins: boolean, pull?: Pull): void {
    if (!this.#move) this.#fresh.clear();
    const turns = this.#move?.turns ?? [];
    const move: Move = { ids, by, joins, turns, pull };
    const moved = this.preview((draft) => void this.#carry(draft, move));
    if (!moved) return;
    this.#move = move;
    const changes = by.x !== 0 || by.y !== 0 || turns.length > 0;
    this.#showLandings(moved, ids, joins && changes);
  }

  commitMove(ids: ReadonlySet<string>, by: Point, joins: boolean, pull?: Pull): void {
    const turns = this.#move?.turns ?? [];
    this.clearPreview();
    if (by.x === 0 && by.y === 0 && turns.length === 0) return;
    let isPulled = true;
    const verb = pull ? 'Pull out' : 'Move';
    this.store?.edit(`${verb} ${this.describe(ids)}`, (draft) => {
      isPulled = this.#carry(draft, { ids, by, joins, turns, pull });
      if (joins) connectLandings(draft, this.catalog, this.#landings(draft, ids));
    });
    if (isPulled) return;
    this.context.notify({
      tone: 'info',
      title: 'The wires were left open',
      detail: 'More than two connections ended here, so you decide which of them belong together.',
    });
  }

  /** Returns false if wires were to be joined and it is not clear which. */
  #carry(draft: CircuitDocument, { ids, by, turns, pull }: Move): boolean {
    const isPulled = !pull || pullOut(draft, this.catalog, ids, pull, (key) => this.#freshId(key));
    moveItems(draft, this.catalog, ids, by);
    for (const turn of turns) this.#turn(draft, ids, turn);
    const [id] = ids;
    if (id !== undefined && ids.size === 1) {
      const { x, y } = towardsHoles(draft, this.catalog, id);
      if (x !== 0 || y !== 0) moveItems(draft, this.catalog, ids, { x, y });
    }
    return isPulled;
  }

  /** Plugs a new part in, moved a little if it only fits there. */
  #plugInNew(draft: CircuitDocument, id: string): void {
    const part = draft.parts[id];
    if (!part) return;
    const { x, y } = towardsHoles(draft, this.catalog, id);
    part.at = { x: part.at.x + x, y: part.at.y + y };
    plugIn(draft, this.catalog, new Set([id]));
  }

  #turn(draft: CircuitDocument, ids: ReadonlySet<string>, turn: Turn): void {
    if (turn === 'mirror') mirrorItems(draft, this.catalog, ids);
    else rotateItems(draft, this.catalog, ids, turn);
  }

  /** Shows what would be connected here, on the circuit and on breadboards. */
  #showLandings(document: CircuitDocument, ids: ReadonlySet<string>, joins: boolean): void {
    this.view?.setOverlay({
      landings: joins ? this.#landings(document, ids) : [],
      strips: stripsOf(document, this.catalog, ids),
    });
  }

  #landings(document: CircuitDocument, ids: ReadonlySet<string>) {
    return findLandings(document, this.catalog, ids);
  }

  // Placing

  /** Tells the user if one of these parts is still locked, and how to get it. */
  #mayAdd(types: Iterable<string>): boolean {
    for (const type of new Set(types)) {
      const availability = this.context.access.get().part(type);
      if (availability.available) continue;
      this.context.notify({
        tone: 'info',
        title: `${this.catalog.get(type)?.name ?? 'This part'} is still locked`,
        detail: availability.reason,
        action: { label: 'Show me', run: availability.show },
      });
      return false;
    }
    return true;
  }

  beginPlacing(cargo: Cargo): void {
    const types =
      cargo.kind === 'part'
        ? [cargo.definition.type]
        : cargo.fragment.parts.map((part) => part.type);
    if (!this.#mayAdd(types)) return;
    this.popup.set(null);
    this.#fresh.clear();
    this.mode.set({ kind: 'place', cargo });
    if (this.pointer) this.previewPlacing(this.pointer);
  }

  previewPlacing(pointer: Point): void {
    const mode = this.mode.get();
    if (mode.kind !== 'place') return;
    let ids: ReadonlySet<string> = new Set();
    const placed = this.preview((draft) => {
      ids = this.#put(draft, mode.cargo, pointer);
    });
    if (!placed) return;
    this.#showLandings(placed, ids, true);
    const at = this.#landingPoint(mode.cargo, pointer);
    this.view?.hold(ids, { x: pointer.x - at.x, y: pointer.y - at.y });
  }

  /** Puts the cargo down. With `again`, another one follows. */
  place(pointer: Point, again: boolean): void {
    const mode = this.mode.get();
    if (mode.kind !== 'place') return;
    this.clearPreview();
    let ids: ReadonlySet<string> = new Set();
    const { cargo } = mode;
    const label = cargo.kind === 'part' ? `Add ${inSentence(cargo.definition.name)}` : 'Paste';
    this.store?.edit(label, (draft) => {
      ids = this.#put(draft, cargo, pointer);
      connectLandings(draft, this.catalog, this.#landings(draft, ids));
    });
    this.#fresh.clear();
    this.select(ids);
    if (again) this.previewPlacing(pointer);
    else {
      this.mode.set({ kind: 'select' });
      this.clearPreview();
    }
  }

  #put(draft: CircuitDocument, cargo: Cargo, pointer: Point): Set<string> {
    if (cargo.kind === 'part') {
      const { definition, rotation, mirrored, preset, params, name } = cargo;
      const kind = this.#kind(definition, preset);
      const at = originFor(definition, pointer, kind.model);
      const id = this.#freshId(definition.type);
      const options = { id, rotation, mirrored, ...kind, ...(params && { params }) };
      addPart(draft, definition, at, options);
      nameIfFree(draft, id, name);
      this.#plugInNew(draft, id);
      return new Set([id]);
    }
    const box = fragmentBox(cargo.fragment, this.catalog);
    const middle = box ? boxCentre(box) : { x: 0, y: 0 };
    const by = snap({ x: pointer.x - middle.x, y: pointer.y - middle.y });
    const { fragment, turns = [] } = cargo;
    const ids = pasteFragment(draft, this.catalog, fragment, by, (id) => this.#freshId(id));
    for (const turn of turns) this.#turn(draft, ids, turn);
    return ids;
  }

  /** What is being placed keeps its id from one preview to the next, so it can move smoothly. */
  #freshId(id: string): string {
    const known = this.#fresh.get(id) ?? newId();
    this.#fresh.set(id, known);
    return known;
  }

  /** The point under the pointer once the cargo lies on the grid. */
  #landingPoint(cargo: Cargo, pointer: Point): Point {
    if (cargo.kind === 'part') {
      const { definition, preset } = cargo;
      const face = faceOf(definition, this.#kind(definition, preset).model);
      const origin = originFor(definition, pointer, this.#kind(definition, preset).model);
      if (!face) return origin;
      const { width, height } = faceSize({}, face);
      return { x: origin.x + width / 2, y: origin.y + height / 2 };
    }
    const box = fragmentBox(cargo.fragment, this.catalog);
    const middle = box ? boxCentre(box) : { x: 0, y: 0 };
    const by = snap({ x: pointer.x - middle.x, y: pointer.y - middle.y });
    return { x: middle.x + by.x, y: middle.y + by.y };
  }

  /** Which real part, or which model of an instrument, a new part is. */
  #kind({ type }: PartDefinition, preset?: string): { preset?: string; model?: string } {
    const model = this.#ownModel(type);
    return {
      ...(preset === undefined ? {} : { preset }),
      ...(model === undefined ? {} : { model }),
    };
  }

  /** The best model that the open circuit may use, or undefined for the real one. */
  #ownModel(type: string): string | undefined {
    return isLimited(type) ? this.context.access.get().limits(type)?.model : undefined;
  }

  /** What an instrument is called, if it is one of the simpler models. */
  nameOf({ type, model }: Part): string | undefined {
    if (!model || !isLimited(type)) return undefined;
    return modelsOf(type).find(({ id }) => id === model)?.name;
  }

  /** The models of an instrument to choose from, simplest first. Empty if there is no choice. */
  modelsFor(type: string): InstrumentModel[] {
    if (!isLimited(type)) return [];
    const models = modelsOf(type);
    const best = models.findIndex(({ id }) => id === this.#ownModel(type));
    return best < 0 ? models : models.slice(0, best + 1);
  }

  /** Takes a part that is ready with its values, to be put down on the bench. */
  holdNew({ type, preset, params, name }: PartInHand, withPointer: boolean): void {
    const definition = this.catalog.get(type);
    if (!definition) return;
    if (withPointer) {
      const cargo = { definition, rotation: 0, mirrored: false } as const;
      this.beginPlacing({
        kind: 'part',
        ...cargo,
        ...(preset === undefined ? {} : { preset }),
        ...(params && { params }),
        ...(name === undefined ? {} : { name }),
      });
    } else this.addAtFreeSpot(definition, preset, params);
  }

  /** Puts parts in and connects them, as one step to undo. */
  build(assembly: Assembly): void {
    if (!this.#mayAdd(assembly.parts.map(({ type }) => type))) return;
    this.cancel();
    this.store?.edit(assembly.label, (draft) =>
      buildAssembly(draft, this.catalog, assembly, this.rightAngles),
    );
  }

  /** Adds a part without the pointer: in the middle of the view, next to what is there. */
  addAtFreeSpot(definition: PartDefinition, preset?: string, params?: Part['params']): void {
    const document = this.document;
    if (!document) return;
    const near = snap(this.view?.camera.centre ?? { x: 0, y: 0 });
    const { model } = this.#kind(definition);
    const place = freeSpot(document, this.catalog, definition, near, 1, model);
    this.#addAt(definition, place, preset, params);
  }

  addAt(definition: PartDefinition, at: Point, preset?: string): void {
    const document = this.document;
    if (!document) return;
    // Next to the wished place if another part is in the way there.
    const { model } = this.#kind(definition);
    const wished = this.#inSight(definition, originFor(definition, at, model), model);
    const place = freeSpot(document, this.catalog, definition, wished, -0.5, model);
    this.#addAt(definition, place, preset);
  }

  /** Moves the place of a new instrument so that all of it can be seen, if the view has the room. */
  #inSight(definition: PartDefinition, at: Point, model?: string): Point {
    const face = faceOf(definition, model);
    const camera = this.view?.camera;
    if (!face || !camera) return at;
    const size = faceSize({}, face);
    const first = camera.toBench({ x: 0, y: 0 });
    const last = camera.toBench({ x: camera.width, y: camera.height });
    const within = (value: number, low: number, high: number) =>
      low > high ? value : Math.min(high, Math.max(low, value));
    return {
      x: within(at.x, Math.ceil(first.x) + 1, Math.floor(last.x - size.width) - 1),
      y: within(at.y, Math.ceil(first.y) + 1, Math.floor(last.y - size.height) - 1),
    };
  }

  #addAt(definition: PartDefinition, at: Point, preset?: string, params?: Part['params']): void {
    if (!this.#mayAdd([definition.type])) return;
    let id = '';
    this.store?.edit(`Add ${inSentence(definition.name)}`, (draft) => {
      const options = { ...this.#kind(definition, preset), ...(params && { params }) };
      id = addPart(draft, definition, at, options).id;
      this.#plugInNew(draft, id);
      connectLandings(draft, this.catalog, this.#landings(draft, new Set([id])));
    });
    this.select([id]);
  }

  // Wiring

  get rightAngles(): boolean {
    return this.context.settings.get(rightAngles);
  }

  #wireStyle({ shaped }: WireInHand) {
    return this.rightAngles ? { shaped } : { direct: true };
  }

  /** Switching it on also straightens the slanted wires that are already there. */
  setRightAngles(on: boolean): void {
    this.context.settings.set(rightAngles, on);
    const wires = Object.values(this.document?.wires ?? {}).filter((wire) => wire.direct);
    if (on && wires.length > 0) this.setDirect(new Set(wires.map((wire) => wire.id)), false);
  }

  setDirect(wires: ReadonlySet<string>, direct: boolean): void {
    this.store?.edit(direct ? 'Straighten wire' : 'Use right angles', (draft) =>
      setDirect(draft, this.catalog, wires, direct),
    );
  }

  beginWire(from: WireTarget): void {
    if (!this.document) return;
    const hand = takeWire(this.document, this.catalog, from);
    this.mode.set({ kind: 'wire', ...hand });
    if (hand.replaces) this.previewWire(from.at);
  }

  /** The path to the pointer, found around everything in the way. */
  #wirePath(hand: WireInHand, to: WireTarget | Point): Point[] {
    const { document } = this;
    if (!document) return [];
    if (!this.rightAngles) return drawWire(hand, to, undefined);
    const known = this.#router;
    if (known?.document !== document || known.replaces !== hand.replaces) {
      const ignore = new Set(hand.replaces ? [hand.replaces] : []);
      const router = new Router(document, this.catalog, ignore);
      this.#router = { document, replaces: hand.replaces, router };
    }
    return drawWire(hand, to, this.#router?.router);
  }

  /** Whether the wire in the hand would connect something here that it does not already join. */
  #joins(hand: WireInHand, to: WireTarget | Point): to is WireTarget {
    if (!('kind' in to) || !this.document) return false;
    if (to.kind === 'wire' && to.wire === hand.replaces) return false;
    return !areOnOneWire(this.document, hand.from, to);
  }

  previewWire(to: WireTarget | Point): void {
    const mode = this.mode.get();
    if (mode.kind !== 'wire') return;
    const goal = 'kind' in to ? to.at : to;
    const hand = withHeading(mode, goal);
    if (hand !== mode) this.mode.set({ ...mode, heading: hand.heading });
    const joins = this.#joins(hand, to);
    // On the wire that it comes from there is nothing to join, so nothing is drawn there.
    const points = 'kind' in to && !joins ? [] : this.#wirePath(hand, to);
    const overlay: Overlay = points.length > 1 ? { wire: { points, joins } } : {};
    const { replaces } = hand;
    if (replaces) this.preview((draft) => dropWire(draft, replaces), overlay);
    else this.view?.setOverlay(overlay);
  }

  /** Fixes the path drawn so far, so that the wire goes on from here. */
  addCorner(at: Point): void {
    const mode = this.mode.get();
    if (mode.kind !== 'wire' || samePoint(at, lastPoint(mode))) return;
    const corners = this.#wirePath(mode, at).slice(1);
    this.mode.set({ ...mode, corners, shaped: true, heading: undefined });
  }

  finishWire(to: WireTarget): void {
    const mode = this.mode.get();
    if (mode.kind !== 'wire') return;
    const joins = this.#joins(mode, to);
    const corners = joins ? this.#wirePath(mode, to).slice(1, -1) : [];
    this.cancel();
    if (!joins) return;
    const before = this.document;
    this.store?.edit('Add wire', (draft) => {
      finishDrawing(draft, this.catalog, mode, to, corners, this.#wireStyle(mode));
    });
    if (this.document === before) {
      this.context.notify({
        tone: 'info',
        title: 'Already connected',
        detail: 'These two points are joined by other wires, so a new one would change nothing.',
      });
    }
  }

  /** Ends the wire in the open. It can be continued later. Returns the loose end. */
  finishWireLoose(at: Point): { junction: string; heading: Point } | undefined {
    const mode = this.mode.get();
    if (mode.kind !== 'wire') return undefined;
    const path = this.#wirePath(mode, at);
    this.cancel();
    const { replaces } = mode;
    const before = path.at(-2);
    if (!before) {
      // Taken back all the way, so nothing is left of it.
      if (replaces) this.store?.edit('Delete wire', (draft) => dropWire(draft, replaces));
      return undefined;
    }
    let junction = '';
    this.store?.edit('Add wire', (draft) => {
      const end = addJunction(draft, at);
      if ('junction' in end) junction = end.junction;
      const corners = path.slice(1, -1);
      const target: WireTarget = { kind: 'end', end, at };
      finishDrawing(draft, this.catalog, mode, target, corners, this.#wireStyle(mode));
    });
    return {
      junction,
      heading: { x: Math.sign(at.x - before.x), y: Math.sign(at.y - before.y) },
    };
  }

  /**
   * Adds a part whose first terminal sits on a loose wire end, turned so that the wire runs
   * straight into it.
   */
  addAtLooseEnd(
    definition: PartDefinition,
    loose: { junction: string; heading: Point },
    preset?: string,
  ): void {
    const end = this.document?.junctions[loose.junction];
    const [terminal] = definition.terminals;
    if (!end || !terminal || !this.#mayAdd([definition.type])) return;
    const rotation = ([0, 90, 180, 270] as const).find((turn) => {
      const leaves = rotatePoint(LEAVES[terminal.leaves], turn);
      return leaves.x === -loose.heading.x && leaves.y === -loose.heading.y;
    });
    const offset = rotatePoint(terminal.at, rotation ?? 0);
    const at = { x: end.at.x - offset.x, y: end.at.y - offset.y };
    let id = '';
    this.store?.edit(`Add ${inSentence(definition.name)}`, (draft) => {
      const options = { rotation: rotation ?? 0, ...this.#kind(definition, preset) };
      id = addPart(draft, definition, at, options).id;
      addWire(draft, { part: id, terminal: terminal.id }, { junction: loose.junction });
      tidyJunctions(draft);
      settleWires(draft, this.catalog);
    });
    this.select([id]);
  }

  /** Leaves whatever is in progress without changing the circuit. */
  cancel(): void {
    this.popup.set(null);
    this.mode.set({ kind: 'select' });
    this.clearPreview();
  }

  /** Escape: first stops what is in progress, then clears the selection. */
  escape(): void {
    const { place } = this.context.references;
    if (this.mode.get().kind === 'select' && !this.popup.get() && place.get()) {
      this.formula.set(null);
      place.set(null);
    } else if (this.mode.get().kind !== 'select' || this.popup.get()) this.cancel();
    else this.select([]);
  }

  // Editing the selection

  rotate(quarterTurns: 1 | -1): void {
    if (!this.#turnInHand(quarterTurns)) this.#turnSelection('Rotate', quarterTurns);
  }

  mirror(): void {
    if (!this.#turnInHand('mirror')) this.#turnSelection('Mirror', 'mirror');
  }

  #turnSelection(verb: string, turn: Turn): void {
    const ids = this.selection;
    this.store?.edit(`${verb} ${this.describe(ids)}`, (draft) => this.#turn(draft, ids, turn));
    this.#joinSoon();
  }

  /**
   * Connects the selection with what it has come to lie on, as after a drop with the mouse. Only
   * once the keys rest, so that a part can be moved across a wire without joining it.
   */
  #joinSoon(): void {
    clearTimeout(this.#joining);
    const { document, selection } = this;
    this.#joining = setTimeout(() => {
      const isUntouched = this.document === document && this.selection === selection;
      if (!isUntouched || !document || this.mode.get().kind !== 'select' || this.#preview) return;
      if (this.#landings(document, selection).length === 0) return;
      this.store?.edit(`Connect ${this.describe(selection)}`, (draft) =>
        connectLandings(draft, this.catalog, this.#landings(draft, selection)),
      );
    }, REST);
  }

  /** Turns what is being placed or dragged. Returns false if nothing is. */
  #turnInHand(turn: Turn): boolean {
    if (this.#move) {
      const { ids, by, joins, turns, pull } = this.#move;
      turns.push(turn);
      this.previewMove(ids, by, joins, pull);
      return true;
    }
    const mode = this.mode.get();
    if (mode.kind !== 'place') return false;
    this.mode.set({ kind: 'place', cargo: turned(mode.cargo, turn) });
    if (this.pointer) this.previewPlacing(this.pointer);
    return true;
  }

  nudge(by: Point): void {
    const ids = this.selection;
    this.store?.edit(`Move ${this.describe(ids)}`, (draft) =>
      moveItems(draft, this.catalog, ids, by),
    );
    this.#joinSoon();
  }

  remove(pull?: Pull): void {
    const ids = this.selection;
    if (ids.size === 0) return;
    this.store?.edit(`Delete ${this.describe(ids)}`, (draft) => {
      if (pull) pullOut(draft, this.catalog, ids, pull);
      removeAndSettle(draft, this.catalog, ids);
    });
    this.select([]);
  }

  /** Whether this place on screen is in the parts list, where things can be put back. */
  isInBay({ clientX, clientY }: PointerEvent): boolean {
    const box = this.bay?.getBoundingClientRect();
    return (
      box !== undefined &&
      clientX >= box.left &&
      clientX <= box.right &&
      clientY >= box.top &&
      clientY <= box.bottom
    );
  }

  /** The selection is held over the parts list: shows the circuit as it would be without it. */
  offerReturn(pull?: Pull): void {
    if (this.returning.get()) return;
    const ids = this.selection;
    this.returning.set(ids);
    this.view?.hold(null);
    this.preview((draft) => {
      if (pull) pullOut(draft, this.catalog, ids, pull);
      removeAndSettle(draft, this.catalog, ids);
    });
  }

  /** Lets the selected wires, or all wires of the selected parts, find a new path. */
  tidyWires(): void {
    const ids = this.selection;
    this.store?.edit('Tidy wires', (draft) => {
      const touches = (end: Endpoint) => ids.has('junction' in end ? end.junction : end.part);
      const wires = Object.values(draft.wires).filter(
        (wire) => ids.has(wire.id) || touches(wire.from) || touches(wire.to),
      );
      setDirect(draft, this.catalog, new Set(wires.map((wire) => wire.id)), false);
    });
  }

  copy(): void {
    const document = this.document;
    if (!document || this.selection.size === 0) return;
    const fragment = copyItems(document, this.selection);
    if (fragment.parts.length + fragment.notes.length + fragment.wires.length === 0) return;
    this.#clipboard = fragment;
    this.#clipboardText = [
      ...fragment.parts.map((part) => part.name),
      ...fragment.notes.map((note) => note.text),
    ].join(', ');
    this.canPaste.set(true);
    this.context.valueInHand.copied.set(null);
    // Whatever was copied last is what gets pasted, whether it was parts or a value.
    navigator.clipboard
      .writeText(this.#clipboardText)
      .catch((error) => console.warn('The clipboard could not be used', error));
  }

  cut(): void {
    this.copy();
    this.remove();
  }

  /** Gives the selected part a copied value such as '4.7 kΩ', or takes copied parts in hand. */
  async paste(): Promise<void> {
    const text = await navigator.clipboard.readText().catch(() => '');
    const part = this.valued;
    const isValue = text !== this.#clipboardText && looksLikeValue(text);
    this.context.valueInHand.copied.set(null);
    if (part && isValue) this.pasteValue(part.id, text.trim());
    else if (this.#clipboard) {
      this.beginPlacing({ kind: 'fragment', fragment: this.#clipboard });
    } else if (part) {
      this.context.notify({
        tone: 'info',
        title: 'There is no value to paste',
        detail: 'Copy one first, such as 4.7 kΩ, for example in the notepad.',
      });
    }
  }

  /**
   * Reads a formula for a setting. If it uses other settings, it goes on following them. If it uses
   * something that is measured, it gives the value of this moment only.
   */
  readFormula(id: string, param: NumberParam, text: string): FormulaResult {
    const { document } = this;
    if (!document) return { problem: 'No circuit is open.' };
    const formula = text.trim().replace(/^=\s*/, '');
    try {
      const names = [...new Set(referencesIn(formula).map(({ name }) => name))];
      const measured = names.filter((name) => !readSetting(document, name));
      if (measured.length === 0) {
        const { link, value } = readLink(document, id, param.id, formula);
        return link.includes('{') ? { value, link } : { value };
      }
      const values = new Map<string, Quantity>();
      for (const name of names) {
        const found = this.context.references.read(name);
        if (!found || 'problem' in found) {
          return { problem: found?.problem ?? `There is no ${name} in this circuit.` };
        }
        values.set(name, quantityOf(found.value, found.unit));
      }
      return { value: fitting(evaluateFormula(formula, values), param), measured };
    } catch (error) {
      if (error instanceof CalculationError) return { problem: error.message };
      throw error;
    }
  }

  /** Puts the result of a formula into a setting, and links the two if it can be followed. */
  setFormula(id: string, param: NumberParam, text: string): void {
    const part = this.document?.parts[id];
    const result = this.readFormula(id, param, text);
    if (!part) return;
    if ('problem' in result) {
      this.context.notify({
        tone: 'info',
        title: `${param.label} of ${part.name} stays as it is`,
        detail: result.problem,
      });
      return;
    }
    const { value, link, measured } = result;
    if (link === undefined) this.setPartParam(id, param.id, value);
    else {
      this.store?.edit(`Link ${part.name} ${inSentence(param.label)}`, (draft) => {
        const target = draft.parts[id];
        if (target) target.links = { ...target.links, [param.id]: link };
      });
    }
    if (!measured) return;
    this.context.notify({
      tone: 'info',
      title: `${part.name} is ${formatQuantity(value, param.unit, 4)} now`,
      detail: `${measured.join(' and ')} is measured and changes, so ${part.name} keeps this value and does not follow it.`,
    });
  }

  /** Begins to write a formula for a setting, or goes on with the one that it follows. */
  beginFormula(part: string, param: NumberParam, text: string, cursor = text.length): void {
    this.formula.set({ part, param, text, cursor, inPlace: true });
  }

  /** Writes the value of a part into the formula, in place of one that was just picked. */
  #pick(name: string): void {
    const draft = this.formula.get();
    if (!draft) return;
    const before = draft.text.slice(0, draft.cursor);
    const { over, text } = placeName(before, name, true);
    const start = before.slice(0, before.length - over) + text;
    this.formula.set({
      ...draft,
      text: start + draft.text.slice(draft.cursor),
      cursor: start.length,
    });
  }

  /** Whether the formula can be used as it is. */
  accepts({ part, param, text }: FormulaDraft): boolean {
    const value = parseQuantity(text.replace(/^\s*=/, ''), param.unit);
    if (value !== null) return value >= param.min && value <= param.max;
    return 'value' in this.readFormula(part, param, text);
  }

  /** Puts the formula that is being written into its setting. */
  finishFormula(): void {
    const draft = this.formula.get();
    if (!draft) return;
    this.formula.set(null);
    const { part, param, text } = draft;
    const value = parseQuantity(text.replace(/^\s*=/, ''), param.unit);
    if (value !== null && this.accepts(draft)) this.setPartParam(part, param.id, value);
    else if (text.replace(/^\s*=/, '').trim()) this.setFormula(part, param, text);
  }

  /** While something waits for a value, a click on a part shows what there is to pick. */
  offerValues(id: string): void {
    if (!this.context.references.place.get() || !this.document?.parts[id]) return;
    const unpeek = this.context.peekPanel('workspace.inspector');
    this.#unpeek ??= unpeek;
  }

  /** The setting of a part that takes this value or formula, or undefined if none does. */
  settingFor(id: string, text: string): { param: string; value: number } | undefined {
    const part = this.document?.parts[id];
    for (const main of mainNumbers(this.catalog.get(part?.type ?? ''))) {
      const { id: param, unit, min, max } = main;
      if (this.fixed(id, param)) continue;
      if (isFormula(text)) {
        const result = this.readFormula(id, main, text);
        if ('value' in result) return { param, value: result.value };
        continue;
      }
      const value = parseQuantity(text, unit);
      if (value !== null && value >= min && value <= max) return { param, value };
    }
    return undefined;
  }

  /** Puts a value such as '4.7 kΩ' into a part, or says why it does not fit. */
  pasteValue(id: string, text: string): void {
    const part = this.document?.parts[id];
    if (!part) return;
    const setting = this.settingFor(id, text);
    const target = mainNumbers(this.catalog.get(part.type)).find(
      (param) => param.id === setting?.param,
    );
    if (target && isFormula(text)) {
      this.setFormula(id, target, text);
      return;
    }
    if (setting) {
      this.setPartParam(id, setting.param, setting.value);
      return;
    }
    const numbers = mainNumbers(this.catalog.get(part.type));
    const reason = numbers[0] && this.fixed(id, numbers[0].id);
    if (reason) {
      this.context.notify({ tone: 'info', title: `${part.name} stays as it is`, detail: reason });
      return;
    }
    const [first] = numbers;
    const result = first && isFormula(text) ? this.readFormula(id, first, text) : undefined;
    if (result && 'problem' in result) {
      this.context.notify({
        tone: 'info',
        title: `${part.name} cannot follow ${text.replace(/^=\s*/, '')}`,
        detail: result.problem,
      });
      return;
    }
    const range =
      first &&
      `${formatQuantity(first.min, first.unit)} to ${formatQuantity(first.max, first.unit)}`;
    this.context.notify({
      tone: 'info',
      title: `${text} does not fit ${part.name}`,
      ...(first && { detail: `${first.label} can be ${range}.` }),
    });
  }

  duplicate(): void {
    const document = this.document;
    if (!document || this.selection.size === 0) return;
    this.beginPlacing({ kind: 'fragment', fragment: copyItems(document, this.selection) });
  }

  // Instruments

  /**
   * Takes hold of a probe or clip. It connects to whatever it touches on the way, while the
   * simulation runs, just like a real one. Undo takes the whole move back.
   */
  holdLead(part: string, terminal: string) {
    const lead = { part, terminal };
    const name = this.document?.parts[part]?.name ?? '';
    const type = this.document?.parts[part]?.type ?? '';
    const label = this.catalog.terminal(type, terminal)?.label ?? terminal;
    const gesture = this.store?.gesture(`Move ${name} ${label}`);
    // Contacts are looked for in the circuit as it was, without what this move did to it.
    const before = this.document;
    let touched = '';
    return {
      move: (at: Point, reach: number) => {
        if (!before) return;
        const contact = contactAt(before, this.catalog, at, reach, lead);
        const key = JSON.stringify(contact?.on ?? null);
        this.heldLead.set({ ...lead, at });
        if (key !== touched) {
          touched = key;
          gesture?.update((draft) => putLead(draft, this.catalog, lead, at, contact));
        }
        this.view?.setOverlay({ contact: contact?.at });
      },
      end: (at: Point, reach: number) => {
        const contact = before && contactAt(before, this.catalog, at, reach, lead);
        gesture?.update((draft) =>
          putLead(draft, this.catalog, lead, contact?.at ?? at, contact ?? undefined),
        );
        gesture?.commit();
        this.heldLead.set(null);
        this.view?.setOverlay({});
      },
      cancel: () => {
        gesture?.cancel();
        this.heldLead.set(null);
        this.view?.setOverlay({});
      },
    };
  }

  /** Hangs a probe or clip back at its instrument. */
  parkLead(part: string, terminal: string): void {
    const document = this.document;
    if (!document?.parts[part]?.leads?.[terminal]) return;
    this.store?.edit(`Take off ${document.parts[part].name} lead`, (draft) =>
      parkLead(draft, { part, terminal }),
    );
  }

  #resize(draft: CircuitDocument, id: string, width: number): void {
    const part = draft.parts[id];
    const definition = part && this.catalog.get(part.type);
    const face = definition && faceOf(definition, part.model);
    if (!part || !face) return;
    const { min, max } = face.width;
    part.width = Math.min(max, Math.max(min, Math.round(width * 2) / 2));
  }

  previewResize(id: string, width: number): void {
    this.preview((draft) => this.#resize(draft, id, width));
  }

  commitResize(id: string, width: number): void {
    this.clearPreview();
    const name = this.document?.parts[id]?.name ?? '';
    this.store?.edit(`Resize ${name}`, (draft) => this.#resize(draft, id, width));
  }

  // Parts

  /** Why a setting cannot be changed here, or null. Without `param`, the type of the part. */
  fixed(part: string, param?: string): string | null {
    return this.context.access.get().fixed(part, param);
  }

  /** Makes it a certain real part, or a generic one. */
  setPreset(id: string, preset: string | undefined): void {
    if (this.fixed(id)) return;
    const name = this.document?.parts[id]?.name ?? '';
    this.store?.edit(`Change ${name} type`, (draft) => {
      const target = draft.parts[id];
      if (!target) return;
      // A real part brings its own values, so the old ones must not stay on top.
      target.params = {};
      if (preset === undefined) delete target.preset;
      else target.preset = preset;
      // Its pins may be in another order.
      if (target.onBoard) plugIn(draft, this.catalog, new Set([id]));
      settleWires(draft, this.catalog);
    });
  }

  /** Swaps an instrument for another model. Cables that fit both stay where they are. */
  setModel(id: string, model: string): void {
    if (this.fixed(id)) return;
    const name = this.document?.parts[id]?.name ?? '';
    this.store?.edit(`Change ${name} model`, (draft) => {
      const target = draft.parts[id];
      if (!target) return;
      target.model = model;
      // Every model has its own size.
      delete target.width;
    });
  }

  /** What happened to a part that has failed, or undefined if it is fine. */
  failureOf(part: string) {
    return this.context.status.get()?.failures.find(({ device }) => partOfDevice(device) === part);
  }

  /** Puts a fresh part in the place of a broken one. */
  repair(part: string): void {
    const broken = this.context.status
      .get()
      ?.failures.filter(({ device }) => partOfDevice(device) === part);
    for (const { device } of broken ?? []) {
      this.context.core.request('circuit.repair', { device }).catch((error: Error) =>
        this.context.notify({
          tone: 'problem',
          title: 'The part could not be replaced',
          detail: error.message,
        }),
      );
    }
  }

  setPartParam(part: string, param: string, value: number | string | boolean): void {
    const target = this.document?.parts[part];
    if (!target || target.params[param] === value || this.fixed(part, param)) return;
    const label = this.catalog
      .get(target.type)
      ?.params.find((candidate) => candidate.id === param)?.label;
    this.store?.edit(`Change ${target.name} ${inSentence(label ?? param)}`, (draft) => {
      const changed = draft.parts[part];
      if (changed) changed.params[param] = value;
    });
  }

  /** The selected part, if it is one that has a value to change. */
  get valued(): Part | undefined {
    const [id = '', ...others] = this.selection;
    const part = this.document?.parts[id];
    const definition = part && this.catalog.get(part.type);
    if (others.length > 0 || this.mode.get().kind !== 'select' || definition?.face)
      return undefined;
    return mainNumbers(definition).some((param) => !this.fixed(id, param.id)) ? part : undefined;
  }

  /** Opens the value of the selected part, next to it. */
  openValue(): void {
    const part = this.valued;
    const camera = this.view?.camera;
    if (!part || !camera) return;
    const { x, y } = camera.toScreen(part.at);
    this.popup.set({ kind: 'value', part: part.id, screen: { x: x + 28, y: y + 28 } });
  }

  /** Where a popup opens when it was not asked for with the pointer. */
  #popupPlace(): { screen: Point; at: Point } | null {
    const camera = this.view?.camera;
    if (!camera) return null;
    const at = this.pointer ?? camera.centre;
    return { at, screen: camera.toScreen(at) };
  }

  openAdd(): void {
    this.cancel();
    const place = this.#popupPlace();
    if (place) this.popup.set({ kind: 'add', ...place });
  }

  openNote(): void {
    this.cancel();
    const place = this.#popupPlace();
    if (place) this.popup.set({ kind: 'note', ...place, note: null });
  }

  // Notes

  writeNote(id: string | null, at: Point, text: string): void {
    const trimmed = text.trim();
    this.store?.edit(id ? 'Change note' : 'Add note', (draft) => {
      const note = id === null ? undefined : draft.notes[id];
      if (note && trimmed === '') delete draft.notes[note.id];
      else if (note) note.text = trimmed;
      else if (trimmed) {
        const fresh = { id: newId(), at: snap(at), text: trimmed };
        draft.notes[fresh.id] = fresh;
      }
    });
  }

  // View

  zoomBy(factor: number): void {
    const { view } = this;
    if (!view) return;
    const { width, height } = view.camera;
    view.stopFlight();
    view.zoomTowards(factor, { x: width / 2, y: height / 2 });
  }

  /** Where cards and tools lie over the bench, in pixels of the view. Set by the bench panel. */
  covers: () => Box[] = () => [];

  /** Shows the selection, or the whole circuit if nothing is selected. */
  fit(selectionOnly = false): void {
    const { view, document } = this;
    if (!view || !document) return;
    const boxes = [...this.selection].flatMap((id) => {
      const part = document.parts[id];
      const definition = part && this.catalog.get(part.type);
      return part && definition ? [partBox(part, definition)] : [];
    });
    const [first] = boxes;
    if (selectionOnly && first) {
      const left = Math.min(...boxes.map((box) => box.x));
      const top = Math.min(...boxes.map((box) => box.y));
      const right = Math.max(...boxes.map((box) => box.x + box.width));
      const bottom = Math.max(...boxes.map((box) => box.y + box.height));
      view.flyTo(
        view.camera.fitting(
          { x: left, y: top, width: right - left, height: bottom - top },
          this.covers(),
        ),
      );
      return;
    }
    const box = documentBox(document, this.catalog, labelBoxes(document, this.catalog));
    view.flyTo(
      box
        ? view.camera.fitting(box, this.covers())
        : { centre: { x: 0, y: 0 }, scale: DEFAULT_SCALE },
    );
  }

  /** 'R1', '3 items' and so on, for the undo menu. */
  describe(ids: ReadonlySet<string>): string {
    const document = this.document;
    const [only] = ids;
    if (ids.size !== 1 || only === undefined || !document) return `${ids.size} items`;
    if (document.parts[only]) return document.parts[only].name;
    if (document.wires[only]) return 'wire';
    return document.notes[only] ? 'note' : 'junction';
  }
}

/** A part made of several devices calls them '<part>:<device>'. */
export const partOfDevice = (device: string): string => device.split(':')[0] ?? device;

/** Where a part is put so that it comes out in the middle of a position. */
function originFor(definition: PartDefinition, centre: Point, model?: string): Point {
  const face = faceOf(definition, model);
  if (!face) return snap(centre);
  const { width, height } = faceSize({}, face);
  return snap({ x: centre.x - width / 2, y: centre.y - height / 2 });
}

const editors = new WeakMap<BenchContext, Editor>();

export function editorFor(context: BenchContext): Editor {
  let editor = editors.get(context);
  if (!editor) {
    editor = new Editor(context);
    editors.set(context, editor);
  }
  return editor;
}

function turned(cargo: Cargo, turn: Turn): Cargo {
  if (cargo.kind === 'fragment') return { ...cargo, turns: [...(cargo.turns ?? []), turn] };
  if (turn === 'mirror') return { ...cargo, mirrored: !cargo.mirrored };
  return { ...cargo, rotation: ((cargo.rotation + turn * 90 + 360) % 360) as Rotation };
}

/** The numbers that are written next to a part, such as the resistance of a resistor. */
const mainNumbers = (definition: PartDefinition | undefined) =>
  definition?.params.filter(
    (param): param is NumberParam =>
      param.kind === 'number' && definition.label?.includes(param.id) === true,
  ) ?? [];

/** What a formula gives for a setting. With `link`, the setting can go on following it. */
export type FormulaResult =
  { value: number; link?: string; measured?: string[] } | { problem: string };

/** '=2*R1', or something that uses the value of a part, such as 'R1.R / 2'. */
export const isFormula = (text: string): boolean =>
  /^\s*=/.test(text) || referencesIn(text).length > 0;

/** Whether typed text turns into a formula: '=', '2*' or 'R1.', but not '-', '5-' or '1e-'. */
export const beginsFormula = (text: string): boolean =>
  /^\s*=/.test(text) ||
  (text.trim() !== '' && !/^\s*[\d.,]*(e?[+\-−])?\s*$/i.test(text) && hasRoomForValue(text));

/** '4.7 kΩ', '-12 V' or '100n', and not a sentence that begins with a number. */
const looksLikeValue = (text: string): boolean =>
  /^\s*[-+\u2212]?[\d.,]+(e[-+]?\d+)?\s*\p{L}*\d*\s*\p{L}*\s*$/iu.test(text);
