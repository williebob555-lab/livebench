import type { ChoiceParam, NumberParam, ParamValue, SwitchParam } from '@livebench/catalog';
import { NumberField, Tooltip } from '@livebench/ui';
import { type ActionItem, MENU_TITLES, type MenuId, menuItems, SOFTKEYS } from './menus.ts';
import { type ScopeParams, triggerLevels } from './params.ts';
import { step125 } from './scales.ts';
import type { Scope } from './use-scope.ts';

export type MenuItem = ChoiceParam | NumberParam | SwitchParam | ActionItem;

const isAction = (item: MenuItem): item is ActionItem => 'run' in item;

export interface MenuState {
  menu: MenuId;
  page: number;
  /** The parameter that the V0 knob changes. */
  focus: string | null;
}

export function menuPage(state: MenuState, scope: Scope) {
  const items: MenuItem[] =
    state.menu === 'storage' ? scope.storage : menuItems(state.menu, scope.params, scope.limits);
  const pages = Math.max(1, Math.ceil(items.length / SOFTKEYS));
  // Another choice can shorten the menu while a later page is open.
  const page = Math.min(state.page, pages - 1);
  return { items: items.slice(page * SOFTKEYS, (page + 1) * SOFTKEYS), page, pages };
}

/** What a function key does: it switches, or picks the entry for V0 and then steps through it. */
export function pressItem(item: MenuItem, state: MenuState, scope: Scope): MenuState {
  if (isAction(item)) {
    item.run();
    return state;
  }
  const value = scope.values[item.id];
  if (item.kind === 'switch') {
    scope.change(item.label, { [item.id]: value !== true });
    return { ...state, focus: null };
  }
  if (item.kind === 'choice' && state.focus === item.id) {
    const index = item.options.findIndex((option) => option.value === value);
    const next = item.options[(index + 1) % item.options.length];
    if (next) scope.change(item.label, { [item.id]: next.value });
  }
  return { ...state, focus: item.id };
}

/** Turns the V0 knob for an entry. */
export function adjustItem(item: MenuItem, steps: number, fine: boolean, scope: Scope): void {
  if (isAction(item)) return;
  scope.turn(item.label, (params) => {
    const value =
      (params as unknown as Record<string, ParamValue>)[item.id] ?? scope.values[item.id];
    if (item.kind === 'switch') return { [item.id]: steps > 0 };
    if (item.kind === 'choice') {
      const index = item.options.findIndex((option) => option.value === value) + steps;
      const next = item.options[Math.min(item.options.length - 1, Math.max(0, index))];
      return next ? { [item.id]: next.value } : {};
    }
    const now = Number(value);
    const { min, max } = item;
    if (/PerDiv$/.test(item.id)) return { [item.id]: step125(now, steps, min, max) };
    const step =
      item.scale === 'log'
        ? 10 ** (Math.floor(Math.log10(now) + 1e-9) - 1)
        : /Level$/.test(item.id)
          ? levelStep(params, item.id)
          : item.unit === '%'
            ? 1
            : 0.1;
    const next = Number((now + steps * step * (fine ? 0.1 : 1)).toPrecision(8));
    return { [item.id]: Math.min(max, Math.max(min, next)) };
  });
}

/** A twentieth of a division of the channel that a level belongs to. */
function levelStep(params: ScopeParams, id: string): number {
  const level = triggerLevels(params).find((known) => known.id === id);
  return params.channels[level?.channel ?? params.triggerSource].voltsPerDiv / 20;
}

interface SideMenuProps {
  state: MenuState;
  scope: Scope;
  onChange(state: MenuState): void;
}

/** The menu over the right edge of the screen. Each entry sits beside its function key. */
export function SideMenu({ state, scope, onChange }: SideMenuProps) {
  const { items, page, pages } = menuPage(state, scope);
  const title = MENU_TITLES[state.menu];
  const { values, change } = scope;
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
              <button type="button" onClick={() => onChange(pressItem(item, state, scope))}>
                <span>{shortLabel(item, title)}</span>
                {item.kind !== 'number' && <b>{valueText(item, value)}</b>}
              </button>
            </Tooltip>
            {item.kind === 'number' && (
              // biome-ignore lint/a11y/noStaticElementInteractions: focus only tells V0 what to turn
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
