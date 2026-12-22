import type { ChoiceParam, NumberParam, ParamValue, SwitchParam } from '@livebench/catalog';
import { NumberField, Tooltip } from '@livebench/ui';
import { useState } from 'react';

type Item = ChoiceParam | NumberParam | SwitchParam;

interface SoftMenuProps {
  title: string;
  items: Item[];
  softkeys: number;
  values: Record<string, ParamValue>;
  onChange(label: string, id: string, value: ParamValue): void;
}

/** The menu at the edge of the scope's screen, with a physical key beside each entry. */
export function SoftMenu({ title, items, softkeys, values, onChange }: SoftMenuProps) {
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  // The last key turns the page when not everything fits.
  const perPage = items.length > softkeys ? softkeys - 1 : softkeys;
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  const current = Math.min(page, pages - 1);
  const shown = items.slice(current * perPage, (current + 1) * perPage);

  const press = (item: Item) => {
    if (item.kind === 'switch') onChange(item.label, item.id, values[item.id] !== true);
    else setOpen(open === item.id ? null : item.id);
  };

  return (
    <div className="lb-softmenu">
      <h3>{title}</h3>
      {Array.from({ length: softkeys }, (_, slot) => {
        const item = shown[slot];
        const turnsPage = pages > 1 && slot === softkeys - 1;
        const key = `F${slot + 1}`;
        if (turnsPage) {
          return (
            <button
              type="button"
              className="lb-softkey"
              key={key}
              onClick={() => {
                setOpen(null);
                setPage((current + 1) % pages);
              }}
            >
              <span>More</span>
              <strong>
                {current + 1} / {pages}
              </strong>
            </button>
          );
        }
        if (!item) return <div className="lb-softkey" data-empty key={key} />;
        return (
          <div className="lb-softkey-slot" key={key}>
            <Tooltip title={item.label} description={item.help} side="left">
              <button
                type="button"
                className="lb-softkey"
                aria-expanded={item.kind === 'switch' ? undefined : open === item.id}
                onClick={() => press(item)}
              >
                <span>{shortLabel(item, title)}</span>
                {item.kind !== 'number' && <strong>{valueText(item, values[item.id])}</strong>}
              </button>
            </Tooltip>
            {item.kind === 'number' && (
              <NumberField
                label={item.label}
                value={Number(values[item.id])}
                unit={item.unit}
                min={item.min}
                max={item.max}
                scale={item.scale}
                onChange={(value) => onChange(item.label, item.id, value)}
              />
            )}
            {item.kind === 'choice' && open === item.id && (
              <div className="lb-softmenu-choices" role="listbox" aria-label={item.label}>
                {item.options.map((option) => (
                  <button
                    type="button"
                    role="option"
                    key={option.value}
                    aria-selected={values[item.id] === option.value}
                    onClick={() => {
                      onChange(item.label, item.id, option.value);
                      setOpen(null);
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
    </div>
  );
}

function valueText(item: ChoiceParam | SwitchParam, value: ParamValue | undefined): string {
  if (item.kind === 'switch') return value === true ? 'On' : 'Off';
  return item.options.find((option) => option.value === value)?.label ?? String(value);
}

/** 'Trigger slope' is just 'Slope' in the Trigger menu. */
function shortLabel(item: Item, title: string): string {
  const prefixes = [title, 'Generator', 'FFT', 'Math'];
  const prefix = prefixes.find((word) => item.label.startsWith(`${word} `));
  const label = prefix ? item.label.slice(prefix.length + 1) : item.label;
  return label.charAt(0).toUpperCase() + label.slice(1);
}
