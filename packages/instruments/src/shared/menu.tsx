import type { ChoiceParam, NumberParam, ParamValue, SwitchParam } from '@livebench/catalog';
import { NumberField, Tooltip } from '@livebench/ui';
import { type ReactNode, useState } from 'react';
import { step125 } from '../scope/scales.ts';
import { FaceKey, type FaceKeyProps } from './face.tsx';
import { Knob } from './knob.tsx';

/** An entry that does something at once, instead of holding a value. */
export interface ActionItem {
  id: string;
  label: string;
  help: string;
  /** What the button says, or null while there is nothing to do. */
  text: string | null;
  run(): void;
}

export type MenuItem = ChoiceParam | NumberParam | SwitchParam | ActionItem;

const isAction = (item: MenuItem): item is ActionItem => 'run' in item;

/** Softkeys on one page, as on the real scope. Longer menus continue on the next page. */
export const SOFTKEYS = 5;

type Values = Record<string, ParamValue>;

/** An instrument that is set up with menus on its screen. */
export interface Menus<Id extends string> {
  title(menu: Id): string;
  items(menu: Id): MenuItem[];
  /** Every parameter by its id. */
  values: Values;
  /** One undo step. */
  change(label: string, changes: Values): void;
  /** For knobs: `next` gets the settings as they are now. */
  turn(label: string, next: (values: Values) => Values): void;
  /** How far one click of a knob moves a value, where that depends on other settings. */
  step?(item: NumberParam, values: Values): number | null;
}

export interface MenuState<Id extends string> {
  menu: Id;
  page: number;
  /** The parameter that the menu knob changes. */
  focus: string | null;
}

/** An instrument together with the state of its menus. */
export interface MenuPanel<Id extends string> {
  menus: Menus<Id>;
  menu: MenuState<Id> | null;
  setMenu(menu: MenuState<Id> | null): void;
  open(id: Id): void;
  /** Opens a menu, or closes it if it is the open one. */
  toggle(id: Id): () => void;
  /** Shows the last menu again, or hides the open one. */
  showOrHide(): void;
  /** Without power, keys and knobs do nothing. */
  live(action: () => void): () => void;
}

export function useMenus<Id extends string>(menus: Menus<Id>, first: Id): MenuPanel<Id> {
  const [menu, setMenu] = useState<MenuState<Id> | null>(null);
  const [last, setLast] = useState<Id>(first);
  const live = (action: () => void) => () => {
    if (menus.values.power === true) action();
  };
  const open = (id: Id) => {
    setMenu({ menu: id, page: 0, focus: null });
    setLast(id);
  };
  return {
    menus,
    menu,
    setMenu,
    open,
    toggle: (id) => live(() => (menu?.menu === id ? setMenu(null) : open(id))),
    showOrHide: live(() => (menu ? setMenu(null) : open(last))),
    live,
  };
}

function menuPage<Id extends string>(state: MenuState<Id>, menus: Menus<Id>) {
  const items = menus.items(state.menu);
  const pages = Math.max(1, Math.ceil(items.length / SOFTKEYS));
  // Another choice can shorten the menu while a later page is open.
  const page = Math.min(state.page, pages - 1);
  return { items: items.slice(page * SOFTKEYS, (page + 1) * SOFTKEYS), page, pages };
}

/** What a function key does: it switches, or picks the entry for the knob and then steps through it. */
function pressItem<Id extends string>(
  item: MenuItem,
  state: MenuState<Id>,
  menus: Menus<Id>,
): MenuState<Id> {
  if (isAction(item)) {
    item.run();
    return state;
  }
  const value = menus.values[item.id];
  if (item.kind === 'switch') {
    menus.change(item.label, { [item.id]: value !== true });
    return { ...state, focus: null };
  }
  if (item.kind === 'choice' && state.focus === item.id) {
    const index = item.options.findIndex((option) => option.value === value);
    const next = item.options[(index + 1) % item.options.length];
    if (next) menus.change(item.label, { [item.id]: next.value });
  }
  return { ...state, focus: item.id };
}

/** Turns the menu knob for an entry. */
function adjustItem<Id extends string>(
  item: MenuItem,
  steps: number,
  fine: boolean,
  menus: Menus<Id>,
): void {
  if (isAction(item)) return;
  menus.turn(item.label, (values) => {
    const value = values[item.id];
    if (item.kind === 'switch') return { [item.id]: steps > 0 };
    if (item.kind === 'choice') {
      const index = item.options.findIndex((option) => option.value === value) + steps;
      const next = item.options[Math.min(item.options.length - 1, Math.max(0, index))];
      return next ? { [item.id]: next.value } : {};
    }
    const now = Number(value);
    const { min, max } = item;
    if (/PerDiv$/.test(item.id)) return { [item.id]: step125(now, steps, min, max) };
    const usual =
      item.scale === 'log'
        ? 10 ** (Math.floor(Math.log10(now) + 1e-9) - 1)
        : item.unit === '%'
          ? 1
          : 0.1;
    const step = menus.step?.(item, values) ?? usual;
    const next = Number((now + steps * step * (fine ? 0.1 : 1)).toPrecision(8));
    return { [item.id]: Math.min(max, Math.max(min, next)) };
  });
}

interface SideMenuProps<Id extends string> {
  menus: Menus<Id>;
  state: MenuState<Id>;
  onChange(state: MenuState<Id>): void;
}

/** The menu over the right edge of the screen. Each entry sits beside its function key. */
export function SideMenu<Id extends string>({ menus, state, onChange }: SideMenuProps<Id>) {
  const { items, page, pages } = menuPage(state, menus);
  const title = menus.title(state.menu);
  const { values, change } = menus;
  return (
    <div className="lb-lcd-menu">
      <h3>{title}</h3>
      {items.map((item) => {
        if (isAction(item)) {
          return (
            <div className="lb-lcd-item" key={item.id}>
              <Tooltip title={item.label} description={item.help} side="left">
                <button type="button" disabled={item.text === null} onClick={item.run}>
                  <span>{item.label}</span>
                  <b>{item.text ?? '–'}</b>
                </button>
              </Tooltip>
            </div>
          );
        }
        const value = values[item.id];
        const focused = state.focus === item.id;
        return (
          <div className="lb-lcd-item" key={item.id} data-focused={focused || undefined}>
            <Tooltip title={item.label} description={item.help} side="left">
              <button type="button" onClick={() => onChange(pressItem(item, state, menus))}>
                <span>{shortLabel(item, title)}</span>
                {item.kind !== 'number' && <b>{valueText(item, value)}</b>}
              </button>
            </Tooltip>
            {item.kind === 'number' && (
              // biome-ignore lint/a11y/noStaticElementInteractions: focus only tells the knob what to turn
              <div onFocus={() => onChange({ ...state, focus: item.id })}>
                <NumberField
                  label={item.label}
                  value={Number(value)}
                  unit={item.unit}
                  min={item.min}
                  max={item.max}
                  scale={item.scale}
                  onChange={(next) => change(item.label, { [item.id]: next })}
                />
              </div>
            )}
            {item.kind === 'choice' && focused && (
              <div className="lb-lcd-choices" role="listbox" aria-label={item.label}>
                {item.options.map((option) => (
                  <button
                    type="button"
                    role="option"
                    key={option.value}
                    aria-selected={value === option.value}
                    onClick={() => {
                      change(item.label, { [item.id]: option.value });
                      onChange({ ...state, focus: null });
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {pages > 1 && (
        <button
          type="button"
          className="lb-lcd-page"
          onClick={() => onChange({ ...state, page: (page + 1) % pages, focus: null })}
        >
          {page + 1}/{pages}
        </button>
      )}
    </div>
  );
}

function valueText(item: ChoiceParam | SwitchParam, value: ParamValue | undefined): string {
  if (item.kind === 'switch') return value === true ? 'On' : 'Off';
  return item.options.find((option) => option.value === value)?.label ?? String(value);
}

/** 'Trigger slope' is just 'Slope' in the Trigger menu. */
function shortLabel(item: MenuItem, title: string): string {
  const prefixes = [title, 'Generator', 'FFT', 'Math', 'Pattern'];
  const prefix = prefixes.find((word) => item.label.startsWith(`${word} `));
  const label = prefix ? item.label.slice(prefix.length + 1) : item.label;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

interface MenuKnobProps<Id extends string> {
  panel: MenuPanel<Id>;
  at: readonly [x: number, y: number, diameter: number];
  name: string;
}

/** The knob that changes whichever menu entry is picked. */
export function MenuKnob<Id extends string>({ panel, at, name }: MenuKnobProps<Id>) {
  const { menus, menu, setMenu, live } = panel;
  const item = menu && menuPage(menu, menus).items.find(({ id }) => id === menu.focus);
  return (
    <Knob
      at={at}
      label={item ? item.label : name}
      description="Changes the menu entry that is picked with a function key."
      value={item ? 'picked' : 'nothing picked'}
      push={{ label: 'finish', run: () => menu && setMenu({ ...menu, focus: null }) }}
      onTurn={(steps, fine) => live(() => item && adjustItem(item, steps, fine, menus))()}
    />
  );
}

type MenuKeyProps<Id extends string> = Pick<FaceKeyProps, 'at' | 'look'> & {
  panel: MenuPanel<Id>;
  children?: ReactNode;
};

export function SoftKey<Id extends string>({
  panel,
  index,
  ...key
}: MenuKeyProps<Id> & { index: number }) {
  const { menus, menu, setMenu, live } = panel;
  const item = menu ? menuPage(menu, menus).items[index] : undefined;
  return (
    <FaceKey
      {...key}
      name={item ? `F${index + 1}: ${item.label}` : `F${index + 1}`}
      help={item?.help ?? 'Picks the menu entry beside it.'}
      onPress={live(() => {
        if (menu && item) setMenu(pressItem(item, menu, menus));
      })}
    />
  );
}

export function NextPageKey<Id extends string>({ panel, ...key }: MenuKeyProps<Id>) {
  const { menus, menu, setMenu, live } = panel;
  return (
    <FaceKey
      {...key}
      name="Next page"
      help="Turns the page of a menu that has more than five entries."
      onPress={live(() => {
        if (!menu) return;
        const { page, pages } = menuPage(menu, menus);
        setMenu({ ...menu, page: (page + 1) % pages, focus: null });
      })}
    />
  );
}
