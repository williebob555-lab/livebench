import { type PartCategory, partKey } from '@livebench/catalog';
import { useBench, useSetting } from '@livebench/module';
import { IconButton, Tooltip, useObservable } from '@livebench/ui';
import { BookOpenText, Lock, PackageOpen, Search, Trash2 } from 'lucide-react';
import { type CSSProperties, useMemo, useRef, useState } from 'react';
import { quickPartCommand } from '../quick-parts.ts';
import {
  categoryNames,
  categoryTabs,
  type Found,
  nameInList,
  ownParts,
  searchParts,
} from '../search.ts';
import { onlyOwned, ownedParts } from '../settings.ts';
import { useDocument, useEditor } from './hooks.ts';
import { PartPicture } from './part-symbol.tsx';

/** Pixels a section may still be away from the top and already count as the current one. */
const NEARLY_THERE = 40;

const colorOf = (category: PartCategory) =>
  ({ '--category': `var(--category-${category})` }) as CSSProperties;

/** Every part there is, to be dragged or clicked onto the bench. */
export function PartsPanel() {
  const editor = useEditor();
  const isOpen = useDocument() !== null;
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState<PartCategory>('power');
  const list = useRef<HTMLDivElement>(null);
  /** Whether the pointer has left the list since it was last pressed there. */
  const wasOut = useRef(false);
  const sections = useRef(new Map<PartCategory, HTMLElement>());
  const { settings } = useBench();
  const [ownOnly, setOwnOnly] = useSetting(settings, onlyOwned);
  const [ownList] = useSetting(settings, ownedParts);
  const owned = useMemo(() => new Set(ownList), [ownList]);
  const found = useMemo(() => {
    const matches = searchParts(editor.catalog, query, owned);
    if (!ownOnly) return matches;
    return matches.filter(({ definition, preset }) =>
      preset === undefined
        ? ownParts(editor.catalog, owned).some((own) => own.definition === definition)
        : owned.has(partKey(definition.type, preset)),
    );
  }, [editor, query, owned, ownOnly]);
  const groups = useMemo(() => {
    const all = ownOnly ? ownParts(editor.catalog, owned) : searchParts(editor.catalog, '');
    return (Object.keys(categoryNames) as PartCategory[]).flatMap((category) => {
      const items = all.filter(({ definition }) => definition.category === category);
      return items.length > 0 ? [{ category, items }] : [];
    });
  }, [editor, owned, ownOnly]);
  const searching = query.trim() !== '';

  /** Where a section starts within the scrolled content. */
  const topOf = (category: PartCategory) => {
    const section = sections.current.get(category);
    const frame = list.current;
    if (!section || !frame) return 0;
    return section.getBoundingClientRect().top - frame.getBoundingClientRect().top;
  };
  const followScroll = () => {
    if (searching) return;
    const passed = groups.filter(({ category }) => topOf(category) <= NEARLY_THERE);
    setCurrent(passed.at(-1)?.category ?? 'power');
  };
  const jump = (category: PartCategory) => {
    setQuery('');
    // The sections are only there once the search is gone.
    requestAnimationFrame(() => list.current?.scrollBy({ top: topOf(category) }));
  };

  return (
    <div
      className="ws-parts"
      ref={(element) => {
        editor.bay = element;
      }}
      onPointerDown={() => {
        wasOut.current = false;
      }}
      onPointerLeave={() => {
        wasOut.current = true;
      }}
      onPointerUp={() => {
        // A new part that was carried out and back again is put back.
        if (wasOut.current && editor.mode.get().kind === 'place') editor.cancel();
      }}
    >
      <div className="ws-parts-top">
        <label className="ws-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            placeholder="Find a part"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              const [first] = found;
              if (event.key === 'Enter' && first) {
                editor.addAtFreeSpot(first.definition, first.preset);
              }
              if (event.key === 'Escape') setQuery('');
            }}
          />
        </label>
        <IconButton
          title="Only my parts"
          description="Shows what you really have, by number. Mark a part as yours in the inspector."
          side="right"
          aria-pressed={ownOnly}
          onClick={() => setOwnOnly(!ownOnly)}
        >
          <PackageOpen />
        </IconButton>
      </div>
      <div className="ws-parts-body">
        <div ref={list} className="ws-parts-list" onScroll={followScroll}>
          {searching ? (
            <PartTiles items={found} disabled={!isOpen} />
          ) : (
            groups.map(({ category, items }) => (
              <section
                key={category}
                style={colorOf(category)}
                ref={(element) => {
                  if (element) sections.current.set(category, element);
                  else sections.current.delete(category);
                }}
              >
                <h3 className="lb-section-title">{categoryNames[category]}</h3>
                <PartTiles items={items} disabled={!isOpen} />
              </section>
            ))
          )}
          {found.length === 0 && (
            <p className="ws-hint">
              No part matches “{query}”. Try what it does, such as “filter” or “amplify”.
            </p>
          )}
        </div>
        <nav className="ws-tabs" aria-label="Kinds of parts">
          {groups.map(({ category }) => (
            <button
              type="button"
              key={category}
              style={colorOf(category)}
              title={categoryNames[category]}
              aria-current={!searching && category === current ? 'true' : undefined}
              onClick={() => jump(category)}
            >
              <span>{categoryTabs[category]}</span>
            </button>
          ))}
        </nav>
      </div>
      <ReturnTray />
    </div>
  );
}

/** Covers the list while something from the bench is held over it. */
function ReturnTray() {
  const editor = useEditor();
  const ids = useObservable(editor.returning);
  const document = useDocument();
  if (!ids || !document) return null;
  const parts = [...ids].flatMap((id) => document.parts[id] ?? []);
  return (
    <div className="ws-return" role="status">
      <div>
        {parts.slice(0, 6).map((part) => {
          const definition = editor.catalog.get(part.type);
          return (
            definition && (
              <PartPicture
                key={part.id}
                definition={definition}
                params={part.params}
                preset={part.preset}
              />
            )
          );
        })}
      </div>
      <Trash2 aria-hidden="true" />
      <p>Let go to delete {editor.describe(ids)}</p>
      <small>Undo brings it back.</small>
    </div>
  );
}

function PartTiles({ items, disabled }: { items: Found[]; disabled: boolean }) {
  const editor = useEditor();
  const bench = useBench();
  const { access: accessible, controls } = bench;
  const access = useObservable(accessible);
  useObservable(controls.bindings);
  return (
    <div className="ws-tiles">
      {items.map(({ definition, preset, description }) => {
        const availability = access.part(definition.type);
        const command = preset === undefined ? quickPartCommand(definition.type) : undefined;
        return (
          <div key={`${definition.type}/${preset ?? ''}`} className="ws-tile-place">
            <Tooltip
              title={nameInList({ definition, preset })}
              description={availability.available ? description : availability.reason}
              shortcut={command && controls.shortcut(command)}
              side="right"
            >
              <button
                type="button"
                className="ws-tile"
                style={colorOf(definition.category)}
                disabled={disabled}
                data-locked={availability.available ? undefined : ''}
                onClick={() => {
                  if (!availability.available) availability.show();
                }}
                onPointerDown={(event) => {
                  if (event.button !== 0 || !availability.available) return;
                  // Without capture the pointer reaches the bench, so press, drag and drop just works.
                  event.currentTarget.releasePointerCapture?.(event.pointerId);
                  editor.beginPlacing({
                    kind: 'part',
                    definition,
                    rotation: 0,
                    mirrored: false,
                    ...(preset === undefined ? {} : { preset }),
                  });
                }}
                onDragStart={(event) => event.preventDefault()}
                onKeyDown={(event) => {
                  if ((event.key !== 'Enter' && event.key !== ' ') || !availability.available)
                    return;
                  event.preventDefault();
                  editor.addAtFreeSpot(definition, preset);
                }}
              >
                <PartPicture definition={definition} preset={preset} />
                <span>{nameInList({ definition, preset })}</span>
                {!availability.available && <Lock className="ws-lock" aria-label="Locked" />}
              </button>
            </Tooltip>
            {bench.dataSheets.has(definition.type, preset ?? definition.defaultPreset) && (
              <button
                type="button"
                className="ws-tile-sheet"
                title="Data sheet"
                aria-label={`Data sheet of ${preset ?? definition.name}`}
                disabled={disabled}
                onClick={() =>
                  bench.dataSheets.open(definition.type, preset ?? definition.defaultPreset)
                }
              >
                <BookOpenText aria-hidden="true" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
