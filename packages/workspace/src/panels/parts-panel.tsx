import type { PartCategory } from '@livebench/catalog';
import { Tooltip } from '@livebench/ui';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { categoryNames, type Found, searchParts } from '../search.ts';
import { useDocument, useEditor } from './hooks.ts';
import { PartSymbol } from './part-symbol.tsx';

/** Every part there is, to be dragged or clicked onto the bench. */
export function PartsPanel() {
  const editor = useEditor();
  const isOpen = useDocument() !== null;
  const [query, setQuery] = useState('');
  const found = useMemo(() => searchParts(editor.catalog, query), [editor, query]);

  const groups = new Map<PartCategory, Found[]>();
  for (const category of Object.keys(categoryNames) as PartCategory[]) groups.set(category, []);
  if (!query.trim()) for (const item of found) groups.get(item.definition.category)?.push(item);

  return (
    <div className="ws-parts">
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
      <div className="ws-parts-list">
        {query.trim() ? (
          <PartTiles items={found} disabled={!isOpen} />
        ) : (
          [...groups].map(
            ([category, items]) =>
              items.length > 0 && (
                <section key={category}>
                  <h3 className="lb-section-title">{categoryNames[category]}</h3>
                  <PartTiles items={items} disabled={!isOpen} />
                </section>
              ),
          )
        )}
        {found.length === 0 && (
          <p className="ws-hint">
            No part matches “{query}”. Try what it does, such as “filter” or “amplify”.
          </p>
        )}
      </div>
    </div>
  );
}

function PartTiles({ items, disabled }: { items: Found[]; disabled: boolean }) {
  const editor = useEditor();
  return (
    <div className="ws-tiles">
      {items.map(({ definition, preset, description }) => (
        <Tooltip
          key={`${definition.type}/${preset ?? ''}`}
          title={preset ?? definition.name}
          description={description}
          side="right"
        >
          <button
            type="button"
            className="ws-tile"
            disabled={disabled}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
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
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              editor.addAtFreeSpot(definition, preset);
            }}
          >
            <PartSymbol definition={definition} />
            <span>{preset ?? definition.name}</span>
          </button>
        </Tooltip>
      ))}
    </div>
  );
}
